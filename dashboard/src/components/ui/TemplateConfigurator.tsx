"use client";

import { useMemo, useState } from "react";
import { 
  Mail, 
  Sparkles, 
  Lock, 
  Unlock, 
  Save, 
  RefreshCw, 
  Info
} from "lucide-react";
import { toast } from "react-hot-toast";
import { type EmailConfigData, useGetEmailConfigQuery, useUpdateEmailConfigMutation } from "@/lib/store/api/emailConfigApi";
import { useRefineTemplateMutation } from "@/lib/store/api/configsApi";
import { getApiErrorMessage } from "@/lib/apiError";

const DEFAULT_TEMPLATE_SUBJECT = "Application & Outreach for {title} - Akash Kumar Mallick";
const DEFAULT_TEMPLATE_BODY = `Hi {firstName},

I hope this message finds you well.

I am reaching out regarding career opportunities at {company}{jobRoleSentence}.

With strong experience in Full Stack Web Development (React, Next.js, Node.js, Python, & AI-assisted applications), I specialize in building robust, performant web platforms.

I have attached my resume for your review. I would welcome the opportunity to briefly connect and share how my technical background aligns with your hiring goals at {company}.

Looking forward to speaking with you!

Best regards,
Akash Kumar Mallick
Full Stack Developer & AI Engineer
Email: user@example.com`;

export default function TemplateConfigurator() {
  const { data: configData, isLoading: loading, refetch: loadConfig } = useGetEmailConfigQuery();
  const [updateEmailConfig, { isLoading: saving }] = useUpdateEmailConfigMutation();
  const [refineTemplate, { isLoading: refining }] = useRefineTemplateMutation();

  const [savedTemplate, setSavedTemplate] = useState<{ subject: string; body: string } | null>(null);
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const [editable, setEditable] = useState(false);
  const [prompt, setPrompt] = useState("");

  const saved = useMemo(
    () => ({
      subject: savedTemplate?.subject ?? configData?.template?.subject ?? DEFAULT_TEMPLATE_SUBJECT,
      body: savedTemplate?.body ?? configData?.template?.body ?? DEFAULT_TEMPLATE_BODY,
    }),
    [configData, savedTemplate]
  );

  const subject = draft?.subject ?? saved.subject;
  const body = draft?.body ?? saved.body;

  const handleSave = async () => {
    try {
      const updatedConfig: EmailConfigData = {
        provider: configData?.provider || "",
        host: configData?.host || "",
        port: configData?.port || "",
        email: configData?.email || "",
        ...(configData || {}),
        template: { subject, body },
      };

      await updateEmailConfig(updatedConfig).unwrap();
      setSavedTemplate({ subject, body });
      setDraft(null);
      toast.success("Email template saved");
      setEditable(false);
    } catch (err: unknown) {
      toast.error(`Save validation failed: ${getApiErrorMessage(err, "Unknown error")}`);
    }
  };

  const handleRefine = async () => {
    if (!prompt.trim()) {
      toast.error("Enter a prompt instruction first");
      return;
    }
    try {
      const data = await refineTemplate({ subject, body, prompt }).unwrap();
      if (data.success && data.template) {
        setDraft({ subject: data.template.subject, body: data.template.body });
        setPrompt("");
        toast.success("Template refined by AI");
      }
    } catch (err: unknown) {
      toast.error(`Refinement failed: ${getApiErrorMessage(err, "Unknown error")}`);
    }
  };

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center shrink-0">
            <Mail size={17} strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#eef0f5]">Outreach email template</h2>
            <p className="text-[#7a8296] text-xs mt-0.5">Customize fallback outreach copy sent to HR managers</p>
          </div>
        </div>

        {/* Edit mode toggle button */}
        <button
          onClick={() => setEditable(!editable)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
            editable
              ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
              : "bg-[#1a1f2e] text-[#a3a9b8] border-white/[0.08] hover:text-[#eef0f5]"
          }`}
        >
          {editable ? <Unlock size={13} strokeWidth={1.5} /> : <Lock size={13} strokeWidth={1.5} />}
          {editable ? "Editing enabled" : "Unlock to edit"}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs font-mono text-[#7a8296]">
          <RefreshCw className="animate-spin text-blue-400" size={15} strokeWidth={1.5} />
          <span>Loading template configuration</span>
        </div>
      ) : (
        <div className="space-y-4">
          
          {/* Guide section */}
          <div className="bg-[#0d1018] border border-white/[0.07] rounded-xl p-4 space-y-2.5">
            <h4 className="text-xs font-medium text-[#eef0f5] flex items-center gap-1.5">
              <Info size={13} strokeWidth={1.5} className="text-blue-400" />
              Available dynamic variables
            </h4>
            <p className="text-xs text-[#7a8296] leading-relaxed">
              Use these bracket tokens in your subject or body; they expand automatically on dispatch:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="bg-[#121622] px-2.5 py-1.5 rounded-lg border border-white/[0.06] text-[#a3a9b8]">
                <span className="text-blue-400 font-medium">{`{firstName}`}</span> Recruiter first name
              </div>
              <div className="bg-[#121622] px-2.5 py-1.5 rounded-lg border border-white/[0.06] text-[#a3a9b8]">
                <span className="text-blue-400 font-medium">{`{company}`}</span> Normalized company name
              </div>
              <div className="bg-[#121622] px-2.5 py-1.5 rounded-lg border border-white/[0.06] text-[#a3a9b8]">
                <span className="text-blue-400 font-medium">{`{title}`}</span> Target job listing title
              </div>
              <div className="bg-[#121622] px-2.5 py-1.5 rounded-lg border border-white/[0.06] text-[#a3a9b8]">
                <span className="text-blue-400 font-medium">{`{jobRoleSentence}`}</span> Conditional job-role context
              </div>
            </div>
          </div>

          {/* Subject block */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Email subject line</label>
            <input 
              type="text"
              value={subject}
              onChange={(e) => setDraft({ subject: e.target.value, body })}
              disabled={!editable}
              placeholder="Outreach subject line"
              className={`w-full bg-[#0d1018] border rounded-lg px-3.5 py-2 text-xs text-[#eef0f5] font-sans focus:outline-none focus:border-blue-500/60 transition-colors ${
                editable ? "border-white/[0.1]" : "border-white/[0.05] opacity-70 cursor-not-allowed"
              }`}
            />
          </div>

          {/* Body block */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Email body message</label>
            <textarea 
              rows={10}
              value={body}
              onChange={(e) => setDraft({ subject, body: e.target.value })}
              disabled={!editable}
              placeholder="Outreach email message body"
              className={`w-full bg-[#0d1018] border rounded-xl p-3.5 text-xs text-[#eef0f5] font-sans leading-relaxed focus:outline-none focus:border-blue-500/60 transition-colors resize-y ${
                editable ? "border-white/[0.1]" : "border-white/[0.05] opacity-70 cursor-not-allowed"
              }`}
            />
          </div>

          {/* AI Refine prompt box */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Sparkles className="text-blue-400 w-3.5 h-3.5" strokeWidth={1.5} />
              AI refinement
            </label>
            
            <div className="flex gap-2">
              <input 
                type="text"
                placeholder="Instruct AI how to revise tone or focus while preserving tokens"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={refining || saving}
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3.5 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 transition-colors placeholder:text-[#7a8296]"
              />
              
              <button
                onClick={handleRefine}
                disabled={refining || saving || !prompt.trim()}
                className="px-4 py-2 rounded-lg bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.08] text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40 shrink-0 cursor-pointer"
              >
                {refining ? <RefreshCw className="animate-spin w-3.5 h-3.5" strokeWidth={1.5} /> : <Sparkles size={13} strokeWidth={1.5} />}
                {refining ? "Refining" : "Refine"}
              </button>
            </div>
            
            <p className="text-xs text-[#7a8296]">
              AI adjusts style while keeping dynamic variable brackets intact.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.06]">
            <button
              onClick={() => {
                setDraft(null);
                setEditable(false);
                loadConfig();
              }}
              disabled={saving || refining}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#a3a9b8] hover:text-[#eef0f5] bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.08] transition-colors disabled:opacity-50 cursor-pointer"
            >
              Reset changes
            </button>

            <button
              onClick={handleSave}
              disabled={saving || refining}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? <RefreshCw className="animate-spin w-3.5 h-3.5" strokeWidth={1.5} /> : <Save size={13} strokeWidth={1.5} />}
              {saving ? "Saving template" : "Save template"}
            </button>
          </div>

        </div>
      )}

    </div>
  );
}
