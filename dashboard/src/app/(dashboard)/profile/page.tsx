'use client';

import React, { useState, useEffect } from 'react';
import { User, Mail, Phone, MapPin, RefreshCw, Save, Sparkles, UserCheck, ShieldCheck } from 'lucide-react';
import EmailConfigurator from '@/components/ui/EmailConfigurator';
import InboundConfigurator from '@/components/ui/InboundConfigurator';
import ResumeManager from '@/components/ui/ResumeManager';

const Linkedin = ({ size = 20, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`lucide lucide-linkedin ${className}`}>
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const Github = ({ size = 20, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`lucide lucide-github ${className}`}>
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.2c3-.3 6-1.5 6-6.5 0-1.4-.5-2.5-1.3-3.2.1-.3.2-1.5-.1-3.2 0 0-1-.3-3.3 1.2a11.5 11.5 0 0 0-6 0C7.3 1.5 6.3 1.8 6.3 1.8c-.3 1.7-.2 2.9-.1 3.2-.8.7-1.3 1.8-1.3 3.2 0 5 3 6.2 6 6.5a4.8 4.8 0 0 0-1 3.2v4" />
  </svg>
);

import { useGetProfileQuery, useUpdateProfileMutation, useExtractProfileFromPdfMutation } from '@/lib/store/api/profileApi';

export default function ProfilePage() {
  const { data: initialProfile, isLoading: isFetchingProfile } = useGetProfileQuery();
  const [updateProfile, { isLoading: isSaving }] = useUpdateProfileMutation();
  const [extractProfile, { isLoading: isExtracting }] = useExtractProfileFromPdfMutation();

  const [profile, setProfile] = useState({
    name: '',
    email: '',
    phone: '',
    location: '',
    linkedin: '',
    github: ''
  });

  const [message, setMessage] = useState({ text: '', type: '' });

  useEffect(() => {
    if (initialProfile) {
      setProfile({
        name: initialProfile.name || '',
        email: initialProfile.email || '',
        phone: initialProfile.phone || '',
        location: initialProfile.location || '',
        linkedin: initialProfile.linkedin || '',
        github: initialProfile.github || ''
      });
    }
  }, [initialProfile]);

  const handleExtract = async () => {
    setMessage({ text: 'Extracting candidate details from my_resume.pdf...', type: 'info' });
    try {
      const data = await extractProfile().unwrap();
      setProfile({
        name: data.name || '',
        email: data.email || '',
        phone: data.phone || '',
        location: data.location || '',
        linkedin: data.linkedin || '',
        github: data.github || ''
      });
      setMessage({ text: 'Profile successfully extracted from CV!', type: 'success' });
    } catch (error: any) {
      setMessage({ text: error?.data?.error || 'Extraction failed.', type: 'error' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage({ text: '', type: '' });
    try {
      await updateProfile(profile).unwrap();
      setMessage({ text: 'Profile saved successfully!', type: 'success' });
    } catch (error: any) {
      setMessage({ text: error?.data?.error || 'Failed to save profile.', type: 'error' });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProfile({ ...profile, [e.target.name]: e.target.value });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased">
      <div className="max-w-full mx-auto space-y-6">

        {/* Material 3 App Header (Cyan Accent Theme) */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center shadow-inner">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  Candidate Profile Hub
                  <Sparkles className="w-5 h-5 text-cyan-400" />
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm">
                  Manage candidate metadata used by Groq AI RAG engine to tailor cover letters and resume applications.
                </p>
              </div>
            </div>
          </div>

          <button
            onClick={handleExtract}
            disabled={isExtracting}
            className="px-4 py-2 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold uppercase tracking-wider shadow-lg shadow-cyan-600/30 flex items-center gap-2 transition-all active:scale-95 self-end md:self-center disabled:opacity-50"
          >
            <RefreshCw size={14} className={isExtracting ? "animate-spin" : ""} />
            {isExtracting ? 'Extracting...' : 'Extract from CV PDF'}
          </button>
        </div>

        {message.text && (
          <div className={`p-4 rounded-2xl border text-xs font-medium flex items-center gap-2 ${message.type === 'error' ? 'bg-rose-950/80 border-rose-800 text-rose-300' :
            message.type === 'success' ? 'bg-emerald-950/80 border-emerald-800 text-emerald-300' :
              'bg-cyan-950/80 border-cyan-800 text-cyan-300'
            }`}>
            <ShieldCheck size={16} />
            {message.text}
          </div>
        )}

        {/* Cloudinary Resume Manager */}
        <ResumeManager
          onProfileExtracted={(data) => {
            setProfile((prev) => ({
              ...prev,
              name: data.name || prev.name,
              email: data.email || prev.email,
              phone: data.phone || prev.phone,
              location: data.location || prev.location,
              linkedin: data.linkedin || prev.linkedin,
              github: data.github || prev.github
            }));
            setMessage({ text: 'Profile updated with extracted CV details! Click Save to confirm.', type: 'success' });
          }}
        />

        {/* Material Surface Container Card */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Full Name</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <User size={16} />
                  </div>
                  <input
                    type="text"
                    name="name"
                    value={profile.name}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="Jane Doe"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Email Address</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Mail size={16} />
                  </div>
                  <input
                    type="email"
                    name="email"
                    value={profile.email}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="jane.doe@example.com"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Phone Number</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Phone size={16} />
                  </div>
                  <input
                    type="text"
                    name="phone"
                    value={profile.phone}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="+1 234 567 8900"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Location</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <MapPin size={16} />
                  </div>
                  <input
                    type="text"
                    name="location"
                    value={profile.location}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="New York, NY"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">LinkedIn URL</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Linkedin size={16} />
                  </div>
                  <input
                    type="text"
                    name="linkedin"
                    value={profile.linkedin}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="linkedin.com/in/janedoe"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">GitHub URL</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Github size={16} />
                  </div>
                  <input
                    type="text"
                    name="github"
                    value={profile.github}
                    onChange={handleChange}
                    className="block w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-xs sm:text-sm shadow-inner"
                    placeholder="github.com/janedoe"
                  />
                </div>
              </div>

            </div>

            <div className="pt-4 border-t border-slate-800 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs uppercase tracking-wider shadow-lg shadow-cyan-600/30 flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50"
              >
                <Save size={16} />
                {isSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>

        {/* Email Transporter Configurator */}
        <EmailConfigurator />

        {/* Inbound Email Watcher Configurator */}
        <InboundConfigurator />

      </div>
    </div>
  );
}
