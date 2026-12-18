import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  Check,
  Layers,
  Sparkles,
  Upload,
  Trash2,
  Loader2,
  ArrowUp,
  ArrowDown,
  FileText,
  PackagePlus,
} from "lucide-react";

interface AdminProductUploadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProduct?: CmsProduct | null;
  defaultPublishAsNewProduct?: boolean;
  defaultSidebarCategoryId?: string | null;
  sidebarFilters: SidebarFilterCategory[];
  partsSections: PartsSection[];
  newProducts: NewProductItem[];
  mediaList: MediaItem[];
  onSaved: () => void;
  onMediaUploaded: (item: MediaItem) => void;
}

function generateProductId(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (ascii.length >= 2) return ascii;
  return `prod-${Date.now().toString(36)}`;
}

const createBlankProduct = (): CmsProduct => ({
  id: "",
  name: "",
  nameKo: "",
  category: "Sliding Door System",
  categoryKo: "",
  sidebarCategoryId: null,
  description: null,
  descriptionKo: "",
  specifications: "",
  weightCapacity: "",
  pageNumber: "",
  imageUrl: "",
  detailImages: [],
  searchText: null,
});

export function AdminProductUploadModal({
  open,
  onOpenChange,
  initialProduct = null,
  defaultPublishAsNewProduct = false,
  defaultSidebarCategoryId = null,
  sidebarFilters,
  partsSections,
  newProducts,
  mediaList,
  onSaved,
  onMediaUploaded,
}: AdminProductUploadModalProps) {
  const { toast } = useToast();
  const isEditing = Boolean(initialProduct);

  const [product, setProduct] = useState<CmsProduct>(createBlankProduct());
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);

  // Placement state
  const [publishToPartsIndex, setPublishToPartsIndex] = useState(true);
  const [sidebarCategoryId, setSidebarCategoryId] = useState<string>(
    defaultSidebarCategoryId || sidebarFilters[0]?.id || "sf-sliding",
  );
  const [partsCardSubtitle, setPartsCardSubtitle] = useState("");
  const [partsCardWide, setPartsCardWide] = useState(false);

  const [publishAsNewProduct, setPublishAsNewProduct] = useState(
    defaultPublishAsNewProduct,
  );
  const [newProductDesc, setNewProductDesc] = useState("");
  const [newProductWide, setNewProductWide] = useState(false);
  const [newProductShowBadge, setNewProductShowBadge] = useState(true);
  const [newProductShowInNav, setNewProductShowInNav] = useState(true);

  const [saving, setSaving] = useState(false);
  const [uploadingDrawings, setUploadingDrawings] = useState(false);
  const drawingFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;

    if (initialProduct) {
      setProduct({
        ...initialProduct,
        detailImages: [...(initialProduct.detailImages || [])],
      });
      setIdManuallyEdited(true);

      const inferredCatId = inferSidebarCategoryIdForProduct(
        initialProduct.id,
        sidebarFilters,
        partsSections,
        initialProduct,
      );

      let existingCard = null;
      for (const sec of partsSections) {
        const hit = sec.items.find((i) => i.productId === initialProduct.id);
        if (hit) {
          existingCard = hit;
          break;
        }
      }

      const existingNew = newProducts.find(
        (np) => np.productId === initialProduct.id,
      );

      setPublishToPartsIndex(Boolean(existingCard || inferredCatId));
      setSidebarCategoryId(
        inferredCatId ||
          defaultSidebarCategoryId ||
          sidebarFilters[0]?.id ||
          "sf-sliding",
      );
      setPartsCardSubtitle(existingCard?.subtitle || "");
      setPartsCardWide(Boolean(existingCard?.wide));

      setPublishAsNewProduct(Boolean(existingNew));
      setNewProductDesc(existingNew?.desc || initialProduct.descriptionKo || "");
      setNewProductWide(Boolean(existingNew?.wide));
      setNewProductShowBadge(existingNew ? existingNew.showBadge : true);
      setNewProductShowInNav(existingNew ? existingNew.showInNav : true);
    } else {
      const firstCat =
        sidebarFilters.find((f) => f.id === defaultSidebarCategoryId) ||
        sidebarFilters[0];
      setProduct({
        ...createBlankProduct(),
        categoryKo: firstCat?.title || "슬라이딩",
      });
      setIdManuallyEdited(false);
      setPublishToPartsIndex(true);
      setSidebarCategoryId(firstCat?.id || "sf-sliding");
      setPartsCardSubtitle("");
      setPartsCardWide(false);

      setPublishAsNewProduct(defaultPublishAsNewProduct);
      setNewProductDesc("");
      setNewProductWide(false);
      setNewProductShowBadge(true);
      setNewProductShowInNav(true);
    }
  }, [
    open,
    initialProduct,
    defaultPublishAsNewProduct,
    defaultSidebarCategoryId,
    sidebarFilters,
    partsSections,
    newProducts,
  ]);

  const selectedCategoryObj = sidebarFilters.find(
    (f) => f.id === sidebarCategoryId,
  );

  const handleMultiDrawingUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploadingDrawings(true);
    try {
      const urls: string[] = [];
      for (const file of files) {
        const res = await uploadAdminFile(file, "products");
        onMediaUploaded(res.media);
        urls.push(res.url);
      }
      setProduct((prev) => ({
        ...prev,
        detailImages: [...(prev.detailImages || []), ...urls],
      }));
      toast({ title: `상세 도면 이미지 ${urls.length}장이 추가되었습니다.` });
    } catch (err: any) {
      toast({
        title: "도면 업로드 실패",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setUploadingDrawings(false);
    }
  };

  const handleMoveDrawing = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= product.detailImages.length) return;
    const next = [...product.detailImages];
    [next[idx], next[target]] = [next[target], next[idx]];
    setProduct((prev) => ({ ...prev, detailImages: next }));
  };

  const handleRemoveDrawing = (idx: number) => {
    setProduct((prev) => ({
      ...prev,
      detailImages: prev.detailImages.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = async () => {
    const displayName = product.name.trim() || product.nameKo.trim();
    if (!displayName) {
      toast({
        title: "제품명 또는 모델명을 입력해주세요.",
        variant: "destructive",
      });
      return;
    }

    const finalId = product.id.trim() || generateProductId(displayName);

    if (publishToPartsIndex && !sidebarCategoryId) {
      toast({
        title: "부품인덱스에 올라갈 카테고리를 선택해주세요.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    try {
      await adminFetch("/api/admin/products/publish", {
        method: "POST",
        body: JSON.stringify({
          product: {
            ...product,
            id: finalId,
            name: product.name.trim() || product.nameKo.trim(),
            nameKo: product.nameKo.trim() || product.name.trim(),
            categoryKo:
              product.categoryKo.trim() ||
              selectedCategoryObj?.title ||
              "슬라이딩",
          },
          publishToPartsIndex,
          sidebarCategoryId: publishToPartsIndex ? sidebarCategoryId : null,
          partsCardSubtitle,
          partsCardWide,
          publishAsNewProduct,
          newProductDesc: newProductDesc.trim() || product.descriptionKo || "",
          newProductWide,
          newProductShowBadge,
          newProductShowInNav,
        }),
      });

      const targets: string[] = [];
      if (publishToPartsIndex && selectedCategoryObj) {
        targets.push(`부품인덱스 [${selectedCategoryObj.title}]`);
      }
      if (publishAsNewProduct) {
        targets.push("신제품 페이지");
      }

      toast({
        title: isEditing
          ? "제품 정보 및 노출 위치가 저장되었습니다."
          : "새 제품이 업로드되었습니다.",
        description:
          targets.length > 0
            ? `반영 위치: ${targets.join(" + ")}`
            : "전체 제품 목록에만 저장되었습니다.",
      });

      onOpenChange(false);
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <PackagePlus className="w-5 h-5 text-[#FF7B00]" />
            {isEditing
              ? `제품 수정 · 노출 위치 관리 (${initialProduct?.name})`
              : "통합 제품 업로드 (부품인덱스 위치 지정 + 신제품 선택)"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-2">
          {/* SECTION 1: PLACEMENT SETTINGS (Parts Index Category + New Product) */}
          <div className="rounded-xl border-2 border-orange-200 bg-orange-50/40 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#FF7B00]" />
                  1. 노출 위치 지정
                </h3>
                <p className="text-xs text-gray-600 mt-0.5">
                  부품인덱스의 어느 카테고리에 올릴지 선택하고, 신제품 페이지 노출 여부를 함께 정합니다.
                </p>
              </div>
            </div>

            {/* 1-A: Parts Index Category Selector */}
            <div className="bg-white rounded-lg border border-gray-200 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-gray-900">
                    부품인덱스(/parts-index)에 올리기
                  </p>
                  <p className="text-[11px] text-gray-500">
                    선택한 좌측 카테고리 메뉴와 부품인덱스 카드 목록에 동시 등록됩니다.
                  </p>
                </div>
                <Switch
                  checked={publishToPartsIndex}
                  onCheckedChange={setPublishToPartsIndex}
                  data-testid="switch-publish-parts-index"
                />
              </div>

              {publishToPartsIndex && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-2">
                      올라갈 부품인덱스 카테고리 선택 (좌측 메뉴 연동)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {sidebarFilters.map((cat) => {
                        const selected = sidebarCategoryId === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setSidebarCategoryId(cat.id);
                              setProduct((prev) => ({
                                ...prev,
                                categoryKo: cat.title,
                              }));
                            }}
                            data-testid={`select-parts-category-${cat.id}`}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              selected
                                ? "bg-[#FF7B00] text-white border-[#FF7B00] shadow-sm"
                                : "bg-gray-50 text-gray-700 border-gray-200 hover:border-[#FF7B00] hover:bg-orange-50"
                            }`}
                          >
                            <span className="truncate">{cat.title}</span>
                            {selected && (
                              <Check className="w-3.5 h-3.5 shrink-0 ml-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedCategoryObj && (
                    <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        저장 시 부품인덱스 좌측{" "}
                        <strong>[{selectedCategoryObj.title}]</strong> 메뉴 및
                        부품 카드 목록에 자동 반영됩니다.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                        부품카드 보조 문구 (선택)
                      </label>
                      <Input
                        value={partsCardSubtitle}
                        onChange={(e) => setPartsCardSubtitle(e.target.value)}
                        placeholder="예: 80kg / 유리문 전용"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="flex items-center justify-between border border-gray-200 rounded-lg px-3 py-1.5 bg-gray-50">
                      <span className="text-xs font-medium text-gray-700">
                        부품카드 2칸 와이드 표시
                      </span>
                      <Switch
                        checked={partsCardWide}
                        onCheckedChange={setPartsCardWide}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 1-B: New Products Page Selector */}
            <div
              className={`rounded-lg border p-3.5 space-y-3 transition-colors ${
                publishAsNewProduct
                  ? "bg-white border-[#FF7B00] ring-1 ring-[#FF7B00]/30"
                  : "bg-white border-gray-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FF7B00]" />
                    신제품으로 선택 (신제품 페이지 /new-products 노출)
                  </p>
                  <p className="text-[11px] text-gray-500">
                    선택(ON)하면 신제품 페이지와 상단 &lsquo;신제품&rsquo; 드롭다운 메뉴에 자동으로 올라갑니다.
                  </p>
                </div>
                <Switch
                  checked={publishAsNewProduct}
                  onCheckedChange={setPublishAsNewProduct}
                  data-testid="switch-publish-new-product"
                />
              </div>

              {publishAsNewProduct && (
                <div className="space-y-3 pt-2 border-t border-orange-100">
                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">
                      신제품 카드 한 줄 설명 (비워두면 제품 설명 자동 사용)
                    </label>
                    <Input
                      value={newProductDesc}
                      onChange={(e) => setNewProductDesc(e.target.value)}
                      placeholder="예: 80kg 하중 프리미엄 슬라이딩 도어 시스템"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs cursor-pointer">
                      <span className="font-medium text-gray-700">2칸 와이드</span>
                      <Switch
                        checked={newProductWide}
                        onCheckedChange={setNewProductWide}
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs cursor-pointer">
                      <span className="font-medium text-gray-700">NEW 배지</span>
                      <Switch
                        checked={newProductShowBadge}
                        onCheckedChange={setNewProductShowBadge}
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs cursor-pointer">
                      <span className="font-medium text-gray-700">상단 메뉴 노출</span>
                      <Switch
                        checked={newProductShowInNav}
                        onCheckedChange={setNewProductShowInNav}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: PRODUCT DETAILS & IMAGES */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900">
              2. 제품 정보 및 이미지 업로드
            </h3>

            <ImagePicker
              label="대표 제품 이미지 (부품인덱스 · 신제품 · 상세페이지 공통 대표 사진 / GIF 지원)"
              value={product.imageUrl || ""}
              onChange={(url) =>
                setProduct((prev) => ({ ...prev, imageUrl: url }))
              }
              folder="products"
              mediaList={mediaList}
              onUploaded={onMediaUploaded}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  모델명 / 표시명 <span className="text-red-500">*</span>
                </label>
                <Input
                  value={product.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProduct((prev) => ({
                      ...prev,
                      name: val,
                      id:
                        !isEditing && !idManuallyEdited
                          ? generateProductId(val)
                          : prev.id,
                    }));
                  }}
                  placeholder="예: SH-200 또는 60kg(SD)"
                  data-testid="input-upload-product-name"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  한글 제품명
                </label>
                <Input
                  value={product.nameKo}
                  onChange={(e) =>
                    setProduct((prev) => ({ ...prev, nameKo: e.target.value }))
                  }
                  placeholder="예: 샤워부스 강화유리 힌지"
                  data-testid="input-upload-product-nameko"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  제품 고유 ID (URL)
                </label>
                <Input
                  value={product.id}
                  disabled={isEditing}
                  onChange={(e) => {
                    setIdManuallyEdited(true);
                    setProduct((prev) => ({ ...prev, id: e.target.value }));
                  }}
                  placeholder="자동 생성 (예: sh-200)"
                  data-testid="input-upload-product-id"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  카테고리명 (표시용)
                </label>
                <Input
                  value={product.categoryKo}
                  onChange={(e) =>
                    setProduct((prev) => ({
                      ...prev,
                      categoryKo: e.target.value,
                    }))
                  }
                  placeholder="선택한 카테고리 자동 입력"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  허용하중 / 규격 요약
                </label>
                <Input
                  value={product.weightCapacity || ""}
                  onChange={(e) =>
                    setProduct((prev) => ({
                      ...prev,
                      weightCapacity: e.target.value,
                    }))
                  }
                  placeholder="예: 60kg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  카탈로그 페이지
                </label>
                <Input
                  value={product.pageNumber || ""}
                  onChange={(e) =>
                    setProduct((prev) => ({
                      ...prev,
                      pageNumber: e.target.value,
                    }))
                  }
                  placeholder="예: 48"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  제품 설명
                </label>
                <Textarea
                  rows={2}
                  value={product.descriptionKo || ""}
                  onChange={(e) =>
                    setProduct((prev) => ({
                      ...prev,
                      descriptionKo: e.target.value,
                    }))
                  }
                  placeholder="제품 특징 및 용도 설명"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  상세 사양 (규격 / 재질 / 호환 레일 등)
                </label>
                <Textarea
                  rows={2}
                  value={product.specifications || ""}
                  onChange={(e) =>
                    setProduct((prev) => ({
                      ...prev,
                      specifications: e.target.value,
                    }))
                  }
                  placeholder="예: 적용 레일 SL-2831, 도어 두께 30mm 이상"
                />
              </div>
            </div>

            {/* Detail Drawings */}
            <div className="border border-gray-200 rounded-lg p-3.5 bg-gray-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#FF7B00]" />
                  <span className="text-xs font-bold text-gray-800">
                    상세 도면 이미지 ({product.detailImages.length}장)
                  </span>
                </div>
                <div>
                  <input
                    ref={drawingFileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleMultiDrawingUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingDrawings}
                    onClick={() => drawingFileRef.current?.click()}
                    className="h-8 text-xs"
                  >
                    {uploadingDrawings ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 mr-1" />
                    )}
                    도면 여러 장 업로드
                  </Button>
                </div>
              </div>

              {product.detailImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {product.detailImages.map((img, idx) => (
                    <div
                      key={`${img}-${idx}`}
                      className="bg-white border border-gray-200 rounded-lg p-1.5 space-y-1"
                    >
                      <div className="aspect-[4/3] bg-gray-100 rounded overflow-hidden flex items-center justify-center">
                        <img
                          src={resolveAssetUrl(img)}
                          alt={`도면 ${idx + 1}`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <Badge variant="outline" className="text-[10px] px-1">
                          #{idx + 1}
                        </Badge>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveDrawing(idx, -1)}
                            disabled={idx === 0}
                            className="p-0.5 text-gray-500 hover:text-gray-900 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveDrawing(idx, 1)}
                            disabled={idx === product.detailImages.length - 1}
                            className="p-0.5 text-gray-500 hover:text-gray-900 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDrawing(idx)}
                            className="p-0.5 text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            취소
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="bg-[#FF7B00] hover:bg-[#e66f00] text-white font-bold"
            data-testid="button-save-unified-product"
          >
            {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
            {isEditing ? "변경사항 저장 및 반영" : "제품 업로드 및 즉시 반영"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
