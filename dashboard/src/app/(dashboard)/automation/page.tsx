"use client";

import { useState } from "react";
import { Bot } from "lucide-react";
import AuthRequiredBanner from "@/components/ui/AuthRequiredBanner";
import {
  AUTOMATION_STATUS_ACTIVE_POLL_MS,
  AUTOMATION_STATUS_POLL_MS,
  isRunActive,
  useGetAutomationStatusQuery,
} from "@/lib/store/api/automationApi";
import LastRunResults from "./components/LastRunResults";
import StatusCard from "./components/StatusCard";
import SettingsForm from "./components/SettingsForm";
import QueuePanel from "./components/QueuePanel";

export default function AutomationPage() {
  const [active, setActive] = useState(false);
  const { data: status, isFetching, isError, refetch } = useGetAutomationStatusQuery(undefined, {
    pollingInterval: active ? AUTOMATION_STATUS_ACTIVE_POLL_MS : AUTOMATION_STATUS_POLL_MS,
    refetchOnFocus: true,
    skipPollingIfUnfocused: true,
  });

  // Derive the polling rate from the latest status (state-from-props adjustment during render).
  const runActive = isRunActive(status?.lastRun);
  if (runActive !== active) setActive(runActive);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-slate-950">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="border-b border-slate-800/60 pb-6">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-400">
              <Bot className="w-6 h-6" />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl bg-gradient-to-r from-white via-slate-200 to-violet-400 bg-clip-text text-transparent">
              Automation
            </h1>
          </div>
          <p className="mt-2 text-sm sm:text-base text-slate-400 max-w-2xl">
            The automation worker scrapes on a schedule, scores new jobs, finds recruiter emails and sends or queues
            outreach. Approve the rest here or on Telegram.
          </p>
        </header>

        <AuthRequiredBanner providers={status?.authRequired} message={status?.authMessage} />

        {isError && !status && (
          <p className="text-sm text-rose-300">Could not load the automation status.</p>
        )}
        {status && !status.dbConnected && (
          <p className="text-sm text-amber-300">MongoDB is not connected - automation data is unavailable.</p>
        )}

        <StatusCard status={status} isFetching={isFetching} onRefresh={refetch} />

        <LastRunResults run={status?.lastRun} />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <SettingsForm />
          </div>
          <div className="xl:col-span-7">
            <QueuePanel counts={status?.queueCounts} />
          </div>
        </div>
      </div>
    </div>
  );
}
