"use client";

import { useCallback, useMemo, useState } from "react";
import {
  BarChart3,
  Building2,
  ExternalLink,
  Loader2,
  Mail,
  MessageCircle,
  NotebookPen,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import DarkSelect from "@/components/ui/DarkSelect";
import PageHeader from "@/components/ui/PageHeader";
import type {
  AgencyRecord,
  AgencyRegistrationStatus,
  AgencyStaffContact,
  AgencyStatus,
} from "@/lib/agencies/constants";
import {
  useDeleteAgencyMutation,
  useGetAgenciesQuery,
  useGetAgencyAnalyticsQuery,
  useGetAgencyWorkspaceQuery,
  useUpdateAgencyMutation,
} from "@/lib/store/api/agenciesApi";
import { useRunEmailThreadActionMutation } from "@/lib/store/api/emailThreadsApi";
import AgencyAnalyticsView from "./AgencyAnalyticsView";
import AgencyEmailWorkspace from "./AgencyEmailWorkspace";
import AgencyNotebookPanel from "./AgencyNotebookPanel";
import AgencyStaffPanel from "./AgencyStaffPanel";
import CreateAgencyModal from "./CreateAgencyModal";

type TopView = "workspaces" | "analytics";
type WorkspaceTab = "staff" | "email" | "notebook";

const REG_STATUS_LABELS: { value: AgencyRegistrationStatus; label: string }[] = [
  { value: "NOT_STARTED", label: "Portal: Not Started" },
  { value: "REGISTERED", label: "Portal: Registered" },
  { value: "CV_SUBMITTED", label: "Portal: CV Submitted" },
];

const AGENCY_STAGE_LABELS: { value: AgencyStatus; label: string }[] = [
  { value: "target", label: "Stage: Target" },
  { value: "registered", label: "Stage: Registered" },
  { value: "outreach_active", label: "Stage: Outreach Active" },
  { value: "interviewing", label: "Stage: Interviewing" },
  { value: "paused", label: "Stage: Paused" },
];

export default function AgencyWorkspaceShell() {
  const [topView, setTopView] = useState<TopView>("workspaces");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("staff");

  const [selectedId, setSelectedId] = useState<string>("");
  const [agencySearch, setAgencySearch] = useState("");
  const [selectedContact, setSelectedContact] = useState<AgencyStaffContact | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [patchingAgency, setPatchingAgency] = useState(false);

  const {
    data: agenciesData,
    isLoading: loadingList,
    refetch: refetchAgencies,
  } = useGetAgenciesQuery();

  const agencies = useMemo<AgencyRecord[]>(
    () => agenciesData?.agencies ?? [],
    [agenciesData]
  );

  const effectiveSelectedId = useMemo(() => {
    if (selectedId && agencies.some((a) => a._id === selectedId)) return selectedId;
    return agencies[0]?._id || "";
  }, [agencies, selectedId]);

  const {
    data: workspace,
    isFetching: loadingWorkspace,
    refetch: refetchWorkspace,
  } = useGetAgencyWorkspaceQuery(effectiveSelectedId, {
    skip: !effectiveSelectedId,
  });

  const {
    data: analyticsData,
    isFetching: loadingAnalytics,
    refetch: refetchAnalytics,
  } = useGetAgencyAnalyticsQuery();

  const analytics = analyticsData ?? null;

  const [updateAgency, { isLoading: updatingAgency }] = useUpdateAgencyMutation();
  const [deleteAgency, { isLoading: deletingAgency }] = useDeleteAgencyMutation();
  const [runEmailThreadAction, { isLoading: syncingAll }] = useRunEmailThreadActionMutation();

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refetchAgencies(),
      effectiveSelectedId ? refetchWorkspace() : Promise.resolve(),
      refetchAnalytics(),
    ]);
  }, [refetchAgencies, refetchWorkspace, refetchAnalytics, effectiveSelectedId]);

  const filteredAgencies = useMemo(() => {
    const q = agencySearch.trim().toLowerCase();
    if (!q) return agencies;
    return agencies.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.domains.some((d) => d.toLowerCase().includes(q)) ||
        a.locations.some((l) => l.toLowerCase().includes(q))
    );
  }, [agencies, agencySearch]);

  const handlePatchAgency = async (patch: Record<string, unknown>) => {
    if (!workspace?.agency?._id) return;
    setPatchingAgency(true);
    try {
      await updateAgency({ id: workspace.agency._id, patch }).unwrap();
      toast.success("Updated agency status.");
      await refreshAll();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Update failed");
      toast.error(msg);
    } finally {
      setPatchingAgency(false);
    }
  };

  const handleDeleteAgency = async () => {
    if (!workspace?.agency?._id) return;
    if (!window.confirm(`Remove "${workspace.agency.name}" and its notebook entries? (HR contacts in the shared pool are preserved.)`)) {
      return;
    }
    try {
      await deleteAgency(workspace.agency._id).unwrap();
      toast.success(`Removed ${workspace.agency.name}`);
      setSelectedId("");
      await Promise.all([refetchAgencies(), refetchAnalytics()]);
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Delete failed");
      toast.error(msg);
    }
  };

  const handleSyncAllReplies = async () => {
    try {
      await runEmailThreadAction({ action: "sync", lookbackDays: 30 }).unwrap();
      toast.success("Synced inbound recruiter replies.");
      await refreshAll();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Sync failed");
      toast.error(msg);
    }
  };

  const isAgencyPatching = updatingAgency || patchingAgency;
  const activeAgency = workspace?.agency || agencies.find((a) => a._id === effectiveSelectedId) || null;

  return (
    <main className="min-h-screen bg-[var(--background)] text-slate-100 font-sans antialiased">
      <PageHeader
        title="Recruitment Agencies"
        icon={Building2}
        description="Manage IT staffing agencies, HR rosters, AI-assisted resume outreach threads, progress notebooks & funnel analytics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-900 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setTopView("workspaces")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  topView === "workspaces"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Building2 size={13} /> Workspaces
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopView("analytics");
                  refetchAnalytics();
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  topView === "analytics"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BarChart3 size={13} /> Progress Analytics
              </button>
            </div>

            <button
              type="button"
              onClick={handleSyncAllReplies}
              disabled={syncingAll}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={13} className={syncingAll ? "animate-spin" : ""} />
              Sync Replies
            </button>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} /> Add Agency
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 lg:p-8 max-w-[1560px] mx-auto space-y-6">
        {/* Compact Analytics Strip always visible */}
        {analytics && topView === "workspaces" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Agencies", val: String(analytics.kpis.totalAgencies) },
              { label: "Portals CV Sent", val: `${analytics.kpis.cvSubmittedAgencies}/${analytics.kpis.totalAgencies}` },
              { label: "HR & Staff", val: String(analytics.kpis.totalStaff) },
              { label: "Emails Sent", val: String(analytics.kpis.emailsSent) },
              { label: "Replies", val: `${analytics.kpis.repliesCount} (${analytics.kpis.replyRatePct}%)` },
              { label: "Follow-ups Due", val: String(analytics.kpis.followUpsDue) },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setTopView("analytics")}
                className="text-left bg-slate-900/75 hover:bg-slate-900 border border-slate-800/80 rounded-2xl px-3.5 py-2.5 cursor-pointer transition-colors"
              >
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  {item.label}
                </div>
                <div className="text-base font-bold text-white tabular-nums mt-0.5">
                  {item.val}
                </div>
              </button>
            ))}
          </div>
        )}

        {topView === "analytics" ? (
          <AgencyAnalyticsView
            analytics={analytics}
            loading={loadingAnalytics}
            onSelectAgency={(id) => {
              setSelectedId(id);
              setTopView("workspaces");
            }}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Rail: Shared Uniform Agency Cards */}
            <aside className="lg:col-span-3 space-y-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={agencySearch}
                  onChange={(e) => setAgencySearch(e.target.value)}
                  placeholder="Filter agencies..."
                  className="w-full bg-slate-900/80 border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {loadingList && agencies.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 font-mono">
                  Loading agencies...
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAgencies.map((a) => {
                    const selected = a._id === effectiveSelectedId;
                    const st = a.stats;
                    return (
                      <button
                        key={a._id}
                        type="button"
                        onClick={() => {
                          setSelectedId(a._id);
                          setSelectedContact(null);
                        }}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                          selected
                            ? "bg-emerald-500/10 border-emerald-500/40 shadow-lg shadow-emerald-950/20"
                            : "bg-slate-900/80 border-slate-800/80 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-400">
                                #{a.priority}
                              </span>
                              <span className="text-sm font-bold text-white truncate">
                                {a.name}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                              {a.domains.join(" · ") || a.website}
                            </p>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-mono border shrink-0 ${
                              a.registrationStatus === "CV_SUBMITTED"
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : a.registrationStatus === "REGISTERED"
                                  ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                                  : "bg-slate-950 text-slate-400 border-slate-800"
                            }`}
                          >
                            {a.registrationStatus === "CV_SUBMITTED"
                              ? "CV Sent"
                              : a.registrationStatus === "REGISTERED"
                                ? "Registered"
                                : "To Register"}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                          <span>{st?.staffCount ?? 0} HR</span>
                          <span>&middot;</span>
                          <span>{st?.emailsSentCount ?? 0} sent</span>
                          <span>&middot;</span>
                          <span className={(st?.repliesCount ?? 0) > 0 ? "text-emerald-400 font-semibold" : ""}>
                            {st?.repliesCount ?? 0} replies
                          </span>
                          <span>&middot;</span>
                          <span>{st?.notesCount ?? 0} notes</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* Main Panel: Shared Workspace for Selected Agency */}
            <section className="lg:col-span-9 space-y-5">
              {loadingWorkspace && !workspace ? (
                <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-12 text-center text-slate-400 text-xs font-mono flex items-center justify-center gap-2">
                  <Loader2 size={15} className="animate-spin" /> Loading agency workspace...
                </div>
              ) : activeAgency && workspace ? (
                <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
                  {/* Unified Agency Header */}
                  <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 pb-5 border-b border-slate-800/80">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-300">
                          Priority #{activeAgency.priority}
                        </span>
                        <h2 className="text-xl font-bold text-white">{activeAgency.name}</h2>
                        {activeAgency.whatsapp && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono text-emerald-300 flex items-center gap-1">
                            <MessageCircle size={11} /> WhatsApp: {activeAgency.whatsapp}
                          </span>
                        )}
                      </div>
                      {activeAgency.strategyNote && (
                        <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
                          {activeAgency.strategyNote}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {activeAgency.registerUrl && (
                          <a
                            href={activeAgency.registerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium flex items-center gap-1"
                          >
                            Register / Submit CV <ExternalLink size={11} />
                          </a>
                        )}
                        {activeAgency.jobsUrl && (
                          <a
                            href={activeAgency.jobsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[11px] font-medium flex items-center gap-1"
                          >
                            Search IT Jobs <ExternalLink size={11} />
                          </a>
                        )}
                        {activeAgency.linkedinSearchUrl && (
                          <a
                            href={activeAgency.linkedinSearchUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-300 text-[11px] font-medium flex items-center gap-1"
                          >
                            LinkedIn IT Recruiters <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isAgencyPatching && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono text-emerald-300">
                          <Loader2 size={12} className="animate-spin" />
                          Saving...
                        </span>
                      )}
                      <DarkSelect
                        instanceId="agency-registration-status"
                        compact
                        accentColor="emerald"
                        aria-label="Portal registration status"
                        className={`min-w-[175px] transition-opacity ${isAgencyPatching ? "opacity-60" : ""}`}
                        isDisabled={isAgencyPatching}
                        options={REG_STATUS_LABELS}
                        value={activeAgency.registrationStatus}
                        onChange={(val) => {
                          if (val && val !== activeAgency.registrationStatus) {
                            handlePatchAgency({ registrationStatus: String(val) });
                          }
                        }}
                      />

                      <DarkSelect
                        instanceId="agency-stage"
                        compact
                        accentColor="emerald"
                        aria-label="Agency stage"
                        className={`min-w-[185px] transition-opacity ${isAgencyPatching ? "opacity-60" : ""}`}
                        isDisabled={isAgencyPatching}
                        options={AGENCY_STAGE_LABELS}
                        value={activeAgency.status}
                        onChange={(val) => {
                          if (val && val !== activeAgency.status) {
                            handlePatchAgency({ status: String(val) });
                          }
                        }}
                      />

                      <button
                        type="button"
                        onClick={handleDeleteAgency}
                        disabled={deletingAgency}
                        title="Remove agency from your tracker"
                        className="p-2 rounded-xl bg-slate-950 hover:bg-rose-950/50 border border-slate-800 hover:border-rose-500/40 text-slate-500 hover:text-rose-300 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {deletingAgency ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  </div>

                  {/* Workspace Sub-Tabs */}
                  <div className="flex flex-wrap items-center gap-2 bg-slate-950/70 p-1.5 rounded-2xl border border-slate-800/80 w-fit">
                    {(
                      [
                        ["staff", `HR & Staff (${workspace.staff.length})`, Users],
                        ["email", `Email & AI Inbox (${workspace.threads.length})`, Mail],
                        ["notebook", `Progress Notebook (${workspace.notes.length})`, NotebookPen],
                      ] as [WorkspaceTab, string, typeof Users][]
                    ).map(([tabId, label, Icon]) => (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => setActiveTab(tabId)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                          activeTab === tabId
                            ? "bg-emerald-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Icon size={13} />
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Tab Content */}
                  {activeTab === "staff" && (
                    <AgencyStaffPanel
                      agency={activeAgency}
                      staff={workspace.staff}
                      onRefresh={refreshAll}
                      onComposeTo={(person) => {
                        setSelectedContact(person);
                        setActiveTab("email");
                      }}
                    />
                  )}

                  {activeTab === "email" && (
                    <AgencyEmailWorkspace
                      key={`${activeAgency._id}-${selectedContact?.id || "default"}`}
                      agency={activeAgency}
                      staff={workspace.staff}
                      threads={workspace.threads}
                      userContext={workspace.userContext}
                      selectedContact={selectedContact}
                      onRefresh={refreshAll}
                    />
                  )}

                  {activeTab === "notebook" && (
                    <AgencyNotebookPanel
                      agency={activeAgency}
                      notes={workspace.notes}
                      onRefresh={refreshAll}
                    />
                  )}
                </div>
              ) : (
                <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-12 text-center space-y-3">
                  <Building2 size={28} className="mx-auto text-slate-600" />
                  <p className="text-sm text-slate-300">Select or add a recruitment agency to begin.</p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {showCreateModal && (
        <CreateAgencyModal
          onClose={() => setShowCreateModal(false)}
          onCreated={async (created) => {
            setSelectedId(created._id);
            setTopView("workspaces");
            await Promise.all([refetchAgencies(), refetchAnalytics()]);
          }}
        />
      )}
    </main>
  );
}
