"use client";

import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import {
  Mail,
  Save,
  Play,
  CheckCircle,
  AlertCircle,
  Key,
  Send,
  Eye,
  EyeOff,
  ShieldAlert,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  ExternalLink,
  BookOpen,
  Info,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import { useGetEmailConfigQuery } from "@/lib/store/api/emailConfigApi";
import { useLazyGetTelegramChatsQuery, useTestInboundEmailMutation } from "@/lib/store/api/configsApi";
import { useSaveEmailOAuthMutation } from "@/lib/store/api/systemApi";
import DarkSelect from "./DarkSelect";

const AUTH_MODE_OPTIONS = [
  { value: "imap", label: "IMAP Fallback (Uses Outbound SMTP Password)" },
  { value: "oauth2", label: "OAuth 2.0 Credentials (Gmail / Google Cloud)" },
];

interface FetchedInboundConfig {
  authMode?: string;
  email?: string;
  oauth2?: {
    clientId?: string;
    clientSecret?: string;
    hasClientSecret?: boolean;
    accessToken?: string;
    refreshToken?: string;
  };
  telegram?: {
    botToken?: string;
    hasBotToken?: boolean;
    chatId?: string;
  };
}

export interface InboundFormValues {
  authMode: "imap" | "oauth2";
  clientId: string;
  clientSecret: string;
  telegramBotToken: string;
  telegramChatId: string;
}

export default function InboundConfigurator() {
  const { data: emailConfigData, isLoading, refetch: refetchConfig } = useGetEmailConfigQuery();
  const [getTelegramChats] = useLazyGetTelegramChatsQuery();
  const [testInboundEmail] = useTestInboundEmailMutation();

  const [hasClientSecret, setHasClientSecret] = useState(false);
  const [hasBotToken, setHasBotToken] = useState(false);
  const [isOAuthConnected, setIsOAuthConnected] = useState(false);
  const [outboundEmail, setOutboundEmail] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [isTestingTg, setIsTestingTg] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [tgTestMsg, setTgTestMsg] = useState("🔔 Hello from AI Job Hunt! Inbound notifications are active.");
  const [detectedChats, setDetectedChats] = useState<any[]>([]);
  const [isFetchingChats, setIsFetchingChats] = useState(false);

  const [showOAuthGuide, setShowOAuthGuide] = useState(true);
  const [showImapGuide, setShowImapGuide] = useState(false);
  const [redirectUri, setRedirectUri] = useState("http://localhost:3006/api/email/oauth");
  const [copiedUri, setCopiedUri] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    getValues,
    reset,
    formState: { errors, isDirty },
  } = useForm<InboundFormValues>({
    defaultValues: {
      authMode: "imap",
      clientId: "",
      clientSecret: "",
      telegramBotToken: "",
      telegramChatId: "",
    },
  });

  const authMode = watch("authMode");
  const telegramChatId = watch("telegramChatId");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setRedirectUri(`${window.location.origin}/api/email/oauth`);
    }
  }, []);

  useEffect(() => {
    if (emailConfigData) {
      const fetched = emailConfigData as FetchedInboundConfig;
      const fetchedOauth2 = fetched.oauth2 || {};
      const fetchedTelegram = fetched.telegram || {};

      setHasClientSecret(Boolean(fetchedOauth2.hasClientSecret) || Boolean(fetchedOauth2.clientSecret));
      setHasBotToken(Boolean(fetchedTelegram.hasBotToken) || Boolean(fetchedTelegram.botToken));
      setIsOAuthConnected(Boolean(fetchedOauth2.accessToken && fetchedOauth2.refreshToken));
      setOutboundEmail(fetched.email || "");

      reset({
        authMode: (fetched.authMode === "oauth2" ? "oauth2" : "imap") as "imap" | "oauth2",
        clientId: fetchedOauth2.clientId || "",
        clientSecret: "",
        telegramBotToken: "",
        telegramChatId: fetchedTelegram.chatId || "",
      });

      if (fetchedTelegram.hasBotToken || fetchedTelegram.botToken) {
        fetchTelegramChats();
      }
    }
  }, [emailConfigData, reset]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth_success")) {
      toast.success("Google Gmail OAuth connected successfully!");
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (params.get("oauth_error")) {
      toast.error("OAuth connection failed: " + params.get("oauth_error"));
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleCopyUri = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      toast.success("Authorized Redirect URI copied to clipboard!");
      setTimeout(() => setCopiedUri(false), 2000);
    }
  };

  const fetchTelegramChats = async () => {
    try {
      const res = await getTelegramChats().unwrap();
      if (Array.isArray(res.chats)) {
        setDetectedChats(res.chats);
      }
    } catch {}
  };

  const handleFetchTelegramChats = async () => {
    const token = getValues("telegramBotToken");
    if (!token && !hasBotToken) {
      toast.error("Please enter a Telegram Bot Token first!");
      return;
    }

    setIsFetchingChats(true);
    try {
      const res = await getTelegramChats().unwrap();
      if (Array.isArray(res.chats)) {
        setDetectedChats(res.chats);
        if (res.chats.length === 0) {
          toast.error("No active chats found. Please send your bot a message (e.g. 'Hi') first, then retry!");
        } else {
          toast.success(`Discovered ${res.chats.length} active chat(s)! Select yours from the dropdown.`);
        }
      }
    } catch (e: any) {
      toast.error("Error fetching Telegram chats: " + (e?.data?.error || e?.message || "Unknown error"));
    } finally {
      setIsFetchingChats(false);
    }
  };

  const [saveEmailOAuth] = useSaveEmailOAuthMutation();

  const onSubmit = async (values: InboundFormValues) => {
    setIsSaving(true);
    try {
      const payload = {
        authMode: values.authMode,
        clientId: values.clientId,
        clientSecret: values.clientSecret,
        telegramBotToken: values.telegramBotToken,
        telegramChatId: values.telegramChatId,
      };

      const res = await saveEmailOAuth(payload).unwrap();
      if (res.success) {
        toast.success("Inbound credentials saved successfully!");
        refetchConfig();
      } else {
        toast.error("Failed to save credentials: " + (res.error || "Unknown error"));
      }
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error;
      toast.error(msg ? "Failed to save credentials: " + msg : "Error saving credentials");
    } finally {
      setIsSaving(false);
    }
  };

  const handleOAuthLogin = handleSubmit(async (values) => {
    if (!values.clientId || (!values.clientSecret && !hasClientSecret)) {
      toast.error("Please enter and save both Google Client ID and Secret first!");
      return;
    }
    await onSubmit(values);
    window.location.href = "/api/email/oauth";
  });

  const handleTestTelegram = async () => {
    const botToken = getValues("telegramBotToken");
    const chatId = getValues("telegramChatId");
    if ((!botToken && !hasBotToken) || !chatId) {
      toast.error("Telegram bot credentials must be filled out to test!");
      return;
    }

    // Auto-save form values first
    await onSubmit(getValues());

    setIsTestingTg(true);
    try {
      const data = await testInboundEmail({ action: "test_telegram", telegramMessage: tgTestMsg }).unwrap();
      if (data.success) {
        toast.success("Telegram test message sent!");
      } else {
        toast.error("Telegram test failed: " + ((data as any).error || (data as any).stderr));
      }
    } catch (e: any) {
      toast.error(e?.data?.error || "Network error testing Telegram alert");
    } finally {
      setIsTestingTg(false);
    }
  };

  const handleRunPollNow = async () => {
    setIsPolling(true);
    toast.loading("Polling inbox, checking replies, and running local LLM analysis...", { id: "polling-toast" });
    try {
      const data = await testInboundEmail({ action: "poll_now" }).unwrap();
      if (data.success) {
        toast.success("Inbox successfully polled! Processed new emails.", { id: "polling-toast" });
      } else {
        toast.error("Inbox poll failed: " + ((data as any).error || (data as any).stderr), { id: "polling-toast" });
      }
    } catch (e: any) {
      toast.error(e?.data?.error || "Network error polling inbox", { id: "polling-toast" });
    } finally {
      setIsPolling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#141720]/80 rounded-xl border border-white/[0.08] text-slate-400 text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Inbound Watcher Configuration...</span>
      </div>
    );
  }

  return (
    <div className="bg-[#141720]/90 border border-white/[0.08] rounded-xl p-5 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.08] gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100 tracking-tight">Automated Inbound Email Watcher</h2>
            <p className="text-xs text-slate-400">Monitor recruiter responses, map matching applications, and parse replies.</p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={handleRunPollNow}
            disabled={isPolling}
            className="px-3 py-1.5 bg-white/[0.03] hover:bg-white/[0.06] text-slate-300 border border-white/[0.08] rounded-lg font-medium text-xs transition-all active:scale-98 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            title="Search inbox for recent recruiter responses"
          >
            <Play className={`w-3.5 h-3.5 ${isPolling ? "animate-spin text-blue-400" : ""}`} />
            <span>{isPolling ? "Polling..." : "Sync Now"}</span>
          </button>

          <button
            type="button"
            onClick={handleSubmit(onSubmit)}
            disabled={isSaving}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs flex items-center gap-1.5 shadow-sm active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSaving ? "Saving..." : isDirty ? "Save Changes *" : "Save Settings"}</span>
          </button>
        </div>
      </div>

      {/* Main Form Body */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Column 1: Watcher Authentication */}
          <div className="space-y-4 md:border-r md:border-white/[0.06] md:pr-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-blue-400" />
                <span>Watcher Authentication Mode</span>
              </h3>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                Inbound Provider Access Method
              </label>
              <DarkSelect
                options={AUTH_MODE_OPTIONS}
                value={authMode}
                onChange={(val) => setValue("authMode", val as "imap" | "oauth2", { shouldDirty: true })}
                accentColor="blue"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                IMAP checks recent emails asynchronously. OAuth 2.0 connects directly via the official Gmail API.
              </p>
            </div>

            {/* Mode 1: IMAP Fallback */}
            {authMode === "imap" && (
              <div className="bg-black/40 border border-white/[0.08] rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Active via IMAP Mode</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowImapGuide(!showImapGuide)}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" />
                    <span>{showImapGuide ? "Hide Guide" : "Gmail IMAP Setup"}</span>
                    {showImapGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>

                <p className="text-xs text-slate-400">
                  Watcher connects to <span className="text-slate-200 font-medium">{outboundEmail || "configured SMTP email"}</span> using your SMTP App Password. No Google Cloud Console project is required.
                </p>

                {showImapGuide && (
                  <div className="bg-[#141720] border border-white/[0.08] rounded-lg p-3 space-y-2 text-xs text-slate-300">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-blue-400" />
                      <span>How to enable Gmail IMAP access:</span>
                    </span>
                    <ol className="list-decimal pl-4 space-y-1 text-slate-400 text-[11px]">
                      <li>
                        In Gmail, open <b className="text-slate-200">Settings ⚙ &gt; See all settings &gt; Forwarding and POP/IMAP</b> and select <b className="text-emerald-400">Enable IMAP</b>.
                      </li>
                      <li>
                        Ensure <b className="text-slate-200">2-Step Verification</b> is active on your Google Account at{" "}
                        <a
                          href="https://myaccount.google.com/security"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-400 hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>myaccount.google.com/security</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>.
                      </li>
                      <li>
                        Create an{" "}
                        <a
                          href="https://myaccount.google.com/apppasswords"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-400 hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>App Password</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>{" "}
                        (e.g. named <i>AI-Job-Hunt</i>), and copy the 16-character code.
                      </li>
                      <li>Enter that 16-character password into your Outbound SMTP configuration password field.</li>
                    </ol>
                  </div>
                )}
              </div>
            )}

            {/* Mode 2: OAuth2 Credentials */}
            {authMode === "oauth2" && (
              <div className="space-y-4 bg-black/40 border border-white/[0.08] p-3.5 rounded-xl">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200">Google Cloud Console App Details</h4>
                  <button
                    type="button"
                    onClick={() => setShowOAuthGuide(!showOAuthGuide)}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" />
                    <span>{showOAuthGuide ? "Hide Guide" : "Step-by-Step Guide"}</span>
                    {showOAuthGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>

                {/* Step-by-Step Interactive Guide */}
                {showOAuthGuide && (
                  <div className="bg-[#141720] border border-blue-500/20 rounded-lg p-3 space-y-3 text-xs">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                      <span className="font-semibold text-slate-200 flex items-center gap-1.5 text-xs">
                        <HelpCircle className="w-3.5 h-3.5 text-blue-400" />
                        <span>Google Cloud Console Setup Checklist</span>
                      </span>
                      <a
                        href="https://console.cloud.google.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                      >
                        <span>Open Console</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>

                    <div className="space-y-2.5 text-[11px] text-slate-300">
                      {/* Step 1 */}
                      <div className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          1
                        </span>
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-200">Create or Select a Project:</span>
                          <p className="text-slate-400">
                            Go to{" "}
                            <a
                              href="https://console.cloud.google.com/projectcreate"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-400 hover:underline"
                            >
                              console.cloud.google.com
                            </a>{" "}
                            and create a new project named <code className="bg-black/60 px-1 py-0.5 rounded text-slate-300">AI-Job-Hunt</code>.
                          </p>
                        </div>
                      </div>

                      {/* Step 2 */}
                      <div className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          2
                        </span>
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-200">Enable Gmail API:</span>
                          <p className="text-slate-400">
                            Navigate to{" "}
                            <a
                              href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-400 hover:underline"
                            >
                              APIs &amp; Services &gt; Library
                            </a>
                            , search for <b className="text-slate-200">Gmail API</b>, and click <b className="text-emerald-400">Enable</b>.
                          </p>
                        </div>
                      </div>

                      {/* Step 3 */}
                      <div className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          3
                        </span>
                        <div className="space-y-1">
                          <span className="font-semibold text-slate-200">Configure OAuth Consent Screen &amp; Test Users:</span>
                          <p className="text-slate-400">
                            Go to{" "}
                            <a
                              href="https://console.cloud.google.com/apis/credentials/consent"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-400 hover:underline"
                            >
                              OAuth consent screen
                            </a>
                            :
                          </p>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-400">
                            <li>Choose User Type: <b className="text-slate-200">External</b>.</li>
                            <li>Fill in App Name (<code className="bg-black/60 px-1 py-0.5 rounded text-slate-300">AI Job Hunt</code>) and your user email.</li>
                            <li>Add Scopes: <code className="bg-black/60 px-1 py-0.5 rounded text-slate-300">.../auth/gmail.readonly</code> and <code className="bg-black/60 px-1 py-0.5 rounded text-slate-300">.../auth/gmail.modify</code>.</li>
                          </ul>
                          <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[10px] flex items-start gap-1.5 mt-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                            <span>
                              <b>CRITICAL:</b> In the <b>Test users</b> section, click <b>Add users</b> and enter your personal Gmail address. If omitted, Google blocks authorization with <i>Error 403: access_denied</i>.
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Step 4 */}
                      <div className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          4
                        </span>
                        <div className="space-y-1.5 w-full">
                          <span className="font-semibold text-slate-200">Create OAuth Client ID &amp; Add Redirect URI:</span>
                          <p className="text-slate-400">
                            Go to{" "}
                            <a
                              href="https://console.cloud.google.com/apis/credentials"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-400 hover:underline"
                            >
                              Credentials &gt; Create Credentials &gt; OAuth client ID
                            </a>
                            . Select Application type: <b className="text-slate-200">Web application</b>.
                          </p>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-400 mb-1">
                              Add this exact URI under <b>Authorized redirect URIs</b>:
                            </label>
                            <div className="flex items-center gap-1.5 bg-black/60 border border-white/[0.08] rounded-lg p-1.5">
                              <code className="text-[10px] font-mono text-blue-300 select-all flex-1 truncate px-1">
                                {redirectUri}
                              </code>
                              <button
                                type="button"
                                onClick={handleCopyUri}
                                className="px-2 py-1 bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 rounded text-[10px] font-medium flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                                title="Copy Redirect URI"
                              >
                                {copiedUri ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedUri ? "Copied" : "Copy"}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Step 5 */}
                      <div className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          5
                        </span>
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-200">Save Credentials &amp; Connect:</span>
                          <p className="text-slate-400">
                            Copy the generated <b>Client ID</b> and <b>Client Secret</b> into the inputs below, click <b className="text-slate-200">Save Settings</b>, then click <b className="text-blue-400">Connect Google Gmail</b>.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Google Client ID</label>
                    <input
                      type="text"
                      {...register("clientId")}
                      className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                      placeholder="xxxxxxxxxxxx-xxxxxxxx.apps.googleusercontent.com"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Google Client Secret</label>
                    <div className="relative">
                      <input
                        type={showSecret ? "text" : "password"}
                        {...register("clientSecret")}
                        className="w-full px-3 py-2 pr-9 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                        placeholder={hasClientSecret ? "Saved — leave blank to keep current secret" : "GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx"}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret(!showSecret)}
                        className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-200"
                        title={showSecret ? "Hide secret" : "Show secret"}
                      >
                        {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-between border-t border-white/[0.06]">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      {isOAuthConnected ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Connected</span>
                        </span>
                      ) : (
                        <span className="text-amber-400 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Offline</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleOAuthLogin}
                      className="px-3 py-1.5 bg-blue-500/10 text-blue-400 border border-blue-500/30 hover:bg-blue-600 hover:text-white rounded-lg text-xs font-medium transition-all active:scale-98 cursor-pointer"
                    >
                      {isOAuthConnected ? "Reconnect Gmail Account" : "Connect Google Gmail"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Column 2: Telegram Alerts Setup */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-blue-400" />
              <span>Telegram Bot Notifications</span>
            </h3>

            <p className="text-xs text-slate-400">
              Receive real-time alerts for interview invitations, job offers, and application responses directly in Telegram.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Telegram Bot Token</label>
                <input
                  type="password"
                  {...register("telegramBotToken")}
                  className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                  placeholder={hasBotToken ? "Saved — leave blank to keep current token" : "123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"}
                  autoComplete="new-password"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Create a bot with <b className="text-slate-300">@BotFather</b> on Telegram to receive your bot token.
                </p>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-medium text-slate-300">Telegram Chat ID</label>
                  <button
                    type="button"
                    onClick={handleFetchTelegramChats}
                    disabled={isFetchingChats}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-medium disabled:opacity-50 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {isFetchingChats ? "Fetching..." : "Fetch Active Users ⟳"}
                  </button>
                </div>

                {detectedChats.length > 0 ? (
                  <div className="space-y-2">
                    <DarkSelect
                      options={[
                        { value: "", label: "-- Select Detected User --" },
                        ...detectedChats.map((c: any) => ({
                          value: String(c.id),
                          label: `${c.name} [ID: ${c.id}]`,
                        })),
                        { value: "custom", label: "-- Custom Chat ID (Enter Below) --" },
                      ]}
                      value={telegramChatId}
                      onChange={(val) => setValue("telegramChatId", val, { shouldDirty: true })}
                      accentColor="blue"
                      isSearchable
                    />

                    {(telegramChatId === "custom" || !detectedChats.some((c: any) => String(c.id) === String(telegramChatId))) && (
                      <input
                        type="text"
                        value={telegramChatId === "custom" ? "" : telegramChatId}
                        onChange={(e) => setValue("telegramChatId", e.target.value, { shouldDirty: true })}
                        className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                        placeholder="987654321"
                      />
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <input
                      type="text"
                      {...register("telegramChatId")}
                      className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 text-xs focus:ring-1 focus:ring-blue-500 focus:border-blue-500 focus:outline-none font-mono transition-colors"
                      placeholder="987654321"
                    />
                    <p className="text-[11px] text-slate-500">
                      Enter your numeric Chat ID, or message your bot on Telegram and click &ldquo;Fetch Active Users&rdquo; to auto-detect.
                    </p>
                  </div>
                )}
              </div>

              {/* Bot Test Action */}
              <div className="pt-3 border-t border-white/[0.06] space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tgTestMsg}
                    onChange={(e) => setTgTestMsg(e.target.value)}
                    className="flex-1 px-3 py-1.5 bg-black/40 border border-white/[0.08] rounded-lg text-slate-300 text-xs focus:outline-none focus:border-blue-500"
                    placeholder="Test message..."
                  />
                  <button
                    type="button"
                    onClick={handleTestTelegram}
                    disabled={isTestingTg}
                    className="px-3 py-1.5 bg-white/[0.03] hover:bg-white/[0.06] text-slate-200 border border-white/[0.08] rounded-lg font-medium text-xs transition-all flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>{isTestingTg ? "Sending..." : "Test Bot"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Safety Notice Note */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
        <ShieldAlert className="text-amber-400 shrink-0 w-4 h-4 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-200">Inbox Monitoring Notice:</span> Processed recruiter responses will automatically be labeled with <code className="bg-black/50 border border-white/[0.08] text-blue-300 px-1.5 py-0.5 rounded text-[11px] font-mono">AI-Job-Hunt/Processed</code>. The watcher does not delete, trash, or archive any emails to protect your inbox integrity.
        </div>
      </div>
    </div>
  );
}
