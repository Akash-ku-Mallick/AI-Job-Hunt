"use client";

import React, { useState, useEffect } from "react";
import { toast } from "react-hot-toast";

import { ParseResponse, HRContact } from "./types";
import JdAnalyzeForm from "./components/JdAnalyzeForm";
import JdParsedResult from "./components/JdParsedResult";
import OutreachSuite from "./components/OutreachSuite";

import { useAnalyzeJdMutation } from "@/lib/store/api/jdAutomationApi";

export default function JDAutomationAnalyzePage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ParseResponse | null>(null);
  const [selectedContact, setSelectedContact] = useState<HRContact | null>(null);
  const [analyzeJd] = useAnalyzeJdMutation();

  // Check if a job was loaded for follow-up from the History tab via sessionStorage
  useEffect(() => {
    try {
      const storedFollowUp = sessionStorage.getItem("followUpJob");
      if (storedFollowUp) {
        const parseResp: ParseResponse = JSON.parse(storedFollowUp);
        setResult(parseResp);

        if (parseResp.extractedEmail || parseResp.extractedPhone) {
          setSelectedContact({
            firstName: "HR",
            lastName: "Recruiter",
            company_name: parseResp.job?.Company || "Company",
            proEmail: parseResp.extractedEmail,
            proPhone: parseResp.extractedPhone,
            job_title: "Hiring/Recruiting Team",
          });
        }

        sessionStorage.removeItem("followUpJob");
      }
    } catch (e) {
      console.error("Error reading followUpJob from sessionStorage:", e);
    }
  }, []);

  const handleAnalyze = async (payload: { url?: string; text?: string }) => {
    setLoading(true);
    setResult(null);
    setSelectedContact(null);

    try {
      const data: ParseResponse = await analyzeJd(payload).unwrap();

      if (data.success) {
        setResult(data);
        toast.success("Job description successfully analyzed and saved!");

        // Auto-select contact if matches exist
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          const firstContact = data.matchedContacts[0];
          setSelectedContact(firstContact);
        } else if (data.extractedEmail || data.extractedPhone) {
          const pseudoContact = {
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            proPhone: data.extractedPhone,
            phone: data.extractedPhone,
            job_title: "Hiring/Recruiting Team",
          };
          setSelectedContact(pseudoContact);
        }
      } else {
        toast.error(data.error || "Failed to analyze job description.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err?.data?.error || "An error occurred during parsing.");
    } finally {
      setLoading(false);
    }
  };

  const handleJobStatusUpdate = (newStatus: string) => {
    if (result && result.job) {
      setResult({
        ...result,
        job: {
          ...result.job,
          Status: newStatus,
        },
      });
    }
  };

  return (
    <div className="space-y-8">
      <JdAnalyzeForm onAnalyze={handleAnalyze} loading={loading} />

      {result && result.job && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5">
            <JdParsedResult result={result} />
          </div>
          <div className="lg:col-span-7">
            <OutreachSuite
              result={result}
              selectedContact={selectedContact}
              setSelectedContact={setSelectedContact}
              onJobStatusUpdate={handleJobStatusUpdate}
            />
          </div>
        </div>
      )}
    </div>
  );
}
