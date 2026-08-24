"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  ArrowLeft, 
  ShieldAlert, 
  Trash2, 
  Search, 
  Building2, 
  Unlock, 
  RefreshCw, 
  AlertCircle, 
  CheckCircle2 
} from "lucide-react";
import toast from "react-hot-toast";

export default function BlockedSourcePage() {
  const [blacklist, setBlacklist] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  
  // Custom Confirmation Modal States
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [targetCompany, setTargetCompany] = useState<any>(null);
  const [unblocking, setUnblocking] = useState(false);

  useEffect(() => {
    fetchBlacklist();
  }, []);

  const fetchBlacklist = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/jobs/blacklist");
      const data = await res.json();
      if (res.ok && data.success) {
        setBlacklist(data.blacklist || []);
      } else {
        toast.error("Failed to load blacklist: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      toast.error("Network error loading blacklist");
    } finally {
      setLoading(false);
    }
  };

  const handleUnblockClick = (item: any) => {
    setTargetCompany(item);
    setConfirmModalOpen(true);
  };

  const handleConfirmUnblock = async () => {
    if (!targetCompany) return;
    setUnblocking(true);
    try {
      const queryParams = new URLSearchParams({
        id: targetCompany._id
      });
      const res = await fetch(`/api/jobs/blacklist?${queryParams.toString()}`, {
        method: "DELETE"
      });
      const data = await res.json();
      
      if (res.ok && data.success) {
        toast.success(`'${targetCompany.company_name}' has been unblocked!`);
        setConfirmModalOpen(false);
        // Refresh local list
        setBlacklist(prev => prev.filter(item => item._id !== targetCompany._id));
      } else {
        toast.error("Failed to unblock: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      toast.error("Network error unblocking company");
    } finally {
      setUnblocking(false);
      setTargetCompany(null);
    }
  };

  // Filter based on search term
  const filteredList = blacklist.filter(item => {
    const term = searchTerm.toLowerCase();
    const name = (item.company_name || "").toLowerCase();
    const norm = (item.normalized_company || "").toLowerCase();
    return name.includes(term) || norm.includes(term);
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      
      {/* Header Panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/40 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <Link 
            href="/hr-pipeline"
            className="p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer border border-slate-700/40 inline-flex items-center"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
              <ShieldAlert size={20} className="text-rose-400" />
              Blacklisted Companies
            </h1>
            <p className="text-xs text-slate-400">
              Manage companies excluded from all Indeed and LinkedIn web scraping jobs
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative max-w-md w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
          <input 
            type="text"
            placeholder="Search blacklisted companies..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
          />
        </div>
      </div>

      {/* Main List */}
      <div className="bg-slate-900/30 border border-slate-800/60 rounded-3xl p-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-4">
            <RefreshCw className="animate-spin text-indigo-500" size={28} />
            <p className="text-xs text-slate-400 font-mono">Fetching blacklisted sources...</p>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="text-center py-20 max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-800/50 border border-slate-700/40 flex items-center justify-center mx-auto text-slate-500">
              <Building2 size={24} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">No Blacklisted Companies</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {searchTerm 
                  ? "No companies match your current search query." 
                  : "You haven't blocked any companies yet. You can blacklist companies directly from the HR Pipeline relationships feed."}
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Company Name</th>
                  <th className="py-3 px-4">Normalized Key</th>
                  <th className="py-3 px-4">Date Blacklisted</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {filteredList.map((item) => (
                  <tr key={item._id} className="hover:bg-slate-900/30 group transition-all duration-150">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        <Building2 size={14} className="text-slate-400 shrink-0" />
                        <span className="text-sm font-semibold text-white">{item.company_name}</span>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-xs font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                        {item.normalized_company}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-400">
                      {item.created_at ? new Date(item.created_at).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      }) : "N/A"}
                    </td>
                    <td className="py-4 px-4 text-right">
                      <button
                        onClick={() => handleUnblockClick(item)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-all shadow-sm cursor-pointer"
                        title="Remove from blacklist"
                      >
                        <Unlock size={12} />
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmModalOpen && targetCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-6 animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="p-3 rounded-full border bg-indigo-950/50 text-indigo-400 border-indigo-800/60">
                <Unlock size={28} />
              </div>
              <h3 className="text-lg font-bold text-white tracking-wide">Unblock Company</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Are you sure you want to remove **{targetCompany.company_name}** from the blacklist? Future scraper cycles will process jobs from this company again.
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setConfirmModalOpen(false)}
                disabled={unblocking}
                className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>

              <button
                onClick={handleConfirmUnblock}
                disabled={unblocking}
                className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg shadow-indigo-600/20 transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
              >
                {unblocking && <RefreshCw className="animate-spin" size={12} />}
                {unblocking ? "Unblocking..." : "Confirm"}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
