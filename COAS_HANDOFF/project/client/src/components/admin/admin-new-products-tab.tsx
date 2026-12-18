import { useState, useEffect, useRef, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { adminFetch, resolveAssetUrl, uploadAdminFile } from "@/lib/cms";
import { ImagePicker } from "./image-picker";
import type {
  CmsProduct,
  MediaItem,
  NewProductItem,
  PartsSection,
  SidebarFilterCategory,
} from "@shared/cms-types";
import { inferSidebarCategoryIdForProduct } from "@shared/parts-category-map";
import {
  Plus,
  Pencil,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Maximize2,
  Loader2,
  ExternalLink,
  PackagePlus,
  Layers,
  Check,
  Upload,
  X,
  ImagePlus,
} from "lucide-react";

interface BatchQueueItem {
  uid: string;
  item: NewProductItem;
  linkPartsIndex: boolean;
  sidebarCategoryId: string;
  saved: boolean;
}

const BATCH_DRAFT_STORAGE_KEY = "coas_admin_np_batch_draft_v1";

function loadBatchDraftFromStorage(): BatchQueueItem[] {
  try {
    const raw = localStorage.getItem(BATCH_DRAFT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (q: any) =>
        q &&
        !q.saved &&
        q.item &&
        (Boolean(q.item.image) || Boolean(q.item.name) || Boolean(q.item.desc)),
    );
  } catch {
    return [];
  }
}

function saveBatchDraftToStorage(queue: BatchQueueItem[]) {
  try {
    const pending = queue.filter(
      (q) =>
        !q.saved &&
        (Boolean(q.item.image) || Boolean(q.item.name) || Boolean(q.item.desc)),
    );
    if (pending.length === 0) {
      localStorage.removeItem(BATCH_DRAFT_STORAGE_KEY);
    } else {
      localStorage.setItem(BATCH_DRAFT_STORAGE_KEY, JSON.stringify(pending));
    }
  } catch {
    // ignore storage quota errors
  }
}

interface AdminNewProductsTabProps {
  newProducts: NewProductItem[];
  products: CmsProduct[];
  sidebarFilters?: SidebarFilterCategory[];
  partsSections?: PartsSection[];
  mediaList: MediaItem[];
  onSaved: () => void;
  onMediaUploaded: (item: MediaItem) => void;
  onOpenProductUpload?: () => void;
}

const emptyItem = (order: number): NewProductItem => ({
  id: `np-${Date.now()}`,
  productId: "",
  name: "",
  desc: "",
  image: "",
  wide: false,
  baseScale: 1.1,
  hoverScale: 1.3,
  showBadge: true,
  visible: true,
  showInNav: true,
  order,
});

export function AdminNewProductsTab({
  newProducts,
  products,
  sidebarFilters = [],
  partsSections = [],
  mediaList,
  onSaved,
  onMediaUploaded,
  onOpenProductUpload,
}: AdminNewProductsTabProps) {
  const { toast } = useToast();
  const [items, setItems] = useState<NewProductItem[]>(newProducts);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<NewProductItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [linkPartsIndex, setLinkPartsIndex] = useState(false);
  const [selectedSidebarCatId, setSelectedSidebarCatId] = useState<string>("");
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [activeBatchUid, setActiveBatchUid] = useState<string | null>(null);
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const [pendingDraftCount, setPendingDraftCount] = useState<number>(() =>
    loadBatchDraftFromStorage().length,
  );
  const batchFileInputRef = useRef<HTMLInputElement | null>(null);

  // Persist unsaved batch queue to localStorage whenever it changes
  useEffect(() => {
    if (!isNew) return;
    if (batchQueue.length > 0) {
      saveBatchDraftToStorage(batchQueue);
      setPendingDraftCount(loadBatchDraftFromStorage().length);
    }
  }, [batchQueue, isNew]);

  useEffect(() => {
    setItems([...newProducts].sort((a, b) => a.order - b.order));
  }, [newProducts]);

  const persistList = async (
    nextList: NewProductItem[],
    successMsg = "신제품 목록이 저장되었습니다.",
  ) => {
    const normalized = nextList.map((item, idx) => ({ ...item, order: idx }));
    setItems(normalized);
    setSaving(true);
    try {
      await adminFetch("/api/admin/new-products", {
        method: "PUT",
        body: JSON.stringify({ items: normalized }),
      });
      toast({ title: successMsg });
      onSaved();
    } catch (err: any) {
      toast({
        title: "저장 실패",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setIsNew(true);
    const savedDraft = loadBatchDraftFromStorage();
    if (savedDraft.length > 0) {
      setBatchQueue(savedDraft);
      const first = savedDraft[0];
      setActiveBatchUid(first.uid);
      setEditing({ ...first.item });
      setLinkPartsIndex(first.linkPartsIndex);
      setSelectedSidebarCatId(first.sidebarCategoryId);
      return;
    }

    const first = emptyItem(items.length);
    const defaultCatId = sidebarFilters[0]?.id || "";
    const uid = `bq-${Date.now()}`;
    setBatchQueue([
      {
        uid,
        item: first,
        linkPartsIndex: false,
        sidebarCategoryId: defaultCatId,
        saved: false,
      },
    ]);
    setActiveBatchUid(uid);
    setEditing(first);
    setLinkPartsIndex(false);
    setSelectedSidebarCatId(defaultCatId);
  };

  const clearBatchDraft = () => {
    try {
      localStorage.removeItem(BATCH_DRAFT_STORAGE_KEY);
    } catch {}
    setPendingDraftCount(0);
    if (isNew && editing) {
      const first = emptyItem(items.length);
      const defaultCatId = sidebarFilters[0]?.id || "";
      const uid = `bq-${Date.now()}`;
      setBatchQueue([
        {
          uid,
          item: first,
          linkPartsIndex: false,
          sidebarCategoryId: defaultCatId,
          saved: false,
        },
      ]);
      setActiveBatchUid(uid);
      setEditing(first);
      setLinkPartsIndex(false);
      setSelectedSidebarCatId(defaultCatId);
    }
    toast({ title: "임시저장된 대기열을 비웠습니다." });
  };

  const openEdit = (item: NewProductItem) => {
    setIsNew(false);
    setBatchQueue([]);
    setActiveBatchUid(null);
    setEditing({ ...item });
    const matchedProd = products.find((p) => p.id === item.productId);
    const inferred = inferSidebarCategoryIdForProduct(
      item.productId,
      sidebarFilters,
      partsSections,
      matchedProd,
    );
    setLinkPartsIndex(Boolean(inferred));
    setSelectedSidebarCatId(inferred || sidebarFilters[0]?.id || "");
  };

  const syncCurrentToQueue = (
    nextItem: NewProductItem | null = editing,
    nextLink = linkPartsIndex,
    nextCatId = selectedSidebarCatId,
  ) => {
    if (!isNew || !activeBatchUid || !nextItem) return;
    setBatchQueue((prev) =>
      prev.map((q) =>
        q.uid === activeBatchUid
          ? {
              ...q,
              item: nextItem,
              linkPartsIndex: nextLink,
              sidebarCategoryId: nextCatId,
            }
          : q,
      ),
    );
  };

  const selectBatchItem = (targetUid: string) => {
    syncCurrentToQueue();
    const target = batchQueue.find((q) => q.uid === targetUid);
    if (!target) return;
    setActiveBatchUid(target.uid);
    setEditing({ ...target.item });
    setLinkPartsIndex(target.linkPartsIndex);
    setSelectedSidebarCatId(target.sidebarCategoryId);
  };

  const handleBatchFilesUpload = async (files: FileList | File[]) => {
    const fileArr = Array.from(files || []).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (fileArr.length === 0) return;

    setUploadingBatch(true);
    try {
      const uploadedEntries: BatchQueueItem[] = [];
      const defaultCatId = sidebarFilters[0]?.id || "";
      for (let idx = 0; idx < fileArr.length; idx++) {
        const file = fileArr[idx];
        const res = await uploadAdminFile(file, "products");
        onMediaUploaded(res.media);
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        const slug =
          baseName
            .toLowerCase()
            .replace(/[^a-z0-9가-힣-]+/g, "-")
            .replace(/^-|-$/g, "") || `prod-${Date.now()}-${idx}`;
        const newIt = {
          ...emptyItem(items.length + batchQueue.length + idx),
          id: `np-${Date.now()}-${idx}`,
          name: baseName,
          productId: slug,
          image: res.url,
        };
        uploadedEntries.push({
          uid: `bq-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          item: newIt,
          linkPartsIndex: false,
          sidebarCategoryId: defaultCatId,
          saved: false,
        });
      }

      // If the only existing queue item is an untouched blank item, replace it
      const isSingleBlank =
        batchQueue.length === 1 &&
        !batchQueue[0].item.image &&
        !batchQueue[0].item.name &&
        !batchQueue[0].saved;

      const nextQueue = isSingleBlank
        ? uploadedEntries
        : [...batchQueue, ...uploadedEntries];

      setBatchQueue(nextQueue);
      const firstSelect = isSingleBlank ? uploadedEntries[0] : uploadedEntries[0];
      if (firstSelect) {
        setActiveBatchUid(firstSelect.uid);
        setEditing({ ...firstSelect.item });
        setLinkPartsIndex(firstSelect.linkPartsIndex);
        setSelectedSidebarCatId(firstSelect.sidebarCategoryId);
      }

      toast({
        title: `이미지 ${uploadedEntries.length}장이 대기열에 추가되었습니다.`,
        description: "좌측 목록에서 1개씩 선택해 상세 설정을 진행하세요.",
      });
    } catch (err: any) {
      toast({
        title: "일괄 이미지 업로드 실패",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setUploadingBatch(false);
    }
  };

  const handleRemoveBatchItem = (uid: string) => {
    const remaining = batchQueue.filter((q) => q.uid !== uid);
    if (remaining.length === 0) {
      const first = emptyItem(items.length);
      const newUid = `bq-${Date.now()}`;
      const defaultCatId = sidebarFilters[0]?.id || "";
      setBatchQueue([
        {
          uid: newUid,
          item: first,
          linkPartsIndex: false,
          sidebarCategoryId: defaultCatId,
          saved: false,
        },
      ]);
      setActiveBatchUid(newUid);
      setEditing(first);
      setLinkPartsIndex(false);
      setSelectedSidebarCatId(defaultCatId);
      return;
    }
    setBatchQueue(remaining);
    if (activeBatchUid === uid) {
      const next = remaining[0];
      setActiveBatchUid(next.uid);
      setEditing({ ...next.item });
      setLinkPartsIndex(next.linkPartsIndex);
      setSelectedSidebarCatId(next.sidebarCategoryId);
    }
  };

  const handleSaveModal = async (advanceToNext = false) => {
    if (!editing) return;
    if (!editing.name.trim()) {
      toast({ title: "표시 제품명을 입력해주세요.", variant: "destructive" });
      return;
    }
    if (!editing.image.trim()) {
      toast({ title: "신제품 이미지를 업로드하거나 선택해주세요.", variant: "destructive" });
      return;
    }

    const cleanSlug =
      editing.productId.trim() ||
      editing.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9가-힣-]+/g, "-")
        .replace(/^-|-$/g, "") ||
      `prod-${Date.now()}`;

    const finalItem: NewProductItem = {
      ...editing,
      productId: cleanSlug,
      name: editing.name.trim(),
      desc: editing.desc.trim(),
    };

    // If product doesn't exist in master DB yet, auto-register a base product so /product/:id never 404s!
    const existsInDb = products.some((p) => p.id === cleanSlug);
    if (!existsInDb) {
      try {
        await adminFetch("/api/admin/products", {
          method: "POST",
          body: JSON.stringify({
            id: cleanSlug,
            name: finalItem.name,
            nameKo: finalItem.name,
            category: "New Hardware",
            categoryKo: "신제품 하드웨어",
            descriptionKo: finalItem.desc || `${finalItem.name} 신제품`,
            imageUrl: finalItem.image,
            detailImages: [],
          }),
        });
      } catch {
        // non-blocking
      }
    }

    const existingInItems = items.some((i) => i.id === finalItem.id);
    const nextList = existingInItems
      ? items.map((i) => (i.id === finalItem.id ? finalItem : i))
      : [...items, finalItem];

    await persistList(
      nextList,
      existingInItems ? "신제품 정보가 수정되었습니다." : "신제품이 등록되었습니다.",
    );

    // Sync parts-index category placement if sidebarFilters are available
    if (sidebarFilters.length > 0 && (!linkPartsIndex || selectedSidebarCatId)) {
      const existingProd = products.find((p) => p.id === cleanSlug);
      const selectedCat = sidebarFilters.find((f) => f.id === selectedSidebarCatId);
      try {
        await adminFetch("/api/admin/products/publish", {
          method: "POST",
          body: JSON.stringify({
            product: existingProd
              ? {
                  ...existingProd,
                  name: finalItem.name,
                  imageUrl: existingProd.imageUrl || finalItem.image,
                }
              : {
                  id: cleanSlug,
                  name: finalItem.name,
                  nameKo: finalItem.name,
                  category: selectedCat?.title || "New Hardware",
                  categoryKo: selectedCat?.title || "신제품 하드웨어",
                  description: null,
                  descriptionKo: finalItem.desc || `${finalItem.name} 신제품`,
                  specifications: null,
                  weightCapacity: null,
                  pageNumber: null,
                  imageUrl: finalItem.image,
                  detailImages: [],
                  searchText: null,
                },
            publishToPartsIndex: linkPartsIndex,
            sidebarCategoryId: linkPartsIndex ? selectedSidebarCatId : null,
            publishAsNewProduct: true,
            newProductDesc: finalItem.desc,
            newProductWide: finalItem.wide,
            newProductShowBadge: finalItem.showBadge,
            newProductShowInNav: finalItem.showInNav,
          }),
        });
        onSaved();
      } catch {
        // non-blocking
      }
    }

    if (isNew && batchQueue.length > 0) {
      const updatedQueue = batchQueue.map((q) =>
        q.uid === activeBatchUid
          ? {
              ...q,
              item: finalItem,
              linkPartsIndex,
              sidebarCategoryId: selectedSidebarCatId,
              saved: true,
            }
          : q,
      );
      setBatchQueue(updatedQueue);
      saveBatchDraftToStorage(updatedQueue);
      setPendingDraftCount(loadBatchDraftFromStorage().length);

      if (advanceToNext && batchQueue.length > 1) {
        const currentIndex = updatedQueue.findIndex((q) => q.uid === activeBatchUid);
        const nextUnsaved =
          updatedQueue.slice(currentIndex + 1).find((q) => !q.saved) ||
          updatedQueue.find((q) => !q.saved);
        if (nextUnsaved) {
          setActiveBatchUid(nextUnsaved.uid);
          setEditing({ ...nextUnsaved.item });
          setLinkPartsIndex(nextUnsaved.linkPartsIndex);
          setSelectedSidebarCatId(nextUnsaved.sidebarCategoryId);
          return;
        }
      }
    }

    setEditing(null);
  };

  const handleDelete = async (item: NewProductItem) => {
    if (!window.confirm(`'${item.name}' 신제품 카드를 삭제하시겠습니까?`)) return;
    const nextList = items.filter((i) => i.id !== item.id);
    await persistList(nextList, "신제품 카드가 삭제되었습니다.");
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[idx], next[target]] = [next[target], next[idx]];
    await persistList(next, "진열 순서가 변경되었습니다.");
  };

  const handleToggleVisible = async (item: NewProductItem) => {
    const next = items.map((i) =>
      i.id === item.id ? { ...i, visible: !i.visible } : i,
    );
    await persistList(
      next,
      !item.visible ? "신제품이 노출 상태로 변경되었습니다." : "신제품이 숨김 처리되었습니다.",
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            신제품 관리 ({items.length}개 등록됨)
          </h2>
          <p className="text-xs text-gray-500">
            움직이는 GIF·고화질 이미지 업로드, 2칸 와이드 크기 전환, 배율 조정 및 상단 메뉴 드롭다운 연동을 관리합니다.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <a
            href="/new-products"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-[#FF7B00] px-3 py-2 border border-gray-200 rounded-lg bg-gray-50"
          >
            신제품 페이지 보기
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {onOpenProductUpload && (
            <Button
              type="button"
              onClick={onOpenProductUpload}
              disabled={saving}
              className="bg-[#FF7B00] hover:bg-[#e66f00] text-white font-bold"
              data-testid="button-new-products-unified-upload"
            >
              <PackagePlus className="w-4 h-4 mr-1.5" />
              제품 업로드 (부품인덱스+신제품)
            </Button>
          )}
          <Button
            onClick={openCreate}
            disabled={saving}
            variant={onOpenProductUpload ? "outline" : "default"}
            className={
              onOpenProductUpload
                ? "font-semibold"
                : "bg-[#FF7B00] hover:bg-[#e66f00] text-white font-bold"
            }
          >
            <Plus className="w-4 h-4 mr-1.5" />
            {pendingDraftCount > 0
              ? `신제품 이어서 등록 (${pendingDraftCount}개 대기중)`
              : "신제품 카드만 추가"}
          </Button>
          {pendingDraftCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={clearBatchDraft}
              className="text-xs text-gray-500 hover:text-red-600"
              title="임시저장된 대기 이미지 비우기"
            >
              대기열 비우기
            </Button>
          )}
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {items.map((item, idx) => (
          <div
            key={item.id}
            className={`bg-white rounded-xl border overflow-hidden shadow-sm transition-all flex flex-col ${
              item.wide ? "sm:col-span-2" : ""
            } ${
              item.visible
                ? "border-gray-200"
                : "border-dashed border-gray-300 opacity-60"
            }`}
          >
            <div
              className={`${
                item.wide ? "aspect-[16/9]" : "aspect-[4/3]"
              } bg-[#EAEAEA] relative overflow-hidden flex items-center justify-center`}
            >
              {item.image ? (
                <img
                  src={resolveAssetUrl(item.image)}
                  alt={item.name}
                  style={{ transform: `scale(${item.baseScale || 1})` }}
                  className="w-full h-full object-contain transition-transform"
                />
              ) : (
                <span className="text-xs text-gray-400">이미지 없음</span>
              )}

              <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                {item.showBadge && (
                  <Badge className="bg-[#FF7B00] text-white text-[10px]">
                    NEW
                  </Badge>
                )}
                {item.wide && (
                  <Badge variant="secondary" className="bg-slate-800 text-white text-[10px]">
                    <Maximize2 className="w-2.5 h-2.5 mr-1" />
                    2칸 와이드
                  </Badge>
                )}
                {!item.visible && (
                  <Badge variant="outline" className="bg-white/90 text-gray-600 text-[10px]">
                    숨김
                  </Badge>
                )}
              </div>

              <div className="absolute top-2.5 right-2.5 bg-black/60 text-white text-[11px] font-semibold px-2 py-0.5 rounded">
                #{idx + 1}
              </div>
            </div>

            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-gray-900">{item.name}</h3>
                  <span className="text-[11px] text-gray-400 font-mono">
                    ID: {item.productId}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                  {item.desc || "설명 없음"}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                    기본 배율 {item.baseScale}x / 호버 {item.hoverScale}x
                  </span>
                  {item.showInNav && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-orange-50 text-[#FF7B00] font-medium">
                      상단 드롭다운 노출
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0 || saving}
                    title="앞으로 이동"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === items.length - 1 || saving}
                    title="뒤로 이동"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    onClick={() => handleToggleVisible(item)}
                    disabled={saving}
                    title={item.visible ? "숨기기" : "노출하기"}
                  >
                    {item.visible ? (
                      <Eye className="w-3.5 h-3.5 text-green-600" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-gray-400" />
                    )}
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => openEdit(item)}
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    수정
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50"
                    onClick={() => handleDelete(item)}
                    disabled={saving}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Create / Edit Wide Studio Modal */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="w-[96vw] max-w-[1600px] h-[92vh] flex flex-col p-0 overflow-hidden gap-0">
          <DialogHeader className="px-6 py-4 border-b border-gray-200 bg-white shrink-0">
            <DialogTitle className="flex items-center justify-between pr-8">
              <span className="text-lg font-bold text-gray-900">
                {isNew
                  ? `신제품 일괄 등록 스튜디오 (${batchQueue.length}개 대기열)`
                  : `신제품 수정 — ${editing?.name}`}
              </span>
              {isNew && (
                <span className="text-xs font-normal text-gray-500 hidden sm:inline">
                  좌측에서 여러 이미지를 먼저 올리고, 1개씩 선택해 설정한 뒤 저장하세요.
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          {editing && (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-gray-50/50">
              <datalist id="admin-np-products">
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameKo} ({p.name})
                  </option>
                ))}
              </datalist>

              {/* LEFT COLUMN: Batch Multi-Image Upload Queue (in Create mode) */}
              {isNew && (
                <div className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-gray-200 bg-white flex flex-col min-h-[180px] lg:min-h-0">
                  <div className="p-3.5 border-b border-gray-100 space-y-2">
                    <input
                      ref={batchFileInputRef}
                      type="file"
                      accept="image/*,.gif,.webp"
                      multiple
                      onChange={(e) => {
                        if (e.target.files) handleBatchFilesUpload(e.target.files);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files?.length) {
                          handleBatchFilesUpload(e.dataTransfer.files);
                        }
                      }}
                      onClick={() => batchFileInputRef.current?.click()}
                      className="border-2 border-dashed border-orange-300 hover:border-[#FF7B00] bg-orange-50/50 hover:bg-orange-50 rounded-xl p-3 text-center cursor-pointer transition-colors"
                    >
                      {uploadingBatch ? (
                        <div className="flex items-center justify-center gap-2 py-2 text-xs font-semibold text-[#FF7B00]">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          이미지 업로드 중...
                        </div>
                      ) : (
                        <>
                          <Upload className="w-5 h-5 text-[#FF7B00] mx-auto mb-1" />
                          <p className="text-xs font-bold text-gray-800">
                            여러 이미지 한 번에 올리기
                          </p>
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            클릭 또는 드래그 (GIF/PNG/JPG 다중 선택)
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                    {batchQueue.map((q, idx) => {
                      const isActive = q.uid === activeBatchUid;
                      return (
                        <div
                          key={q.uid}
                          onClick={() => selectBatchItem(q.uid)}
                          className={`group flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-all ${
                            isActive
                              ? "border-[#FF7B00] bg-orange-50/80 ring-1 ring-[#FF7B00]/40"
                              : "border-gray-200 bg-white hover:border-gray-300"
                          }`}
                        >
                          <div className="w-12 h-12 rounded bg-[#EAEAEA] border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                            {q.item.image ? (
                              <img
                                src={resolveAssetUrl(q.item.image)}
                                alt={q.item.name || `항목 ${idx + 1}`}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <ImagePlus className="w-4 h-4 text-gray-400" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate">
                              {q.item.name || `제품 #${idx + 1} (이름 미입력)`}
                            </p>
                            <div className="flex items-center gap-1 mt-1">
                              {q.saved ? (
                                <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 py-0">
                                  저장됨 ✓
                                </Badge>
                              ) : isActive ? (
                                <Badge className="bg-[#FF7B00] text-white text-[10px] px-1.5 py-0">
                                  설정중
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-gray-500">
                                  대기
                                </Badge>
                              )}
                            </div>
                          </div>
                          {batchQueue.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveBatchItem(q.uid);
                              }}
                              className="p-1 text-gray-400 hover:text-red-500 opacity-60 group-hover:opacity-100"
                              title="대기열에서 제거"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CENTER COLUMN: Product Configuration Form */}
              <div className="flex-1 min-w-0 overflow-y-auto p-5 lg:p-6 space-y-5 bg-white">

              <ImagePicker
                label="신제품 대표 이미지 (움직이는 GIF / PNG / JPG 지원)"
                value={editing.image}
                onChange={(url) => setEditing({ ...editing, image: url })}
                folder="products"
                mediaList={mediaList}
                onUploaded={onMediaUploaded}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    표시 제품명 <span className="text-red-500">*</span>
                  </label>
                  <Input
                    value={editing.name}
                    onChange={(e) =>
                      setEditing({ ...editing, name: e.target.value })
                    }
                    placeholder="예: DP-80 PRO"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    연결 상세페이지 제품 ID (자동완성 또는 신규 입력)
                  </label>
                  <Input
                    list="admin-np-products"
                    value={editing.productId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const found = products.find((p) => p.id === pid);
                      setEditing({
                        ...editing,
                        productId: pid,
                        ...(found && !editing.name ? { name: found.name } : {}),
                        ...(found && !editing.desc && found.descriptionKo
                          ? { desc: found.descriptionKo }
                          : {}),
                      });
                    }}
                    placeholder="비워두면 제품명으로 자동 생성됩니다"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  카드 한줄 설명
                </label>
                <Input
                  value={editing.desc}
                  onChange={(e) =>
                    setEditing({ ...editing, desc: e.target.value })
                  }
                  placeholder="예: 고하중 양방향 소프트 댐핑 슬라이딩 시스템"
                />
              </div>

              {/* Scale Sliders + Live Hover Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center bg-gray-50 p-4 rounded-xl border border-gray-200">
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-gray-700">
                        기본 이미지 확대 배율
                      </span>
                      <span className="font-bold text-[#FF7B00]">
                        {editing.baseScale.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={1.6}
                      step={0.05}
                      value={editing.baseScale}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          baseScale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#FF7B00]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-gray-700">
                        마우스 올렸을 때 확대 배율
                      </span>
                      <span className="font-bold text-[#FF7B00]">
                        {editing.hoverScale.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.9}
                      max={1.8}
                      step={0.05}
                      value={editing.hoverScale}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          hoverScale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#FF7B00]"
                    />
                  </div>
                </div>

                {/* Live Interactive Preview */}
                <div>
                  <p className="text-[11px] text-gray-500 mb-1.5 text-center">
                    실제 카드 미리보기 (마우스를 올려보세요)
                  </p>
                  <div className="group bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm">
                    <div
                      className={`${
                        editing.wide ? "aspect-[16/9]" : "aspect-[4/3]"
                      } bg-[#EAEAEA] relative overflow-hidden flex items-center justify-center`}
                    >
                      {editing.image ? (
                        <img
                          src={resolveAssetUrl(editing.image)}
                          alt="미리보기"
                          style={
                            {
                              "--base-scale": editing.baseScale,
                              "--hover-scale": editing.hoverScale,
                            } as CSSProperties
                          }
                          className="w-full h-full object-contain scale-[var(--base-scale)] group-hover:scale-[var(--hover-scale)] transition-transform duration-500"
                        />
                      ) : (
                        <span className="text-xs text-gray-400">이미지 선택 필요</span>
                      )}
                      {editing.showBadge && (
                        <Badge className="absolute top-2 left-2 bg-[#FF7B00] text-white text-[10px]">
                          NEW
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-gray-800">
                      와이드 카드 (가로 2칸 차지)
                    </p>
                    <p className="text-xs text-gray-500">
                      DP-60, 1 Body처럼 가로로 긴 이미지에 적합
                    </p>
                  </div>
                  <Switch
                    checked={editing.wide}
                    onCheckedChange={(v) => setEditing({ ...editing, wide: v })}
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-gray-800">
                      좌측 상단 NEW 배지 표시
                    </p>
                    <p className="text-xs text-gray-500">
                      오렌지색 NEW 태그 노출
                    </p>
                  </div>
                  <Switch
                    checked={editing.showBadge}
                    onCheckedChange={(v) =>
                      setEditing({ ...editing, showBadge: v })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-gray-800">
                      상단바 '신제품' 드롭다운 메뉴 노출
                    </p>
                    <p className="text-xs text-gray-500">
                      헤더 메뉴에 마우스 오버 시 자동 표시
                    </p>
                  </div>
                  <Switch
                    checked={editing.showInNav}
                    onCheckedChange={(v) =>
                      setEditing({ ...editing, showInNav: v })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-gray-800">
                      쇼핑몰 화면에 공개
                    </p>
                    <p className="text-xs text-gray-500">
                      끄면 삭제하지 않고 임시 숨김 처리
                    </p>
                  </div>
                  <Switch
                    checked={editing.visible}
                    onCheckedChange={(v) =>
                      setEditing({ ...editing, visible: v })
                    }
                  />
                </label>

                {sidebarFilters.length > 0 && (
                  <div className="p-3.5 rounded-lg border-2 border-orange-200 bg-orange-50/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                          <Layers className="w-4 h-4 text-[#FF7B00]" />
                          부품인덱스(/parts-index) 연결 위치
                        </p>
                        <p className="text-xs text-gray-500">
                          선택한 좌측 카테고리 메뉴와 부품인덱스 목록에 함께 연결됩니다.
                        </p>
                      </div>
                      <Switch
                        checked={linkPartsIndex}
                        onCheckedChange={setLinkPartsIndex}
                        data-testid="switch-new-product-link-parts-index"
                      />
                    </div>

                    {linkPartsIndex && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                        {sidebarFilters.map((cat) => {
                          const selected = selectedSidebarCatId === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setSelectedSidebarCatId(cat.id)}
                              data-testid={`select-new-product-parts-cat-${cat.id}`}
                              className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-all cursor-pointer ${
                                selected
                                  ? "bg-[#FF7B00] text-white border-[#FF7B00] shadow-xs"
                                  : "bg-white text-gray-700 border-gray-200 hover:border-[#FF7B00] hover:bg-orange-50"
                              }`}
                            >
                              <span className="truncate">{cat.title}</span>
                              {selected && (
                                <Check className="w-3 h-3 shrink-0 ml-1" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: Live Interactive Card Preview */}
              <div className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-200 bg-gray-50 p-5 flex flex-col justify-between">
                <div className="space-y-3">
                  <p className="text-xs font-bold text-gray-700 flex items-center justify-between">
                    <span>실제 카드 미리보기</span>
                    <span className="text-[11px] font-normal text-gray-500">
                      마우스를 올려보세요
                    </span>
                  </p>
                  <div className="group bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
                    <div
                      className={`${
                        editing.wide ? "aspect-[16/9]" : "aspect-[4/3]"
                      } bg-[#EAEAEA] relative overflow-hidden flex items-center justify-center`}
                    >
                      {editing.image ? (
                        <img
                          src={resolveAssetUrl(editing.image)}
                          alt="preview"
                          style={
                            {
                              "--np-base": editing.baseScale,
                              "--np-hover": editing.hoverScale,
                            } as CSSProperties
                          }
                          className="w-full h-full object-contain transition-transform duration-300 [transform:scale(var(--np-base))] group-hover:[transform:scale(var(--np-hover))]"
                        />
                      ) : (
                        <span className="text-xs text-gray-400">
                          이미지 없음
                        </span>
                      )}
                      {editing.showBadge && (
                        <Badge className="absolute top-2.5 left-2.5 bg-[#FF7B00] text-white text-[10px]">
                          NEW
                        </Badge>
                      )}
                      {editing.wide && (
                        <Badge className="absolute top-2.5 right-2.5 bg-slate-800 text-white text-[10px]">
                          2칸 와이드
                        </Badge>
                      )}
                    </div>
                    <div className="p-3.5 text-center border-t border-gray-100 bg-white">
                      <h4 className="font-bold text-sm text-gray-900">
                        {editing.name || "제품명 미리보기"}
                      </h4>
                      <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                        {editing.desc || "한 줄 설명이 여기에 표시됩니다."}
                      </p>
                    </div>
                  </div>
                </div>

                {linkPartsIndex && selectedSidebarCatId && (
                  <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                    <p className="font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      부품인덱스 연동됨
                    </p>
                    <p className="mt-0.5">
                      카테고리:{" "}
                      <strong>
                        {
                          sidebarFilters.find((f) => f.id === selectedSidebarCatId)
                            ?.title
                        }
                      </strong>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          <DialogFooter className="px-6 py-3.5 border-t border-gray-200 bg-white shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              {isNew && batchQueue.some((q) => q.saved) ? "완료 (창 닫기)" : "취소"}
            </Button>
            {isNew && batchQueue.length > 1 && (
              <Button
                type="button"
                onClick={() => handleSaveModal(true)}
                disabled={saving}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                현재 항목 저장 후 다음 →
              </Button>
            )}
            <Button
              type="button"
              onClick={() => handleSaveModal(false)}
              disabled={saving}
              className="bg-[#FF7B00] hover:bg-[#e66f00] text-white font-bold"
            >
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isNew ? "저장하고 닫기" : "수정사항 저장"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
