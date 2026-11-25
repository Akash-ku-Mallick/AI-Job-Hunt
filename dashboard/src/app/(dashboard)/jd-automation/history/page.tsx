"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import JdHistoryTab from "../components/JdHistoryTab";
import { Job, ParseResponse } from "../types";

import { useAppDispatch } from "@/lib/store/hooks";
import { setFollowUpJob } from "@/lib/store/slices/jdAutomationSlice";
import { useGetProfileQuery } from "@/lib/store/api/profileApi";

export default function JdHistoryPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { data: profile } = useGetProfileQuery();
  const senderName = profile?.name || "";

  const handleLoadJobForFollowUp = (job: Job) => {
    const parseResp: ParseResponse = {
      success: true,
      job,
      cvEvaluated: job.cvEvaluated,
      score: job.Score,
      reasoning: job.reasoning,
      acceptanceChance: job.acceptanceChance,
      prepTopics: job.prepTopics,
      companyDetail: job.companyDetail,
      companyResearch: job.companyResearch,
      emailDraft: job.emailDraft || {
        subject: `Follow-up: Application for ${job.Title}${senderName ? ` - ${senderName}` : ""}`,
        body: `Hi ${job.Company} Recruiting Team,\n\nI wanted to follow up on my recent outreach regarding the ${job.Title} role at ${job.Company}.\n\nI remain very enthusiastic about your team's work and would welcome a brief conversation.\n\nBest regards${senderName ? `,\n${senderName}` : ""}`,
      },
      whatsappDraft: job.whatsappDraft || `Hi team, following up on the ${job.Title} role at ${job.Company}!`,
      extractedEmail: job.ContactEmail,
      extractedPhone: job.ContactPhone,
    };

    dispatch(setFollowUpJob(parseResp));
    toast.success(`Loaded ${job.Title} into Outreach Suite! Redirecting...`);
    router.push("/jd-automation");
  };

  return <JdHistoryTab onLoadJobForFollowUp={handleLoadJobForFollowUp} />;
}
