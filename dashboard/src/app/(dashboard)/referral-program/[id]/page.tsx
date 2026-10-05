"use client";

import { use } from "react";
import { useState } from "react";
import { useGetReferralByIdQuery } from "@/lib/store/api/referralApi";
import ReferralHeader from "./components/ReferralHeader";
import ReferralChatBox from "./components/ReferralChatBox";
import ReferralPreviewCard from "./components/ReferralPreviewCard";
import ReferralOutreachModal from "./components/ReferralOutreachModal";

export default function ReferralDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading, refetch } = useGetReferralByIdQuery(id);
  const [isOutreachModalOpen, setIsOutreachModalOpen] = useState(false);

  const referral = data?.referral;

  if (isLoading) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-16 bg-slate-900/80 rounded-2xl border border-slate-800" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 h-96 bg-slate-900/80 rounded-2xl border border-slate-800" />
          <div className="lg:col-span-6 h-96 bg-slate-900/80 rounded-2xl border border-slate-800" />
        </div>
      </div>
    );
  }

  if (!referral) {
    return (
      <div className="p-12 max-w-7xl mx-auto text-center text-slate-400 space-y-4">
        <p className="text-lg font-bold text-rose-400">Referral record not found.</p>
      </div>
    );
  }

  return (
    <>
      <ReferralHeader referral={referral} />
      <div className="p-6 max-w-7xl mx-auto space-y-6">

      {/* Main Interactive Split-View Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Interactive Refinement Chat Box */}
        <div className="lg:col-span-6 space-y-4">
          <ReferralChatBox referral={referral} refetch={refetch} />
        </div>

        {/* Right Column: Generated Referral Card Preview */}
        <div className="lg:col-span-6 space-y-4">
          <ReferralPreviewCard
            referral={referral}
            onOpenOutreachModal={() => setIsOutreachModalOpen(true)}
          />
        </div>
      </div>

      {/* Outreach Drawer / Modal */}
      {isOutreachModalOpen && (
        <ReferralOutreachModal
          referral={referral}
          onClose={() => setIsOutreachModalOpen(false)}
          refetch={refetch}
        />
      )}
      </div>
    </>
  );
}
