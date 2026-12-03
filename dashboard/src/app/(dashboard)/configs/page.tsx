// Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
// SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
// See LICENSE and NOTICE in the repository root for attribution and usage terms.

import { Suspense } from "react";
import { Loader2, Settings2 } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import ConfigsWorkspace from "@/components/configs/ConfigsWorkspace";

function WorkspaceSkeleton() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto bg-[#121622] border border-white/[0.08] rounded-2xl p-6 flex items-center gap-3 text-xs font-mono text-[#7a8296]">
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-blue-400" />
        <span>Loading configuration workspace</span>
      </div>
    </div>
  );
}

export default function ConfigsPage() {
  return (
    <main className="min-h-screen flex flex-col bg-[var(--background)] text-[#eef0f5] font-sans antialiased">
      <PageHeader
        title="System configuration"
        icon={Settings2}
        description="Job board targets, AI evaluation prompts, tunnel push alerts, and outreach templates"
      />
      <Suspense fallback={<WorkspaceSkeleton />}>
        <ConfigsWorkspace />
      </Suspense>
    </main>
  );
}
