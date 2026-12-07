"use client";

import React, { useMemo, useState } from "react";
import { Mail, Save, X, Play, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import toast from "react-hot-toast";

import { getApiErrorMessage } from "@/lib/apiError";
import {
  useGetEmailConfigQuery,
  useUpdateEmailConfigMutation,
  type EmailConfigData,
} from "@/lib/store/api/emailConfigApi";
import { useTestEmailConfigMutation } from "@/lib/store/api/configsApi";
import DarkSelect from "./DarkSelect";

interface FetchedEmailConfig extends EmailConfigData {
  hasPassword?: boolean;
  testPassed?: boolean;
}

interface EmailViewState {
  provider: string;
  host: string;
  port: string;
  email: string;
  password: string;
  hasPassword: boolean;
  testPassed: boolean;
}

const DEFAULT_CONFIG: EmailViewState = {
  provider: "Gmail",
  host: "smtp.gmail.com",
  port: "587",
  email: "",
  password: "",
  hasPassword: false,
  testPassed: false,
};

const EMAIL_PROVIDER_OPTIONS = [
  { value: "Gmail", label: "Gmail" },
  { value: "Outlook", label: "Outlook" },
  { value: "Custom", label: "Custom SMTP" },
];

export default function EmailConfigurator() {
  const { data: fetchedConfig, isLoading, refetch } = useGetEmailConfigQuery();
  const [updateEmailConfig, { isLoading: isSaving }] = useUpdateEmailConfigMutation();
  const [testEmailConfig, { isLoading: isTesting }] = useTestEmailConfigMutation();

  const [savedOverride, setSavedOverride] = useState<EmailViewState | null>(null);
  const [editDraft, setEditDraft] = useState<EmailViewState | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const serverConfig = useMemo<EmailViewState>(() => {
    if (!fetchedConfig) return DEFAULT_CONFIG;
    const raw = fetchedConfig as FetchedEmailConfig;
    return {
      provider: raw.provider || "Gmail",
      host: raw.host || "smtp.gmail.com",
      port: raw.port || "587",
      email: raw.email || "",
      password: "",
      hasPassword:
        Boolean(raw.hasPassword) ||
        (typeof raw.password === "string" && raw.password.length > 0),
      testPassed: Boolean(raw.testPassed),
    };
  }, [fetchedConfig]);

  const config = savedOverride ?? serverConfig;
  const activeDraft = editDraft ?? config;

  const handleProviderChange = (provider: string) => {
    setEditDraft((prev) => {
      const base = prev ?? config;
      if (provider === "Gmail") {
        return { ...base, provider, host: "smtp.gmail.com", port: "587" };
      }
      if (provider === "Outlook") {
        return { ...base, provider, host: "smtp-mail.outlook.com", port: "587" };
      }
      return { ...base, provider };
    });
  };

  const updateDraftField = (field: keyof EmailViewState, value: string) => {
    setEditDraft((prev) => ({ ...(prev ?? config), [field]: value }));
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      await updateEmailConfig({
        provider: activeDraft.provider,
        host: activeDraft.host,
        port: activeDraft.port,
        email: activeDraft.email,
        password: activeDraft.password,
      }).unwrap();
      setSavedOverride({
        ...activeDraft,
        hasPassword: activeDraft.hasPassword || activeDraft.password.length > 0,
        password: "",
      });
      setEditDraft(null);
      setIsEditing(false);
      toast.success("Outbound SMTP configuration saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Error saving email configuration"));
    }
  };

  const handleTestEmail = async () => {
    try {
      const result = await testEmailConfig({ email: config.email, password: config.password }).unwrap();
      if (result.success) {
        toast.success("Test email sent. Check your inbox.");
      } else {
        toast.error("Failed to send test email");
      }
      setSavedOverride(null);
      refetch();
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Error sending test email"));
      refetch();
    }
  };

  if (isLoading) {
    return (
      <div className="bg-[#121622] rounded-2xl border border-white/[0.08] p-6 text-[#7a8296] text-xs font-mono flex items-center gap-3">
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-blue-400" />
        <span>Loading outbound SMTP configuration</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.06] gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center shrink-0">
            <Mail size={16} strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-sm font-medium text-[#eef0f5] tracking-tight">
              Outbound SMTP transporter
            </h2>
            <p className="text-xs text-[#7a8296] mt-0.5">
              Credentials used to dispatch recruiter outreach messages.
            </p>
          </div>
        </div>

        {!isEditing ? (
          <button
            type="button"
            onClick={() => {
              setEditDraft(config);
              setIsEditing(true);
            }}
            className="px-3 py-1.5 bg-[#1a1f2e] hover:bg-[#22283a] text-[#eef0f5] border border-white/[0.08] rounded-lg font-medium text-xs transition-colors cursor-pointer self-end sm:self-auto"
          >
            Edit credentials
          </button>
        ) : (
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setEditDraft(null);
                setIsEditing(false);
              }}
              disabled={isSaving}
              className="px-3 py-1.5 border border-white/[0.08] hover:bg-white/[0.04] text-[#a3a9b8] hover:text-[#eef0f5] rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <X size={13} strokeWidth={1.5} />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 size={13} strokeWidth={1.5} className="animate-spin" /> : <Save size={13} strokeWidth={1.5} />}
              <span>{isSaving ? "Saving..." : "Save transporter"}</span>
            </button>
          </div>
        )}
      </div>

      {!isEditing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-white/[0.06] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] font-medium text-[#7a8296] mb-1">Provider</p>
              <h3 className="font-medium text-[#eef0f5] text-sm">{config.provider}</h3>
            </div>
            <div className="border border-white/[0.06] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] font-medium text-[#7a8296] mb-1">Sender email address</p>
              <h3 className="font-medium text-blue-400 text-xs sm:text-sm break-all font-mono">
                {config.email || "Not configured"}
              </h3>
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {config.testPassed ? (
                <span className="text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle size={14} strokeWidth={1.5} />
                  <span>Transporter verified</span>
                </span>
              ) : (
                <span className="text-amber-400 flex items-center gap-1.5">
                  <AlertCircle size={14} strokeWidth={1.5} />
                  <span>Connection not yet tested</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleTestEmail}
              disabled={isTesting || !config.email}
              className="px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/30 hover:bg-blue-600 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Play size={12} strokeWidth={1.5} className={isTesting ? "animate-spin" : ""} />
              <span>{isTesting ? "Testing..." : "Test connection"}</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
                Email provider
              </label>
              <DarkSelect
                options={EMAIL_PROVIDER_OPTIONS}
                value={activeDraft.provider}
                onChange={handleProviderChange}
                accentColor="blue"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
                Sender email address
              </label>
              <input
                type="email"
                value={activeDraft.email}
                onChange={(e) => updateDraftField("email", e.target.value)}
                className="w-full h-9 px-3 bg-[#0d1018] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-colors"
                placeholder="your.name@gmail.com"
                required
              />
            </div>

            <div className="col-span-1 md:col-span-2">
              <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
                App password
              </label>
              <input
                type="password"
                value={activeDraft.password}
                onChange={(e) => updateDraftField("password", e.target.value)}
                className="w-full h-9 px-3 bg-[#0d1018] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                placeholder={
                  activeDraft.hasPassword
                    ? "Saved — leave blank to keep current password"
                    : "16-character App Password"
                }
                autoComplete="new-password"
              />
              <p className="text-[11px] text-[#7a8296] mt-1">
                For Gmail, generate a 16-character App Password from Google Account Security settings.
              </p>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
