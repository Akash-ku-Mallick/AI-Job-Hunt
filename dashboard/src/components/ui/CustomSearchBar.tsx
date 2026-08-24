"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import toast from "react-hot-toast";

export default function CustomSearchBar() {
  const [url, setUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSearch = async (targetUrl: string) => {
    setIsSaving(true);
    try {
      const response = await fetch("/api/custom-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customUrl: targetUrl }),
      });
      if (response.ok) {
        if (targetUrl) {
          toast.success("Custom URL saved! Start the pipeline to begin scraping.");
        } else {
          toast.success("Custom URL cleared! The pipeline will use default settings.");
        }
      } else {
        toast.error("Failed to update custom URL.");
      }
    } catch (e) {
      toast.error("Error: " + e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full bg-slate-900/80 border border-slate-800/80 p-5 rounded-3xl shadow-xl flex flex-col sm:flex-row items-center gap-4">
      <div className="flex-1 relative w-full">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <Search className="h-4 w-4 text-slate-500" />
        </div>
        <input
          type="text"
          className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs sm:text-sm transition duration-150 ease-in-out shadow-inner"
          placeholder="Paste LinkedIn Post Search URL here... (e.g. https://www.linkedin.com/search/results/content/...)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="flex gap-2 self-end sm:self-center">
        <button
          onClick={() => {
            setUrl("");
            handleSearch("");
          }}
          disabled={isSaving}
          className="px-4 py-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold transition-colors active:scale-95"
        >
          Clear
        </button>
        <button
          onClick={() => handleSearch(url)}
          disabled={isSaving || !url}
          className="px-5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold uppercase tracking-wider shadow-lg shadow-indigo-600/30 transition-all active:scale-95"
        >
          {isSaving ? "Saving..." : "Set Custom URL"}
        </button>
      </div>
    </div>
  );
}
