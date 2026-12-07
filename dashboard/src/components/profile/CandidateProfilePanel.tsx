"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  User,
} from "lucide-react";
import toast from "react-hot-toast";

import { getApiErrorMessage } from "@/lib/apiError";
import {
  useExtractProfileFromPdfMutation,
  useGetProfileQuery,
  useUpdateProfileMutation,
  type ProfileData,
} from "@/lib/store/api/profileApi";

function LinkedinIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  );
}

function GithubIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.2c3-.3 6-1.5 6-6.5 0-1.4-.5-2.5-1.3-3.2.1-.3.2-1.5-.1-3.2 0 0-1-.3-3.3 1.2a11.5 11.5 0 0 0-6 0C7.3 1.5 6.3 1.8 6.3 1.8c-.3 1.7-.2 2.9-.1 3.2-.8.7-1.3 1.8-1.3 3.2 0 5 3 6.2 6 6.5a4.8 4.8 0 0 0-1 3.2v4" />
    </svg>
  );
}

export interface ProfileFormValues {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
}

interface CandidateProfilePanelProps {
  extractedDraft?: Partial<ProfileData> | null;
  onClearExtractedDraft?: () => void;
}

const INPUT_CLASS =
  "w-full h-9 pl-9 pr-3 bg-[#0d1018] border border-white/[0.08] focus:border-blue-500/60 rounded-lg text-xs text-[#eef0f5] placeholder:text-[#7a8296] focus:outline-none transition-colors";

export default function CandidateProfilePanel({
  extractedDraft,
  onClearExtractedDraft,
}: CandidateProfilePanelProps) {
  const { data: initialProfile, isLoading: isFetchingProfile } = useGetProfileQuery();
  const [updateProfile, { isLoading: isSaving }] = useUpdateProfileMutation();
  const [extractProfile, { isLoading: isExtracting }] = useExtractProfileFromPdfMutation();

  const [statusBanner, setStatusBanner] = useState<{
    text: string;
    type: "success" | "error" | "info";
  } | null>(null);

  const formValues = useMemo<ProfileFormValues>(
    () => ({
      name: extractedDraft?.name || initialProfile?.name || "",
      email: extractedDraft?.email || initialProfile?.email || "",
      phone: extractedDraft?.phone || initialProfile?.phone || "",
      location: extractedDraft?.location || initialProfile?.location || "",
      linkedin: extractedDraft?.linkedin || initialProfile?.linkedin || "",
      github: extractedDraft?.github || initialProfile?.github || "",
    }),
    [extractedDraft, initialProfile]
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    values: formValues,
    resetOptions: { keepDirtyValues: true },
  });

  const applyExtractedData = (data: Partial<ProfileData>) => {
    if (data.name) setValue("name", data.name, { shouldDirty: true });
    if (data.email) setValue("email", data.email, { shouldDirty: true });
    if (data.phone) setValue("phone", data.phone, { shouldDirty: true });
    if (data.location) setValue("location", data.location, { shouldDirty: true });
    if (data.linkedin) setValue("linkedin", data.linkedin, { shouldDirty: true });
    if (data.github) setValue("github", data.github, { shouldDirty: true });
  };

  const handleExtractFromCv = async () => {
    setStatusBanner({ text: "Extracting candidate details from your CV PDF.", type: "info" });
    try {
      const data = await extractProfile().unwrap();
      applyExtractedData(data);
      setStatusBanner({
        text: "Candidate details extracted from CV. Review the fields and click Save profile.",
        type: "success",
      });
      toast.success("Candidate details extracted");
    } catch (error: unknown) {
      const errMsg = getApiErrorMessage(error, "Failed to extract profile from CV");
      setStatusBanner({ text: errMsg, type: "error" });
      toast.error(errMsg);
    }
  };

  const onSubmit = async (values: ProfileFormValues) => {
    setStatusBanner(null);
    try {
      await updateProfile(values).unwrap();
      reset(values);
      onClearExtractedDraft?.();
      setStatusBanner({ text: "Candidate profile saved.", type: "success" });
      toast.success("Profile saved");
    } catch (error: unknown) {
      const errMsg = getApiErrorMessage(error, "Failed to save profile changes");
      setStatusBanner({ text: errMsg, type: "error" });
      toast.error(errMsg);
    }
  };

  if (isFetchingProfile && !initialProfile) {
    return (
      <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 flex items-center gap-3 text-xs font-mono text-[#7a8296]">
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-blue-400" />
        <span>Loading candidate profile</span>
      </div>
    );
  }

  const hasUnsavedState = isDirty || Boolean(extractedDraft);

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center shrink-0">
            <User size={16} strokeWidth={1.5} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-medium text-[#eef0f5] tracking-tight">
                Candidate details
              </h2>
              {hasUnsavedState && (
                <span className="text-[11px] font-medium text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                  {extractedDraft && !isDirty ? "Extracted draft — review & save" : "Unsaved changes"}
                </span>
              )}
            </div>
            <p className="text-xs text-[#7a8296] mt-0.5">
              Personal and contact metadata used by the AI engine for emails, cover letters, and outreach.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExtractFromCv}
          disabled={isExtracting}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-[#22283a] text-[#eef0f5] text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw size={13} strokeWidth={1.5} className={isExtracting ? "animate-spin text-blue-400" : ""} />
          <span>{isExtracting ? "Extracting..." : "Extract from CV PDF"}</span>
        </button>
      </div>

      {/* Status Banner */}
      {(statusBanner || extractedDraft) && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2.5 ${
            statusBanner?.type === "error"
              ? "bg-rose-500/10 border-rose-500/20 text-rose-300"
              : statusBanner?.type === "success" || (extractedDraft && !statusBanner)
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                : "bg-blue-500/10 border-blue-500/20 text-blue-300"
          }`}
        >
          {statusBanner?.type === "error" ? (
            <AlertCircle size={15} strokeWidth={1.5} className="text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 size={15} strokeWidth={1.5} className="text-emerald-400 shrink-0" />
          )}
          <span>
            {statusBanner?.text ||
              "Profile populated with CV extraction results. Review and save below."}
          </span>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Full Name */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              Full name <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <User size={14} strokeWidth={1.5} />
              </div>
              <input
                type="text"
                {...register("name", { required: "Full name is required" })}
                className={INPUT_CLASS}
                placeholder="Jane Doe"
              />
            </div>
            {errors.name && (
              <span className="text-[11px] text-rose-400 mt-1 block">{errors.name.message}</span>
            )}
          </div>

          {/* Email Address */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              Email address <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <Mail size={14} strokeWidth={1.5} />
              </div>
              <input
                type="email"
                {...register("email", {
                  required: "Email address is required",
                  pattern: {
                    value: /\S+@\S+\.\S+/,
                    message: "Enter a valid email address",
                  },
                })}
                className={INPUT_CLASS}
                placeholder="jane.doe@example.com"
              />
            </div>
            {errors.email && (
              <span className="text-[11px] text-rose-400 mt-1 block">{errors.email.message}</span>
            )}
          </div>

          {/* Phone Number */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              Phone number
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <Phone size={14} strokeWidth={1.5} />
              </div>
              <input
                type="text"
                {...register("phone")}
                className={INPUT_CLASS}
                placeholder="+1 (555) 234-5678"
              />
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              Location
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <MapPin size={14} strokeWidth={1.5} />
              </div>
              <input
                type="text"
                {...register("location")}
                className={INPUT_CLASS}
                placeholder="San Francisco, CA (or Remote)"
              />
            </div>
          </div>

          {/* LinkedIn URL */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              LinkedIn profile URL
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <LinkedinIcon className="w-3.5 h-3.5" />
              </div>
              <input
                type="text"
                {...register("linkedin")}
                className={INPUT_CLASS}
                placeholder="https://linkedin.com/in/janedoe"
              />
            </div>
          </div>

          {/* GitHub URL */}
          <div>
            <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
              GitHub profile URL
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#7a8296]">
                <GithubIcon className="w-3.5 h-3.5" />
              </div>
              <input
                type="text"
                {...register("github")}
                className={INPUT_CLASS}
                placeholder="https://github.com/janedoe"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.06] flex items-center justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : <Save size={14} strokeWidth={1.5} />}
            <span>{isSaving ? "Saving..." : "Save profile"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
