"use client";

import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { X, Mail, Send } from "lucide-react";
import { ReferralRecord, useRecordReferralOutreachMutation } from "@/lib/store/api/referralApi";
import toast from "react-hot-toast";

interface ReferralOutreachModalProps {
  referral: ReferralRecord;
  onClose: () => void;
  refetch: () => void;
}

const outreachSchema = yup.object().shape({
  channel: yup
    .string()
    .oneOf(["email", "linkedin_dm", "manual"])
    .required("Outreach channel is required"),
  recipientEmail: yup.string().when("channel", {
    is: "email",
    then: (schema) =>
      schema
        .email("Must be a valid email address")
        .required("Recipient email is required for email outreach"),
    otherwise: (schema) => schema.notRequired(),
  }),
  subject: yup.string().when("channel", {
    is: "email",
    then: (schema) => schema.required("Subject line is required for email outreach"),
    otherwise: (schema) => schema.notRequired(),
  }),
  body: yup
    .string()
    .required("Referral message body cannot be empty")
    .min(10, "Message body must be at least 10 characters long"),
});

type OutreachFormData = yup.InferType<typeof outreachSchema>;

export default function ReferralOutreachModal({ referral, onClose, refetch }: ReferralOutreachModalProps) {
  const [recordOutreach, { isLoading }] = useRecordReferralOutreachMutation();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<OutreachFormData>({
    resolver: yupResolver(outreachSchema) as any,
    defaultValues: {
      channel: "email",
      recipientEmail: referral.refereeProfile?.scrapedEmail || "",
      subject: `Referral Request: ${referral.jobTitle} @ ${referral.company}`,
      body: referral.currentPitch || "",
    },
  });

  const selectedChannel = watch("channel");

  const handleSendOutreach = async (formData: OutreachFormData) => {
    try {
      const nextStatus = referral.status === "Scrapped" ? "Reached" : "Followed Back";
      const res = await recordOutreach({
        id: referral._id,
        channel: formData.channel,
        to: formData.channel === "email" ? formData.recipientEmail?.trim() : "LinkedIn DM",
        subject: formData.subject,
        body: formData.body,
        status: nextStatus,
      }).unwrap();

      if (res.success) {
        toast.success(`Outreach logged! Status set to "${nextStatus}".`);
        refetch();
        onClose();
      }
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || "Failed to log outreach.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 relative">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-teal-400" />
            <h3 className="text-base font-bold text-white">Execute Referral Outreach</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(handleSendOutreach)} className="space-y-4">
          {/* Channel Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
              Outreach Channel
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["email", "linkedin_dm", "manual"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setValue("channel", ch, { shouldValidate: true })}
                  className={`py-2 rounded-xl text-xs font-bold capitalize border transition-all ${
                    selectedChannel === ch
                      ? "bg-teal-600 text-white border-teal-500 shadow-md"
                      : "bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200"
                  }`}
                >
                  {ch.replace("_", " ")}
                </button>
              ))}
            </div>
            {errors.channel && (
              <p className="text-xs text-rose-400 mt-1 font-medium">{errors.channel.message}</p>
            )}
          </div>

          {/* Email Recipient (if email channel) */}
          {selectedChannel === "email" && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Recipient Email (Pre-filled from LinkedIn scrape)
              </label>
              <input
                type="email"
                {...register("recipientEmail")}
                placeholder="referee@company.com"
                className={`w-full bg-slate-950 border rounded-xl px-3.5 py-2 text-xs text-slate-200 focus:outline-none transition-all ${
                  errors.recipientEmail
                    ? "border-rose-500/80 focus:border-rose-500"
                    : "border-slate-800 focus:border-teal-500/80"
                }`}
              />
              {errors.recipientEmail && (
                <p className="text-xs text-rose-400 mt-1 font-medium">{errors.recipientEmail.message}</p>
              )}
            </div>
          )}

          {/* Subject Line (Email Only) */}
          {selectedChannel === "email" && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Subject Line
              </label>
              <input
                type="text"
                {...register("subject")}
                className={`w-full bg-slate-950 border rounded-xl px-3.5 py-2 text-xs text-slate-200 focus:outline-none transition-all ${
                  errors.subject
                    ? "border-rose-500/80 focus:border-rose-500"
                    : "border-slate-800 focus:border-teal-500/80"
                }`}
              />
              {errors.subject && (
                <p className="text-xs text-rose-400 mt-1 font-medium">{errors.subject.message}</p>
              )}
            </div>
          )}

          {/* Pitch Body */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Referral Message Body
            </label>
            <textarea
              {...register("body")}
              rows={6}
              className={`w-full bg-slate-950 border rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none transition-all ${
                errors.body
                  ? "border-rose-500/80 focus:border-rose-500"
                  : "border-slate-800 focus:border-teal-500/80"
              }`}
            />
            {errors.body && (
              <p className="text-xs text-rose-400 mt-1 font-medium">{errors.body.message}</p>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-bold shadow-lg shadow-teal-600/30 hover:brightness-110 flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Confirm & Mark as {referral.status === "Scrapped" ? "Reached" : "Followed Back"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

