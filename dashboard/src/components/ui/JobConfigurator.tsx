"use client";

import { useState, useEffect } from "react";
import { Settings, Plus, Trash2, Save, X } from "lucide-react";
import toast from "react-hot-toast";
import { useGetJobsQuery, useUpdateJobsMutation } from "@/lib/store/api/jobsApi";

interface JobConfig {
  Title: string;
  Company: string;
  Location: string;
  ContactEmail: string;
  Description: string;
}

export default function JobConfigurator() {
  const { data: jobsData, isLoading } = useGetJobsQuery();
  const [updateJobs, { isLoading: isSaving }] = useUpdateJobsMutation();

  const [jobs, setJobs] = useState<JobConfig[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editJobs, setEditJobs] = useState<JobConfig[]>([]);

  useEffect(() => {
    if (jobsData?.jobs) {
      setJobs(jobsData.jobs as any);
      setEditJobs(jobsData.jobs as any);
    }
  }, [jobsData]);

  const handleSave = async () => {
    try {
      await updateJobs(editJobs).unwrap();
      setJobs(editJobs);
      setIsEditing(false);
      toast.success("Jobs saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save jobs.");
    }
  };

  const handleCancel = () => {
    setEditJobs(jobs); // reset
    setIsEditing(false);
  };

  const updateJob = (index: number, field: keyof JobConfig, value: string) => {
    const newJobs = [...editJobs];
    newJobs[index] = { ...newJobs[index], [field]: value };
    setEditJobs(newJobs);
  };

  const removeJob = (index: number) => {
    const newJobs = [...editJobs];
    newJobs.splice(index, 1);
    setEditJobs(newJobs);
  };

  const addJob = () => {
    setEditJobs([
      ...editJobs, 
      { Title: "", Company: "", Location: "", ContactEmail: "", Description: "" }
    ]);
  };

  if (isLoading) return <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">Loading Job Config...</div>;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Settings className="w-5 h-5 text-gray-700" />
          Target Jobs Configuration
        </h2>
        
        {!isEditing ? (
          <button 
            onClick={() => setIsEditing(true)}
            className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-lg font-medium text-sm transition-colors"
          >
            Edit Jobs
          </button>
        ) : (
          <div className="flex gap-2">
            <button 
              onClick={handleCancel}
              disabled={isSaving}
              className="px-4 py-2 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-lg font-medium text-sm flex items-center gap-2"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-sm flex items-center gap-2"
            >
              <Save className="w-4 h-4" /> {isSaving ? "Saving..." : "Save Configuration"}
            </button>
          </div>
        )}
      </div>

      {!isEditing ? (
        <div className="space-y-4">
          <div className="text-sm text-gray-500 mb-4">
            Currently configured target jobs in <code className="bg-gray-100 px-1 py-0.5 rounded">frontend_jobs.json</code>.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {jobs.map((job, idx) => (
              <div key={idx} className="border border-gray-200 p-4 rounded-xl">
                <h3 className="font-semibold">{job.Title || "Untitled Job"}</h3>
                <p className="text-sm text-gray-500">{job.Company} &bull; {job.Location}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {editJobs.map((job, idx) => (
            <div key={idx} className="p-5 border border-blue-100 bg-blue-50/30 rounded-xl relative">
              <button 
                onClick={() => removeJob(idx)}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                title="Remove Job"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 pr-10">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Job Title</label>
                  <input 
                    type="text" 
                    value={job.Title}
                    onChange={(e) => updateJob(idx, "Title", e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="e.g. Lead Frontend Engineer"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Company</label>
                  <input 
                    type="text" 
                    value={job.Company}
                    onChange={(e) => updateJob(idx, "Company", e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="e.g. HealthTech Innovations"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Location</label>
                  <input 
                    type="text" 
                    value={job.Location}
                    onChange={(e) => updateJob(idx, "Location", e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="e.g. Remote"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Contact Email (Optional)</label>
                  <input 
                    type="email" 
                    value={job.ContactEmail || ""}
                    onChange={(e) => updateJob(idx, "ContactEmail", e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="e.g. hiring@company.com"
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Job Description</label>
                <textarea 
                  value={job.Description}
                  onChange={(e) => updateJob(idx, "Description", e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm h-32 resize-y"
                  placeholder="Paste the full job description here..."
                />
              </div>
            </div>
          ))}

          <button 
            onClick={addJob}
            className="w-full py-4 border-2 border-dashed border-gray-300 hover:border-blue-500 hover:bg-blue-50 text-gray-500 hover:text-blue-600 rounded-xl flex items-center justify-center gap-2 font-medium transition-colors"
          >
            <Plus className="w-5 h-5" /> Add Another Job
          </button>
        </div>
      )}
    </div>
  );
}
