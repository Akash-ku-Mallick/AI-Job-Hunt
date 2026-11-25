"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Loader2, Search, Sparkles, UserPlus, X } from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";
import { DarkSelect } from "@/components/ui/DarkSelect";
import { ProspectFilters, useEnrichCompaniesMutation, useGetProspectsQuery } from "@/lib/store/api/campaignsApi";
import EnrollModal from "../components/EnrollModal";
import { Btn, EmailCell, Empty, StateBadge, getErrorMessage, inputCls, SelectInput } from "../components/ui";

const EMPTY: ProspectFilters = { email: "verified", hideInCampaign: false, hideContacted: false };

function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const SENIORITY_OPTIONS: [string, string][] = [
  ["", "Any seniority"],
  ["leadership", "Head / Director / VP"],
  ["manager", "Manager / Lead"],
  ["recruiter", "Recruiter / Talent"],
];

const EMAIL_OPTIONS: [string, string][] = [
  ["verified", "Verified email only"],
  ["any", "Has an email"],
  ["", "Everyone"],
  ["none", "No email"],
];

// "Any ..." first, then the values the API reports for the current data
const facetOptions = (anyLabel: string, values: string[] = [], label: (v: string) => string = (v) => v): [string, string][] => [
  ["", anyLabel],
  ...values.map((v): [string, string] => [v, label(v)]),
];

export default function ProspectsPage() {
  const [draft, setDraft] = useState<ProspectFilters>(EMPTY);
  const filters = useDebounced(draft);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  // selection: explicit ids, or "every match of the filter" minus the ones unticked
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState(false);

  const { data, isFetching, isError } = useGetProspectsQuery({ ...filters, page, limit, facets: true });
  const [enrich, { isLoading: enriching }] = useEnrichCompaniesMutation();
  const rows = data?.prospects || [];
  const total = data?.total || 0;

  // a new filter means a new result set: reset the page and the selection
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
      if (n.has(id)) n.delete(id); else n.add(id);
      setExcluded(n);
    } else {
      const n = new Set(picked);
      if (n.has(id)) n.delete(id); else n.add(id);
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
  const clearSel = () => { setPicked(new Set()); setAllMatching(false); setExcluded(new Set()); };

  const selection = useMemo(
    () => (allMatching ? { filter: filters, excludeIds: [...excluded] } : { contactIds: [...picked] }),
    [allMatching, filters, excluded, picked]
  );

  const set = (k: keyof ProspectFilters, v: any) => setDraft((d) => ({ ...d, [k]: v }));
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
      <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative sm:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className={`${inputCls} pl-8`} placeholder="Search name, company, title, email" value={draft.search || ""}
              onChange={(e) => set("search", e.target.value)} />
          </div>
          <input className={inputCls} placeholder="Location (e.g. Bangalore)" value={draft.location || ""} onChange={(e) => set("location", e.target.value)} />
          <input className={inputCls} placeholder="Company" value={draft.company || ""} onChange={(e) => set("company", e.target.value)} />
          <input className={inputCls} placeholder="Title contains (e.g. talent)" value={draft.title || ""} onChange={(e) => set("title", e.target.value)} />
          <DarkSelect
            instanceId="prospects-filter-seniority"
            compact
            value={draft.seniority || ""}
            onChange={(val) => set("seniority", val)}
            options={[
              { value: "", label: "Any seniority" },
              { value: "leadership", label: "Head / Director / VP" },
              { value: "manager", label: "Manager / Lead" },
              { value: "recruiter", label: "Recruiter / Talent" },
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
              { value: "", label: "Any list" },
              ...(facets?.lists || []).map((s) => ({ value: s, label: s })),
            ]}
          />
          <DarkSelect
            instanceId="prospects-filter-email"
            compact
            value={draft.email || ""}
            onChange={(val) => set("email", val)}
            options={[
              { value: "verified", label: "Verified email only" },
              { value: "any", label: "Has an email" },
              { value: "", label: "Everyone" },
              { value: "none", label: "No email" },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={!!draft.hideContacted} onChange={(e) => set("hideContacted", e.target.checked)} /> Hide people I emailed
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={!!draft.hideInCampaign} onChange={(e) => set("hideInCampaign", e.target.checked)} /> Hide people in a campaign
          </label>
          <button onClick={() => setDraft(EMPTY)} className="text-slate-500 hover:text-slate-300 cursor-pointer py-2 sm:py-0">Reset</button>
          <span className="sm:ml-auto flex flex-wrap items-center gap-2">
            {isFetching && <Loader2 size={13} className="animate-spin" />}
            <span className="tabular-nums">{total.toLocaleString()} match</span>
            <Btn onClick={runEnrich} disabled={enriching || !total} title="Estimate company size and industry for companies in this filter (AI, cached per company)">
              {enriching ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Enrich companies
            </Btn>
          </span>
        </div>
      </div>

      {selectedCount > 0 || pageAllSelected ? (
        <div className="sticky bottom-3 z-10 shadow-xl flex flex-wrap items-center gap-3 bg-emerald-950/80 border border-emerald-700/40 backdrop-blur rounded-xl px-4 py-2.5 text-xs">
          <span className="font-bold text-emerald-200">{selectedCount.toLocaleString()} selected</span>
          {!allMatching && pageAllSelected && total > rows.length && (
            <button className="text-emerald-300 underline cursor-pointer" onClick={() => { setAllMatching(true); setExcluded(new Set()); }}>
              Select all {total.toLocaleString()} matching this filter
            </button>
          )}
          {allMatching && <span className="text-emerald-300/80">All matches of this filter{excluded.size ? `, minus ${excluded.size}` : ""}</span>}
          <span className="ml-auto flex gap-2">
            <Btn onClick={clearSel}><X size={12} /> Clear</Btn>
            <Btn tone="primary" onClick={() => setModal(true)} disabled={!selectedCount}><UserPlus size={12} /> Add to campaign</Btn>
          </span>
        </div>
      ) : null}

      {isError ? <p className="text-sm text-rose-300">Could not load prospects.</p> : rows.length === 0 && !isFetching ? (
        <Empty>No prospects match. Loosen a filter, or allow unverified emails.</Empty>
      ) : (
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs min-w-[860px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-slate-950/50">
              <tr>
                <th className="w-10 px-3 py-2.5"><input type="checkbox" aria-label="Select page" checked={pageAllSelected} onChange={togglePage} /></th>
                <th className="text-left px-2">Person</th>
                <th className="text-left px-2">Company</th>
                <th className="text-left px-2">Location</th>
                <th className="text-left px-2 w-56">Email</th>
                <th className="text-left px-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={`border-t border-slate-800/70 ${isSelected(p.id) ? "bg-emerald-500/5" : "hover:bg-slate-800/30"}`}>
                  <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Select ${p.name}`} checked={isSelected(p.id)} onChange={() => toggle(p.id)} /></td>
                  <td className="px-2 py-2 max-w-[260px]">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-100 truncate">{p.name}</span>
                      {p.linkedinUrl && <a href={p.linkedinUrl} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-sky-300" aria-label="LinkedIn"><ExternalLink size={11} /></a>}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate" title={p.title}>{p.title}</p>
                  </td>
                  <td className="px-2 max-w-[200px]">
                    <p className="text-slate-200 truncate">{p.company || "—"}</p>
                    <p className="text-[10px] text-slate-500 truncate">{[p.companySize && `${p.companySize}`, p.industry].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="px-2 text-slate-400 max-w-[160px] truncate" title={p.location}>{p.location || "—"}</td>
                  <td className="px-2 max-w-[220px]"><EmailCell email={p.email} label={p.emailLabel} /></td>
                  <td className="px-2">
                    {p.enrollment ? (
                      <span className="flex flex-col gap-0.5"><StateBadge state={p.enrollment.state} />
                        <span className="text-[10px] text-slate-500 truncate max-w-[140px]">{p.enrollment.campaignName}</span></span>
                    ) : p.replied ? <span className="text-emerald-300 text-[11px]">Replied</span>
                      : p.contacted ? <span className="text-slate-400 text-[11px]">Emailed {p.lastContactedAt || ""}</span>
                      : <span className="text-slate-600 text-[11px]">New</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <Pagination currentPage={page} totalPages={data?.totalPages || 1} totalItems={total} pageSize={limit}
          onPageChange={setPage} onPageSizeChange={(n) => { setLimit(n); setPage(1); }} pageSizeOptions={[25, 50, 100]} itemLabel="prospects" />
      )}

      {modal && <EnrollModal selection={selection} count={selectedCount} onClose={() => setModal(false)} onDone={clearSel} />}
    </div>
  );
}
