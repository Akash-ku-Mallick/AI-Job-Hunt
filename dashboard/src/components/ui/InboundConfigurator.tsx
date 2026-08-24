"use client";

import { useState, useEffect } from "react";
import { Mail, Save, Play, CheckCircle, AlertCircle, Key, Send, Eye, EyeOff, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";

export default function InboundConfigurator() {
  const [config, setConfig] = useState<any>({
    authMode: "imap",
    email: "",
    oauth2: {
      clientId: "",
      clientSecret: "",
      accessToken: "",
      refreshToken: ""
    },
    telegram: {
      botToken: "",
      chatId: ""
    }
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTestingTg, setIsTestingTg] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [tgTestMsg, setTgTestMsg] = useState("🔔 Hello from AI Job Hunt! Telegram notifications are active.");
  const [detectedChats, setDetectedChats] = useState<any[]>([]);
  const [isFetchingChats, setIsFetchingChats] = useState(false);

  useEffect(() => {
    fetchConfig();
    
    // Check url search params for success/error query params from oauth redirect callbacks
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth_success")) {
      toast.success("Google Gmail OAuth connected successfully!");
      // Clean query parameters from URL
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (params.get("oauth_error")) {
      toast.error("OAuth connection failed: " + params.get("oauth_error"));
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const fetchTelegramChats = async (token: string) => {
    try {
      const res = await fetch(`/api/email/telegram-chats?token=${token}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.chats)) {
        setDetectedChats(data.chats);
      }
    } catch (e) {}
  };

  const handleFetchTelegramChats = async () => {
    if (!config.telegram.botToken) {
      toast.error("Please enter a Telegram Bot Token first!");
      return;
    }
    
    setIsFetchingChats(true);
    try {
      const res = await fetch(`/api/email/telegram-chats?token=${config.telegram.botToken}`);
      const data = await res.json();
      
      if (res.ok && Array.isArray(data.chats)) {
        setDetectedChats(data.chats);
        if (data.chats.length === 0) {
          toast.error("No active chats found. Please send your bot a message (e.g. 'Hi') first, then retry!");
        } else {
          toast.success(`Discovered ${data.chats.length} active chat(s)! Select yours from the dropdown.`);
        }
      } else {
        toast.error("Failed to detect users: " + (data.error || "Unknown error"));
      }
    } catch (e) {
      toast.error("Network error fetching Telegram chats");
    } finally {
      setIsFetchingChats(false);
    }
  };

  const fetchConfig = async () => {
    try {
      const res = await fetch("/api/email-config");
      if (res.ok) {
        const data = await res.json();
        setConfig((prev: any) => ({
          ...prev,
          ...data,
          oauth2: {
            clientId: data.oauth2?.clientId || "",
            clientSecret: data.oauth2?.clientSecret || "",
            accessToken: data.oauth2?.accessToken || "",
            refreshToken: data.oauth2?.refreshToken || ""
          },
          telegram: {
            botToken: data.telegram?.botToken || "",
            chatId: data.telegram?.chatId || ""
          }
        }));
        
        if (data.telegram?.botToken) {
          fetchTelegramChats(data.telegram.botToken);
        }
      }
    } catch (error) {
      console.error("Failed to fetch email config", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload = {
        authMode: config.authMode,
        clientId: config.oauth2.clientId,
        clientSecret: config.oauth2.clientSecret,
        telegramBotToken: config.telegram.botToken,
        telegramChatId: config.telegram.chatId
      };
      
      const res = await fetch("/api/email/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        toast.success("Inbound credentials saved!");
        fetchConfig();
      } else {
        const errData = await res.json();
        toast.error("Failed to save credentials: " + errData.error);
      }
    } catch (error) {
      toast.error("Error saving credentials");
    } finally {
      setIsSaving(false);
    }
  };

  const handleOAuthLogin = () => {
    if (!config.oauth2.clientId || !config.oauth2.clientSecret) {
      toast.error("Please enter and SAVE both Google Client ID and Secret first!");
      return;
    }
    // Save settings before initiating redirect
    handleSave().then(() => {
      // Redirect to endpoint that triggers Google Authorization screen
      window.location.href = "/api/email/oauth";
    });
  };

  const handleTestTelegram = async () => {
    if (!config.telegram.botToken || !config.telegram.chatId) {
      toast.error("Telegram bot credentials must be filled out to test!");
      return;
    }
    
    setIsTestingTg(true);
    try {
      // 1. Auto-save credentials first
      const savePayload = {
        authMode: config.authMode,
        clientId: config.oauth2.clientId,
        clientSecret: config.oauth2.clientSecret,
        telegramBotToken: config.telegram.botToken,
        telegramChatId: config.telegram.chatId
      };
      
      const saveRes = await fetch("/api/email/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(savePayload),
      });

      if (!saveRes.ok) {
        toast.error("Failed to save credentials before testing.");
        setIsTestingTg(false);
        return;
      }

      // 2. Trigger test alert
      const res = await fetch("/api/email/test-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_telegram", telegramMessage: tgTestMsg }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Telegram test message sent!");
      } else {
        toast.error("Telegram test failed: " + (data.error || data.stderr));
      }
    } catch (e) {
      toast.error("Network error testing telegram alert");
    } finally {
      setIsTestingTg(false);
    }
  };

  const handleRunPollNow = async () => {
    setIsPolling(true);
    toast.loading("Polling inbox, checking replies, and running local LLM analysis...", { id: "polling-toast" });
    try {
      const res = await fetch("/api/email/test-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "poll_now" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Inbox successfully polled! Processed new emails.", { id: "polling-toast" });
      } else {
        toast.error("Inbox poll failed: " + (data.error || data.stderr), { id: "polling-toast" });
      }
    } catch (e) {
      toast.error("Network error polling inbox", { id: "polling-toast" });
    } finally {
      setIsPolling(false);
    }
  };

  if (isLoading) {
    return <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono">Loading Inbound Watcher Config...</div>;
  }

  const isOAuthConnected = !!config.oauth2.accessToken && !!config.oauth2.refreshToken;

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Mail size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Automated Inbound Email Watcher</h2>
            <p className="text-xs text-slate-400">Monitor inbox replies, map matching threads, and run classification.</p>
          </div>
        </div>
        
        <div className="flex gap-2">
          <button 
            onClick={handleRunPollNow}
            disabled={isPolling}
            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
            title="Triggers the background python watcher to search for recent replies"
          >
            <Play size={12} className={isPolling ? "animate-spin" : ""} />
            {isPolling ? "Polling..." : "Sync Now"}
          </button>
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full font-semibold text-xs flex items-center gap-1.5 uppercase tracking-wider shadow-lg shadow-indigo-600/30 active:scale-95 transition-all"
          >
            <Save size={14} /> {isSaving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>

      {/* Grid Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Watcher Method Choice & Config */}
        <div className="space-y-4 border-r border-slate-800/50 pr-0 md:pr-6">
          <h3 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
            <Key size={16} className="text-indigo-400" /> Watcher Authentication Mode
          </h3>
          
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Inbound Provider Access</label>
            <select 
              value={config.authMode}
              onChange={(e) => setConfig({ ...config, authMode: e.target.value })}
              className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="imap">IMAP Fallback (Uses SMTP Outbound Password)</option>
              <option value="oauth2">OAuth 2.0 Credentials (Gmail / Google Cloud)</option>
            </select>
            <p className="text-[10px] text-slate-500 mt-1">
              IMAP mode runs asynchronously checking recent items. OAuth mode allows live push notifications via webhooks.
            </p>
          </div>

          {config.authMode === "imap" && (
            <div className="bg-slate-950/40 border border-slate-800 rounded-2xl p-4 space-y-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <CheckCircle size={14} className="text-emerald-400" /> Active via IMAP Fallback
              </span>
              <p className="text-[11px] text-slate-400">
                Watcher will log in to <b>{config.email || "configured SMTP email"}</b> using the SMTP App Password. No further credentials needed.
              </p>
            </div>
          )}

          {config.authMode === "oauth2" && (
            <div className="space-y-4 bg-slate-950/40 border border-slate-800 p-4 rounded-2xl">
              <h4 className="text-xs font-bold text-slate-300">Google Cloud Console App Details</h4>
              
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Google Client ID</label>
                  <input 
                    type="text" 
                    value={config.oauth2.clientId}
                    onChange={(e) => setConfig({
                      ...config,
                      oauth2: { ...config.oauth2, clientId: e.target.value }
                    })}
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    placeholder="xxxxxxxxxxxx-xxxxxxxx.apps.googleusercontent.com"
                  />
                </div>
                
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Google Client Secret</label>
                  <div className="relative">
                    <input 
                      type={showSecret ? "text" : "password"} 
                      value={config.oauth2.clientSecret}
                      onChange={(e) => setConfig({
                        ...config,
                        oauth2: { ...config.oauth2, clientSecret: e.target.value }
                      })}
                      className="w-full px-4 py-2.5 pr-10 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      placeholder="GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx"
                    />
                    <button 
                      type="button" 
                      onClick={() => setShowSecret(!showSecret)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200"
                    >
                      {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    {isOAuthConnected ? (
                      <span className="text-emerald-400 flex items-center gap-1"><CheckCircle size={14} /> Connected</span>
                    ) : (
                      <span className="text-amber-400 flex items-center gap-1"><AlertCircle size={14} /> Offline</span>
                    )}
                  </div>
                  
                  <button 
                    onClick={handleOAuthLogin}
                    className="px-3.5 py-1.5 bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-600 hover:text-white rounded-full text-[10px] font-bold uppercase tracking-wider transition-all active:scale-95"
                  >
                    {isOAuthConnected ? "Reconnect Gmail Account" : "Connect Google Gmail"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Telegram Alerts Setup */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
            <Send size={16} className="text-indigo-400" /> Telegram Bot Alerts
          </h3>
          
          <p className="text-xs text-slate-400">
            Receive instant, parsed summaries of offers, interview invites, and rejection notices directly on Telegram.
          </p>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Telegram Bot Token</label>
              <input 
                type="password" 
                value={config.telegram.botToken}
                onChange={(e) => setConfig({
                  ...config,
                  telegram: { ...config.telegram, botToken: e.target.value }
                })}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Telegram Chat ID</label>
                <button
                  type="button"
                  onClick={handleFetchTelegramChats}
                  disabled={isFetchingChats || !config.telegram.botToken}
                  className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold uppercase tracking-wider disabled:opacity-50 flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
                >
                  {isFetchingChats ? "Fetching..." : "Fetch Active Users ⟳"}
                </button>
              </div>
              
              {detectedChats.length > 0 ? (
                <div className="space-y-2">
                  <select
                    value={config.telegram.chatId}
                    onChange={(e) => setConfig({
                      ...config,
                      telegram: { ...config.telegram, chatId: e.target.value }
                    })}
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="">-- Select Detected User --</option>
                    {detectedChats.map((c: any) => (
                      <option key={c.id} value={c.id}>{c.name} [ID: {c.id}]</option>
                    ))}
                    <option value="custom">-- Custom Chat ID (Enter Below) --</option>
                  </select>
                  
                  {(config.telegram.chatId === "custom" || !detectedChats.some((c: any) => String(c.id) === String(config.telegram.chatId))) && (
                    <input 
                      type="text" 
                      value={config.telegram.chatId === "custom" ? "" : config.telegram.chatId}
                      onChange={(e) => setConfig({
                        ...config,
                        telegram: { ...config.telegram, chatId: e.target.value }
                      })}
                      className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      placeholder="987654321"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <input 
                    type="text" 
                    value={config.telegram.chatId}
                    onChange={(e) => setConfig({
                      ...config,
                      telegram: { ...config.telegram, chatId: e.target.value }
                    })}
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    placeholder="987654321"
                  />
                  <p className="text-[10px] text-slate-500">
                    Enter your personal Telegram numeric Chat ID, or type Bot Token and click "Fetch Active Users" to auto-detect.
                  </p>
                </div>
              )}
            </div>
            
            <div className="pt-4 border-t border-slate-800 space-y-2">
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={tgTestMsg}
                  onChange={(e) => setTgTestMsg(e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-300 text-[11px] focus:outline-none"
                  placeholder="Test message..."
                />
                <button 
                  onClick={handleTestTelegram}
                  disabled={isTestingTg}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-semibold text-[10px] transition-all flex items-center gap-1 disabled:opacity-50 uppercase tracking-wider"
                >
                  <Send size={11} /> {isTestingTg ? "Sending..." : "Test Bot"}
                </button>
              </div>
            </div>

          </div>

        </div>

      </div>
      
      {/* Label Info Note */}
      <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 flex gap-3 text-xs text-slate-400">
        <ShieldAlert className="text-amber-500 shrink-0 w-5 h-5" />
        <div>
          <span className="font-semibold text-slate-200">Inbox Monitoring Notice:</span> Processed recruiter responses will automatically be labelled with <code className="bg-slate-900 border border-slate-800 text-indigo-300 px-1 py-0.5 rounded text-[11px]">AI-Job-Hunt/Processed</code>. The watcher does not archive or delete any emails from your inbox to prevent data loss.
        </div>
      </div>

    </div>
  );
}
