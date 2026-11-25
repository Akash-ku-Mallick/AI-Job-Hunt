'use client';

import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  ExternalLink,
  Trash2,
  RefreshCw,
  Sparkles,
  Eye,
  AlertCircle,
  Cloud,
  ArrowUpRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  useGetProfileQuery,
  useUploadResumeMutation,
  useDeleteResumeMutation,
  useExtractProfileFromPdfMutation
} from '@/lib/store/api/profileApi';
import { useConfirm } from '@/components/ui/ConfirmModalProvider';

interface ResumeManagerProps {
  onProfileExtracted?: (extractedData: any) => void;
}

export default function ResumeManager({ onProfileExtracted }: ResumeManagerProps) {
  const { data: profile, isLoading: isFetching } = useGetProfileQuery();
  const [uploadResume, { isLoading: isUploading }] = useUploadResumeMutation();
  const [deleteResume, { isLoading: isDeleting }] = useDeleteResumeMutation();
  const [extractProfile, { isLoading: isExtracting }] = useExtractProfileFromPdfMutation();
  const confirm = useConfirm();

  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resume = profile?.resume;

  const handleFile = async (file: File) => {
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Only PDF documents are supported.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast.error('File size exceeds the 15 MB limit.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    const toastId = toast.loading('Uploading resume to Cloudinary...');
    try {
      const res = await uploadResume(formData).unwrap();
      toast.success(res.message || 'Resume uploaded to Cloudinary successfully!', { id: toastId });
    } catch (err: any) {
      toast.error(err?.data?.error || 'Failed to upload resume.', { id: toastId });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: "Remove Resume",
      description: "Are you sure you want to remove this resume from Cloudinary and your profile? You will need to upload a new resume.",
      confirmText: "Delete Resume",
      variant: "danger",
    });
    if (!ok) return;

    const toastId = toast.loading('Removing resume...');
    try {
      await deleteResume().unwrap();
      toast.success('Resume deleted successfully.', { id: toastId });
    } catch (err: any) {
      toast.error(err?.data?.error || 'Failed to delete resume.', { id: toastId });
    }
  };

  const handleExtract = async () => {
    const toastId = toast.loading('Extracting candidate details with AI...');
    try {
      const data = await extractProfile().unwrap();
      if (onProfileExtracted) {
        onProfileExtracted(data);
      }
      toast.success('Candidate profile extracted and synced!', { id: toastId });
    } catch (err: any) {
      toast.error(err?.data?.error || 'AI Extraction failed.', { id: toastId });
    }
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes) return '';
    const kb = bytes / 1024;
    if (kb < 1024) return `${Math.round(kb)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  };

  const formatDate = (dateStr?: string | Date) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md space-y-6">
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFile(e.target.files[0]);
          }
        }}
        accept="application/pdf,.pdf"
        className="hidden"
      />

      {/* Card Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shadow-inner">
            <Cloud className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">Cloudinary Resume Management</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <CheckCircle2 size={10} /> Cloud Connected
              </span>
            </div>
            <p className="text-slate-400 text-xs mt-0.5">
              Secure PDF storage on Cloudinary CDN with automatic thumbnail rendering & AI parsing.
            </p>
          </div>
        </div>

        {resume && (
          <div className="flex items-center gap-2 self-start md:self-auto">
            <button
              onClick={handleExtract}
              disabled={isExtracting}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-50"
            >
              <Sparkles size={13} className={isExtracting ? 'animate-spin' : ''} />
              {isExtracting ? 'Extracting...' : 'Sync AI Profile'}
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-50"
            >
              <RefreshCw size={13} className={isUploading ? 'animate-spin' : ''} />
              {isUploading ? 'Uploading...' : 'Replace PDF'}
            </button>
            <button
              onClick={handleDelete}
              disabled={isDeleting}
              className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 transition-all disabled:opacity-50"
              title="Delete Resume"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Resume Content View */}
      {resume ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Document Thumbnail Preview */}
          <div className="lg:col-span-4 flex justify-center">
            <div className="relative group w-full max-w-[240px] aspect-[1/1.35] rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950 shadow-2xl flex flex-col items-center justify-center p-3 text-center">
              {resume.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resume.previewUrl}
                  alt="Resume Preview"
                  className="w-full h-full object-cover rounded-xl transition-transform duration-300 group-hover:scale-105"
                  onError={(e) => {
                    // Fallback to icon if preview rendering is pending
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : null}

              {/* Overlay with Quick View Link */}
              <div className="absolute inset-0 bg-slate-950/75 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-4">
                <a
                  href={resume.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-cyan-600/40 transition-transform active:scale-95"
                >
                  <Eye size={14} /> View Full PDF
                </a>
              </div>

              {/* Fallback Icon Container if image not loaded */}
              <div className="absolute inset-0 pointer-events-none -z-10 flex flex-col items-center justify-center text-slate-600">
                <FileText size={48} className="text-cyan-500/40 mb-2" />
                <span className="text-[11px] font-mono text-slate-500">PDF Document</span>
              </div>
            </div>
          </div>

          {/* Document Metadata Details */}
          <div className="lg:col-span-8 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                    <FileText size={16} className="text-cyan-400" />
                    {resume.originalFilename || 'Candidate_Resume.pdf'}
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate max-w-md">
                    ID: {resume.publicId}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[10px] font-mono font-bold bg-cyan-950 border border-cyan-800/80 text-cyan-300">
                  {formatBytes(resume.bytes) || 'PDF'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-500">Uploaded On</span>
                  <span className="text-slate-300 font-medium text-[11px]">
                    {formatDate(resume.uploadedAt) || 'Just now'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-500">Storage Host</span>
                  <span className="text-slate-300 font-medium text-[11px] flex items-center gap-1">
                    <Cloud size={11} className="text-cyan-400" /> Cloudinary CDN
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-slate-500">RAG Engine Status</span>
                  <span className="text-emerald-400 font-medium text-[11px] flex items-center gap-1">
                    <CheckCircle2 size={11} /> Ready for Scoring
                  </span>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={resume.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-cyan-600/30 transition-all active:scale-95"
              >
                <ExternalLink size={14} />
                Open Live PDF in Cloudinary
              </a>
              <a
                href={resume.url}
                download={resume.originalFilename || 'Resume.pdf'}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all"
              >
                <ArrowUpRight size={14} />
                Direct Link
              </a>
            </div>
          </div>
        </div>
      ) : (
        /* Empty State Dropzone */
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
            isDragOver
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-800 hover:border-slate-700 hover:bg-slate-950/40'
          }`}
        >
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
            {isUploading ? (
              <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            ) : (
              <UploadCloud className="w-6 h-6 text-cyan-400" />
            )}
          </div>
          <h3 className="text-sm font-bold text-slate-200">
            {isUploading ? 'Uploading to Cloudinary...' : 'Upload Master Resume (PDF)'}
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Drag and drop your PDF resume here, or click to browse. Max size 15 MB.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono text-slate-400 bg-slate-950 border border-slate-800">
              .PDF formats supported
            </span>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono text-cyan-400 bg-cyan-950/60 border border-cyan-800">
              Cloudinary CDN
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
