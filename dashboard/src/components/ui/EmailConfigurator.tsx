"use client";

import { useState, useEffect } from "react";
import { Mail, Save, X, Play, CheckCircle, AlertCircle } from "lucide-react";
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
        toast.success("Email configuration saved!");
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
        fetchConfig();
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

  if (isLoading) return <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono">Loading Email Config...</div>;

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col justify-between space-y-6">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
            <Mail size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">SMTP Email Outbound Transporter</h2>
            <p className="text-xs text-slate-400">Configure SMTP credentials for recruiter outreach emails.</p>
          </div>
        </div>
        
        {!isEditing ? (
          <button 
            onClick={() => setIsEditing(true)}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95"
          >
            Edit Credentials
          </button>
        ) : (
          <div className="flex gap-2">
            <button 
              onClick={() => { setEditConfig(config); setIsEditing(false); }}
              disabled={isSaving}
              className="px-3.5 py-1.5 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-full font-semibold text-xs flex items-center gap-1.5"
            >
              <X size={14} /> Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-full font-semibold text-xs flex items-center gap-1.5 uppercase tracking-wider shadow-lg shadow-cyan-600/30 active:scale-95 transition-all"
            >
              <Save size={14} /> {isSaving ? "Saving..." : "Save Transporter"}
            </button>
          </div>
        )}
      </div>

      {!isEditing ? (
        <div className="flex-1 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
               <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Provider</p>
               <h3 className="font-bold text-white text-base">{config.provider}</h3>
            </div>
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
               <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Sender Email Address</p>
               <h3 className="font-semibold text-cyan-300 text-sm break-all">{config.email || "Not Configured"}</h3>
            </div>
          </div>
          
          <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {config.testPassed ? (
                <span className="text-emerald-400 flex items-center gap-1.5"><CheckCircle size={15} /> Transporter Active & Verified</span>
              ) : (
                <span className="text-amber-400 flex items-center gap-1.5"><AlertCircle size={15} /> Needs Connection Test</span>
              )}
            </div>
            
            <button 
              onClick={handleTestEmail}
              disabled={isTesting || !config.email}
              className="px-4 py-2 rounded-full bg-cyan-600/20 text-cyan-400 border border-cyan-500/40 hover:bg-cyan-600 hover:text-white text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 shadow-md transition-all active:scale-95 disabled:opacity-50"
            >
              <Play size={13} /> {isTesting ? "Testing..." : "Test Connection"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Email Provider</label>
              <select 
                value={editConfig.provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-cyan-500 focus:outline-none"
              >
                <option value="Gmail">Gmail</option>
                <option value="Outlook">Outlook</option>
                <option value="Custom">Custom SMTP</option>
              </select>
            </div>
            
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Sender Email Address</label>
              <input 
                type="email" 
                value={editConfig.email}
                onChange={(e) => updateConfig("email", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-cyan-500 focus:outline-none"
                placeholder="your.name@gmail.com"
              />
            </div>

            <div className="col-span-1 md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">App Password</label>
              <input 
                type="password" 
                value={editConfig.password}
                onChange={(e) => updateConfig("password", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-cyan-500 focus:outline-none"
                placeholder="16-character App Password"
              />
              <p className="text-[11px] text-slate-500 mt-1">Generate a 16-character App Password from Google Account Security settings.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
