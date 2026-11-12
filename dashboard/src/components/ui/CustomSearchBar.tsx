"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import toast from "react-hot-toast";
import { useSetCustomUrlMutation } from "@/lib/store/api/customSearchApi";

export default function CustomSearchBar() {
  const [url, setUrl] = useState("");
  const [setCustomUrl, { isLoading: isSaving }] = useSetCustomUrlMutation();

  const handleSearch = async (targetUrl: string) => {
    try {
      await setCustomUrl({ customUrl: targetUrl }).unwrap();
      if (targetUrl) {
        toast.success("Custom URL saved! Start the pipeline to begin scraping.");
      } else {
        toast.success("Custom URL cleared! The pipeline will use default settings.");
      }
    } catch (e: any) {
      toast.error("Error: " + (e?.data?.error || e?.message || e));
    }
  };

  return (
    <div className="w-full bg-[var(--surface)] border border-[var(--border-hairline)] p-3.5 rounded-xl flex flex-col sm:flex-row items-center gap-3">
      <div className="flex-1 relative w-full">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <Search className="h-4 w-4 text-slate-500" />
        </div>
        <input
          type="text"
          className="block w-full pl-9 pr-3 py-2 bg-black/30 border border-white/[0.08] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/20 text-xs sm:text-sm font-mono transition-colors"
          placeholder="Paste LinkedIn post search URL (e.g. https://www.linkedin.com/search/results/content/...)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="flex gap-2 self-end sm:self-center shrink-0">
        <button
          onClick={() => {
            setUrl("");
            handleSearch("");
          }}
          disabled={isSaving}
          className="px-3 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08] text-xs font-medium transition-colors disabled:opacity-50"
        >
          Clear
        </button>
        <button
          onClick={() => handleSearch(url)}
          disabled={isSaving || !url}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-white/[0.04] disabled:text-slate-500 disabled:border-transparent text-white text-xs font-medium transition-colors"
        >
          {isSaving ? "Saving..." : "Set custom URL"}
        </button>
      </div>
    </div>
  );
}
