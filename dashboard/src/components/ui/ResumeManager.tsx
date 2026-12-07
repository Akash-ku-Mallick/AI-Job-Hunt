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
  Cloud,
  ArrowUpRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  useGetProfileQuery,
  useUploadResumeMutation,
  useDeleteResumeMutation,
  useExtractProfileFromPdfMutation,
  type ProfileData,
} from '@/lib/store/api/profileApi';
import { getApiErrorMessage } from '@/lib/apiError';
import { useConfirm } from '@/components/ui/ConfirmModalProvider';

interface ResumeManagerProps {
  onProfileExtracted?: (extractedData: Partial<ProfileData>) => void;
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
      toast.success(res.message || 'Resume uploaded', { id: toastId });
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, 'Failed to upload resume'), { id: toastId });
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
      toast.success('Resume deleted.', { id: toastId });
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, 'Failed to delete resume'), { id: toastId });
    }
  };

  const handleExtract = async () => {
    const toastId = toast.loading('Extracting candidate details with AI...');
    try {
      const data = await extractProfile().unwrap();
      if (onProfileExtracted) {
        onProfileExtracted(data);
      }
      toast.success('Candidate profile extracted and synced', { id: toastId });
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, 'AI extraction failed'), { id: toastId });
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

  if (isFetching && !profile) {
    return (
      <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 text-[#7a8296] text-xs font-mono flex items-center gap-3">
        <RefreshCw size={14} className="animate-spin text-blue-400" />
        <span>Loading resume storage</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center shrink-0">
            <Cloud className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-medium text-[#eef0f5] tracking-tight">Resume &amp; document storage</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <CheckCircle2 size={10} /> Cloud connected
              </span>
            </div>
            <p className="text-[#7a8296] text-xs mt-0.5">
              Secure PDF storage on Cloudinary CDN with thumbnail preview and AI profile parsing.
            </p>
          </div>
        </div>

        {resume && (
          <div className="flex items-center gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={handleExtract}
              disabled={isExtracting}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={13} className={isExtracting ? 'animate-spin' : ''} />
              <span>{isExtracting ? 'Extracting...' : 'Sync AI profile'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-[#22283a] border border-white/[0.08] text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={isUploading ? 'animate-spin' : ''} />
              <span>{isUploading ? 'Uploading...' : 'Replace PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 transition-colors disabled:opacity-50 cursor-pointer"
              title="Delete resume"
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Resume Content View */}
      {resume ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Document Thumbnail Preview */}
          <div className="lg:col-span-4 flex justify-center">
            <div className="relative group w-full max-w-[210px] aspect-[1/1.32] rounded-lg overflow-hidden border border-white/[0.08] bg-[#0d1017] shadow-inner flex flex-col items-center justify-center p-2 text-center">
              {resume.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resume.previewUrl}
                  alt="Resume Preview"
                  className="w-full h-full object-cover rounded transition-transform duration-200 group-hover:scale-102"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : null}

              {/* Overlay with Quick View Link */}
              <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-3">
                <a
                  href={resume.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  <Eye size={13} />
                  <span>View Full PDF</span>
                </a>
              </div>

              {/* Fallback Icon Container if image preview is not present */}
              <div className="absolute inset-0 pointer-events-none -z-10 flex flex-col items-center justify-center text-slate-600">
                <FileText size={40} className="text-slate-600 mb-2" />
                <span className="text-[10px] font-mono text-slate-500">PDF Document</span>
              </div>
            </div>
          </div>

          {/* Document Metadata Details */}
          <div className="lg:col-span-8 space-y-3.5">
            <div className="p-4 rounded-xl bg-[#0d1018] border border-white/[0.06] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-medium text-[#eef0f5] flex items-center gap-1.5">
                    <FileText size={14} className="text-blue-400" />
                    <span>{resume.originalFilename || 'Candidate_Resume.pdf'}</span>
                  </h3>
                  <p className="text-[10px] font-mono text-[#7a8296] mt-0.5 truncate max-w-md">
                    ID: {resume.publicId}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium tabular-nums bg-white/[0.05] border border-white/[0.08] text-[#a3a9b8]">
                  {formatBytes(resume.bytes) || 'PDF'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-white/[0.06] text-xs">
                <div>
                  <span className="block text-[11px] font-medium text-[#7a8296]">Uploaded on</span>
                  <span className="text-[#eef0f5] font-medium text-[11px]">
                    {formatDate(resume.uploadedAt) || 'Just now'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-[#7a8296]">Storage host</span>
                  <span className="text-[#eef0f5] font-medium text-[11px] flex items-center gap-1">
                    <Cloud size={11} className="text-blue-400" /> Cloudinary CDN
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-[#7a8296]">AI scoring</span>
                  <span className="text-emerald-400 font-medium text-[11px] flex items-center gap-1">
                    <CheckCircle2 size={11} /> Ready for scoring
                  </span>
                </div>
              </div>
            </div>

            {/* Action Links */}
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={resume.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <ExternalLink size={13} />
                <span>Open Live PDF</span>
              </a>
              <a
                href={resume.url}
                download={resume.originalFilename || 'Resume.pdf'}
                className="px-3.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <ArrowUpRight size={13} />
                <span>Direct Link</span>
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
          className={`cursor-pointer rounded-xl border border-dashed p-8 text-center transition-colors ${
            isDragOver
              ? 'border-blue-500 bg-blue-500/10'
              : 'border-white/[0.12] hover:border-white/[0.2] bg-[#0d1018]/70 hover:bg-[#0d1018]'
          }`}
        >
          <div className="w-10 h-10 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center mx-auto mb-3">
            {isUploading ? (
              <RefreshCw className="w-5 h-5 animate-spin text-blue-400" />
            ) : (
              <UploadCloud className="w-5 h-5 text-blue-400" />
            )}
          </div>
          <h3 className="text-xs font-medium text-[#eef0f5]">
            {isUploading ? 'Uploading to Cloudinary...' : 'Upload master resume (PDF)'}
          </h3>
          <p className="text-[11px] text-[#7a8296] mt-1 max-w-sm mx-auto">
            Drag and drop your PDF resume here, or click to browse. Max size 15 MB.
          </p>
          <div className="mt-3.5 flex items-center justify-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-mono text-[#a3a9b8] bg-white/[0.04] border border-white/[0.06]">
              PDF format
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono text-blue-400 bg-blue-500/10 border border-blue-500/20">
              Cloudinary CDN
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
