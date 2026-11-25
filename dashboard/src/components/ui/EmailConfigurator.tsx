"use client";

import React, { useState, useEffect } from "react";
import { Mail, Save, X, Play, CheckCircle, AlertCircle, Loader2, Key } from "lucide-react";
import toast from "react-hot-toast";

import { useGetEmailConfigQuery, useUpdateEmailConfigMutation } from "@/lib/store/api/emailConfigApi";
import { useTestEmailConfigMutation } from "@/lib/store/api/configsApi";
import DarkSelect from "./DarkSelect";

interface FetchedEmailConfig {
  hasPassword?: boolean;
  testPassed?: boolean;
}

const EMAIL_PROVIDER_OPTIONS = [
  { value: "Gmail", label: "Gmail" },
  { value: "Outlook", label: "Outlook" },
  { value: "Custom", label: "Custom SMTP" },
];

export default function EmailConfigurator() {
  const { data: fetchedConfig, isLoading, refetch } = useGetEmailConfigQuery();
  const [updateEmailConfig, { isLoading: isSaving }] = useUpdateEmailConfigMutation();
  const [testEmailConfig, { isLoading: isTesting }] = useTestEmailConfigMutation();

  const [config, setConfig] = useState({
    provider: "Gmail",
    host: "smtp.gmail.com",
    port: "587",
    email: "",
    password: "",
    hasPassword: false,
    testPassed: false,
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState(config);

  useEffect(() => {
    if (fetchedConfig) {
      const merged = {
        provider: fetchedConfig.provider || "Gmail",
        host: fetchedConfig.host || "smtp.gmail.com",
        port: fetchedConfig.port || "587",
        email: fetchedConfig.email || "",
        password: "",
        hasPassword:
          Boolean((fetchedConfig as FetchedEmailConfig).hasPassword) ||
          (typeof fetchedConfig.password === "string" && fetchedConfig.password.length > 0),
        testPassed: (fetchedConfig as FetchedEmailConfig).testPassed || false,
      };
      setConfig(merged);
      setEditConfig(merged);
    }
  }, [fetchedConfig]);

  const handleProviderChange = (provider: string) => {
    if (provider === "Gmail") {
      setEditConfig((prev) => ({ ...prev, provider, host: "smtp.gmail.com", port: "587" }));
    } else if (provider === "Outlook") {
      setEditConfig((prev) => ({ ...prev, provider, host: "smtp-mail.outlook.com", port: "587" }));
    } else {
      setEditConfig((prev) => ({ ...prev, provider }));
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      await updateEmailConfig(editConfig as any).unwrap();
      setConfig(editConfig);
      setIsEditing(false);
      toast.success("Outbound SMTP configuration saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Error saving email configuration");
    }
  };

  const handleTestEmail = async () => {
    try {
      const result = await testEmailConfig({ email: config.email, password: config.password }).unwrap();
      if (result.success) {
        toast.success("Test email sent successfully! Check your inbox.");
        refetch();
      } else {
        toast.error("Failed to send test email");
        refetch();
      }
    } catch (error: any) {
      toast.error(error?.data?.error || "Error sending test email");
      refetch();
    }
  };

  const updateConfig = (field: string, value: string) => {
    setEditConfig((prev) => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-5 bg-[#141720]/80 rounded-xl border border-white/[0.08] text-slate-400 text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Outbound SMTP Config...</span>
      </div>
    );
  }

  return (
    <div className="bg-[#141720]/90 border border-white/[0.08] rounded-xl p-5 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.08] gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100 tracking-tight">Outbound SMTP Email Transporter</h2>
            <p className="text-xs text-slate-400">Configure SMTP credentials used to dispatch recruiter outreach messages.</p>
          </div>
        </div>

        {!isEditing ? (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="px-3.5 py-1.5 bg-white/[0.03] hover:bg-white/[0.06] text-slate-300 border border-white/[0.08] rounded-lg font-medium text-xs transition-all active:scale-98 cursor-pointer self-end sm:self-auto"
          >
            Edit Credentials
          </button>
        ) : (
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setEditConfig(config);
                setIsEditing(false);
              }}
              disabled={isSaving}
              className="px-3 py-1.5 border border-white/[0.08] hover:bg-white/[0.04] text-slate-400 hover:text-slate-200 rounded-lg font-medium text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs flex items-center gap-1.5 shadow-sm active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isSaving ? "Saving..." : "Save Transporter"}</span>
            </button>
          </div>
        )}
      </div>

      {!isEditing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-white/[0.06] p-3.5 rounded-lg bg-black/30">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Provider</p>
              <h3 className="font-semibold text-slate-100 text-sm">{config.provider}</h3>
            </div>
            <div className="border border-white/[0.06] p-3.5 rounded-lg bg-black/30">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Sender Email Address</p>
              <h3 className="font-medium text-blue-400 text-xs sm:text-sm break-all font-mono">
                {config.email || "Not Configured"}
              </h3>
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {config.testPassed ? (
                <span className="text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Transporter Verified</span>
                </span>
              ) : (
                <span className="text-amber-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Connection Not Yet Tested</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleTestEmail}
              disabled={isTesting || !config.email}
              className="px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/30 hover:bg-blue-600 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
            >
              <Play className={`w-3 h-3 ${isTesting ? "animate-spin" : ""}`} />
              <span>{isTesting ? "Testing..." : "Test Connection"}</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1.5">Email Provider</label>
              <DarkSelect
                options={EMAIL_PROVIDER_OPTIONS}
                value={editConfig.provider}
                onChange={handleProviderChange}
                accentColor="blue"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1.5">Sender Email Address</label>
              <input
                type="email"
                value={editConfig.email}
                onChange={(e) => updateConfig("email", e.target.value)}
                className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-colors"
                placeholder="your.name@gmail.com"
                required
              />
            </div>

            <div className="col-span-1 md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-300 mb-1.5">App Password</label>
              <input
                type="password"
                value={editConfig.password}
                onChange={(e) => updateConfig("password", e.target.value)}
                className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                placeholder={editConfig.hasPassword ? "Saved — leave blank to keep current password" : "16-character App Password"}
                autoComplete="new-password"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                For Gmail, generate a 16-character App Password from Google Account Security settings.
              </p>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
