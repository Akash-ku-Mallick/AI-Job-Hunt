import { Suspense } from "react";
import { Loader2, User } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import ProfileWorkspace from "@/components/profile/ProfileWorkspace";

function WorkspaceSkeleton() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto bg-[#121622] border border-white/[0.08] rounded-2xl p-6 flex items-center gap-3 text-xs font-mono text-[#7a8296]">
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-blue-400" />
        <span>Loading candidate profile workspace</span>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <main className="min-h-full flex-1 flex flex-col bg-[var(--background)] text-[#eef0f5] font-sans antialiased">
      <PageHeader
        title="Candidate profile"
        icon={User}
        description="Identity metadata, master CV storage, outbound SMTP credentials, and inbound alerts"
      />
      <Suspense fallback={<WorkspaceSkeleton />}>
        <ProfileWorkspace />
      </Suspense>
    </main>
  );
}
