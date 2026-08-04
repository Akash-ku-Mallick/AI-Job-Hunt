"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Send, FileText, CheckCircle, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";

export interface Job {
  title: string;
  company: string;
  location: string;
  contactEmail: string;
  description: string;
  folderName: string;
  coverLetterText: string;
  ReferenceURL: string;
}

interface JobClientProps {
  initialJobs: Job[];
}

export default function JobClient({ initialJobs }: JobClientProps) {
  const [jobs, setJobs] = useState<Job[]>(initialJobs);

  useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [emailBody, setEmailBody] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const router = useRouter();

  const handleSelectJob = (job: Job) => {
    setSelectedJob(job);
    setEmailBody(job.coverLetterText || "Template not generated yet. Run the Python pipeline first!");
    setRecipientEmail(job.contactEmail || "");
  };

  const handleSendEmail = async () => {
    if (!selectedJob) return;
    setIsSending(true);
    try {
      const response = await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: selectedJob.title,
          company: selectedJob.company,
          contactEmail: recipientEmail,
          emailBody,
          folderName: selectedJob.folderName
        })
      });

      if (!response.ok) throw new Error("Failed to send email");

      // Assume success, now update Google Sheet
      await fetch("/api/sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: selectedJob.title,
          company: selectedJob.company,
          status: "Emailed Manager"
        })
      });

      toast.success("Application sent successfully!");
    } catch (err) {
      toast.error("Error sending application: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Left: Job List */}
      <div className="col-span-1 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-500" />
            Saved Jobs
          </h2>
          <button onClick={() => router.refresh()} className="text-gray-500 hover:text-blue-600 transition-colors p-1" title="Refresh List">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2">
          {jobs.map((job, idx) => (
            <div
              key={idx}
              onClick={() => handleSelectJob(job)}
              className={`p-4 rounded-xl cursor-pointer transition-all border ${selectedJob?.title === job.title && selectedJob?.company === job.company ? 'bg-blue-50 border-blue-200 shadow-sm' : 'hover:bg-gray-50 border-gray-100'}`}
            >
              <h3 className="font-semibold text-gray-900">{job.title}</h3>
              <p className="text-sm text-gray-500">{job.company}</p>
              {job.contactEmail && <p className="text-xs text-green-600 mt-2 flex items-center gap-1"><CheckCircle className="w-3 h-3" /> {job.contactEmail}</p>}
            </div>
          ))}
        </div>
      </div>

      {/* Right: Template Editor */}
      <div className="col-span-2 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        {selectedJob ? (
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold">Apply to {selectedJob.company}</h2>
              <a href={selectedJob.ReferenceURL} target="_blank" rel="noopener noreferrer"
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm">
                View Job
              </a>
            </div>
            <p className="text-sm text-gray-500 mb-6">Review and tweak your AI-generated cover letter before sending.</p>

            <div className="flex-1 flex flex-col gap-4">
              <label className="font-semibold text-gray-700">Email Template</label>
              <textarea
                className="flex-1 w-full p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none min-h-[400px]"
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
              />

              <div className="mt-2">
                <label className="font-semibold text-gray-700 block mb-1">Recipient Email</label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="e.g. recruiter@company.com"
                  className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                {!recipientEmail && (
                  <p className="text-amber-600 text-sm mt-1">Please provide a recruiter email to send the application.</p>
                )}
              </div>

              <div className="flex justify-end mt-4">
                <button
                  onClick={handleSendEmail}
                  disabled={isSending || !recipientEmail}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold py-3 px-8 rounded-xl flex items-center gap-2 transition-colors"
                >
                  <Send className="w-5 h-5" />
                  {isSending ? "Sending..." : "Send Application"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-gray-400">
            <Send className="w-16 h-16 mb-4 text-gray-200" />
            <p>Select a job from the left to manage the application.</p>
          </div>
        )}
      </div>
    </div>
  );
}
