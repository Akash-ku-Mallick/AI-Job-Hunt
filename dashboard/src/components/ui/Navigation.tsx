"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  Settings2,
  User,
  SearchCode,
  Users,
  UserPlus,
  Calendar,
  Layers,
  Globe,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LogOut,
  Bot,
  Send,
  BarChart3,
  Building2,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAppSelector } from "@/lib/store/hooks";
import { useLogoutMutation } from "@/lib/store/api/authApi";
import toast from "react-hot-toast";
import { useGetHrContactsQuery } from "@/lib/store/api/hrContactsApi";
import { SidebarAiEngineCard, SidebarAiEngineModal } from "./SidebarAiEngine";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  matchPrefixes?: string[];
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "acquisition",
    label: "Acquisition",
    items: [
      { href: "/", label: "Jobs", icon: Briefcase },
      { href: "/scraper", label: "Scraper", icon: SearchCode },
      {
        href: "/jd-automation",
        label: "JD Automation",
        icon: Layers,
        matchPrefixes: ["/jd-automation/"],
      },
      { href: "/automation", label: "Automation", icon: Bot },
    ],
  },
  {
    id: "outreach",
    label: "Outreach & channels",
    items: [
      {
        href: "/hr-pipeline",
        label: "HR Pipeline",
        icon: Users,
        matchPrefixes: ["/hr-pipeline/blocked-source"],
      },
      {
        href: "/hr-pipeline/outreach",
        label: "Cold Outreach",
        icon: Send,
        matchPrefixes: ["/hr-pipeline/outreach/"],
      },
      {
        href: "/agencies",
        label: "Agencies",
        icon: Building2,
        matchPrefixes: ["/agencies/"],
      },
      {
        href: "/referral-program",
        label: "Referral Program",
        icon: UserPlus,
        matchPrefixes: ["/referral-program/"],
      },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    items: [
      {
        href: "/analytics",
        label: "Analytics",
        icon: BarChart3,
        matchPrefixes: ["/analytics/"],
      },
      { href: "/activity", label: "Activity", icon: Calendar },
    ],
  },
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { href: "/profile", label: "Profile", icon: User },
      { href: "/integrations", label: "Portals", icon: Globe },
      { href: "/configs", label: "Configs", icon: Settings2 },
    ],
  },
];

const SIDEBAR_COLLAPSE_KEY = "sidebar-collapsed";
const GROUPS_COLLAPSE_KEY = "nav-collapsed-groups";
const PREFS_EVENT = "nav-prefs-updated";

function isItemActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.href) return true;
  if (!item.matchPrefixes) return false;
  return item.matchPrefixes.some((prefix) => pathname.startsWith(prefix));
}

function subscribePrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(PREFS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PREFS_EVENT, handler);
  };
}

function getSidebarCollapsedSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
  } catch {
    return false;
  }
}

function getCollapsedGroupsSnapshot(): string {
  if (typeof window === "undefined") return "[]";
  try {
    return window.localStorage.getItem(GROUPS_COLLAPSE_KEY) || "[]";
  } catch {
    return "[]";
  }
}

function parseGroupList(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function NavGroupList({
  pathname,
  collapsedRail,
  collapsedGroups,
  onToggleGroup,
  onNavigate,
}: {
  pathname: string;
  collapsedRail: boolean;
  collapsedGroups: string[];
  onToggleGroup: (groupId: string) => void;
  onNavigate?: () => void;
}) {
  return (
    <nav
      aria-label="Primary navigation"
      className="flex-1 flex flex-col gap-4 overflow-y-auto overflow-x-hidden pr-0.5"
    >
      {NAV_GROUPS.map((group, groupIdx) => {
        const hasActiveChild = group.items.some((item) => isItemActive(pathname, item));
        const isGroupClosed = !collapsedRail && collapsedGroups.includes(group.id);

        return (
          <div key={group.id} className="flex flex-col">
            {collapsedRail ? (
              groupIdx > 0 ? (
                <div
                  role="separator"
                  className="h-px bg-white/[0.06] mx-2 mb-2"
                />
              ) : null
            ) : (
              <button
                type="button"
                onClick={() => onToggleGroup(group.id)}
                aria-expanded={!isGroupClosed}
                className="group/hdr flex items-center justify-between h-7 px-2 mb-1 rounded-md text-[12px] font-medium text-[#7a8296] hover:text-[#a3a9b8] hover:bg-white/[0.03] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer select-none"
              >
                <span className="truncate">{group.label}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[11px] font-mono tabular-nums transition-opacity duration-150 ${
                      isGroupClosed
                        ? "opacity-100 text-[#7a8296]"
                        : "opacity-0 group-hover/hdr:opacity-100 text-[#7a8296]"
                    }`}
                  >
                    {group.items.length}
                  </span>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.5}
                    className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isGroupClosed ? "-rotate-90" : "rotate-0"
                    }`}
                  />
                </span>
              </button>
            )}

            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isGroupClosed
                  ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                  : "grid-rows-[1fr] opacity-100"
              }`}
            >
              <div className="overflow-hidden flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(pathname, item);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`group/item relative flex items-center h-8 rounded-lg text-[13px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/60 ${
                        collapsedRail ? "justify-center px-0" : "px-2 gap-2"
                      } ${
                        active
                          ? "bg-[#1a1e28] text-[#eef0f5] border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                          : "text-[#a3a9b8] hover:text-[#eef0f5] hover:bg-white/[0.04] border border-transparent"
                      }`}
                    >
                      <span className="shrink-0 w-4 h-4 flex items-center justify-center">
                        <Icon
                          size={16}
                          strokeWidth={1.5}
                          className={
                            active
                              ? "text-blue-400"
                              : "text-[#7a8296] group-hover/item:text-[#a3a9b8] transition-colors duration-150"
                          }
                        />
                      </span>

                      {!collapsedRail && (
                        <span className="truncate leading-5">{item.label}</span>
                      )}

                      {collapsedRail && (
                        <span
                          role="tooltip"
                          className="pointer-events-none fixed left-[68px] px-2.5 py-1 rounded-md bg-[#11141c] border border-white/[0.1] text-[12px] font-medium text-[#eef0f5] shadow-md opacity-0 translate-x-[-4px] group-hover/item:opacity-100 group-hover/item:translate-x-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap z-50"
                        >
                          {item.label}
                          <span className="ml-1.5 text-[11px] font-normal text-[#7a8296]">
                            {group.label}
                          </span>
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>

            {isGroupClosed && hasActiveChild && (
              <Link
                href={
                  group.items.find((i) => isItemActive(pathname, i))?.href ??
                  group.items[0].href
                }
                onClick={onNavigate}
                className="flex items-center justify-between h-8 px-2 rounded-lg bg-[#1a1e28] text-[#eef0f5] border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-[13px] font-medium"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                  <span className="truncate">
                    {group.items.find((i) => isItemActive(pathname, i))?.label}
                  </span>
                </span>
              </Link>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export default function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: hrData } = useGetHrContactsQuery({ limit: 1 });
  const dbConnected = hrData ? Boolean(hrData.dbConnected) : true;

  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);

  const isCollapsed = useSyncExternalStore(
    subscribePrefs,
    getSidebarCollapsedSnapshot,
    () => false
  );
  const collapsedGroupsRaw = useSyncExternalStore(
    subscribePrefs,
    getCollapsedGroupsSnapshot,
    () => "[]"
  );
  const collapsedGroups = parseGroupList(collapsedGroupsRaw);

  const { user } = useAppSelector((state) => state.auth);
  const [logoutApi] = useLogoutMutation();

  const toggleCollapse = useCallback(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(!isCollapsed));
      window.dispatchEvent(new Event(PREFS_EVENT));
    } catch {
      // ignore storage errors
    }
  }, [isCollapsed]);

  const toggleGroup = useCallback(
    (groupId: string) => {
      const next = collapsedGroups.includes(groupId)
        ? collapsedGroups.filter((id) => id !== groupId)
        : [...collapsedGroups, groupId];
      try {
        window.localStorage.setItem(GROUPS_COLLAPSE_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(PREFS_EVENT));
      } catch {
        // ignore storage errors
      }
    },
    [collapsedGroups]
  );

  const closeMobileSidebar = useCallback(() => {
    setIsMobileOpen(false);
  }, []);

  useEffect(() => {
    if (!isMobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileOpen]);

  const handleLogout = () => {
    logoutApi();
    toast.success("Logged out");
    router.push("/login");
  };

  return (
    <>
      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-40 w-full h-14 flex items-center justify-between bg-[#07080d] border-b border-white/[0.08] px-4">
        <Link href="/" className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-[#11141c] border border-white/[0.08] flex items-center justify-center shrink-0">
            <Layers size={16} strokeWidth={1.5} className="text-blue-400" />
          </span>
          <span className="font-medium text-[#eef0f5] text-[15px] tracking-normal">
            Job Hunt Agent
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <span
            className={`w-2 h-2 rounded-full ${dbConnected ? "bg-[#4cc38a]" : "bg-amber-400"}`}
            title={dbConnected ? "Database online" : "Local mode"}
          />
          <button
            type="button"
            onClick={() => setIsMobileOpen((v) => !v)}
            className="w-8 h-8 rounded-lg bg-[#11141c] border border-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            aria-label={isMobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileOpen}
          >
            {isMobileOpen ? (
              <X size={16} strokeWidth={1.5} />
            ) : (
              <Menu size={16} strokeWidth={1.5} />
            )}
          </button>
        </div>
      </header>

      {/* Mobile drawer backdrop */}
      {isMobileOpen && (
        <div
          onClick={closeMobileSidebar}
          aria-hidden="true"
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-200"
        />
      )}

      {/* Mobile slide-over drawer */}
      <aside
        aria-label="Mobile navigation"
        className={`md:hidden fixed top-0 bottom-0 left-0 z-50 w-68 bg-[#07080d] border-r border-white/[0.08] flex flex-col p-4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
          <Link
            href="/"
            onClick={closeMobileSidebar}
            className="flex items-center gap-2"
          >
            <span className="w-7 h-7 rounded-lg bg-[#11141c] border border-white/[0.08] flex items-center justify-center shrink-0">
              <Layers size={16} strokeWidth={1.5} className="text-blue-400" />
            </span>
            <span className="font-medium text-[#eef0f5] text-[15px]">
              Job Hunt Agent
            </span>
          </Link>
          <button
            type="button"
            onClick={closeMobileSidebar}
            className="w-8 h-8 rounded-lg text-[#7a8296] hover:text-[#eef0f5] hover:bg-white/[0.04] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <NavGroupList
          pathname={pathname}
          collapsedRail={false}
          collapsedGroups={collapsedGroups}
          onToggleGroup={toggleGroup}
          onNavigate={closeMobileSidebar}
        />

        <div className="pt-3 mt-4 border-t border-white/[0.08] space-y-3">
          {user && isMobileOpen && <SidebarAiEngineCard onNavigate={closeMobileSidebar} />}
          {user && (
            <div className="flex items-center justify-between p-2 rounded-lg bg-[#11141c] border border-white/[0.08]">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#1a1e28] border border-white/[0.08] flex items-center justify-center text-[12px] font-medium text-[#eef0f5] shrink-0">
                  {user.name ? user.name.charAt(0).toUpperCase() : "U"}
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#eef0f5] truncate leading-4">
                    {user.name || "User"}
                  </p>
                  <p className="text-[12px] text-[#7a8296] truncate leading-4">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-7 h-7 rounded-md text-[#7a8296] hover:text-[#e5484d] hover:bg-white/[0.04] flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={15} strokeWidth={1.5} />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between px-2 text-[12px] font-mono text-[#7a8296] tabular-nums">
            <span className="flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full ${dbConnected ? "bg-[#4cc38a]" : "bg-amber-400"}`}
              />
              {dbConnected ? "Database online" : "Local mode"}
            </span>
            <span>v2.1</span>
          </div>
        </div>
      </aside>

      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 min-h-screen bg-[#07080d] border-r border-white/[0.08] px-3 py-4 relative z-30 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed ? "w-16" : "w-60"
        }`}
      >
        {/* Rail collapse toggle */}
        <button
          type="button"
          onClick={toggleCollapse}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-5 w-6 h-6 rounded-full bg-[#11141c] border border-white/[0.1] text-[#a3a9b8] hover:text-[#eef0f5] hover:border-white/[0.2] flex items-center justify-center transition-colors duration-150 cursor-pointer z-50"
        >
          {isCollapsed ? (
            <ChevronRight size={13} strokeWidth={1.5} />
          ) : (
            <ChevronLeft size={13} strokeWidth={1.5} />
          )}
        </button>

        {/* Brand row */}
        <div className={`flex items-center mb-4 ${isCollapsed ? "justify-center" : "px-2"}`}>
          <Link href="/" className="flex items-center gap-2 overflow-hidden">
            <span className="w-7 h-7 rounded-lg bg-[#11141c] border border-white/[0.08] flex items-center justify-center shrink-0">
              <Layers size={16} strokeWidth={1.5} className="text-blue-400" />
            </span>

            {!isCollapsed && (
              <div className="min-w-0">
                <span className="font-medium text-[#eef0f5] text-[15px] leading-4 whitespace-nowrap block">
                  Job Hunt Agent
                </span>
                <span className="text-[12px] text-[#7a8296] font-mono leading-4 block">
                  Autonomous dispatch
                </span>
              </div>
            )}
          </Link>
        </div>

        {/* Grouped & collapsible navigation */}
        <NavGroupList
          pathname={pathname}
          collapsedRail={isCollapsed}
          collapsedGroups={collapsedGroups}
          onToggleGroup={toggleGroup}
        />

        {/* Global AI Engine Queue & Credits */}
        {user && (
          <div className="border-t border-white/[0.08] pt-3 mt-3">
            <SidebarAiEngineCard collapsed={isCollapsed} />
          </div>
        )}

        {/* User footer */}
        {user && (
          <div className="border-t border-white/[0.08] pt-3 mt-3">
            {isCollapsed ? (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-8 h-8 rounded-lg bg-[#11141c] border border-white/[0.08] text-[#7a8296] hover:text-[#e5484d] flex items-center justify-center transition-colors duration-150 cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={16} strokeWidth={1.5} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-2 rounded-lg bg-[#11141c] border border-white/[0.08]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-md bg-[#1a1e28] border border-white/[0.08] flex items-center justify-center font-medium text-[#eef0f5] text-[12px] shrink-0">
                    {user.name ? user.name.charAt(0).toUpperCase() : "U"}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#eef0f5] truncate leading-4">
                      {user.name || "User"}
                    </p>
                    <p className="text-[12px] text-[#7a8296] truncate leading-4">
                      {user.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-7 h-7 rounded-md text-[#7a8296] hover:text-[#e5484d] hover:bg-white/[0.04] flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Database heartbeat status */}
        <div className="border-t border-white/[0.08] pt-3 mt-3">
          {isCollapsed ? (
            <div className="flex justify-center">
              <span
                className={`w-2 h-2 rounded-full ${dbConnected ? "bg-[#4cc38a]" : "bg-amber-400"}`}
                title={dbConnected ? "Database online" : "Local mode"}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between px-2 text-[12px] font-mono text-[#7a8296] tabular-nums">
              <span className="flex items-center gap-2">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${dbConnected ? "bg-[#4cc38a]" : "bg-amber-400"}`}
                />
                <span>{dbConnected ? "Database online" : "Local mode"}</span>
              </span>
              <span>M3</span>
            </div>
          )}
        </div>
      </aside>

      {user && <SidebarAiEngineModal />}
    </>
  );
}
