"use client";

import { useState, useEffect } from "react";
import { Search, Save, X, Settings2 } from "lucide-react";
import toast from "react-hot-toast";

interface LinkedInConfig {
  role: string;
  location: string;
  salaryMin: string;
  salaryCurrency: string;
  salaryPeriod: string;
  workMode: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  resumeLink?: string;
}

export default function LinkedInConfigurator() {
  const [config, setConfig] = useState<LinkedInConfig>({
    role: "Frontend Engineer",
    location: "Remote",
    salaryMin: "100000",
    salaryCurrency: "USD",
    salaryPeriod: "Yearly",
    workMode: "Remote",
    customInstructions: "",
    minScore: 80,
    llmModel: "llama3.2",
    resumeLink: ""
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Temporary state for editing
  const [editConfig, setEditConfig] = useState<LinkedInConfig>(config);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const res = await fetch("/api/linkedin-config");
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
        setEditConfig(data);
      }
    } catch (error) {
      console.error("Failed to fetch linkedin config", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/linkedin-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editConfig),
      });

      if (res.ok) {
        setConfig(editConfig);
        setIsEditing(false);
      } else {
        toast.error("Failed to save configuration.");
      }
    } catch (error) {
      toast.error("Error saving configuration");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditConfig(config); // reset
    setIsEditing(false);
  };

  const updateConfig = (field: keyof LinkedInConfig, value: string | number) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) return <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">Loading LinkedIn Config...</div>;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-gray-700" />
          LinkedIn Search Config
        </h2>

        {!isEditing ? (
          <button
            onClick={() => setIsEditing(true)}
            className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-lg font-medium text-sm transition-colors"
          >
            Edit Config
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
              <Save className="w-4 h-4" /> {isSaving ? "Saving..." : "Save Config"}
            </button>
          </div>
        )}
      </div>

      {!isEditing ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-gray-200 p-4 rounded-xl flex items-start gap-3 bg-gray-50/50">
            <Search className="w-5 h-5 text-blue-500 mt-1 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Target Role</p>
              <h3 className="font-bold text-gray-900 text-lg">{config.role}</h3>
            </div>
          </div>

          <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
            <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Location</p>
            <h3 className="font-semibold text-gray-900">{config.location}</h3>
          </div>

          <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
            <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Work Mode</p>
            <h3 className="font-semibold text-gray-900">{config.workMode}</h3>
          </div>

          <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
            <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Min Salary</p>
            <h3 className="font-semibold text-green-600">{config.salaryCurrency === "INR" ? "₹" : "$"}{parseInt(config.salaryMin).toLocaleString()} / {config.salaryPeriod}</h3>
          </div>

          {/* New row for Evaluation Settings */}
          <div className="col-span-1 md:col-span-2 mt-2 pt-4 border-t border-gray-100">
            <h4 className="text-sm font-bold text-gray-800 mb-3">Evaluation Rules</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
                <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">AI Model</p>
                <h3 className="font-semibold text-gray-900">{config.llmModel || "llama3.2"}</h3>
              </div>
              <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
                <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Min Score Threshold</p>
                <h3 className="font-semibold text-gray-900">{config.minScore || 80} / 100</h3>
              </div>
              <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50 col-span-1 md:col-span-3">
                <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Custom Instructions</p>
                <p className="font-mono text-sm text-gray-700 bg-white p-3 border border-gray-200 rounded-lg whitespace-pre-wrap">{config.customInstructions || "No custom instructions provided."}</p>
              </div>
              <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50 col-span-1 md:col-span-3">
                <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Resume Link</p>
                <p className="font-mono text-sm text-gray-700 bg-white p-3 border border-gray-200 rounded-lg whitespace-pre-wrap break-all">
                  {config.resumeLink ? (
                    <a href={config.resumeLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                      {config.resumeLink}
                    </a>
                  ) : "No resume link provided."}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5 border border-blue-100 bg-blue-50/30 rounded-xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Target Role</label>
              <input
                type="text"
                value={editConfig.role}
                onChange={(e) => updateConfig("role", e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                placeholder="e.g. Lead Frontend Engineer"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Location</label>
              <input
                type="text"
                value={editConfig.location}
                onChange={(e) => updateConfig("location", e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                placeholder="e.g. San Francisco, CA or Remote"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Work Mode</label>
              <select
                value={editConfig.workMode}
                onChange={(e) => updateConfig("workMode", e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
              >
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>
            <div className=" col-span-2">
              <label className="block text-sm font-semibold text-gray-700 mb-2">Minimum Salary</label>
              <div className="flex gap-2">
                <select
                  value={editConfig.salaryCurrency}
                  onChange={(e) => updateConfig("salaryCurrency", e.target.value)}
                  className="w-1/3 px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                </select>
                <input
                  type="number"
                  value={editConfig.salaryMin}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  className="w-1/3 px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  placeholder="e.g. 120000"
                />
                <select
                  value={editConfig.salaryPeriod}
                  onChange={(e) => updateConfig("salaryPeriod", e.target.value)}
                  className="w-1/3 px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
                >
                  <option value="Yearly">Yearly</option>
                  <option value="Monthly">Monthly</option>
                </select>
              </div>
            </div>
          </div>

          {/* Evaluation Settings Edit */}
          <div className="mt-6 pt-6 border-t border-blue-200">
            <h4 className="text-sm font-bold text-gray-800 mb-4">Evaluation Rules</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">AI Model</label>
                <select
                  value={editConfig.llmModel || "llama3.2"}
                  onChange={(e) => updateConfig("llmModel", e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
                >
                  <option value="llama3.2">Llama 3.2</option>
                  <option value="llama3.1">Llama 3.1</option>
                  <option value="mistral">Mistral</option>
                  <option value="gemma2">Gemma 2</option>
                  <option value="qwen2">Qwen 2</option>
                  <option value="phi3">Phi-3</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Minimum Score Threshold (0-100)</label>
                <input
                  type="number"
                  min="0" max="100"
                  value={editConfig.minScore || 80}
                  onChange={(e) => updateConfig("minScore", parseInt(e.target.value) || 0)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  placeholder="e.g. 80"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-2">Custom Evaluation Instructions</label>
                <textarea
                  value={editConfig.customInstructions || ""}
                  onChange={(e) => updateConfig("customInstructions", e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow min-h-[100px]"
                  placeholder="e.g. Ignore jobs requiring 10+ years of experience. Heavily prioritize roles using Next.js."
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-2">Resume Link</label>
                <input
                  type="url"
                  value={editConfig.resumeLink || ""}
                  onChange={(e) => updateConfig("resumeLink", e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  placeholder="e.g. https://collection.cloudinary.com/..."
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
