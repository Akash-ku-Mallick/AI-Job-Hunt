"use client";

import { useState, useEffect } from "react";
import { Mail, Save, X, Settings2, Play, CheckCircle, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";

export default function EmailConfigurator() {
  const [config, setConfig] = useState({
    provider: "Gmail",
    host: "smtp.gmail.com",
    port: "587",
    email: "",
    password: "",
    testPassed: false
  });
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState(config);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const res = await fetch("/api/email-config");
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
        setEditConfig(data);
      }
    } catch (error) {
      console.error("Failed to fetch email config", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleProviderChange = (provider: string) => {
    if (provider === "Gmail") {
      setEditConfig(prev => ({ ...prev, provider, host: "smtp.gmail.com", port: "587" }));
    } else if (provider === "Outlook") {
      setEditConfig(prev => ({ ...prev, provider, host: "smtp-mail.outlook.com", port: "587" }));
    } else {
      setEditConfig(prev => ({ ...prev, provider }));
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/email-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editConfig),
      });
      
      if (res.ok) {
        setConfig(editConfig);
        setIsEditing(false);
      } else {
        toast.error("Failed to save email configuration.");
      }
    } catch (error) {
      toast.error("Error saving email configuration");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setIsTesting(true);
    try {
      const res = await fetch("/api/email-test", { method: "POST" });
      const data = await res.json();
      
      if (res.ok && data.success) {
        toast.success("Test email sent successfully! Check your inbox.");
        fetchConfig(); // Reload to get updated testPassed status
      } else {
        toast.error("Failed to send test email: " + data.error);
        fetchConfig();
      }
    } catch (error) {
      toast.error("Error sending test email");
    } finally {
      setIsTesting(false);
    }
  };

  const updateConfig = (field: string, value: string) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) return <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100 h-full">Loading Email Config...</div>;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col h-full">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Mail className="w-5 h-5 text-gray-700" />
          Email Configuration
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
              onClick={() => { setEditConfig(config); setIsEditing(false); }}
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
        <div className="flex-1 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
               <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Provider</p>
               <h3 className="font-semibold text-gray-900">{config.provider}</h3>
            </div>
            <div className="border border-gray-200 p-4 rounded-xl bg-gray-50/50">
               <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Email Address</p>
               <h3 className="font-semibold text-gray-900 break-all">{config.email || "Not Configured"}</h3>
            </div>
          </div>
          
          <div className="mt-auto pt-4 border-t border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium">
              {config.testPassed ? (
                <span className="text-green-600 flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Ready for Auto-Apply</span>
              ) : (
                <span className="text-amber-500 flex items-center gap-1"><AlertCircle className="w-4 h-4" /> Requires Test Run</span>
              )}
            </div>
            
            <button 
              onClick={handleTestEmail}
              disabled={isTesting || !config.email}
              className="px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <Play className="w-4 h-4" /> {isTesting ? "Sending..." : "Test Connection"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pr-2">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Email Provider</label>
              <select 
                value={editConfig.provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
              >
                <option value="Gmail">Gmail</option>
                <option value="Outlook">Outlook</option>
                <option value="Custom">Custom SMTP</option>
              </select>
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Sender Email Address</label>
              <input 
                type="email" 
                value={editConfig.email}
                onChange={(e) => updateConfig("email", e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                placeholder="your.name@gmail.com"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">App Password</label>
              <input 
                type="password" 
                value={editConfig.password}
                onChange={(e) => updateConfig("password", e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                placeholder="16-character App Password"
              />
              <p className="text-xs text-gray-500 mt-2">If using Gmail, do not use your standard password. <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">Generate an App Password here</a>.</p>
            </div>
            
            {editConfig.provider === "Custom" && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">SMTP Host</label>
                  <input 
                    type="text" 
                    value={editConfig.host}
                    onChange={(e) => updateConfig("host", e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Port</label>
                  <input 
                    type="text" 
                    value={editConfig.port}
                    onChange={(e) => updateConfig("port", e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
