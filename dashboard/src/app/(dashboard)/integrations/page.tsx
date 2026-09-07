"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { 
  Search, 
  Filter, 
  ExternalLink, 
  CheckCircle2, 
  XCircle, 
  Key, 
  Ban, 
  Bot, 
  Zap, 
  Globe, 
  Building2, 
  Layers, 
  CheckSquare, 
  Square, 
  Sparkles, 
  UserCheck, 
  Clock, 
  RefreshCw,
  X,
  Edit3,
  ShieldCheck,
  Terminal,
  AlertTriangle,
  Copy,
  Eye,
  EyeOff,
  User,
  Lock,
  Cpu
} from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";

interface Portal {
  _id: string;
  portal_id: string;
  index_num: number;
  name: string;
  url: string;
  domain: string;
  category: string;
  ats_type: string;
  automation_status: 'FULLY_AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL_GUIDED';
  user_status: 'NOT_SIGNED_UP' | 'SIGNED_UP' | 'CREDENTIALS_SAVED' | 'IGNORED';
  auth_type?: 'OAUTH' | 'CREDENTIALS' | string;
  oauth_provider?: string;
  oauth_available?: boolean;
  oauth_options?: string[];
  last_ats_url?: string;
  email_used?: string;
  username?: string;
  password?: string;
  notes?: string;
  signed_up_at?: string | null;
  updated_at?: string;
}

interface Stats {
  total_portals: number;
  signed_up_count: number;
  automated_count: number;
  pending_count: number;
  category_counts: Record<string, number>;
}

interface BotLogDoc {
  portal_id: string;
  company_name: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED' | 'NEEDS_MANUAL';
  logs: string[];
  started_at?: string;
  updated_at?: string;
}

// Memoized Individual Portal Card component with One-Click Copy for ID & Password
const PortalCard = React.memo(({
  portal,
  isSelected,
  multiSelectActive,
  isBotRunning,
  onToggleSelect,
  onOpenEditModal,
  onTriggerAutoBot,
  onOpenOAuthModal
}: {
  portal: Portal;
  isSelected: boolean;
  multiSelectActive: boolean;
  isBotRunning: boolean;
  onToggleSelect: (id: string) => void;
  onOpenEditModal: (portal: Portal) => void;
  onTriggerAutoBot: (portal: Portal) => void;
  onOpenOAuthModal: (portal: Portal) => void;
}) => {
  const isSignedUp = portal.user_status === "SIGNED_UP" || portal.user_status === "CREDENTIALS_SAVED";
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Extract password from explicit field or notes regex match
  const displayPassword = useMemo(() => {
    if (portal.password) return portal.password;
    if (portal.notes) {
      const match = portal.notes.match(/Password:\s*([^\s\n,]+)/i);
      if (match) return match[1];
    }
    return "";
  }, [portal.password, portal.notes]);

  const copyToClipboard = (text: string, label: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast.success(`Copied ${label} to clipboard!`);
  };

  return (
    <div
      onClick={multiSelectActive ? () => onToggleSelect(portal.portal_id) : undefined}
      className={`group relative p-4 rounded-2xl bg-slate-900 border transition-colors flex flex-col justify-between space-y-3.5 ${
        multiSelectActive ? "cursor-pointer" : ""
      } ${
        isSelected
          ? "border-indigo-500 bg-indigo-950/40 ring-1 ring-indigo-500/50"
          : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/90"
      }`}
    >
      {/* Header Row: Favicon + Name + Status Pill */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Multi-select checkbox */}
            {multiSelectActive && (
              <div className="text-indigo-400 flex-shrink-0">
                {isSelected ? <CheckSquare size={18} /> : <Square size={18} className="text-slate-600" />}
              </div>
            )}

            {/* Favicon / Avatar */}
            <div className="w-9 h-9 rounded-xl bg-slate-950 border border-slate-800 p-1 flex items-center justify-center flex-shrink-0 overflow-hidden">
              <img
                src={`https://www.google.com/s2/favicons?domain=${portal.domain}&sz=64`}
                alt={portal.name}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-contain rounded"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
              <Building2 className="w-4 h-4 text-slate-500 hidden" />
            </div>

            {/* Name & Domain */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono text-slate-500">#{portal.index_num}</span>
                <h3 className="font-bold text-white text-sm tracking-tight truncate group-hover:text-indigo-300 transition-colors">
                  {portal.name}
                </h3>
              </div>
              <p className="text-xs font-mono text-slate-400 truncate">{portal.domain}</p>
            </div>
          </div>

          {/* Account Status Badge */}
          <div className="flex-shrink-0">
            {isBotRunning ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-950/90 text-amber-400 border border-amber-800 animate-pulse">
                <RefreshCw size={11} className="animate-spin" /> Bot Running...
              </span>
            ) : portal.user_status === "SIGNED_UP" ? (
              portal.auth_type === "OAUTH" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-950/90 text-purple-300 border border-purple-800/80">
                  <Sparkles size={11} className="text-amber-400" /> OAuth ({portal.oauth_provider || 'SSO'})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-950/90 text-emerald-400 border border-emerald-800/80">
                  <CheckCircle2 size={11} /> Signed Up
                </span>
              )
            ) : portal.user_status === "CREDENTIALS_SAVED" ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-950/90 text-indigo-400 border border-indigo-800/80">
                <Key size={11} /> Linked
              </span>
            ) : portal.user_status === "NOT_SIGNED_UP" ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-950 text-slate-400 border border-slate-800">
                <XCircle size={11} /> Unregistered
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-950 text-slate-500 border border-slate-800">
                <Ban size={11} /> Ignored
              </span>
            )}
          </div>
        </div>

        {/* Industry & ATS Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-950 text-slate-300 border border-slate-800">
            {portal.category}
          </span>

          <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-slate-950 text-indigo-400 border border-indigo-900/80">
            {portal.ats_type}
          </span>

          {(portal.oauth_available || (portal.oauth_options && portal.oauth_options.length > 0)) && (
            <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-purple-950/80 text-purple-300 border border-purple-800/80 flex items-center gap-1" title={`OAuth available: ${portal.oauth_options?.join(', ') || 'Google, LinkedIn'}`}>
              <Sparkles size={10} className="text-amber-400" /> OAuth: {portal.oauth_options?.slice(0, 2).join(', ') || 'Available'}
            </span>
          )}

          {portal.automation_status === "SEMI_AUTOMATED" && (
            <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-950/80 text-amber-400 border border-amber-800/80 flex items-center gap-1">
              <Zap size={10} /> Auto-Fill Ready
            </span>
          )}
          {portal.automation_status === "FULLY_AUTOMATED" && (
            <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80 flex items-center gap-1">
              <Bot size={10} /> Fully Automated
            </span>
          )}
        </div>

        {/* User Credentials & Copy Box */}
        {isSignedUp && (portal.email_used || displayPassword || portal.notes || portal.auth_type === "OAUTH") && (
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-2">
            {/* Email / ID Row */}
            {portal.email_used && (
              <div className="flex items-center justify-between gap-2 text-slate-300">
                <div className="flex items-center gap-1.5 min-w-0">
                  <User size={12} className="text-emerald-400 flex-shrink-0" />
                  <span className="font-mono text-[11px] truncate text-slate-200" title={portal.email_used}>
                    {portal.email_used}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => copyToClipboard(portal.email_used!, "Email/ID", e)}
                  className="p-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 border border-slate-800 transition-colors flex-shrink-0 cursor-pointer"
                  title="Copy Email / ID to clipboard"
                >
                  <Copy size={11} />
                </button>
              </div>
            )}

            {/* OAuth Authentication Row */}
            {portal.auth_type === "OAUTH" ? (
              <div className="flex items-center justify-between gap-2 text-slate-300 pt-1 border-t border-slate-900">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck size={12} className="text-purple-400 flex-shrink-0" />
                  <span className="font-mono text-[11px] truncate text-purple-300 font-semibold">
                    {portal.oauth_provider || "OAuth"} Verified
                  </span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-800/80 text-purple-300">
                  Browser-Act Linked
                </span>
              </div>
            ) : displayPassword ? (
              /* Password Row */
              <div className="flex items-center justify-between gap-2 text-slate-300 pt-1 border-t border-slate-900">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Lock size={12} className="text-indigo-400 flex-shrink-0" />
                  <span className="font-mono text-[11px] truncate text-indigo-300 font-semibold">
                    {showPassword ? displayPassword : "••••••••••••"}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowPassword(!showPassword);
                    }}
                    className="p-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors cursor-pointer"
                    title={showPassword ? "Hide Password" : "Show Password"}
                  >
                    {showPassword ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => copyToClipboard(displayPassword, "Password", e)}
                    className="p-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-indigo-400 border border-slate-800 transition-colors cursor-pointer"
                    title="Copy Password to clipboard"
                  >
                    <Copy size={11} />
                  </button>
                </div>
              </div>
            ) : null}

            {/* Notes Row */}
            {portal.notes && !displayPassword && portal.auth_type !== "OAUTH" && (
              <p className="text-slate-400 text-[11px] italic truncate border-t border-slate-900 pt-1">{portal.notes}</p>
            )}
          </div>
        )}
      </div>

      {/* Footer Action Buttons */}
      {!multiSelectActive && (
        <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {/* Automated Playwright Bot Signup Button */}
            <button
              disabled={isBotRunning}
              onClick={() => onTriggerAutoBot(portal)}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 hover:text-white text-xs font-bold border border-emerald-800/80 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Launch Silent Playwright Signup Bot"
            >
              <Bot size={13} className={isBotRunning ? "animate-spin" : ""} />
              <span>{isBotRunning ? "Running..." : "Auto Register"}</span>
            </button>

            {/* Browser-Act OAuth Button */}
            <button
              type="button"
              onClick={() => onOpenOAuthModal(portal)}
              className="px-2.5 py-1.5 rounded-xl bg-purple-950/70 hover:bg-purple-900 text-purple-300 hover:text-white text-xs font-bold border border-purple-800/80 transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
              title="Open Portal in Browser-Act for Interactive OAuth Sign-Up"
            >
              <Sparkles size={12} className="text-amber-400" />
              <span>OAuth Assist</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Direct Link */}
            <a
              href={portal.last_ats_url || portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors cursor-pointer"
              title="Visit Portal in New Tab"
            >
              <ExternalLink size={13} />
            </a>

            {/* Manual Edit Modal Button */}
            <button
              onClick={() => onOpenEditModal(portal)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer border ${
                isSignedUp
                  ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
                  : "bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-sm"
              }`}
              title="Manual Edit / Record Account Status"
            >
              <Edit3 size={12} />
              <span>{isSignedUp ? "Edit" : "Link"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

PortalCard.displayName = "PortalCard";

export default function IntegrationsPage() {
  const [portals, setPortals] = useState<Portal[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [userStatusFilter, setUserStatusFilter] = useState<string>("All");
  const [automationFilter, setAutomationFilter] = useState<string>("All");

  // Track active running auto bots
  const [runningBotPortalIds, setRunningBotPortalIds] = useState<string[]>([]);
  const [activeBotLog, setActiveBotLog] = useState<BotLogDoc | null>(null);

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(24);

  // Multi-select state
  const [multiSelectActive, setMultiSelectActive] = useState<boolean>(false);
  const [selectedPortalIds, setSelectedPortalIds] = useState<string[]>([]);
  const [bulkUpdating, setBulkUpdating] = useState<boolean>(false);
  const [botEngine, setBotEngine] = useState<"hybrid" | "fast" | "ollama">("hybrid");

  // Edit modal state
  const [editingPortal, setEditingPortal] = useState<Portal | null>(null);
  const [editStatus, setEditStatus] = useState<string>("SIGNED_UP");
  const [editEmail, setEditEmail] = useState<string>("");
  const [editUsername, setEditUsername] = useState<string>("");
  const [editPassword, setEditPassword] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");
  const [editAuthType, setEditAuthType] = useState<string>("CREDENTIALS");
  const [editOAuthProvider, setEditOAuthProvider] = useState<string>("Google");
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  // OAuth Browser-Act Modal State
  const [oauthModalPortal, setOauthModalPortal] = useState<Portal | null>(null);
  const [selectedOAuthProvider, setSelectedOAuthProvider] = useState<string>("Google");
  const [customOAuthProvider, setCustomOAuthProvider] = useState<string>("");
  const [oauthEmail, setOauthEmail] = useState<string>("akashkumarmallick@outlook.com");
  const [oauthNotes, setOauthNotes] = useState<string>("");
  const [oauthLaunching, setOauthLaunching] = useState<boolean>(false);
  const [oauthSessionActive, setOauthSessionActive] = useState<boolean>(false);
  const [oauthSaving, setOauthSaving] = useState<boolean>(false);
  const [scanningJoinPage, setScanningJoinPage] = useState<boolean>(false);

  const fetchPortals = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (search) query.append("search", search);
      if (selectedCategory && selectedCategory !== "All") query.append("category", selectedCategory);
      if (userStatusFilter && userStatusFilter !== "All") query.append("user_status", userStatusFilter);
      if (automationFilter && automationFilter !== "All") query.append("automation_status", automationFilter);

      const res = await fetch(`/api/portals?${query.toString()}`);
      const data = await res.json();

      if (data.success) {
        setPortals(data.portals || []);
        setStats(data.stats || null);
      } else {
        toast.error(data.error || "Failed to fetch portals");
      }
    } catch (err: any) {
      toast.error("Failed to connect to MongoDB backend");
    } finally {
      setLoading(false);
    }
  }, [search, selectedCategory, userStatusFilter, automationFilter]);

  useEffect(() => {
    fetchPortals();
    setCurrentPage(1);
  }, [selectedCategory, userStatusFilter, automationFilter]);

  // Poll active bot log every 1.5 seconds if active
  useEffect(() => {
    if (!activeBotLog || activeBotLog.status === "SUCCESS" || activeBotLog.status === "FAILED" || activeBotLog.status === "NEEDS_MANUAL") {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/portals/auto-signup?portal_id=${activeBotLog.portal_id}`);
        const data = await res.json();
        if (data.success && data.log) {
          setActiveBotLog(data.log);
          if (data.log.status !== "RUNNING") {
            setRunningBotPortalIds((prev) => prev.filter((id) => id !== activeBotLog.portal_id));
            fetchPortals();
          }
        }
      } catch (e) {}
    }, 1500);

    return () => clearInterval(interval);
  }, [activeBotLog, fetchPortals]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchPortals();
  };

  // Trigger Automated Playwright Signup Bot
  const handleTriggerAutoBot = useCallback(async (portal: Portal) => {
    setRunningBotPortalIds((prev) => [...prev, portal.portal_id]);
    setActiveBotLog({
      portal_id: portal.portal_id,
      company_name: portal.name,
      status: "RUNNING",
      logs: [`Initiating automated Playwright signup bot (${botEngine.toUpperCase()} Mode) for ${portal.name}...`]
    });

    try {
      const res = await fetch("/api/portals/auto-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portal_id: portal.portal_id, engine: botEngine }),
      });

      const data = await res.json();
      if (data.success) {
        toast.success(`Automated Playwright Bot (${botEngine.toUpperCase()}) running for ${portal.name}`);
      } else {
        toast.error(data.error || "Bot trigger failed");
        setRunningBotPortalIds((prev) => prev.filter((id) => id !== portal.portal_id));
      }
    } catch (err: any) {
      toast.error("Failed to launch bot process");
      setRunningBotPortalIds((prev) => prev.filter((id) => id !== portal.portal_id));
    }
  }, [botEngine]);

  // Paginated Slicing
  const totalItems = portals.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const paginatedPortals = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return portals.slice(start, start + pageSize);
  }, [portals, currentPage, pageSize]);

  // Open Edit Modal
  const openEditModal = useCallback((portal: Portal) => {
    setEditingPortal(portal);
    setEditStatus(portal.user_status === "NOT_SIGNED_UP" ? "SIGNED_UP" : portal.user_status);
    setEditEmail(portal.email_used || "akashkumarmallick@outlook.com");
    setEditUsername(portal.username || "");
    setEditPassword(portal.password || "");
    setEditNotes(portal.notes || "");
    setEditAuthType(portal.auth_type || (portal.oauth_provider ? "OAUTH" : "CREDENTIALS"));
    setEditOAuthProvider(portal.oauth_provider || (portal.oauth_options && portal.oauth_options.length > 0 ? portal.oauth_options[0] : "Google"));
  }, []);

  // Save Single Portal Status Edit
  const handleSavePortalStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPortal) return;
    setSavingEdit(true);

    try {
      const res = await fetch("/api/portals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal_id: editingPortal.portal_id,
          user_status: editStatus,
          email_used: editEmail,
          username: editUsername,
          password: editPassword,
          notes: editNotes,
          auth_type: editAuthType,
          oauth_provider: editOAuthProvider
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast.success(`Updated ${editingPortal.name} account status!`);
        setEditingPortal(null);
        fetchPortals();
      } else {
        toast.error(data.error || "Failed to update account status");
      }
    } catch (err: any) {
      toast.error("Error saving portal status");
    } finally {
      setSavingEdit(false);
    }
  };

  // Live Scan of Portal's Join / Registration Page for OAuth Options
  const handleScanJoinPage = async (targetPortal?: Portal) => {
    const portalToScan = targetPortal || oauthModalPortal;
    if (!portalToScan) return;
    setScanningJoinPage(true);
    try {
      const res = await fetch("/api/portals/browser-act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "detect",
          portal_id: portalToScan.portal_id
        })
      });
      const data = await res.json();
      if (data.success) {
        const detected: string[] = data.oauth_options || [];
        if (detected.length > 0) {
          toast.success(`Found OAuth on join page: ${detected.join(", ")}`);
          setSelectedOAuthProvider(detected[0]);
        } else {
          toast(`Scanned ${portalToScan.name} join page: standard credentials form detected.`, { icon: "ℹ️" });
        }
        setOauthModalPortal((prev) =>
          prev && prev.portal_id === portalToScan.portal_id
            ? {
                ...prev,
                oauth_options: detected,
                oauth_available: detected.length > 0,
                last_ats_url: data.last_ats_url || prev.last_ats_url
              }
            : prev
        );
        setPortals((prev) =>
          prev.map((p) =>
            p.portal_id === portalToScan.portal_id
              ? {
                  ...p,
                  oauth_options: detected,
                  oauth_available: detected.length > 0,
                  last_ats_url: data.last_ats_url || p.last_ats_url
                }
              : p
          )
        );
      } else {
        toast.error(data.error || "Failed to scan join page");
      }
    } catch (err: any) {
      toast.error("Network error while scanning join page");
    } finally {
      setScanningJoinPage(false);
    }
  };

  // Open Browser-Act OAuth Modal
  const handleOpenOAuthModal = useCallback((portal: Portal) => {
    setOauthModalPortal(portal);
    const initialProvider = portal.oauth_provider || (portal.oauth_options && portal.oauth_options.length > 0 ? portal.oauth_options[0] : "Google");
    setSelectedOAuthProvider(initialProvider);
    setCustomOAuthProvider("");
    setOauthEmail(portal.email_used || "akashkumarmallick@outlook.com");
    setOauthNotes(portal.notes || "");
    setOauthSessionActive(false);

    // If options have not been scanned yet for this company, trigger auto-scan!
    if (!portal.oauth_options || portal.oauth_options.length === 0) {
      handleScanJoinPage(portal);
    }
  }, []);

  // Launch Headed Browser via Browser-Act
  const handleLaunchBrowserAct = async () => {
    if (!oauthModalPortal) return;
    setOauthLaunching(true);
    const chosenProvider = customOAuthProvider.trim() || selectedOAuthProvider;
    try {
      const res = await fetch("/api/portals/browser-act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "open",
          portal_id: oauthModalPortal.portal_id,
          provider: chosenProvider,
          url: oauthModalPortal.last_ats_url || oauthModalPortal.url
        })
      });
      const data = await res.json();
      if (data.success) {
        setOauthSessionActive(true);
        toast.success(`🌐 Browser-Act opened Chrome! Complete sign-in in the window.`);
      } else {
        toast.error(data.error || "Failed to launch Browser-Act Chrome session");
      }
    } catch (err: any) {
      toast.error("Failed to connect to Browser-Act service");
    } finally {
      setOauthLaunching(false);
    }
  };

  // Confirm & Record OAuth Signup in MongoDB
  const handleRecordOAuthSignup = async () => {
    if (!oauthModalPortal) return;
    setOauthSaving(true);
    const chosenProvider = customOAuthProvider.trim() || selectedOAuthProvider;
    try {
      const res = await fetch("/api/portals/browser-act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_oauth",
          portal_id: oauthModalPortal.portal_id,
          provider: chosenProvider,
          email: oauthEmail,
          notes: oauthNotes || `Signed up via OAuth (${chosenProvider}) using Browser-Act.`
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`🎉 Recorded ${chosenProvider} OAuth sign-up in MongoDB!`);
        setPortals((prev) =>
          prev.map((p) =>
            p.portal_id === oauthModalPortal.portal_id
              ? {
                  ...p,
                  user_status: "SIGNED_UP",
                  auth_type: "OAUTH",
                  oauth_provider: chosenProvider,
                  email_used: oauthEmail,
                  notes: data.integration?.notes || p.notes
                }
              : p
          )
        );
        setOauthModalPortal(null);
        fetchPortals();
      } else {
        toast.error(data.error || "Failed to save OAuth registration");
      }
    } catch (err: any) {
      toast.error("Network error while recording OAuth to database");
    } finally {
      setOauthSaving(false);
    }
  };

  // Bulk Multi-Select Actions
  const toggleSelectPortal = useCallback((portalId: string) => {
    setSelectedPortalIds((prev) =>
      prev.includes(portalId) ? prev.filter((id) => id !== portalId) : [...prev, portalId]
    );
  }, []);

  const selectAllVisible = () => {
    const visibleIds = paginatedPortals.map((p) => p.portal_id);
    const allSelected = visibleIds.every((id) => selectedPortalIds.includes(id));

    if (allSelected) {
      setSelectedPortalIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedPortalIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkUpdateStatus = async (targetStatus: string) => {
    if (selectedPortalIds.length === 0) {
      toast.error("No portals selected");
      return;
    }
    setBulkUpdating(true);

    try {
      const res = await fetch("/api/portals/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal_ids: selectedPortalIds,
          user_status: targetStatus,
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast.success(`Updated ${selectedPortalIds.length} portals to ${targetStatus.replace("_", " ")}`);
        setSelectedPortalIds([]);
        setMultiSelectActive(false);
        fetchPortals();
      } else {
        toast.error(data.error || "Bulk update failed");
      }
    } catch (err: any) {
      toast.error("Failed to apply bulk update");
    } finally {
      setBulkUpdating(false);
    }
  };

  const categoryList = useMemo(() => {
    if (!stats?.category_counts) return ["All"];
    return ["All", ...Object.keys(stats.category_counts)];
  }, [stats]);

  return (
    <div className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full space-y-6 text-slate-100 bg-[#090d16] min-h-screen scroll-smooth">
      
      {/* ---------------- PAGE HEADER ---------------- */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-md">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 shadow-md shadow-indigo-600/20">
              <Globe className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-white flex items-center gap-2">
                Career Portals & Platform Accounts
              </h1>
              <p className="text-slate-400 text-sm">
                Manage 300+ company career pages, track your account signups, and leverage engine automation.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Bot Engine Selector */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 shadow-sm">
            <Cpu size={15} className="text-emerald-400" />
            <span className="text-xs font-semibold text-slate-400 hidden sm:inline">Bot Engine:</span>
            <select
              value={botEngine}
              onChange={(e) => setBotEngine(e.target.value as any)}
              className="bg-transparent text-xs font-bold text-emerald-400 focus:outline-none cursor-pointer"
            >
              <option value="hybrid" className="bg-slate-900 text-white">🚀 Hybrid (Fast + Ollama AI)</option>
              <option value="ollama" className="bg-slate-900 text-white">🧠 Local Ollama Agent (llama3.2)</option>
              <option value="fast" className="bg-slate-900 text-white">⚡ Fast Heuristics Only</option>
            </select>
          </div>

          <button
            onClick={() => {
              setMultiSelectActive(!multiSelectActive);
              setSelectedPortalIds([]);
            }}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center gap-2 border cursor-pointer ${
              multiSelectActive
                ? "bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-500/20"
                : "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white"
            }`}
          >
            {multiSelectActive ? <CheckSquare size={16} /> : <Square size={16} />}
            {multiSelectActive ? "Exit Quick Mode" : "Quick Onboarding Mode"}
          </button>

          <button
            onClick={fetchPortals}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
            title="Refresh Portals Data from MongoDB"
          >
            <RefreshCw size={16} className={loading ? "animate-spin text-indigo-400" : ""} />
          </button>
        </div>
      </div>

      {/* ---------------- STATS DASHBOARD ---------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Portals */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 relative overflow-hidden group shadow-md">
          <div className="absolute -right-4 -bottom-4 opacity-10 text-indigo-400 group-hover:scale-110 transition-transform">
            <Building2 size={100} />
          </div>
          <div className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">
            Total Supported Portals
          </div>
          <div className="text-3xl font-black text-white">
            {stats?.total_portals || 0}
          </div>
          <div className="text-xs text-indigo-400 mt-2 flex items-center gap-1 font-semibold">
            <Layers size={14} /> 300+ Companies Indexed
          </div>
        </div>

        {/* Signed Up Accounts */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 relative overflow-hidden group shadow-md">
          <div className="absolute -right-4 -bottom-4 opacity-10 text-emerald-400 group-hover:scale-110 transition-transform">
            <UserCheck size={100} />
          </div>
          <div className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">
            Accounts Signed Up
          </div>
          <div className="text-3xl font-black text-emerald-400 flex items-baseline gap-2">
            {stats?.signed_up_count || 0}
            <span className="text-xs text-slate-400 font-normal">
              ({stats?.total_portals ? Math.round(((stats.signed_up_count || 0) / stats.total_portals) * 100) : 0}%)
            </span>
          </div>
          <div className="text-xs text-emerald-400 mt-2 flex items-center gap-1 font-semibold">
            <CheckCircle2 size={14} /> Ready for Outreach & Applying
          </div>
        </div>

        {/* Engine Automation Supported */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 relative overflow-hidden group shadow-md">
          <div className="absolute -right-4 -bottom-4 opacity-10 text-amber-400 group-hover:scale-110 transition-transform">
            <Zap size={100} />
          </div>
          <div className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">
            Automation Engine Ready
          </div>
          <div className="text-3xl font-black text-amber-400">
            {stats?.automated_count || 0}
          </div>
          <div className="text-xs text-amber-400 mt-2 flex items-center gap-1 font-semibold">
            <Sparkles size={14} /> Workday, Greenhouse & Lever
          </div>
        </div>

        {/* Pending Signups */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 relative overflow-hidden group shadow-md">
          <div className="absolute -right-4 -bottom-4 opacity-10 text-slate-500 group-hover:scale-110 transition-transform">
            <Clock size={100} />
          </div>
          <div className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">
            Pending Registration
          </div>
          <div className="text-3xl font-black text-slate-200">
            {stats?.pending_count || 0}
          </div>
          <div className="text-xs text-slate-400 mt-2 flex items-center gap-1 font-semibold">
            <ExternalLink size={14} /> Direct links ready to register
          </div>
        </div>
      </div>

      {/* ---------------- BULK MULTI-SELECT BAR ---------------- */}
      {multiSelectActive && (
        <div className="bg-indigo-950/90 border border-indigo-500/50 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-3">
            <button
              onClick={selectAllVisible}
              className="px-3 py-1.5 rounded-xl bg-indigo-900/90 hover:bg-indigo-800 text-indigo-200 text-xs font-bold border border-indigo-700 flex items-center gap-1.5 cursor-pointer"
            >
              <CheckSquare size={14} />
              Toggle Select Page ({paginatedPortals.length})
            </button>
            <span className="text-xs font-bold text-indigo-200">
              {selectedPortalIds.length} Portals Selected Total
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-indigo-300 font-medium">Set status for selected:</span>
            <button
              disabled={bulkUpdating || selectedPortalIds.length === 0}
              onClick={() => handleBulkUpdateStatus("SIGNED_UP")}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
            >
              Mark as Signed Up
            </button>
            <button
              disabled={bulkUpdating || selectedPortalIds.length === 0}
              onClick={() => handleBulkUpdateStatus("NOT_SIGNED_UP")}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 text-xs font-semibold border border-slate-700 transition-all cursor-pointer"
            >
              Unregistered
            </button>
            <button
              disabled={bulkUpdating || selectedPortalIds.length === 0}
              onClick={() => handleBulkUpdateStatus("IGNORED")}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-400 text-xs font-semibold border border-slate-800 transition-all cursor-pointer"
            >
              Ignored
            </button>
          </div>
        </div>
      )}

      {/* ---------------- CONTROL & FILTERS BAR ---------------- */}
      <div className="space-y-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-md">
        
        {/* Search & Selectors */}
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} className="flex-1 relative">
            <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search companies (e.g. TCS, Amazon, Deloitte, Workday)..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </form>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Account Status Filter */}
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2">
              <UserCheck size={14} className="text-slate-400" />
              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="All" className="bg-slate-900">All Account Statuses</option>
                <option value="SIGNED_UP" className="bg-slate-900">Signed Up</option>
                <option value="CREDENTIALS_SAVED" className="bg-slate-900">Credentials Saved</option>
                <option value="NOT_SIGNED_UP" className="bg-slate-900">Not Signed Up</option>
                <option value="IGNORED" className="bg-slate-900">Ignored</option>
              </select>
            </div>

            {/* Automation Tier Filter */}
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2">
              <Zap size={14} className="text-slate-400" />
              <select
                value={automationFilter}
                onChange={(e) => setAutomationFilter(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="All" className="bg-slate-900">All Automation Tiers</option>
                <option value="SEMI_AUTOMATED" className="bg-slate-900">Auto-Fill / Engine Ready</option>
                <option value="FULLY_AUTOMATED" className="bg-slate-900">Fully Automated Bot</option>
                <option value="MANUAL_GUIDED" className="bg-slate-900">Manual Guided</option>
              </select>
            </div>
          </div>
        </div>

        {/* Industry Category Horizontal Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-slate-800">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap pr-2 flex items-center gap-1">
            <Filter size={12} /> Industry:
          </span>
          {categoryList.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-slate-950 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800"
              }`}
            >
              {cat} {stats?.category_counts?.[cat] ? `(${stats.category_counts[cat]})` : ""}
            </button>
          ))}
        </div>
      </div>

      {/* ---------------- PORTALS GRID / LIST ---------------- */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-4 bg-slate-900 rounded-2xl border border-slate-800">
          <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin" />
          <p className="text-slate-400 text-sm font-semibold">Querying MongoDB for career portals...</p>
        </div>
      ) : portals.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-3 bg-slate-900 rounded-2xl border border-slate-800 text-center">
          <Building2 className="w-12 h-12 text-slate-600" />
          <h3 className="text-lg font-bold text-white">No Portals Found</h3>
          <p className="text-slate-400 text-sm max-w-md">
            No company matching your search filters was found in MongoDB. Try clearing your search query or filters.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginatedPortals.map((portal) => (
              <PortalCard
                key={portal.portal_id}
                portal={portal}
                isSelected={selectedPortalIds.includes(portal.portal_id)}
                multiSelectActive={multiSelectActive}
                isBotRunning={runningBotPortalIds.includes(portal.portal_id)}
                onToggleSelect={toggleSelectPortal}
                onOpenEditModal={openEditModal}
                onTriggerAutoBot={handleTriggerAutoBot}
                onOpenOAuthModal={handleOpenOAuthModal}
              />
            ))}
          </div>

          {/* Pagination Component */}
          <div className="pt-4 border-t border-slate-800">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              onPageChange={(p) => setCurrentPage(p)}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setCurrentPage(1);
              }}
              pageSizeOptions={[12, 24, 48, 96]}
            />
          </div>
        </>
      )}

      {/* ---------------- LIVE BOT LOG DRAWER / MODAL ---------------- */}
      {activeBotLog && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Terminal className="w-5 h-5 text-emerald-400" />
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  Bot Execution Logs: <span className="text-indigo-400">{activeBotLog.company_name}</span>
                </h3>
              </div>
              <button
                onClick={() => setActiveBotLog(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Status indicator */}
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs">
              <span className="text-slate-400 font-medium">Task Status:</span>
              {activeBotLog.status === "RUNNING" && (
                <span className="inline-flex items-center gap-1.5 font-bold text-amber-400 animate-pulse">
                  <RefreshCw size={12} className="animate-spin" /> Playwright Bot Running...
                </span>
              )}
              {activeBotLog.status === "SUCCESS" && (
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                  <CheckCircle2 size={13} /> Completed Successfully
                </span>
              )}
              {activeBotLog.status === "NEEDS_MANUAL" && (
                <span className="inline-flex items-center gap-1.5 font-bold text-amber-400">
                  <AlertTriangle size={13} /> Blocked / Needs Manual Registration
                </span>
              )}
              {activeBotLog.status === "FAILED" && (
                <span className="inline-flex items-center gap-1.5 font-bold text-rose-400">
                  <XCircle size={13} /> Task Failed
                </span>
              )}
            </div>

            {/* Live Terminal Output Window */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-300 h-64 overflow-y-auto space-y-2 scrollbar-thin scrollbar-thumb-slate-800">
              {activeBotLog.logs.map((logLine, idx) => {
                const isOAuth = logLine.includes("🔑") || logLine.includes("OAuth");
                const isOllamaThought = logLine.includes("🧠") || logLine.includes("Ollama");
                const isSuccess = logLine.includes("✅");
                const isWarning = logLine.includes("⚠️");
                const isError = logLine.includes("❌");

                let lineClass = "text-slate-300";
                if (isOAuth) lineClass = "text-purple-300 font-semibold bg-purple-950/40 px-2.5 py-1 rounded border border-purple-800/40 shadow-sm";
                else if (isOllamaThought) lineClass = "text-cyan-300 bg-cyan-950/30 px-2.5 py-1 rounded border border-cyan-800/40 shadow-sm";
                else if (isSuccess) lineClass = "text-emerald-400 font-bold bg-emerald-950/20 px-2 py-0.5 rounded";
                else if (isWarning) lineClass = "text-amber-400 font-medium";
                else if (isError) lineClass = "text-rose-400 font-semibold";

                return (
                  <div key={idx} className={`leading-relaxed ${lineClass}`}>
                    <span className={isOAuth ? "text-purple-400 font-bold" : isOllamaThought ? "text-cyan-400 font-bold" : "text-emerald-400"}>&gt;</span> {logLine}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500 italic">
                {activeBotLog.status === "RUNNING" ? "Polling MongoDB live logs..." : "Task finished."}
              </span>
              <div className="flex items-center gap-2">
                {activeBotLog.logs.some((l) => l.includes("OAuth")) && (
                  <button
                    onClick={() => {
                      const p = portals.find((item) => item.portal_id === activeBotLog.portal_id);
                      if (p) {
                        setActiveBotLog(null);
                        handleOpenOAuthModal(p);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-md shadow-purple-600/30 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={12} className="text-amber-300" />
                    <span>Launch Browser-Act OAuth</span>
                  </button>
                )}
                <button
                  onClick={() => setActiveBotLog(null)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Close Drawer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- EDIT & SIGNUP MODAL (MANUAL) ---------------- */}
      {editingPortal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 my-auto max-h-[92vh] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 p-1.5 flex items-center justify-center overflow-hidden">
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${editingPortal.domain}&sz=64`}
                    alt={editingPortal.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = "none";
                    }}
                  />
                  <Building2 className="w-5 h-5 text-slate-400 hidden" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">{editingPortal.name}</h3>
                  <p className="text-xs font-mono text-slate-400">{editingPortal.domain}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingPortal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Direct Link Banner */}
            <div className="p-3 rounded-xl bg-indigo-950/60 border border-indigo-900 flex items-center justify-between text-xs">
              <span className="text-indigo-200 font-medium">Need to complete signup?</span>
              <a
                href={editingPortal.last_ats_url || editingPortal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1 transition-all"
              >
                Open Career Portal <ExternalLink size={12} />
              </a>
            </div>

            {/* Form */}
            <form onSubmit={handleSavePortalStatus} className="space-y-4">
              {/* Account Status Radio Buttons */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Account Status
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "SIGNED_UP", label: "✅ Signed Up", color: "border-emerald-600 bg-emerald-950/40" },
                    { id: "CREDENTIALS_SAVED", label: "🔐 Credentials Saved", color: "border-indigo-600 bg-indigo-950/40" },
                    { id: "NOT_SIGNED_UP", label: "❌ Not Signed Up", color: "border-slate-800 bg-slate-950" },
                    { id: "IGNORED", label: "🚫 Ignored", color: "border-slate-800 bg-slate-950" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setEditStatus(item.id)}
                      className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-colors cursor-pointer ${
                        editStatus === item.id
                          ? `${item.color} text-white shadow-sm`
                          : "border-slate-800 text-slate-400 bg-slate-950 hover:bg-slate-800"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Authentication Type Toggle */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">
                  Authentication Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditAuthType("CREDENTIALS")}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      editAuthType === "CREDENTIALS"
                        ? "bg-indigo-950/60 border-indigo-500 text-indigo-300 shadow-sm"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-900"
                    }`}
                  >
                    🔑 Password Auth
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditAuthType("OAUTH")}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      editAuthType === "OAUTH"
                        ? "bg-purple-950/60 border-purple-500 text-purple-300 shadow-sm"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-900"
                    }`}
                  >
                    ✨ OAuth / SSO
                  </button>
                </div>
              </div>

              {/* OAuth Provider Selection if OAuth */}
              {editAuthType === "OAUTH" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">
                    OAuth Provider
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {["Google", "LinkedIn", "Microsoft", "Apple", "GitHub", "SSO"].map((prov) => (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => setEditOAuthProvider(prov)}
                        className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                          editOAuthProvider === prov
                            ? "bg-purple-900/60 border-purple-400 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-900"
                        }`}
                      >
                        {prov}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Email Used */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">
                  Email Address Used for Signup
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="e.g. john.doe@gmail.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Username / Handle */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">
                  Username / Profile Handle (Optional)
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  placeholder="e.g. johndoe_dev"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Password Field (only for credentials auth) */}
              {editAuthType !== "OAUTH" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">
                    Account Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Enter or update saved password"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">
                  Notes (2FA details, portal specific info)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Requires mobile OTP authentication, applied via Workday profile."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingPortal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
                >
                  {savingEdit ? "Saving..." : "Save Account Status"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- BROWSER-ACT OAUTH ASSISTANT MODAL ---------------- */}
      {oauthModalPortal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl animate-in fade-in zoom-in-95 relative overflow-hidden flex flex-col max-h-[92vh] my-auto">
            
            {/* Ambient background glow */}
            <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-600/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />

            {/* Modal Header (Fixed at top) */}
            <div className="flex items-start justify-between border-b border-slate-800 px-5 py-4 relative z-20 bg-slate-900/95 backdrop-blur flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-950/80 border border-purple-800/80 p-2 flex items-center justify-center text-purple-300 shadow-inner">
                  <Sparkles className="w-5 h-5 text-amber-400 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white tracking-tight">
                      Browser-Act OAuth Assistant
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-950 text-purple-300 border border-purple-800">
                      Headed Chrome
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 font-mono truncate max-w-xs">
                    {oauthModalPortal.name} ({oauthModalPortal.domain})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOauthModalPortal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 scrollbar-thin scrollbar-thumb-slate-700 relative z-10">
              {/* Direct Link Banner */}
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe size={13} className="text-indigo-400 flex-shrink-0" />
                  <span className="font-mono text-slate-300 truncate text-[11px]" title={oauthModalPortal.last_ats_url || oauthModalPortal.url}>
                    {oauthModalPortal.last_ats_url || oauthModalPortal.url}
                  </span>
                </div>
                <a
                  href={oauthModalPortal.last_ats_url || oauthModalPortal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors flex-shrink-0"
                  title="Open in new tab"
                >
                  <ExternalLink size={12} />
                </a>
              </div>

              {/* Live Scan Join Page Action Banner */}
              <div className="p-3 rounded-2xl bg-gradient-to-r from-purple-950/60 to-indigo-950/60 border border-purple-800/60 flex items-center justify-between gap-3 text-xs shadow-sm">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-purple-200 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-amber-400 flex-shrink-0" />
                    <span>Inspect Portal Join Page</span>
                  </p>
                  <p className="text-[11px] text-purple-300/80 leading-tight truncate">
                    Visits {oauthModalPortal.name} join/signup page to discover exact OAuth buttons & save to DB.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={scanningJoinPage}
                  onClick={() => handleScanJoinPage()}
                  className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-md shadow-purple-600/30 flex-shrink-0 cursor-pointer"
                >
                  {scanningJoinPage ? (
                    <>
                      <RefreshCw size={12} className="animate-spin" />
                      <span>Scanning...</span>
                    </>
                  ) : (
                    <>
                      <Search size={12} />
                      <span>Scan Join Page</span>
                    </>
                  )}
                </button>
              </div>

              {/* Detected Options from Join Page (Stored in DB) */}
              {scanningJoinPage ? (
                <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-700/80 flex items-center justify-between text-xs animate-pulse shadow-sm">
                  <div className="flex items-center gap-2">
                    <RefreshCw size={14} className="text-indigo-400 animate-spin" />
                    <span className="text-indigo-200 font-medium">
                      Visiting {oauthModalPortal.name} join page to inspect OAuth & SSO buttons...
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-indigo-400 bg-indigo-950 px-2 py-0.5 rounded border border-indigo-800">
                    Crawling Page
                  </span>
                </div>
              ) : oauthModalPortal.oauth_options && oauthModalPortal.oauth_options.length > 0 ? (
                <div className="space-y-2 p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-800/60 shadow-inner">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 size={13} className="text-emerald-400" />
                      <span>Detected On {oauthModalPortal.name} Join Page (Stored in DB):</span>
                    </label>
                    <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800">
                      Saved in DB
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {oauthModalPortal.oauth_options.map((opt) => {
                      const isSelected = !customOAuthProvider && selectedOAuthProvider.toLowerCase() === opt.toLowerCase();
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setSelectedOAuthProvider(opt);
                            setCustomOAuthProvider("");
                          }}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                            isSelected
                              ? "bg-emerald-600 text-white border-emerald-400 shadow-md ring-2 ring-emerald-400/40"
                              : "bg-slate-900 text-slate-200 border-slate-700 hover:bg-slate-800 hover:border-emerald-700"
                          }`}
                        >
                          <Sparkles size={12} className="text-amber-300" />
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400 text-[11px]">No OAuth options scanned yet for this company.</span>
                  <button
                    type="button"
                    disabled={scanningJoinPage}
                    onClick={() => handleScanJoinPage()}
                    className="text-xs text-purple-400 font-bold hover:text-purple-300 underline cursor-pointer disabled:opacity-50"
                  >
                    Scan Join Page Now →
                  </button>
                </div>
              )}

              {/* Provider Selection (All Standard Options) */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                  <span>Select or Custom Provider</span>
                  {selectedOAuthProvider && !customOAuthProvider && (
                    <span className="text-[11px] text-indigo-400 font-normal normal-case">
                      Selected: <strong>{selectedOAuthProvider}</strong>
                    </span>
                  )}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "Google", label: "Google", color: "border-red-500/80 bg-red-950/40 text-red-300" },
                    { id: "LinkedIn", label: "LinkedIn", color: "border-blue-500/80 bg-blue-950/40 text-blue-300" },
                    { id: "Microsoft", label: "Microsoft", color: "border-sky-500/80 bg-sky-950/40 text-sky-300" },
                    { id: "Apple", label: "Apple", color: "border-slate-400/80 bg-slate-800/40 text-slate-200" },
                    { id: "Indeed", label: "Indeed", color: "border-indigo-500/80 bg-indigo-950/40 text-indigo-300" },
                    { id: "GitHub", label: "GitHub", color: "border-purple-500/80 bg-purple-950/40 text-purple-300" },
                    { id: "SSO", label: "Enterprise SSO", color: "border-emerald-500/80 bg-emerald-950/40 text-emerald-300" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedOAuthProvider(item.id);
                        setCustomOAuthProvider("");
                      }}
                      className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        !customOAuthProvider && selectedOAuthProvider.toLowerCase() === item.id.toLowerCase()
                          ? `${item.color} ring-2 ring-white/30 shadow-md`
                          : "border-slate-800 text-slate-400 bg-slate-950 hover:bg-slate-800/80"
                      }`}
                    >
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>

                {/* Custom Write-in Provider */}
                <div className="pt-1 flex items-center gap-2">
                  <input
                    type="text"
                    value={customOAuthProvider}
                    onChange={(e) => setCustomOAuthProvider(e.target.value)}
                    placeholder="Or enter custom provider (e.g. Okta, Workday, Yahoo)..."
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                  {customOAuthProvider && (
                    <button
                      type="button"
                      onClick={() => setCustomOAuthProvider("")}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Email Address */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span>Candidate Email for OAuth</span>
                  <span className="text-[11px] text-slate-500 font-normal">Stored in MongoDB</span>
                </label>
                <input
                  type="email"
                  value={oauthEmail}
                  onChange={(e) => setOauthEmail(e.target.value)}
                  placeholder="candidate@gmail.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Optional Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">
                  Notes / Profile Tag
                </label>
                <input
                  type="text"
                  value={oauthNotes}
                  onChange={(e) => setOauthNotes(e.target.value)}
                  placeholder="e.g. Workday account linked via Google Work profile"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Active Browser-Act session notice */}
              {oauthSessionActive && (
                <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-start gap-2 animate-in fade-in">
                  <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-white">Browser Window Opened!</p>
                    <p className="text-[11px] text-emerald-300/90 leading-relaxed">
                      Click <strong className="text-white">"{selectedOAuthProvider}"</strong> in Chrome, authorize the sign-up, then click below to record it in your database.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Fixed Footer with Step 1 & 2 Execution Action Buttons */}
            <div className="px-5 py-4 border-t border-slate-800 space-y-2.5 relative z-20 bg-slate-900/95 backdrop-blur flex-shrink-0">
              {/* Step 1: Open Headed Browser via Browser-Act */}
              <button
                type="button"
                disabled={oauthLaunching}
                onClick={handleLaunchBrowserAct}
                className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                  oauthSessionActive
                    ? "bg-slate-900 border-emerald-800/80 text-emerald-400 hover:bg-slate-850"
                    : "bg-purple-600 hover:bg-purple-500 text-white border-purple-500 shadow-lg shadow-purple-600/30"
                }`}
              >
                {oauthLaunching ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Launching Browser-Act Chrome...</span>
                  </>
                ) : oauthSessionActive ? (
                  <>
                    <CheckCircle2 size={14} className="text-emerald-400" />
                    <span>Browser-Act Chrome Active (Re-Launch if needed)</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} className="text-amber-300" />
                    <span>Step 1: Launch Headed Chrome via Browser-Act</span>
                  </>
                )}
              </button>

              {/* Step 2: Confirm & Record in DB */}
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setOauthModalPortal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={oauthSaving}
                  onClick={handleRecordOAuthSignup}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-emerald-600/30 flex items-center gap-1.5 cursor-pointer"
                >
                  {oauthSaving ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Recording to DB...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Step 2: Confirm & Record OAuth in DB</span>
                    </>
                  )}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
