import type {
  CmsProduct,
  PartCardItem,
  PartsSection,
  SidebarFilterCategory,
} from "./cms-types";

const KNOWN_SIDEBAR_TO_SECTION: Record<string, string> = {
  "sf-sliding": "sec-main",
  "sf-shower": "sec-shower",
  "sf-cubicle": "sec-cubicle",
  "sf-glass": "sec-glass",
  "sf-continuous": "sec-continuous",
  "sf-hinge": "sec-hinge",
  "sf- rail": "sec-sl-rails",
  "sf-rail": "sec-sl-rails",
  "sf-guide": "sec-l-guides",
};

const KNOWN_SECTION_TO_SIDEBAR: Record<string, string> = {
  "sec-main": "sf-sliding",
  "sec-shower": "sf-shower",
  "sec-cubicle": "sf-cubicle",
  "sec-glass": "sf-glass",
  "sec-continuous": "sf-continuous",
  "sec-hinge": "sf-hinge",
  "sec-sl-rails": "sf- rail",
  "sec-l-guides": "sf-guide",
};

export function normalizeSidebarCategoryKey(id: string): string {
  return id.trim().replace(/\s+/g, "");
}

export function getSectionIdForSidebarCategory(sidebarCategoryId: string): string {
  if (!sidebarCategoryId) return "sec-main";
  if (KNOWN_SIDEBAR_TO_SECTION[sidebarCategoryId]) {
    return KNOWN_SIDEBAR_TO_SECTION[sidebarCategoryId];
  }
  const normalized = normalizeSidebarCategoryKey(sidebarCategoryId);
  if (KNOWN_SIDEBAR_TO_SECTION[normalized]) {
    return KNOWN_SIDEBAR_TO_SECTION[normalized];
  }
  const slug = normalized.replace(/^sf-/, "") || "custom";
  return `sec-${slug}`;
}

export function getSidebarCategoryIdForSection(
  sectionId: string,
  sidebarFilters: SidebarFilterCategory[],
): string | undefined {
  const mapped = KNOWN_SECTION_TO_SIDEBAR[sectionId];
  if (mapped) {
    const exact = sidebarFilters.find(
      (f) =>
        f.id === mapped ||
        normalizeSidebarCategoryKey(f.id) === normalizeSidebarCategoryKey(mapped),
    );
    if (exact) return exact.id;
  }
  const slug = sectionId.replace(/^sec-/, "");
  const matched = sidebarFilters.find(
    (f) =>
      normalizeSidebarCategoryKey(f.id).replace(/^sf-/, "") === slug ||
      getSectionIdForSidebarCategory(f.id) === sectionId,
  );
  return matched?.id;
}

export function extractProductIdFromHref(href: string | undefined): string | null {
  if (!href) return null;
  const match = href.match(/^\/product\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function inferSidebarCategoryIdForProduct(
  productId: string,
  sidebarFilters: SidebarFilterCategory[],
  partsSections: PartsSection[],
  product?: Partial<CmsProduct> | null,
): string | null {
  if (product?.sidebarCategoryId) {
    const found = sidebarFilters.find((f) => f.id === product.sidebarCategoryId);
    if (found) return found.id;
  }

  // 1. Check cards in partsSections for explicit sidebarCategoryId
  for (const sec of partsSections) {
    const card = sec.items.find((i) => i.productId === productId);
    if (card?.sidebarCategoryId) {
      const found = sidebarFilters.find((f) => f.id === card.sidebarCategoryId);
      if (found) return found.id;
    }
  }

  // 2. Check sidebarFilters subItems pointing to /product/<id>
  for (const cat of sidebarFilters) {
    const hit = cat.subItems.some((sub) => {
      const pid = extractProductIdFromHref(sub.href);
      return pid === productId || (pid && `${productId}-wide` === pid) || (pid && pid.replace(/-wide$/, "") === productId);
    });
    if (hit) return cat.id;
  }

  // 3. Fallback: section reverse mapping
  for (const sec of partsSections) {
    const card = sec.items.find((i) => i.productId === productId);
    if (card) {
      const inferred = getSidebarCategoryIdForSection(sec.id, sidebarFilters);
      if (inferred) return inferred;
    }
  }

  return null;
}

export function doesPartCardMatchSidebarCategory(
  card: PartCardItem,
  section: PartsSection,
  category: SidebarFilterCategory,
): boolean {
  if (card.sidebarCategoryId) {
    return (
      card.sidebarCategoryId === category.id ||
      normalizeSidebarCategoryKey(card.sidebarCategoryId) ===
        normalizeSidebarCategoryKey(category.id)
    );
  }

  const targetSectionId = getSectionIdForSidebarCategory(category.id);

  // Check if category subItems explicitly reference this card's product
  const linkedPids = new Set(
    category.subItems
      .map((sub) => extractProductIdFromHref(sub.href))
      .filter((v): v is string => Boolean(v)),
  );
  if (
    linkedPids.has(card.productId) ||
    linkedPids.has(card.id) ||
    linkedPids.has(card.productId.replace(/-wide$/, "")) ||
    linkedPids.has(`${card.productId}-wide`)
  ) {
    return true;
  }

  // Non-main dedicated sections match directly by section ID
  if (section.id === targetSectionId && section.id !== "sec-main") {
    return true;
  }

  // For sec-main, if category is sf-sliding, include cards in sec-main that don't belong to another sidebar category
  if (section.id === "sec-main" && targetSectionId === "sec-main") {
    const pid = card.productId.toLowerCase();
    // Exclude glass partition cards (gsd/gdp) from sliding filter unless explicitly linked
    if (pid.startsWith("gsd-") || pid.startsWith("gdp-")) {
      return false;
    }
    return true;
  }

  return false;
}
