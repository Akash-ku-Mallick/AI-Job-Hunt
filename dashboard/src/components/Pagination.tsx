import React from "react";
import { 
  ChevronLeft, 
  ChevronRight, 
  ChevronsLeft, 
  ChevronsRight 
} from "lucide-react";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [20, 50, 100, 200],
  itemLabel = "items",
}) => {
  if (totalPages <= 0 && totalItems <= 0) return null;

  const startItem = totalItems > 0 ? (currentPage - 1) * pageSize + 1 : 0;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  // Generate dynamic page numbers range with ellipsis
  const getPageNumbers = (): (number | string)[] => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;

    if (totalPages <= maxVisible + 2) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      let start = Math.max(2, currentPage - 1);
      let end = Math.min(totalPages - 1, currentPage + 1);

      if (currentPage <= 3) {
        end = 4;
      } else if (currentPage >= totalPages - 2) {
        start = totalPages - 3;
      }

      if (start > 2) {
        pages.push("...");
      }

      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      if (end < totalPages - 1) {
        pages.push("...");
      }

      pages.push(totalPages);
    }

    return pages;
  };

  const pageNumbers = getPageNumbers();

  return (
    <div className="flex flex-col gap-2.5 bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-slate-300 text-xs shadow-lg mt-4 w-full min-w-0">
      {/* Top Header Row: Counter & Selector */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/60 pb-2 w-full min-w-0">
        <span className="text-slate-400 text-[11px] font-medium whitespace-nowrap">
          <span className="font-semibold text-slate-200">{startItem}–{endItem}</span> of{" "}
          <span className="font-bold text-white">{totalItems}</span> {itemLabel}
        </span>

        {onPageSizeChange && (
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-slate-400 text-[10px] uppercase tracking-wider font-semibold">Show:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2 py-0.5 text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / pg
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Bottom Row: Navigation Controls */}
      <div className="flex items-center justify-center gap-1 w-full overflow-x-auto scrollbar-none py-0.5 min-w-0">
        {/* First Page */}
        <button
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          title="First Page"
          className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronsLeft size={13} />
        </button>

        {/* Previous Page */}
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          title="Previous Page"
          className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft size={13} />
        </button>

        {/* Page Numbers */}
        <div className="flex items-center gap-1 mx-1 shrink-0">
          {pageNumbers.map((p, idx) => {
            if (typeof p === "string") {
              return (
                <span key={idx} className="px-1 text-slate-500 font-bold select-none text-xs">
                  ...
                </span>
              );
            }
            return (
              <button
                key={idx}
                onClick={() => onPageChange(p)}
                className={`min-w-7 h-7 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  currentPage === p
                    ? "bg-indigo-600 text-white border border-indigo-500 shadow-md shadow-indigo-950/50"
                    : "bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800"
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>

        {/* Next Page */}
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          title="Next Page"
          className="p-1.5 rounded-lg border border-slate-800 bg-slate-800 text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronRight size={13} />
        </button>

        {/* Last Page */}
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage >= totalPages}
          title="Last Page"
          className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronsRight size={13} />
        </button>
      </div>
    </div>
  );
};

