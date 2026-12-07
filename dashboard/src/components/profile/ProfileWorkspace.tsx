"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  FileText,
  Inbox,
  Loader2,
  Mail,
  Search,
  ShieldAlert,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import toast from "react-hot-toast";

import type { ProfileData } from "@/lib/store/api/profileApi";

type TabId = "identity" | "resume" | "smtp" | "inbound" | "access";

interface TabMeta {
  id: TabId;
  label: string;
  icon: LucideIcon;
  description: string;
}

interface JumpTarget {
  id: string;
  tab: TabId;
  label: string;
  keywords: string;
  description: string;
}

function DynamicPanelFallback({ label }: { label: string }) {
  return (
    <div
      className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 space-y-4"
      aria-busy="true"
      aria-label={`Loading ${label}`}
    >
      <div className="flex items-center gap-3 border-b border-white/[0.06] pb-4">
        <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] flex items-center justify-center shrink-0">
          <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-blue-400" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <div className="text-sm font-medium text-[#eef0f5]">{label}</div>
          <div className="text-xs font-mono text-[#7a8296]">Loading module and configuration</div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="h-14 rounded-xl bg-[#0d1018] border border-white/[0.06]" />
        <div className="h-14 rounded-xl bg-[#0d1018] border border-white/[0.06]" />
      </div>
    </div>
  );
}

const CandidateProfilePanel = dynamic(() => import("./CandidateProfilePanel"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Candidate details" />,
});

const ResumeManager = dynamic(() => import("@/components/ui/ResumeManager"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Resume & document storage" />,
});

const EmailConfigurator = dynamic(() => import("@/components/ui/EmailConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Outbound SMTP transporter" />,
});

const InboundConfigurator = dynamic(() => import("@/components/ui/InboundConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Inbound email & Telegram alerts" />,
});

const AccountAccessPanel = dynamic(() => import("./AccountAccessPanel"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Account access & deletion" />,
});

const TABS: TabMeta[] = [
  {
    id: "identity",
    label: "Candidate details",
    icon: User,
    description: "Name, contact metadata, and social links used in AI outreach",
  },
  {
    id: "resume",
    label: "Resume & CV",
    icon: FileText,
    description: "Master PDF upload, preview, and AI profile extraction",
  },
  {
    id: "smtp",
    label: "Outbound SMTP",
    icon: Mail,
    description: "Sender email credentials and SMTP connection verification",
  },
  {
    id: "inbound",
    label: "Inbound & Telegram",
    icon: Inbox,
    description: "OAuth2 / IMAP reply polling and Telegram bot notifications",
  },
  {
    id: "access",
    label: "Account & access",
    icon: ShieldAlert,
    description: "Remove sign-in access while keeping data, or permanently delete your account",
  },
];

const JUMP_TARGETS: JumpTarget[] = [
  {
    id: "candidate",
    tab: "identity",
    label: "Candidate details",
    keywords: "name email phone location linkedin github extract profile",
    description: "Contact fields and CV-to-profile sync",
  },
  {
    id: "cv",
    tab: "resume",
    label: "Resume & CV storage",
    keywords: "pdf cloudinary resume upload replace delete extract",
    description: "Master PDF storage and thumbnail preview",
  },
  {
    id: "smtp",
    tab: "smtp",
    label: "Outbound SMTP",
    keywords: "smtp gmail outlook password sender transporter test",
    description: "Email sending credentials and connection test",
  },
  {
    id: "inbound-watcher",
    tab: "inbound",
    label: "Inbound email watcher",
    keywords: "inbound imap oauth2 gmail reply poll recruiter watcher",
    description: "OAuth2 tokens, IMAP polling, and reply parsing",
  },
  {
    id: "telegram",
    tab: "inbound",
    label: "Telegram bot alerts",
    keywords: "telegram bot token chat id alerts notification test",
    description: "Bot token pairing and recruiter alert delivery",
  },
  {
    id: "account-access",
    tab: "access",
    label: "Account access & deletion",
    keywords: "delete remove account deactivate revoke access keep data purge wipe",
    description: "Remove platform access or delete your account permanently",
  },
];

function parseTabSelection(searchParams: ReturnType<typeof useSearchParams>): TabId {
  const rawTab = (searchParams.get("tab") || searchParams.get("section") || "").toLowerCase();

  if (rawTab === "resume" || rawTab === "cv") return "resume";
  if (rawTab === "smtp" || rawTab === "email") return "smtp";
  if (rawTab === "inbound" || rawTab === "telegram" || rawTab === "oauth") return "inbound";
  if (rawTab === "access" || rawTab === "delete" || rawTab === "account" || rawTab === "account-access") return "access";
  if (rawTab === "identity" || rawTab === "candidate" || rawTab === "profile") return "identity";

  // OAuth redirects from /api/email/oauth land on /profile?oauth_success=... or ?oauth_error=...
  if (searchParams.has("oauth_success") || searchParams.has("oauth_error")) {
    return "inbound";
  }

  return "identity";
}

export default function ProfileWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeTab = useMemo(() => parseTabSelection(searchParams), [searchParams]);

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [extractedDraft, setExtractedDraft] = useState<Partial<ProfileData> | null>(null);

  const navigateTo = useCallback(
    (tab: TabId) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("section");
      params.delete("oauth_success");
      params.delete("oauth_error");
      params.set("tab", tab);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return JUMP_TARGETS.filter(
      (target) =>
        target.label.toLowerCase().includes(q) ||
        target.description.toLowerCase().includes(q) ||
        target.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  const handleJump = (target: JumpTarget) => {
    navigateTo(target.tab);
    setQuery("");
    setSearchFocused(false);
    searchInputRef.current?.blur();
  };

  const handleResumeExtracted = useCallback(
    (data: Partial<ProfileData>) => {
      setExtractedDraft(data);
      navigateTo("identity");
      toast.success("CV parsed. Review details and save your profile.");
    },
    [navigateTo]
  );

  const activeTabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Category Navigation Bar */}
      <div className="border-b border-white/[0.07] bg-[#0f121a] px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-3 py-2.5">
          <nav
            role="tablist"
            aria-label="Profile sections"
            className="flex items-center gap-1 overflow-x-auto overflow-y-hidden -my-2.5 py-2.5 scrollbar-none min-w-0"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => navigateTo(t.id)}
                  className={`relative shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? "bg-[#1a1f2e] text-[#eef0f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-[#a3a9b8] hover:text-[#eef0f5] hover:bg-white/[0.03]"
                  }`}
                >
                  <Icon
                    size={15}
                    strokeWidth={1.5}
                    className={selected ? "text-blue-400" : "text-[#7a8296]"}
                  />
                  <span>{t.label}</span>
                  {t.id === "identity" && extractedDraft && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                  )}
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2 -bottom-2.5 h-0.5 rounded-full bg-blue-500"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Jump Input */}
          <div className="relative w-full md:w-64 shrink-0">
            <Search
              size={14}
              strokeWidth={1.5}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7a8296] pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  searchInputRef.current?.blur();
                } else if (e.key === "Enter" && searchMatches.length > 0) {
                  e.preventDefault();
                  handleJump(searchMatches[0]);
                }
              }}
              aria-label="Jump to profile setting"
              placeholder="Jump to setting"
              className="w-full h-9 pl-8 pr-12 rounded-lg bg-[#141720] border border-white/[0.08] focus:border-blue-500/60 text-xs text-[#eef0f5] placeholder:text-[#7a8296] focus:outline-none transition-colors"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7a8296] hover:text-[#eef0f5] cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            ) : (
              <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[#1a1f2e] border border-white/[0.08] font-mono text-[10px] text-[#7a8296] pointer-events-none">
                /
              </kbd>
            )}

            {searchFocused && query.trim().length > 0 && (
              <div className="absolute right-0 left-0 md:left-auto md:w-80 mt-1.5 z-30 rounded-xl bg-[#121622] border border-white/[0.1] shadow-lg overflow-hidden">
                {searchMatches.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-[#7a8296]">No matching sections</div>
                ) : (
                  <ul className="divide-y divide-white/[0.06]">
                    {searchMatches.map((m) => {
                      const parentTab = TABS.find((t) => t.id === m.tab);
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleJump(m);
                            }}
                            className="w-full text-left px-3 py-2.5 hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#eef0f5] truncate">
                                {m.label}
                              </div>
                              <div className="text-[11px] text-[#7a8296] truncate">
                                {m.description}
                              </div>
                            </div>
                            <span className="shrink-0 text-[10px] font-mono text-[#7a8296]">
                              {parentTab?.label}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-4">
          <p className="text-xs text-[#7a8296]">{activeTabMeta.description}</p>

          {activeTab === "identity" && (
            <CandidateProfilePanel
              extractedDraft={extractedDraft}
              onClearExtractedDraft={() => setExtractedDraft(null)}
            />
          )}

          {activeTab === "resume" && <ResumeManager onProfileExtracted={handleResumeExtracted} />}

          {activeTab === "smtp" && <EmailConfigurator />}

          {activeTab === "inbound" && <InboundConfigurator />}

          {activeTab === "access" && <AccountAccessPanel />}
        </div>
      </div>
    </div>
  );
}
