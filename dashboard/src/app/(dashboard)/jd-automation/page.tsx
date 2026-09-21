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

  // Check if a job was loaded for follow-up from the History tab or forwarded from Scraped Jobs via sessionStorage
  useEffect(() => {
    try {
      const storedFollowUp = sessionStorage.getItem("followUpJob");
      const shouldAutoAnalyze = sessionStorage.getItem("autoAnalyzeOnLoad") === "true";
      const storedText = sessionStorage.getItem("initialJdText") || "";
      const storedUrl = sessionStorage.getItem("initialJdUrl") || "";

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

      if (shouldAutoAnalyze && (storedText || storedUrl)) {
        sessionStorage.removeItem("autoAnalyzeOnLoad");
        handleAnalyze({ text: storedText || undefined, url: storedUrl || undefined });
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
      // Step 1: Fast-path instant extraction (< 1.5s)
      const data: ParseResponse = await analyzeJd({ ...payload, mode: 'fast' } as any).unwrap();

      if (data.success) {
        setResult(data);
        setLoading(false); // Release main UI loading spinner immediately!
        toast.success("Job detected & saved! Deep AI enrichment running in background...");

        // Auto-select initial contact if available
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          setSelectedContact(data.matchedContacts[0]);
        } else if (data.extractedEmail || data.extractedPhone) {
          setSelectedContact({
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            proPhone: data.extractedPhone,
            phone: data.extractedPhone,
            job_title: "Hiring/Recruiting Team",
          });
        }

        // Step 2: Launch Progressive Background SSE Enrichment
        try {
          const enrichResp = await fetch("/api/jd-automation/enrich", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: payload.url,
              text: payload.text,
              referenceUrl: data.job?.ReferenceURL,
            }),
          });

          if (enrichResp.ok && enrichResp.body) {
            const reader = enrichResp.body.getReader();
            let buffer = "";

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += new TextDecoder().decode(value);
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                if (!line.trim()) continue;
                try {
                  const ev = JSON.parse(line);
                  if (ev.status === "complete" && ev.result) {
                    setResult(ev.result);
                    toast.success("AI Enrichment & Scoring complete!");
                    if (ev.result.matchedContacts?.length > 0) {
                      setSelectedContact(ev.result.matchedContacts[0]);
                    }
                  } else if (ev.status === "progress") {
                    // Update job status indicator smoothly
                    setResult((prev) => {
                      if (!prev || !prev.job) return prev;
                      return {
                        ...prev,
                        job: { ...prev.job, Status: `Enriching: ${ev.message}` },
                      };
                    });
                  } else if (ev.status === "error") {
                    console.warn("Background enrichment report:", ev.message);
                    toast.error(ev.message || "Enrichment encountered an issue");
                    setResult((prev) => {
                      if (!prev || !prev.job) return prev;
                      return {
                        ...prev,
                        job: { ...prev.job, Status: "Pending" },
                      };
                    });
                  }
                } catch (e) {}
              }
            }
          }
        } catch (enrichErr) {
          console.warn("Background enrichment stream error:", enrichErr);
        }

      } else {
        setLoading(false);
        toast.error(data.error || "Failed to analyze job description.");
      }
    } catch (err: any) {
      setLoading(false);
      console.error(err);
      toast.error(err?.data?.error || "An error occurred during parsing.");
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
