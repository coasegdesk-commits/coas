import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  defaultDesign,
  defaultNewProducts,
  defaultPartsSections,
  defaultProducts,
  defaultSidebarFilters,
} from "@shared/cms-defaults";
import { productData as extraSeedProducts } from "./seed-products";
import type {
  CatalogRequestRecord,
  CmsBootstrapPayload,
  CmsProduct,
  CmsStoreData,
  InquiryRecord,
  MediaItem,
  NewProductItem,
  OrderRecord,
  PartCardItem,
  PartsSection,
  PublishProductPayload,
  SidebarFilterCategory,
  SiteDesignSettings,
  SubmissionStatus,
  ShippingStatus,
} from "@shared/cms-types";
import { getSectionIdForSidebarCategory } from "@shared/parts-category-map";
import { normalizeOrderRecord, buildInitialSampleOrders } from "./order-analytics";

const PROJECT_ROOT = fs.existsSync(path.join(process.cwd(), "attached_assets"))
  ? process.cwd()
  : path.resolve(process.cwd(), "COAS_HANDOFF", "project");
export const DATA_DIR = path.join(PROJECT_ROOT, "data");
export const UPLOADS_DIR = path.join(PROJECT_ROOT, "uploads");
export const ATTACHED_ASSETS_DIR = path.join(PROJECT_ROOT, "attached_assets");
const STORE_PATH = path.join(DATA_DIR, "cms-store.json");

function hashPassword(password: string, salt?: string): string {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, actualSalt, 64).toString("hex");
  return `${actualSalt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, originalHash] = stored.split(":");
  if (!salt || !originalHash) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(
    Buffer.from(originalHash, "hex"),
    Buffer.from(candidate, "hex"),
  );
}

function buildInitialProducts(): CmsProduct[] {
  const map = new Map<string, CmsProduct>();
  for (const p of defaultProducts) {
    map.set(p.id, structuredClone(p));
  }
  for (const extra of extraSeedProducts) {
    if (!map.has(extra.id)) {
      map.set(extra.id, {
        id: extra.id,
        name: extra.name,
        nameKo: extra.nameKo,
        category: extra.category,
        categoryKo: extra.categoryKo,
        description: extra.description ?? null,
        descriptionKo: extra.descriptionKo ?? null,
        specifications: extra.specifications ?? null,
        weightCapacity: extra.weightCapacity ?? null,
        pageNumber: extra.pageNumber ?? null,
        imageUrl: extra.imageUrl ?? null,
        detailImages: [],
        searchText:
          extra.searchText ??
          `${extra.name} ${extra.nameKo} ${extra.category} ${extra.categoryKo}`,
      });
    }
  }
  return Array.from(map.values());
}

function createDefaultStore(): CmsStoreData {
  const initialPassword = process.env.ADMIN_PASSWORD || "coas1234";
  return {
    version: 1,
    adminPasswordHash: hashPassword(initialPassword),
    design: structuredClone(defaultDesign),
    products: buildInitialProducts(),
    newProducts: structuredClone(defaultNewProducts),
    partsSections: structuredClone(defaultPartsSections),
    sidebarFilters: structuredClone(defaultSidebarFilters),
    catalogRequests: [],
    inquiries: [],
    orders: [],
    media: [],
  };
}

class CmsStore {
  private state: CmsStoreData;
  private sessions = new Map<string, number>(); // token -> expiresAt ms

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    this.state = this.load();
  }

  private load(): CmsStoreData {
    if (fs.existsSync(STORE_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_PATH, "utf-8");
        const parsed = JSON.parse(raw) as CmsStoreData;
        const loadedOrders =
          Array.isArray(parsed.orders) && parsed.orders.length > 0
            ? parsed.orders.map(normalizeOrderRecord)
            : buildInitialSampleOrders();
        return {
          ...createDefaultStore(),
          ...parsed,
          orders: loadedOrders,
          design: {
            ...structuredClone(defaultDesign),
            ...(parsed.design || {}),
            company: {
              ...defaultDesign.company,
              ...(parsed.design?.company || {}),
            },
            hero: {
              ...defaultDesign.hero,
              ...(parsed.design?.hero || {}),
            },
            ecatalog: {
              ...defaultDesign.ecatalog,
              ...(parsed.design?.ecatalog || {}),
            },
          },
        };
      } catch (err) {
        console.error("[cms-store] Failed to parse store, creating backup and reinitializing:", err);
        fs.copyFileSync(STORE_PATH, `${STORE_PATH}.corrupt.${Date.now()}.bak`);
      }
    }
    const initial = createDefaultStore();
    this.persist(initial);
    return initial;
  }

  private persist(data: CmsStoreData = this.state): void {
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmpPath, STORE_PATH);
  }

  // --- Auth ---
  login(password: string): string | null {
    // Allow env override or stored hash
    const envPwd = process.env.ADMIN_PASSWORD;
    const valid =
      (envPwd && password === envPwd) ||
      verifyPassword(password, this.state.adminPasswordHash);
    if (!valid) return null;
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(token, Date.now() + 1000 * 60 * 60 * 24); // 24h
    return token;
  }

  verifyToken(token: string | undefined): boolean {
    if (!token) return false;
    const exp = this.sessions.get(token);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  logout(token: string | undefined): void {
    if (token) this.sessions.delete(token);
  }

  changePassword(currentPassword: string, newPassword: string): boolean {
    const envPwd = process.env.ADMIN_PASSWORD;
    const valid =
      (envPwd && currentPassword === envPwd) ||
      verifyPassword(currentPassword, this.state.adminPasswordHash);
    if (!valid) return false;
    this.state.adminPasswordHash = hashPassword(newPassword);
    this.persist();
    return true;
  }

  // --- Public Bootstrap ---
  getBootstrap(): CmsBootstrapPayload {
    return {
      design: this.state.design,
      newProducts: [...this.state.newProducts].sort((a, b) => a.order - b.order),
      partsSections: [...this.state.partsSections].sort((a, b) => a.order - b.order),
      sidebarFilters: this.state.sidebarFilters,
    };
  }

  // --- Design ---
  saveDesign(design: SiteDesignSettings): SiteDesignSettings {
    this.state.design = design;
    this.persist();
    return this.state.design;
  }

  // --- Products ---
  getAllProducts(): CmsProduct[] {
    return this.state.products;
  }

  getProductById(id: string): CmsProduct | undefined {
    const exact = this.state.products.find((p) => p.id === id);
    if (exact) return exact;
    if (id.endsWith("-wide")) {
      const baseId = id.replace(/-wide$/, "");
      return this.state.products.find((p) => p.id === baseId);
    }
    return undefined;
  }

  searchProducts(query: string): CmsProduct[] {
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return [];
    return this.state.products.filter((p) => {
      const hay = [
        p.id,
        p.name,
        p.nameKo,
        p.category,
        p.categoryKo,
        p.description,
        p.descriptionKo,
        p.specifications,
        p.weightCapacity,
        p.pageNumber,
        p.searchText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    });
  }

  upsertProduct(product: CmsProduct): CmsProduct {
    const idx = this.state.products.findIndex((p) => p.id === product.id);
    const normalized: CmsProduct = {
      ...product,
      detailImages: Array.isArray(product.detailImages) ? product.detailImages : [],
      searchText:
        product.searchText ||
        `${product.name} ${product.nameKo} ${product.category} ${product.categoryKo} ${product.specifications || ""}`,
    };
    if (idx >= 0) {
      this.state.products[idx] = normalized;
    } else {
      this.state.products.unshift(normalized);
    }
    this.persist();
    return normalized;
  }

  deleteProduct(id: string): boolean {
    const before = this.state.products.length;
    this.state.products = this.state.products.filter((p) => p.id !== id);
    if (this.state.products.length !== before) {
      const targetHref = `/product/${id}`;
      this.state.sidebarFilters = this.state.sidebarFilters.map((cat) => ({
        ...cat,
        subItems: cat.subItems.filter((sub) => sub.href !== targetHref),
      }));
      this.state.partsSections = this.state.partsSections.map((sec) => ({
        ...sec,
        items: sec.items.filter((item) => item.productId !== id),
      }));
      this.state.newProducts = this.state.newProducts
        .filter((np) => np.productId !== id)
        .map((np, idx) => ({ ...np, order: idx }));
      this.persist();
      return true;
    }
    return false;
  }

  publishProductWithPlacement(payload: PublishProductPayload): {
    product: CmsProduct;
    partsSections: PartsSection[];
    sidebarFilters: SidebarFilterCategory[];
    newProducts: NewProductItem[];
  } {
    const raw = payload.product;
    const productId = String(raw.id || "").trim();
    const displayName = String(raw.name || "").trim() || String(raw.nameKo || "").trim() || productId;
    const displayNameKo = String(raw.nameKo || "").trim() || displayName;

    const targetSidebarCat = payload.sidebarCategoryId
      ? this.state.sidebarFilters.find((f) => f.id === payload.sidebarCategoryId)
      : undefined;

    const categoryKo =
      String(raw.categoryKo || "").trim() || targetSidebarCat?.title || "슬라이딩";
    const category = String(raw.category || "").trim() || categoryKo;

    const pageRaw = String(raw.pageNumber || "").trim();
    const pageLabel = pageRaw
      ? pageRaw.toLowerCase().endsWith("p")
        ? pageRaw
        : `${pageRaw} p`
      : "";

    const normalizedProduct: CmsProduct = {
      ...raw,
      id: productId,
      name: displayName,
      nameKo: displayNameKo,
      category,
      categoryKo,
      sidebarCategoryId: payload.publishToPartsIndex
        ? targetSidebarCat?.id || payload.sidebarCategoryId || null
        : null,
      detailImages: Array.isArray(raw.detailImages) ? raw.detailImages : [],
      searchText:
        raw.searchText ||
        `${displayName} ${displayNameKo} ${category} ${categoryKo} ${targetSidebarCat?.title || ""} ${raw.specifications || ""}`.trim(),
    };

    // 1. Upsert master product
    const existingProdIdx = this.state.products.findIndex((p) => p.id === productId);
    if (existingProdIdx >= 0) {
      this.state.products[existingProdIdx] = normalizedProduct;
    } else {
      this.state.products.unshift(normalizedProduct);
    }

    // 2. Sync Sidebar Filters (left green category menu on /parts-index)
    const targetHref = `/product/${productId}`;
    this.state.sidebarFilters = this.state.sidebarFilters.map((cat) => {
      const isTarget = Boolean(
        payload.publishToPartsIndex && targetSidebarCat && cat.id === targetSidebarCat.id,
      );
      if (isTarget) {
        const existingIdx = cat.subItems.findIndex(
          (sub) => sub.href === targetHref || sub.id === `sfi-${productId}`,
        );
        if (existingIdx >= 0) {
          const nextSubItems = [...cat.subItems];
          nextSubItems[existingIdx] = {
            ...nextSubItems[existingIdx],
            label: displayName,
            href: targetHref,
          };
          return { ...cat, subItems: nextSubItems };
        }
        return {
          ...cat,
          subItems: [
            ...cat.subItems,
            {
              id: `sfi-${productId}`,
              label: displayName,
              href: targetHref,
            },
          ],
        };
      }

      // Remove from non-target categories if previously placed there
      const filteredSubs = cat.subItems.filter(
        (sub) => sub.href !== targetHref && sub.id !== `sfi-${productId}`,
      );
      return filteredSubs.length === cat.subItems.length
        ? cat
        : { ...cat, subItems: filteredSubs };
    });

    // 3. Sync Parts Index Sections (right product grid on /parts-index)
    if (payload.publishToPartsIndex && targetSidebarCat) {
      const targetSectionId = getSectionIdForSidebarCategory(targetSidebarCat.id);
      let nextSections = this.state.partsSections.map((sec) => ({
        ...sec,
        items: [...sec.items],
      }));

      let targetSection = nextSections.find((sec) => sec.id === targetSectionId);
      if (!targetSection) {
        targetSection = {
          id: targetSectionId,
          title: targetSidebarCat.title,
          showHeader: true,
          headerColor: "dark",
          columns: 5,
          visible: true,
          order: nextSections.length,
          items: [],
        };
        const slIndex = nextSections.findIndex((sec) => sec.id === "sec-sl-rails");
        if (slIndex >= 0) {
          nextSections.splice(slIndex, 0, targetSection);
        } else {
          nextSections.push(targetSection);
        }
      }

      // Remove card from other sections if product moved categories
      for (const sec of nextSections) {
        if (sec.id !== targetSectionId) {
          sec.items = sec.items.filter((item) => item.productId !== productId);
        }
      }

      const existingCardIdx = targetSection.items.findIndex(
        (item) => item.productId === productId,
      );
      if (existingCardIdx >= 0) {
        const prevCard = targetSection.items[existingCardIdx];
        targetSection.items[existingCardIdx] = {
          ...prevCard,
          name: displayName,
          subtitle:
            payload.partsCardSubtitle !== undefined
              ? payload.partsCardSubtitle.trim() || undefined
              : prevCard.subtitle,
          page: pageLabel || prevCard.page,
          image: normalizedProduct.imageUrl || prevCard.image,
          wide:
            payload.partsCardWide !== undefined
              ? Boolean(payload.partsCardWide)
              : prevCard.wide,
          sidebarCategoryId: targetSidebarCat.id,
          visible: true,
        };
      } else {
        const maxRowGroup = targetSection.items.reduce(
          (max, item) =>
            typeof item.rowGroup === "number" && item.rowGroup > max
              ? item.rowGroup
              : max,
          0,
        );
        const newCard: PartCardItem = {
          id: `pi-${productId}`,
          productId,
          name: displayName,
          subtitle: payload.partsCardSubtitle?.trim() || undefined,
          page: pageLabel || undefined,
          image: normalizedProduct.imageUrl || "",
          wide: Boolean(payload.partsCardWide),
          rowGroup: targetSection.items.length > 0 ? maxRowGroup : 0,
          sidebarCategoryId: targetSidebarCat.id,
          visible: true,
        };
        targetSection.items.push(newCard);
      }

      this.state.partsSections = nextSections.map((sec, idx) => ({
        ...sec,
        order: idx,
      }));
    } else {
      this.state.partsSections = this.state.partsSections.map((sec) => ({
        ...sec,
        items: sec.items.filter((item) => item.productId !== productId),
      }));
    }

    // 4. Sync New Products (/new-products & top dropdown)
    const existingNewIdx = this.state.newProducts.findIndex(
      (np) => np.productId === productId,
    );
    if (payload.publishAsNewProduct) {
      const desc =
        String(payload.newProductDesc || "").trim() ||
        String(normalizedProduct.descriptionKo || "").trim() ||
        `${displayNameKo}`;
      if (existingNewIdx >= 0) {
        const prev = this.state.newProducts[existingNewIdx];
        const nextWide =
          payload.newProductWide !== undefined
            ? Boolean(payload.newProductWide)
            : prev.wide;
        this.state.newProducts[existingNewIdx] = {
          ...prev,
          name: displayName,
          desc,
          image: normalizedProduct.imageUrl || prev.image,
          wide: nextWide,
          showBadge:
            payload.newProductShowBadge !== undefined
              ? Boolean(payload.newProductShowBadge)
              : prev.showBadge,
          showInNav:
            payload.newProductShowInNav !== undefined
              ? Boolean(payload.newProductShowInNav)
              : prev.showInNav,
          visible: true,
        };
      } else {
        const wide = Boolean(payload.newProductWide);
        this.state.newProducts.push({
          id: `np-${productId}-${Date.now().toString(36)}`,
          productId,
          name: displayName,
          desc,
          image: normalizedProduct.imageUrl || "",
          wide,
          baseScale: wide ? 1.05 : 1.1,
          hoverScale: wide ? 1.2 : 1.3,
          showBadge: payload.newProductShowBadge ?? true,
          visible: true,
          showInNav: payload.newProductShowInNav ?? true,
          order: this.state.newProducts.length,
        });
      }
    } else if (existingNewIdx >= 0) {
      this.state.newProducts = this.state.newProducts
        .filter((np) => np.productId !== productId)
        .map((np, idx) => ({ ...np, order: idx }));
    }

    this.persist();
    return {
      product: normalizedProduct,
      partsSections: this.state.partsSections,
      sidebarFilters: this.state.sidebarFilters,
      newProducts: this.getNewProducts(),
    };
  }

  // --- New Products ---
  getNewProducts(): NewProductItem[] {
    return [...this.state.newProducts].sort((a, b) => a.order - b.order);
  }

  saveNewProducts(items: NewProductItem[]): NewProductItem[] {
    this.state.newProducts = items.map((item, idx) => ({
      ...item,
      order: idx,
    }));
    this.persist();
    return this.getNewProducts();
  }

  upsertNewProduct(item: NewProductItem): NewProductItem {
    const idx = this.state.newProducts.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      this.state.newProducts[idx] = item;
    } else {
      item.order = this.state.newProducts.length;
      this.state.newProducts.push(item);
    }
    this.persist();
    return item;
  }

  deleteNewProduct(id: string): boolean {
    const before = this.state.newProducts.length;
    this.state.newProducts = this.state.newProducts
      .filter((x) => x.id !== id)
      .map((x, idx) => ({ ...x, order: idx }));
    if (this.state.newProducts.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  // --- Parts Index & Sidebar Filters ---
  savePartsSections(sections: PartsSection[]): PartsSection[] {
    this.state.partsSections = sections.map((sec, idx) => ({
      ...sec,
      order: idx,
    }));
    this.persist();
    return this.state.partsSections;
  }

  saveSidebarFilters(filters: SidebarFilterCategory[]): SidebarFilterCategory[] {
    this.state.sidebarFilters = filters;
    this.persist();
    return this.state.sidebarFilters;
  }

  // --- Submissions ---
  addCatalogRequest(data: {
    name: string;
    email: string;
    phone?: string;
    company?: string;
    message?: string;
    catalogType: string;
  }): CatalogRequestRecord {
    const record: CatalogRequestRecord = {
      id: crypto.randomUUID(),
      name: data.name,
      email: data.email,
      phone: data.phone || "",
      company: data.company || "",
      message: data.message || "",
      catalogType: data.catalogType,
      status: "new",
      adminMemo: "",
      createdAt: new Date().toISOString(),
    };
    this.state.catalogRequests.unshift(record);
    this.persist();
    return record;
  }

  addInquiry(data: {
    name: string;
    company?: string;
    phone?: string;
    email: string;
    subject: string;
    message: string;
  }): InquiryRecord {
    const record: InquiryRecord = {
      id: crypto.randomUUID(),
      name: data.name,
      company: data.company || "",
      phone: data.phone || "",
      email: data.email,
      subject: data.subject,
      message: data.message,
      status: "new",
      adminMemo: "",
      createdAt: new Date().toISOString(),
    };
    this.state.inquiries.unshift(record);
    this.persist();
    return record;
  }

  addOrder(data: Omit<OrderRecord, "id" | "orderNumber" | "status" | "adminMemo" | "createdAt">): OrderRecord {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const seq = String(this.state.orders.length + 1).padStart(3, "0");
    const rawRecord: OrderRecord = {
      ...data,
      id: crypto.randomUUID(),
      orderNumber: `ORD-${datePart}-${seq}`,
      status: "new",
      adminMemo: "",
      createdAt: new Date().toISOString(),
    };
    const record = normalizeOrderRecord(rawRecord);
    this.state.orders.unshift(record);
    this.persist();
    return record;
  }

  getSubmissions() {
    return {
      orders: this.state.orders,
      inquiries: this.state.inquiries,
      catalogRequests: this.state.catalogRequests,
    };
  }

  getOrderById(id: string): OrderRecord | undefined {
    const target = this.state.orders.find((o) => o.id === id);
    return target ? structuredClone(target) : undefined;
  }

  updateOrderShipping(
    id: string,
    patch: {
      shippingStatus?: ShippingStatus;
      shippingCarrier?: string;
      trackingNumber?: string;
      shippedAt?: string;
      adminMemo?: string;
      status?: SubmissionStatus;
    },
  ): OrderRecord | undefined {
    const target = this.state.orders.find((o) => o.id === id);
    if (!target) return undefined;
    if (patch.shippingStatus) {
      target.shippingStatus = patch.shippingStatus;
      if (patch.shippingStatus === "shipped" || patch.shippingStatus === "delivered") {
        target.status = "completed";
        if (!target.shippedAt) target.shippedAt = new Date().toISOString();
      } else if (patch.shippingStatus === "packed") {
        target.status = "in_progress";
      }
    }
    if (patch.shippingCarrier !== undefined) target.shippingCarrier = patch.shippingCarrier;
    if (patch.trackingNumber !== undefined) target.trackingNumber = patch.trackingNumber;
    if (patch.shippedAt !== undefined) target.shippedAt = patch.shippedAt;
    if (patch.adminMemo !== undefined) target.adminMemo = patch.adminMemo;
    if (patch.status) target.status = patch.status;
    target.updatedAt = new Date().toISOString();
    this.persist();
    return structuredClone(target);
  }

  updateSubmission(
    type: "orders" | "inquiries" | "catalogRequests",
    id: string,
    patch: { status?: SubmissionStatus; adminMemo?: string },
  ): boolean {
    const list = this.state[type] as Array<{
      id: string;
      status: SubmissionStatus;
      adminMemo: string;
    }>;
    const target = list.find((item) => item.id === id);
    if (!target) return false;
    if (patch.status) target.status = patch.status;
    if (patch.adminMemo !== undefined) target.adminMemo = patch.adminMemo;
    this.persist();
    return true;
  }

  deleteSubmission(
    type: "orders" | "inquiries" | "catalogRequests",
    id: string,
  ): boolean {
    const before = this.state[type].length;
    (this.state[type] as Array<{ id: string }>) = (
      this.state[type] as Array<{ id: string }>
    ).filter((item) => item.id !== id);
    if (this.state[type].length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  // --- Media ---
  addMedia(item: Omit<MediaItem, "id" | "createdAt">): MediaItem {
    const media: MediaItem = {
      ...item,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.state.media.unshift(media);
    this.persist();
    return media;
  }

  getMediaList(): MediaItem[] {
    const builtinItems: MediaItem[] = [];
    const walk = (dir: string, prefix = "") => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(path.join(dir, entry.name), rel);
        } else if (/\.(png|jpe?g|gif|webp|svg|pdf)$/i.test(entry.name)) {
          const ext = path.extname(entry.name).toLowerCase();
          builtinItems.push({
            id: `asset-${rel}`,
            fileName: entry.name,
            originalName: entry.name,
            url: `/attached_assets/${rel}`,
            folder: prefix || "기본 내장 자산",
            mimeType: ext === ".pdf" ? "application/pdf" : `image/${ext.slice(1)}`,
            size: 0,
            createdAt: "",
          });
        }
      }
    };
    walk(ATTACHED_ASSETS_DIR);
    return [...this.state.media, ...builtinItems];
  }

  deleteMedia(id: string): boolean {
    const idx = this.state.media.findIndex((m) => m.id === id);
    if (idx < 0) return false;
    const [removed] = this.state.media.splice(idx, 1);
    const diskPath = path.join(UPLOADS_DIR, removed.folder, removed.fileName);
    if (fs.existsSync(diskPath)) {
      try {
        fs.unlinkSync(diskPath);
      } catch {
        // ignore unlink errors
      }
    }
    this.persist();
    return true;
  }

  // --- Backup & Restore ---
  exportBackup(): Omit<CmsStoreData, "adminPasswordHash"> {
    const { adminPasswordHash: _ignored, ...safe } = this.state;
    return safe;
  }

  restoreBackup(payload: Partial<CmsStoreData>): void {
    const currentHash = this.state.adminPasswordHash;
    const defaults = createDefaultStore();
    this.state = {
      ...defaults,
      ...payload,
      adminPasswordHash: currentHash,
    };
    this.persist();
  }
}

export const cmsStore = new CmsStore();
