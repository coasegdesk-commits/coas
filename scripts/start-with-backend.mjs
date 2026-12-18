import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const appCwd = process.cwd();
const backendDir = path.resolve(repoRoot, "COAS_HANDOFF", "project");
const cwdNextBin = path.resolve(appCwd, "node_modules", "next", "dist", "bin", "next");
const repoNextBin = path.resolve(repoRoot, "node_modules", "next", "dist", "bin", "next");
const nextBin = fs.existsSync(cwdNextBin) ? cwdNextBin : repoNextBin;

const mode = process.argv[2] === "start" ? "start" : "dev";
const forwardedArgs = process.argv.slice(3);

const coasOrigin = process.env.COAS_ORIGIN || "http://127.0.0.1:5000";
let backendHost = "127.0.0.1";
let backendPort = 5000;
try {
  const parsed = new URL(coasOrigin);
  backendHost = parsed.hostname || "127.0.0.1";
  backendPort = Number(parsed.port) || (parsed.protocol === "https:" ? 443 : 80);
} catch {
  // Keep defaults 127.0.0.1:5000
}

const isLocalHost =
  backendHost === "127.0.0.1" ||
  backendHost === "localhost" ||
  backendHost === "::1" ||
  backendHost === "0.0.0.0";

function isPortOpen(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const connectHost = host === "0.0.0.0" ? "127.0.0.1" : host;
    const socket = net.createConnection({ host: connectHost, port });
    let settled = false;

    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function waitForPort(host, port, maxWaitMs = 8000, isExited = () => false) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (isExited()) return false;
    if (await isPortOpen(host, port)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

function killProcessTree(child) {
  if (!child || !child.pid || child.killed) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // Ignore errors when process already exited
  }
}

let backendChild = null;
let nextChild = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killProcessTree(backendChild);
  killProcessTree(nextChild);
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("exit", () => {
  killProcessTree(backendChild);
});

async function ensureBackendRunning() {
  if (!isLocalHost) {
    console.log(`[coas-launcher] Remote COAS_ORIGIN (${coasOrigin}), skipping local backend spawn.`);
    return;
  }

  if (await isPortOpen(backendHost, backendPort)) {
    console.log(`[coas-launcher] Backend already running on port ${backendPort}; reusing existing server.`);
    return;
  }

  const distEntry = path.join(backendDir, "dist", "index.cjs");
  const tsxCli = path.join(backendDir, "node_modules", "tsx", "dist", "cli.mjs");

  const useBuiltDist = mode === "start" && fs.existsSync(distEntry);
  const backendArgs = useBuiltDist ? [distEntry] : [tsxCli, "server/index.ts"];
  const backendNodeEnv = useBuiltDist ? "production" : "development";

  console.log(
    `[coas-launcher] Starting COAS backend on port ${backendPort} (${useBuiltDist ? "production" : "dev"})...`,
  );

  let backendExited = false;
  backendChild = spawn(process.execPath, backendArgs, {
    cwd: backendDir,
    stdio: "inherit",
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(backendPort),
      NODE_ENV: backendNodeEnv,
    },
  });

  backendChild.on("exit", (code, signal) => {
    backendExited = true;
    if (!shuttingDown) {
      console.error(
        `[coas-launcher] COAS backend exited unexpectedly (code=${code}, signal=${signal}).`,
      );
    }
  });

  const ready = await waitForPort(backendHost, backendPort, 8000, () => backendExited);
  if (ready) {
    console.log(`[coas-launcher] COAS backend is ready on port ${backendPort}.`);
  } else if (!backendExited) {
    console.log(
      `[coas-launcher] COAS backend still starting on port ${backendPort}; continuing to start Next.js.`,
    );
  }
}

async function ensureNextProductionBuild() {
  if (mode !== "start") return;
  const buildIdPath = path.join(appCwd, ".next", "BUILD_ID");
  if (fs.existsSync(buildIdPath)) return;

  console.log("[coas-launcher] .next/BUILD_ID not found; running next build before start...");
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: appCwd,
    stdio: "inherit",
    windowsHide: true,
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`next build failed with exit code ${result.status}`);
  }
}

async function main() {
  await ensureNextProductionBuild();
  await ensureBackendRunning();

  nextChild = spawn(process.execPath, [nextBin, mode, ...forwardedArgs], {
    cwd: appCwd,
    stdio: "inherit",
    windowsHide: true,
    env: process.env,
  });

  nextChild.on("exit", (code, signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    killProcessTree(backendChild);
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error("[coas-launcher] Failed to start servers:", err);
  shutdown(1);
});
