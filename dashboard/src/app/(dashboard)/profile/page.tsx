'use client';

import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  User,
  Mail,
  Phone,
  MapPin,
  RefreshCw,
  Save,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PageHeader from "@/components/ui/PageHeader";
import EmailConfigurator from '@/components/ui/EmailConfigurator';
import InboundConfigurator from '@/components/ui/InboundConfigurator';
import ResumeManager from '@/components/ui/ResumeManager';
import {
  useGetProfileQuery,
  useUpdateProfileMutation,
  useExtractProfileFromPdfMutation,
} from '@/lib/store/api/profileApi';

const LinkedinIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const GithubIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.2c3-.3 6-1.5 6-6.5 0-1.4-.5-2.5-1.3-3.2.1-.3.2-1.5-.1-3.2 0 0-1-.3-3.3 1.2a11.5 11.5 0 0 0-6 0C7.3 1.5 6.3 1.8 6.3 1.8c-.3 1.7-.2 2.9-.1 3.2-.8.7-1.3 1.8-1.3 3.2 0 5 3 6.2 6 6.5a4.8 4.8 0 0 0-1 3.2v4" />
  </svg>
);

export interface ProfileFormValues {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
}

export default function ProfilePage() {
  const { data: initialProfile, isLoading: isFetchingProfile } = useGetProfileQuery();
  const [updateProfile, { isLoading: isSaving }] = useUpdateProfileMutation();
  const [extractProfile, { isLoading: isExtracting }] = useExtractProfileFromPdfMutation();

  const [statusBanner, setStatusBanner] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      location: '',
      linkedin: '',
      github: '',
    },
  });

  useEffect(() => {
    if (initialProfile) {
      reset({
        name: initialProfile.name || '',
        email: initialProfile.email || '',
        phone: initialProfile.phone || '',
        location: initialProfile.location || '',
        linkedin: initialProfile.linkedin || '',
        github: initialProfile.github || '',
      });
    }
  }, [initialProfile, reset]);

  const applyExtractedData = (data: Partial<ProfileFormValues>) => {
    if (data.name) setValue('name', data.name, { shouldDirty: true });
    if (data.email) setValue('email', data.email, { shouldDirty: true });
    if (data.phone) setValue('phone', data.phone, { shouldDirty: true });
    if (data.location) setValue('location', data.location, { shouldDirty: true });
    if (data.linkedin) setValue('linkedin', data.linkedin, { shouldDirty: true });
    if (data.github) setValue('github', data.github, { shouldDirty: true });
  };

  const handleExtractFromCv = async () => {
    setStatusBanner({ text: 'Extracting candidate details from CV PDF...', type: 'info' });
    try {
      const data = await extractProfile().unwrap();
      applyExtractedData(data);
      setStatusBanner({ text: 'Candidate details successfully extracted from CV! Review and click Save.', type: 'success' });
      toast.success('Extracted details from CV!');
    } catch (error: any) {
      const errMsg = error?.data?.error || 'Failed to extract profile from CV.';
      setStatusBanner({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    }
  };

  const onSubmit = async (values: ProfileFormValues) => {
    setStatusBanner(null);
    try {
      await updateProfile(values).unwrap();
      reset(values);
      setStatusBanner({ text: 'Candidate profile saved successfully.', type: 'success' });
      toast.success('Profile saved successfully!');
    } catch (error: any) {
      const errMsg = error?.data?.error || 'Failed to save profile changes.';
      setStatusBanner({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Candidate Profile Hub"
        icon={User}
        description="Manage candidate metadata used by the AI engine to tailor cold emails, cover letters, and applications."
        actions={
          <button
            type="button"
            onClick={handleExtractFromCv}
            disabled={isExtracting}
            className="px-3.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isExtracting ? "animate-spin text-blue-400" : ""}`} />
            <span>{isExtracting ? 'Extracting...' : 'Extract from CV PDF'}</span>
          </button>
        }
      />
      <div className="space-y-6 px-6">
        {/* Status Banner */}
        {statusBanner && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2.5 transition-all ${statusBanner.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/20 text-rose-300'
              : statusBanner.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                : 'bg-blue-500/10 border-blue-500/20 text-blue-300'
              }`}
          >
            {statusBanner.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        {/* Cloudinary Resume Manager */}
        <ResumeManager
          onProfileExtracted={(data) => {
            applyExtractedData(data);
            setStatusBanner({
              text: 'Profile populated with newly uploaded CV details. Review and click Save.',
              type: 'success',
            });
            toast.success('CV parsed! Form updated.');
          }}
        />

        {/* Candidate Profile Details Card */}
        <div className="bg-[#141720]/90 border border-white/[0.08] rounded-xl p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Candidate Information</h3>
              <p className="text-xs text-slate-400">Core personal and contact metadata used across outbound job communications.</p>
            </div>
            {isDirty && (
              <span className="text-[11px] font-medium text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                Unsaved changes
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Full Name */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  Full Name <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    {...register("name", { required: "Full name is required" })}
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="Jane Doe"
                  />
                </div>
                {errors.name && (
                  <span className="text-[11px] text-rose-400 mt-1 block">{errors.name.message}</span>
                )}
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  Email Address <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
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
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="jane.doe@example.com"
                  />
                </div>
                {errors.email && (
                  <span className="text-[11px] text-rose-400 mt-1 block">{errors.email.message}</span>
                )}
              </div>

              {/* Phone Number */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  Phone Number
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    {...register("phone")}
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="+1 (555) 234-5678"
                  />
                </div>
              </div>

              {/* Location */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  Location
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    {...register("location")}
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="San Francisco, CA (or Remote)"
                  />
                </div>
              </div>

              {/* LinkedIn URL */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  LinkedIn Profile URL
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <LinkedinIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    {...register("linkedin")}
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="https://linkedin.com/in/janedoe"
                  />
                </div>
              </div>

              {/* GitHub URL */}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                  GitHub Profile URL
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <GithubIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    {...register("github")}
                    className="w-full pl-9 pr-3.5 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    placeholder="https://github.com/janedoe"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.08] flex items-center justify-end gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs flex items-center gap-1.5 shadow-sm active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSaving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Outbound Email SMTP Configurator */}
        <EmailConfigurator />

        {/* Inbound Email Watcher Configurator */}
        <InboundConfigurator />

      </div>
    </div>
  );
}
