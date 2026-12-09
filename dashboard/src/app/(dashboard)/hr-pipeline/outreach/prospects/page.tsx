"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  Flame,
  Loader2,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";
import { DarkSelect } from "@/components/ui/DarkSelect";
import {
  Prospect,
  ProspectFilters,
  useEnrichCompaniesMutation,
  useGetProspectSourcesQuery,
  useGetProspectsQuery,
  useUpdateProspectMutation,
} from "@/lib/store/api/campaignsApi";
import EnrollModal from "../components/EnrollModal";
import ImportLinkedInDrawer from "../components/ImportLinkedInDrawer";
import { Btn, EmailCell, Empty, StateBadge, getErrorMessage } from "../components/ui";

const EMPTY: ProspectFilters = { email: "verified", hideInCampaign: false, hideContacted: false };

function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const TEMP_STYLES: Record<"hot" | "medium" | "cold", string> = {
  hot: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  medium: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  cold: "bg-white/[0.04] text-[#7a8296] border-white/[0.08]",
};

function HookCell({ prospect }: { prospect: Prospect }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(prospect.aiHook || "");
  const [updateProspect, { isLoading: saving }] = useUpdateProspectMutation();

  const saveHook = async () => {
    try {
      await updateProspect({ id: prospect.id, aiHook: text }).unwrap();
      setEditing(false);
      toast.success("AI hook updated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update hook"));
    }
  };

  const reEnrich = async () => {
    try {
      const r = await updateProspect({ id: prospect.id, action: "re_enrich" }).unwrap();
      toast.success(`Refreshed (${r.intentTemperature ?? "scored"} · email ${r.emailLabel ?? "checked"})`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Re-enrichment failed"));
    }
  };

  if (editing) {
    return (
      <div className="flex items-start gap-1.5 min-w-[220px]">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full px-2 py-1 rounded-lg bg-[#0d1018] border border-blue-500/50 text-[11px] text-[#eef0f5] focus:outline-none"
        />
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => void saveHook()}
            disabled={saving}
            title="Save hook"
            className="p-1 rounded bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
          >
            {saving ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setText(prospect.aiHook || "");
              setEditing(false);
            }}
            title="Cancel"
            className="p-1 rounded bg-[#1a1f2e] hover:bg-[#22283a] text-[#a3a9b8] transition-colors cursor-pointer"
          >
            <X size={11} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="group flex items-start justify-between gap-2 max-w-[250px]">
      {prospect.aiHook ? (
        <p
          onClick={() => {
            setText(prospect.aiHook);
            setEditing(true);
          }}
          title="Click to edit AI opening hook"
          className="text-[11px] text-[#a3a9b8] line-clamp-2 cursor-pointer hover:text-[#eef0f5] transition-colors"
        >
          {prospect.aiHook}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void reEnrich()}
          disabled={saving}
          className="text-[11px] text-[#7a8296] hover:text-blue-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
        >
          {saving ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
          <span>Generate hook</span>
        </button>
      )}
      <div className="flex items-center gap-1 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={() => {
            setText(prospect.aiHook || "");
            setEditing(true);
          }}
          title="Edit hook"
          className="p-1 rounded hover:bg-[#1a1f2e] text-[#7a8296] hover:text-[#eef0f5] transition-colors cursor-pointer"
        >
          <Pencil size={11} />
        </button>
        <button
          type="button"
          onClick={() => void reEnrich()}
          disabled={saving}
          title="Re-run signal check and email verification"
          className="p-1 rounded hover:bg-[#1a1f2e] text-[#7a8296] hover:text-blue-400 transition-colors cursor-pointer"
        >
          <RefreshCw size={11} className={saving ? "animate-spin" : ""} />
        </button>
      </div>
    </div>
  );
}

const INK_INPUT =
  "w-full h-9 px-3 rounded-lg bg-[#0d1018] border border-white/[0.08] focus:border-blue-500/60 text-xs text-[#eef0f5] placeholder:text-[#7a8296] focus:outline-none transition-colors";

export default function ProspectsPage() {
  const [draft, setDraft] = useState<ProspectFilters>(EMPTY);
  const filters = useDebounced(draft);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data, isFetching, isError } = useGetProspectsQuery({ ...filters, page, limit, facets: true });
  const { data: sourcesData } = useGetProspectSourcesQuery();
  const [enrich, { isLoading: enriching }] = useEnrichCompaniesMutation();

  const rows = data?.prospects || [];
  const total = data?.total || 0;
  const sources = sourcesData?.sources || [];
  const activeSourceCount = sources.filter((s) => s.status === "active").length;

  const key = JSON.stringify(filters);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setPage(1);
    setPicked(new Set());
    setAllMatching(false);
    setExcluded(new Set());
  }

  const isSelected = (id: string) => (allMatching ? !excluded.has(id) : picked.has(id));
  const selectedCount = allMatching ? Math.max(0, total - excluded.size) : picked.size;
  const pageAllSelected = rows.length > 0 && rows.every((r) => isSelected(r.id));

  const toggle = (id: string) => {
    if (allMatching) {
      const n = new Set(excluded);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      setExcluded(n);
    } else {
      const n = new Set(picked);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      setPicked(n);
    }
  };
  const togglePage = () => {
    if (allMatching) {
      const n = new Set(excluded);
      rows.forEach((r) => (pageAllSelected ? n.add(r.id) : n.delete(r.id)));
      setExcluded(n);
    } else {
      const n = new Set(picked);
      rows.forEach((r) => (pageAllSelected ? n.delete(r.id) : n.add(r.id)));
      setPicked(n);
    }
  };
  const clearSel = () => {
    setPicked(new Set());
    setAllMatching(false);
    setExcluded(new Set());
  };

  const selection = useMemo(
    () => (allMatching ? { filter: filters, excludeIds: [...excluded] } : { contactIds: [...picked] }),
    [allMatching, filters, excluded, picked]
  );

  const set = <K extends keyof ProspectFilters>(k: K, v: ProspectFilters[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  const runEnrich = async () => {
    try {
      const r = await enrich({ filter: filters }).unwrap();
      toast.success(r.message || `Enriched ${r.enriched} companies${r.remaining ? ` (${r.remaining} left: run again)` : ""}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Enrichment failed"));
    }
  };

  const facets = data?.facets;

  return (
    <div className="space-y-4">
      <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3">
        {/* Intent Scraper Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 text-xs text-[#7a8296]">
            <Radar size={14} className="text-blue-400" />
            <span>Capture high-intent HR prospects from LinkedIn searches, hiring posts, or active job companies.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr-pipeline/outreach/prospects/sources"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0d1018] hover:bg-[#1a1f2e] text-[#a3a9b8] hover:text-[#eef0f5] border border-white/[0.08] transition-colors"
            >
              <Radar size={12} className="text-blue-400" />
              <span>SmartLists &amp; sources</span>
              {activeSourceCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 font-mono text-[10px] tabular-nums">
                  {activeSourceCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
            >
              <Plus size={12} />
              <span>Import LinkedIn source</span>
            </button>
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative sm:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7a8296]" />
            <input
              className={`${INK_INPUT} pl-8`}
              placeholder="Search name, company, title, email"
              value={draft.search || ""}
              onChange={(e) => set("search", e.target.value)}
            />
          </div>
          <input
            className={INK_INPUT}
            placeholder="Location (e.g. Bangalore)"
            value={draft.location || ""}
            onChange={(e) => set("location", e.target.value)}
          />
          <input
            className={INK_INPUT}
            placeholder="Company"
            value={draft.company || ""}
            onChange={(e) => set("company", e.target.value)}
          />
          <input
            className={INK_INPUT}
            placeholder="Title contains (e.g. talent)"
            value={draft.title || ""}
            onChange={(e) => set("title", e.target.value)}
          />
          <DarkSelect
            instanceId="prospects-filter-seniority"
            compact
            value={draft.seniority || ""}
            onChange={(val) => set("seniority", val as ProspectFilters["seniority"])}
            options={[
              { value: "", label: "Any seniority" },
              { value: "leadership", label: "Head / Director / VP" },
              { value: "manager", label: "Manager / Lead" },
              { value: "recruiter", label: "Recruiter / Talent" },
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-temperature"
            compact
            value={draft.temperature || ""}
            onChange={(val) => set("temperature", val as ProspectFilters["temperature"])}
            options={[
              { value: "", label: "Any temperature" },
              { value: "hot", label: "Hot intent" },
              { value: "medium", label: "Medium fit" },
              { value: "cold", label: "Cold" },
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-companysize"
            compact
            value={draft.companySize || ""}
            onChange={(val) => set("companySize", val)}
            options={[
              { value: "", label: "Any company size" },
              ...(facets?.companySizes || []).map((s) => ({ value: s, label: `${s} employees` })),
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-industry"
            compact
            value={draft.industry || ""}
            onChange={(val) => set("industry", val)}
            options={[
              { value: "", label: "Any industry" },
              ...(facets?.industries || []).map((s) => ({ value: s, label: s })),
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-list"
            compact
            value={draft.list || ""}
            onChange={(val) => set("list", val)}
            options={[
              { value: "", label: "Any SmartList" },
              ...(facets?.lists || []).map((s) => ({ value: s, label: s })),
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-email"
            compact
            value={draft.email || ""}
            onChange={(val) => set("email", val as ProspectFilters["email"])}
            options={[
              { value: "verified", label: "Verified email only" },
              { value: "any", label: "Has an email" },
              { value: "", label: "Everyone" },
              { value: "none", label: "No email" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#7a8296]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!draft.hideContacted}
              onChange={(e) => set("hideContacted", e.target.checked)}
              className="accent-blue-500"
            />
            Hide people I emailed
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!draft.hideInCampaign}
              onChange={(e) => set("hideInCampaign", e.target.checked)}
              className="accent-blue-500"
            />
            Hide people in a campaign
          </label>
          <button
            type="button"
            onClick={() => setDraft(EMPTY)}
            className="text-[#7a8296] hover:text-[#eef0f5] transition-colors cursor-pointer py-2 sm:py-0"
          >
            Reset
          </button>
          <span className="sm:ml-auto flex flex-wrap items-center gap-2">
            {isFetching && <Loader2 size={13} className="animate-spin text-blue-400" />}
            <span className="tabular-nums text-[#a3a9b8]">{total.toLocaleString()} match</span>
            <Btn
              onClick={runEnrich}
              disabled={enriching || !total}
              title="Estimate company size and industry for companies in this filter (AI, cached per company)"
            >
              {enriching ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Enrich companies
            </Btn>
          </span>
        </div>
      </div>

      {selectedCount > 0 || pageAllSelected ? (
        <div className="sticky bottom-3 z-10 shadow-xl flex flex-wrap items-center gap-3 bg-[#121622]/95 border border-blue-500/30 backdrop-blur rounded-xl px-4 py-2.5 text-xs">
          <span className="font-medium text-[#eef0f5]">{selectedCount.toLocaleString()} selected</span>
          {!allMatching && pageAllSelected && total > rows.length && (
            <button
              type="button"
              className="text-blue-400 underline cursor-pointer"
              onClick={() => {
                setAllMatching(true);
                setExcluded(new Set());
              }}
            >
              Select all {total.toLocaleString()} matching this filter
            </button>
          )}
          {allMatching && (
            <span className="text-[#a3a9b8]">
              All matches of this filter{excluded.size ? `, minus ${excluded.size}` : ""}
            </span>
          )}
          <span className="ml-auto flex gap-2">
            <Btn onClick={clearSel}>
              <X size={12} /> Clear
            </Btn>
            <Btn tone="primary" onClick={() => setModal(true)} disabled={!selectedCount}>
              <UserPlus size={12} /> Add to campaign
            </Btn>
          </span>
        </div>
      ) : null}

      {isError ? (
        <p className="text-sm text-rose-300">Could not load prospects.</p>
      ) : rows.length === 0 && !isFetching ? (
        <Empty>No prospects match. Loosen a filter, or import a LinkedIn source above.</Empty>
      ) : (
        <div className="bg-[#121622] border border-white/[0.08] rounded-2xl overflow-x-auto">
          <table className="w-full text-xs min-w-[1060px]">
            <thead className="text-[11px] font-medium text-[#7a8296] bg-[#0f121a] border-b border-white/[0.06]">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input type="checkbox" aria-label="Select page" checked={pageAllSelected} onChange={togglePage} />
                </th>
                <th className="text-left px-2 font-medium">Person</th>
                <th className="text-left px-2 font-medium">Company</th>
                <th className="text-left px-2 font-medium">Intent &amp; ICP</th>
                <th className="text-left px-2 font-medium">AI hook</th>
                <th className="text-left px-2 font-medium w-52">Email</th>
                <th className="text-left px-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr
                  key={p.id}
                  className={`border-t border-white/[0.06] transition-colors ${
                    isSelected(p.id) ? "bg-blue-500/5" : "hover:bg-white/[0.02]"
                  }`}
                >
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.name}`}
                      checked={isSelected(p.id)}
                      onChange={() => toggle(p.id)}
                    />
                  </td>
                  <td className="px-2 py-2.5 max-w-[230px]">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-[#eef0f5] truncate">{p.name}</span>
                      {p.linkedinUrl && (
                        <a
                          href={p.linkedinUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#7a8296] hover:text-blue-400 transition-colors"
                          aria-label="LinkedIn"
                        >
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <p className="text-[11px] text-[#a3a9b8] truncate" title={p.title}>
                      {p.title}
                    </p>
                    {p.location && (
                      <p className="text-[10px] text-[#7a8296] truncate" title={p.location}>
                        {p.location}
                      </p>
                    )}
                  </td>
                  <td className="px-2 max-w-[180px]">
                    <p className="text-[#eef0f5] truncate">{p.company || "—"}</p>
                    <p className="text-[10px] text-[#7a8296] truncate">
                      {[p.companySize && `${p.companySize}`, p.industry].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="px-2 max-w-[190px]">
                    <div className="flex flex-wrap items-center gap-1">
                      {p.intentTemperature ? (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border capitalize ${
                            TEMP_STYLES[p.intentTemperature]
                          }`}
                        >
                          {p.intentTemperature === "hot" && <Flame size={10} />}
                          {p.intentTemperature}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#7a8296]">Unscored</span>
                      )}
                      {typeof p.icpScore === "number" && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0d1018] border border-white/[0.08] text-[10px] font-mono tabular-nums text-[#a3a9b8]">
                          ICP {p.icpScore}
                        </span>
                      )}
                    </div>
                    {(p.openJobsMatched?.length > 0 || p.intentSignals?.length > 0) && (
                      <p
                        className="text-[10px] text-emerald-300/80 truncate mt-0.5"
                        title={p.openJobsMatched?.join(", ") || p.intentSignals?.map((s) => s.label).join(", ")}
                      >
                        {p.openJobsMatched?.[0]
                          ? `Hiring: ${p.openJobsMatched[0]}`
                          : p.intentSignals?.[0]?.label}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <HookCell prospect={p} />
                  </td>
                  <td className="px-2 max-w-[210px]">
                    <EmailCell email={p.email} label={p.emailLabel} />
                  </td>
                  <td className="px-2">
                    {p.enrollment ? (
                      <span className="flex flex-col gap-0.5">
                        <StateBadge state={p.enrollment.state} />
                        <span className="text-[10px] text-[#7a8296] truncate max-w-[130px]">
                          {p.enrollment.campaignName}
                        </span>
                      </span>
                    ) : p.replied ? (
                      <span className="text-emerald-300 text-[11px]">Replied</span>
                    ) : p.contacted ? (
                      <span className="text-[#a3a9b8] text-[11px]">Emailed {p.lastContactedAt || ""}</span>
                    ) : (
                      <span className="text-[#7a8296] text-[11px]">New</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <Pagination
          currentPage={page}
          totalPages={data?.totalPages || 1}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setLimit(n);
            setPage(1);
          }}
          pageSizeOptions={[25, 50, 100]}
          itemLabel="prospects"
        />
      )}

      {modal && (
        <EnrollModal
          selection={selection}
          count={selectedCount}
          onClose={() => setModal(false)}
          onDone={clearSel}
        />
      )}

      {importOpen && (
        <ImportLinkedInDrawer
          onClose={() => setImportOpen(false)}
          onImported={(listName) => {
            setDraft((d) => ({ ...d, list: listName, email: "any" }));
          }}
        />
      )}
    </div>
  );
}
