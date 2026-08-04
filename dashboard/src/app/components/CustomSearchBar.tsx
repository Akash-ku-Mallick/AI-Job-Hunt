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
    <div className="w-full bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-8 flex items-center gap-4">
      <div className="flex-1 relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Search className="h-5 w-5 text-gray-400" />
        </div>
        <input
          type="text"
          className="block w-full pl-10 pr-3 py-3 border border-gray-300 rounded-xl leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 sm:text-sm transition duration-150 ease-in-out"
          placeholder="Paste LinkedIn Post Search URL here... (e.g. https://www.linkedin.com/search/results/content/...)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => {
            setUrl("");
            handleSearch("");
          }}
          disabled={isSaving}
          className="bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 px-4 rounded-xl transition-colors"
        >
          Clear
        </button>
        <button
          onClick={() => handleSearch(url)}
          disabled={isSaving || !url}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold py-3 px-6 rounded-xl transition-colors"
        >
          {isSaving ? "Saving..." : "Set Custom URL"}
        </button>
      </div>
    </div>
  );
}
