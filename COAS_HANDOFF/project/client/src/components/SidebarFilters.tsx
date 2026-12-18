import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ChevronUp, ChevronDown, Search, Sparkles, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCmsBootstrap } from "@/lib/cms";
import type { SidebarFilterCategory } from "@shared/cms-types";

interface SidebarFiltersProps {
  onSearchClick?: () => void;
  selectedCategoryId?: string | null;
  onSelectCategory?: (categoryId: string | null) => void;
}

function FilterItem({
  section,
  isSelected,
  onSelectCategory,
}: {
  section: SidebarFilterCategory;
  isSelected: boolean;
  onSelectCategory?: (categoryId: string | null) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(section.expanded ?? false);
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (isSelected) {
      setIsExpanded(true);
    }
  }, [isSelected]);

  const handleItemClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href || href === "#") {
      e.preventDefault();
      return;
    }

    if (href.includes("#")) {
      const [pathPart, hashPart] = href.split("#");
      const targetPath = pathPart || location;
      if (targetPath === location || (!pathPart && hashPart)) {
        e.preventDefault();
        if (onSelectCategory) {
          onSelectCategory(null);
        }
        setTimeout(() => {
          const el = document.getElementById(hashPart);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 50);
        return;
      }
      e.preventDefault();
      setLocation(targetPath);
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 150);
      return;
    }

    if (href.startsWith("/")) {
      e.preventDefault();
      setLocation(href);
    }
  };

  return (
    <div className="border-b border-gray-200 last:border-b-0">
      <div
        className={`flex items-center justify-between transition-colors ${
          isSelected
            ? "bg-orange-50/80 border-l-4 border-l-[#FF7B00]"
            : "hover:bg-gray-50"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (onSelectCategory) {
              if (isSelected) {
                setIsExpanded(!isExpanded);
              } else {
                onSelectCategory(section.id);
                setIsExpanded(true);
              }
            } else {
              setIsExpanded(!isExpanded);
            }
          }}
          className={`flex-1 flex items-center justify-between py-3 px-4 text-left text-sm transition-colors ${
            isSelected
              ? "font-bold text-[#FF7B00]"
              : "font-medium text-gray-800"
          }`}
          data-testid={`filter-section-${section.title}`}
        >
          <span>{section.title}</span>
          <span className="text-[11px] font-normal text-gray-400 ml-2">
            {section.subItems?.length || 0}
          </span>
        </button>

        <button
          type="button"
          aria-label={`${section.title} 하위 목록 토글`}
          onClick={() => setIsExpanded(!isExpanded)}
          className="py-3 pr-3 pl-1 text-gray-500 hover:text-gray-800 transition-colors"
        >
          {isExpanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
      </div>

      {isExpanded && section.subItems && section.subItems.length > 0 && (
        <div className="pb-3 bg-white">
          {section.subItems.map((item) => (
            <a
              key={item.id}
              href={item.href || "#"}
              onClick={(e) => handleItemClick(e, item.href || "#")}
              className="block py-2 px-6 text-sm text-gray-600 hover:text-[#FF7B00] hover:bg-gray-50 transition-colors"
              data-testid={`filter-item-${item.label}`}
            >
              {item.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function SidebarFilters({
  onSearchClick,
  selectedCategoryId = null,
  onSelectCategory,
}: SidebarFiltersProps) {
  const { cms } = useCmsBootstrap();

  return (
    <aside className="w-full lg:w-64 shrink-0 lg:sticky lg:top-24 h-fit" data-testid="sidebar-filters">
      {/* AI Search Button */}
      <Button
        onClick={onSearchClick}
        className="w-full mb-4 bg-gradient-to-r from-[#FF7B00] to-[#FF9933] hover:from-[#FF8C1A] hover:to-[#FFAA4D] text-white shadow-md hover:shadow-lg transition-all duration-300 py-6"
        data-testid="button-ai-search-sidebar"
      >
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" />
            <Search className="w-4 h-4" />
            <span className="font-semibold">AI 검색</span>
          </div>
          <span className="text-xs opacity-90">정확한 정보를 확인하세요</span>
        </div>
      </Button>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
        {onSelectCategory && (
          <button
            type="button"
            onClick={() => onSelectCategory(null)}
            data-testid="filter-section-all"
            className={`w-full flex items-center justify-between py-2.5 px-4 text-xs font-bold border-b border-gray-200 transition-colors ${
              !selectedCategoryId
                ? "bg-slate-900 text-white"
                : "bg-gray-50 text-gray-700 hover:bg-orange-50 hover:text-[#FF7B00]"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <LayoutGrid className="w-3.5 h-3.5" />
              전체 카테고리 보기
            </span>
            {selectedCategoryId && (
              <span className="text-[10px] font-medium underline">초기화</span>
            )}
          </button>
        )}
        {cms.sidebarFilters.map((section) => (
          <FilterItem
            key={section.id}
            section={section}
            isSelected={selectedCategoryId === section.id}
            onSelectCategory={onSelectCategory}
          />
        ))}
      </div>
    </aside>
  );
}
