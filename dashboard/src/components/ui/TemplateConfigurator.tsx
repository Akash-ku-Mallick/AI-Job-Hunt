"use client";

import { useState, useEffect } from "react";
import { 
  Mail, 
  Sparkles, 
  Lock, 
  Unlock, 
  Save, 
  RefreshCw, 
  Info, 
  AlertCircle 
} from "lucide-react";
import { toast } from "react-hot-toast";

export default function TemplateConfigurator() {
  const [config, setConfig] = useState<any>({});
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [editable, setEditable] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(true);
  const [refining, setRefining] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/email-config");
      const data = await res.json();
      if (res.ok) {
        setConfig(data);
        setSubject(data.template?.subject || "Application & Outreach for {title} - Akash Kumar Mallick");
        setBody(data.template?.body || `Hi {firstName},

I hope this message finds you well.

I am reaching out regarding career opportunities at {company}{jobRoleSentence}.

With strong experience in Full Stack Web Development (React, Next.js, Node.js, Python, & AI-assisted applications), I specialize in building robust, performant web platforms.

I have attached my resume for your review. I would welcome the opportunity to briefly connect and share how my technical background aligns with your hiring goals at {company}.

Looking forward to speaking with you!

Best regards,
Akash Kumar Mallick
Full Stack Developer & AI Engineer
Email: akashkumarmallick.webdev@gmail.com`);
      }
    } catch (e) {
      toast.error("Failed to load email config");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updatedConfig = {
        ...config,
        template: {
          subject,
          body
        }
      };

      const res = await fetch("/api/email-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedConfig)
      });
      const data = await res.json();

      if (res.ok && data.success) {
        toast.success(data.message || "Email template saved successfully!");
        setEditable(false);
        setConfig(updatedConfig);
      } else {
        toast.error("Save validation failed: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      toast.error("Network error saving template");
    } finally {
      setSaving(false);
    }
  };

  const handleRefine = async () => {
    if (!prompt.trim()) {
      toast.error("Please enter a prompt instruction for the AI.");
      return;
    }
    setRefining(true);
    try {
      const res = await fetch("/api/email-config/refine-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body, prompt })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSubject(data.subject);
        setBody(data.body);
        setPrompt("");
        toast.success("Template refined successfully by AI!");
      } else {
        toast.error("Refinement failed: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      toast.error("Network error refining template");
    } finally {
      setRefining(false);
    }
  };

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 shadow-xl backdrop-blur-md space-y-6">
      
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-850 border border-slate-800 text-indigo-400 flex items-center justify-center">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-wide">Outreach Email Template</h2>
            <p className="text-slate-400 text-xs">Customize the outreach text sent to HR managers</p>
          </div>
        </div>

        {/* Edit mode toggle button */}
        <button
          onClick={() => setEditable(!editable)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
            editable
              ? "bg-amber-600/20 text-amber-400 border-amber-500/30"
              : "bg-slate-800/80 text-slate-300 border-slate-700/60 hover:text-white"
          }`}
        >
          {editable ? <Unlock size={12} /> : <Lock size={12} />}
          {editable ? "Editing Enabled" : "Unlock to Edit"}
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-10 space-y-3">
          <RefreshCw className="animate-spin text-indigo-500" size={24} />
          <p className="text-xs text-slate-500 font-mono">Loading template configuration...</p>
        </div>
      ) : (
        <div className="space-y-4">
          
          {/* Guide section */}
          <div className="bg-indigo-950/20 border border-indigo-900/30 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
              <Info size={12} />
              Available Dynamic variables
            </h4>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Use these exact bracket tags in your subject or body. They will be dynamically replaced when sending outreach:
            </p>
            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono mt-1">
              <div className="bg-slate-950/40 p-1.5 rounded border border-slate-800/60 text-slate-300">
                <span className="text-indigo-400 font-bold">{`{firstName}`}</span> Recruiter first name
              </div>
              <div className="bg-slate-950/40 p-1.5 rounded border border-slate-800/60 text-slate-300">
                <span className="text-indigo-400 font-bold">{`{company}`}</span> Normalized company name
              </div>
              <div className="bg-slate-950/40 p-1.5 rounded border border-slate-800/60 text-slate-300">
                <span className="text-indigo-400 font-bold">{`{title}`}</span> Target job listing title
              </div>
              <div className="bg-slate-950/40 p-1.5 rounded border border-slate-800/60 text-slate-300">
                <span className="text-indigo-400 font-bold">{`{jobRoleSentence}`}</span> Conditional job-role context
              </div>
            </div>
          </div>

          {/* Subject block */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email Subject Line</label>
            <input 
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={!editable}
              placeholder="Outreach subject line..."
              className={`w-full bg-slate-950/80 border rounded-xl px-4 py-2.5 text-xs text-slate-200 font-sans focus:outline-none focus:border-indigo-500 transition-all ${
                editable ? "border-slate-800" : "border-slate-800/40 opacity-70 cursor-not-allowed"
              }`}
            />
          </div>

          {/* Body block */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email Body Message</label>
            <textarea 
              rows={10}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={!editable}
              placeholder="Outreach email message body..."
              className={`w-full bg-slate-950/80 border rounded-xl p-4 text-xs text-slate-200 font-sans leading-relaxed focus:outline-none focus:border-indigo-500 transition-all resize-none ${
                editable ? "border-slate-800" : "border-slate-800/40 opacity-70 cursor-not-allowed"
              }`}
            />
          </div>

          {/* AI Refine prompt box */}
          <div className="pt-2 border-t border-slate-800/60 space-y-3">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Sparkles className="text-indigo-400 w-3.5 h-3.5" />
              AI Refinement (Ollama Llama3.2)
            </label>
            
            <div className="flex gap-2">
              <input 
                type="text"
                placeholder="e.g. Make the text sound more conversational and emphasize my Next.js skills..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={refining || saving}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition-all placeholder:text-slate-700"
              />
              
              <button
                onClick={handleRefine}
                disabled={refining || saving || !prompt.trim()}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-2 active:scale-95 transition-all disabled:opacity-40 shrink-0 cursor-pointer shadow-lg shadow-indigo-600/10"
              >
                {refining ? <RefreshCw className="animate-spin w-4 h-4" /> : <Sparkles size={14} />}
                {refining ? "Refining..." : "Refine"}
              </button>
            </div>
            
            <p className="text-[10px] text-slate-500">
              * Note: The AI will modify the copywriting style but is constrained to keep all variable brackets intact.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800/60">
            <button
              onClick={loadConfig}
              disabled={saving || refining}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-850 hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              Reset Changes
            </button>

            <button
              onClick={handleSave}
              disabled={saving || refining}
              className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <RefreshCw className="animate-spin w-4 h-4" /> : <Save size={14} />}
              {saving ? "Saving Template..." : "Save Template"}
            </button>
          </div>

        </div>
      )}

    </div>
  );
}
