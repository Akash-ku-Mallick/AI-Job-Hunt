"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  Bot,
  Globe,
  Loader2,
  Mail,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";

type TabId = "sources" | "ai" | "reports" | "outreach";

type PanelId =
  | "linkedin"
  | "indeed"
  | "hirist"
  | "naukri"
  | "wellfound"
  | "greenhouse"
  | "all-sources"
  | "prompt"
  | "visualizer"
  | "all-ai"
  | "notifications"
  | "template"
  | "samples"
  | "offers"
  | "all-outreach";

interface PanelMeta {
  id: PanelId;
  tab: TabId;
  label: string;
  keywords: string;
  description: string;
}

interface TabMeta {
  id: TabId;
  label: string;
  icon: LucideIcon;
  count: number;
  defaultPanel: PanelId;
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

const LinkedInConfigurator = dynamic(() => import("@/components/ui/LinkedInConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="LinkedIn search rules" />,
});
const IndeedConfigurator = dynamic(() => import("@/components/ui/IndeedConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Indeed search config" />,
});
const HiristConfigurator = dynamic(() => import("@/components/ui/HiristConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Hirist.tech search config" />,
});
const NaukriConfigurator = dynamic(() => import("@/components/ui/NaukriConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Naukri.com search config" />,
});
const WellfoundConfigurator = dynamic(() => import("@/components/ui/WellfoundConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Wellfound GraphQL config" />,
});
const GreenhouseConfigurator = dynamic(() => import("@/components/ui/GreenhouseConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="MyGreenhouse search config" />,
});
const AIPromptConfigurator = dynamic(() => import("@/components/ui/AIPromptConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="AI outreach system prompt" />,
});
const PipelineVisualizerConfigurator = dynamic(
  () => import("@/components/ui/PipelineVisualizerConfigurator"),
  {
    ssr: false,
    loading: () => <DynamicPanelFallback label="Pipeline execution visualizer" />,
  }
);
const NotificationsPushConfigurator = dynamic(
  () => import("@/components/ui/NotificationsPushConfigurator"),
  {
    ssr: false,
    loading: () => <DynamicPanelFallback label="Run reports, tunnel & push alerts" />,
  }
);
const TemplateConfigurator = dynamic(() => import("@/components/ui/TemplateConfigurator"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Outreach email template" />,
});
const WritingSamplesConfigurator = dynamic(
  () => import("@/components/ui/WritingSamplesConfigurator"),
  {
    ssr: false,
    loading: () => <DynamicPanelFallback label="Writing samples" />,
  }
);
const OffersTracker = dynamic(() => import("@/components/ui/OffersTracker"), {
  ssr: false,
  loading: () => <DynamicPanelFallback label="Correspondence tracker" />,
});

const TABS: TabMeta[] = [
  { id: "sources", label: "Sources", icon: Globe, count: 6, defaultPanel: "linkedin" },
  { id: "ai", label: "AI & Pipeline", icon: Bot, count: 2, defaultPanel: "all-ai" },
  { id: "reports", label: "Reports & Alerts", icon: Bell, count: 1, defaultPanel: "notifications" },
  { id: "outreach", label: "Outreach", icon: Mail, count: 3, defaultPanel: "template" },
];

const PANELS: PanelMeta[] = [
  {
    id: "linkedin",
    tab: "sources",
    label: "LinkedIn",
    keywords: "linkedin f_wt location multi-search rules",
    description: "Multi-location search targets and AI rules",
  },
  {
    id: "indeed",
    tab: "sources",
    label: "Indeed",
    keywords: "indeed international multi-country domains remote",
    description: "Regional portals and international remote roles",
  },
  {
    id: "hirist",
    tab: "sources",
    label: "Hirist",
    keywords: "hirist tech india custom url experience",
    description: "Direct search URL override and experience bounds",
  },
  {
    id: "naukri",
    tab: "sources",
    label: "Naukri",
    keywords: "naukri freshness salary lpa india single query",
    description: "Multi-city query, freshness, and LPA floor",
  },
  {
    id: "wellfound",
    tab: "sources",
    label: "Wellfound",
    keywords: "wellfound angellist graphql tag startup",
    description: "Startup role, skill, and GraphQL location tags",
  },
  {
    id: "greenhouse",
    tab: "sources",
    label: "Greenhouse",
    keywords: "greenhouse mygreenhouse ats work_type browser",
    description: "ATS aggregator search URL and employment chips",
  },
  {
    id: "all-sources",
    tab: "sources",
    label: "All (6)",
    keywords: "all sources boards scrapers overview",
    description: "Render all six scraper configurations together",
  },
  {
    id: "all-ai",
    tab: "ai",
    label: "All (2)",
    keywords: "all ai pipeline overview",
    description: "System prompt and execution visualizer",
  },
  {
    id: "prompt",
    tab: "ai",
    label: "System prompt",
    keywords: "ai prompt refiner system instruction outbox",
    description: "Email drafting and outbox refinement instructions",
  },
  {
    id: "visualizer",
    tab: "ai",
    label: "Pipeline visualizer",
    keywords: "visualizer terminal 2d office split speed speech bubbles",
    description: "Overview runner layout, speed, and log strip",
  },
  {
    id: "notifications",
    tab: "reports",
    label: "Tunnel, Telegram & FCM",
    keywords: "notifications fcm firebase push telegram tunnel cloudflared html reports",
    description: "Quick Tunnel hosting, FCM pairing, and report cleanup",
  },
  {
    id: "template",
    tab: "outreach",
    label: "Email template",
    keywords: "template outreach subject body variables refine",
    description: "HR outreach subject, body variables, and AI refine",
  },
  {
    id: "samples",
    tab: "outreach",
    label: "Writing samples",
    keywords: "writing samples tone voice style profile",
    description: "Reference samples for matching your personal tone",
  },
  {
    id: "offers",
    tab: "outreach",
    label: "Correspondence",
    keywords: "offers correspondence interview rejection tracker inbox",
    description: "Parsed recruiter replies, interviews, and offers",
  },
  {
    id: "all-outreach",
    tab: "outreach",
    label: "All (3)",
    keywords: "all outreach template samples correspondence",
    description: "Template, writing samples, and correspondence together",
  },
];

const JUMPABLE_PANELS = PANELS.filter(
  (p) => !p.id.startsWith("all-")
);

function parseRouteSelection(searchParams: ReturnType<typeof useSearchParams>): {
  tab: TabId;
  panel: PanelId;
} {
  const rawTab = (searchParams.get("tab") || "").toLowerCase();
  const rawSection = (searchParams.get("section") || "").toLowerCase();
  const rawPanel = (searchParams.get("panel") || "").toLowerCase();

  // Support deep links like ?section=notifications or ?panel=naukri
  const lookup = (rawPanel || rawSection) as PanelId;
  const matchedPanel = PANELS.find((p) => p.id === lookup);
  if (matchedPanel) {
    return { tab: matchedPanel.tab, panel: matchedPanel.id };
  }

  const matchedTab = TABS.find((t) => t.id === rawTab);
  if (matchedTab) {
    return { tab: matchedTab.id, panel: matchedTab.defaultPanel };
  }

  return { tab: "sources", panel: "linkedin" };
}

export default function ConfigsWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { tab: activeTab, panel: activePanel } = useMemo(
    () => parseRouteSelection(searchParams),
    [searchParams]
  );

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const navigateTo = useCallback(
    (tab: TabId, panel?: PanelId) => {
      const targetTab = TABS.find((t) => t.id === tab) ?? TABS[0];
      const nextPanel = panel ?? targetTab.defaultPanel;
      const params = new URLSearchParams(searchParams.toString());
      params.delete("section");
      params.set("tab", targetTab.id);
      params.set("panel", nextPanel);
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
    return JUMPABLE_PANELS.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  const tabPanels = useMemo(
    () => PANELS.filter((p) => p.tab === activeTab),
    [activeTab]
  );

  const handleJump = (panel: PanelMeta) => {
    navigateTo(panel.tab, panel.id);
    setQuery("");
    setSearchFocused(false);
    searchInputRef.current?.blur();
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Category Navigation Bar */}
      <div className="border-b border-white/[0.07] bg-[#0f121a] px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-3 py-2.5">
          <nav
            role="tablist"
            aria-label="Configuration categories"
            className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0"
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
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      selected ? "text-[#a3a9b8]" : "text-[#7a8296]"
                    }`}
                  >
                    {t.count}
                  </span>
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

          {/* Quick Config Jump Input */}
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
              aria-label="Jump to configuration section"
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
              <div className="absolute right-0 left-0 mt-1.5 z-30 rounded-xl bg-[#121622] border border-white/[0.1] shadow-lg overflow-hidden">
                {searchMatches.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-[#7a8296]">
                    No matching sections
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.06] max-h-64 overflow-y-auto">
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
                            className="w-full text-left px-3 py-2 hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-2 cursor-pointer"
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
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Sub-section Selector (when category has >1 item) */}
          {tabPanels.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Section items"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#121622] border border-white/[0.08]"
              >
                {tabPanels.map((p) => {
                  const selected = activePanel === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => navigateTo(activeTab, p.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? "bg-[#1a1f2e] text-[#eef0f5] border border-white/[0.08]"
                          : "text-[#a3a9b8] hover:text-[#eef0f5] border border-transparent"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <p className="text-xs text-[#7a8296] hidden sm:block">
                {tabPanels.find((p) => p.id === activePanel)?.description}
              </p>
            </div>
          )}

          {/* Lazy-Mounted Tab Content */}
          {activeTab === "sources" && (
            activePanel === "all-sources" ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                <LinkedInConfigurator />
                <IndeedConfigurator />
                <HiristConfigurator />
                <NaukriConfigurator />
                <WellfoundConfigurator />
                <GreenhouseConfigurator />
              </div>
            ) : (
              <div>
                {activePanel === "linkedin" && <LinkedInConfigurator />}
                {activePanel === "indeed" && <IndeedConfigurator />}
                {activePanel === "hirist" && <HiristConfigurator />}
                {activePanel === "naukri" && <NaukriConfigurator />}
                {activePanel === "wellfound" && <WellfoundConfigurator />}
                {activePanel === "greenhouse" && <GreenhouseConfigurator />}
              </div>
            )
          )}

          {activeTab === "ai" && (
            activePanel === "all-ai" ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                <AIPromptConfigurator />
                <PipelineVisualizerConfigurator />
              </div>
            ) : (
              <div>
                {activePanel === "prompt" && <AIPromptConfigurator />}
                {activePanel === "visualizer" && <PipelineVisualizerConfigurator />}
              </div>
            )
          )}

          {activeTab === "reports" && <NotificationsPushConfigurator />}

          {activeTab === "outreach" && (
            activePanel === "all-outreach" ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                  <TemplateConfigurator />
                  <WritingSamplesConfigurator />
                </div>
                <OffersTracker />
              </div>
            ) : (
              <div>
                {activePanel === "template" && <TemplateConfigurator />}
                {activePanel === "samples" && <WritingSamplesConfigurator />}
                {activePanel === "offers" && <OffersTracker />}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
