"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Database,
  KeyRound,
  Loader2,
  ShieldAlert,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

import { getApiErrorMessage } from "@/lib/apiError";
import { baseApi } from "@/lib/store/api/baseApi";
import { useDeleteAccountMutation } from "@/lib/store/api/profileApi";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { logout } from "@/lib/store/slices/authSlice";

type RemovalMode = "revoke_access" | "delete_completely";

export default function AccountAccessPanel() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const authUser = useAppSelector((state) => state.auth.user);

  const [deleteAccount, { isLoading }] = useDeleteAccountMutation();

  const [modalMode, setModalMode] = useState<RemovalMode | null>(null);
  const [password, setPassword] = useState("");
  const [confirmationText, setConfirmationText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const closeModal = useCallback(() => {
    if (isLoading) return;
    setModalMode(null);
    setPassword("");
    setConfirmationText("");
    setErrorMsg(null);
  }, [isLoading]);

  useEffect(() => {
    if (!modalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalMode, closeModal]);

  const handleOpenModal = (mode: RemovalMode) => {
    setModalMode(mode);
    setPassword("");
    setConfirmationText("");
    setErrorMsg(null);
  };

  const requiresDeleteWord = modalMode === "delete_completely";
  const isConfirmReady =
    password.length > 0 &&
    (!requiresDeleteWord || confirmationText.trim().toUpperCase() === "DELETE");

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode || !isConfirmReady || isLoading) return;

    setErrorMsg(null);
    try {
      const result = await deleteAccount({
        mode: modalMode,
        password,
        confirmationText: requiresDeleteWord ? confirmationText.trim().toUpperCase() : undefined,
      }).unwrap();

      dispatch(logout());
      dispatch(baseApi.util.resetApiState());
      setModalMode(null);
      toast.success(result.message);
      router.replace("/login");
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Unable to complete account action.");
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <>
      <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h2 className="text-sm font-medium text-[#eef0f5] tracking-tight">
                Account access &amp; deletion
              </h2>
              <p className="text-xs text-[#7a8296] mt-0.5">
                Revoke sign-in access while keeping saved history, or erase your account and platform data.
              </p>
            </div>
          </div>

          {authUser?.email && (
            <span className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-[#0d1018] border border-white/[0.08] text-[11px] font-mono text-[#a3a9b8]">
              {authUser.email}
            </span>
          )}
        </div>

        {/* Two Deletion Modes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Option 1: Keep Data, Remove Access */}
          <div className="bg-[#0d1018] border border-amber-500/20 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                    <UserX size={15} strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-[#eef0f5]">
                      Remove access only
                    </h3>
                    <span className="text-[11px] text-amber-400 font-medium">
                      Keeps all saved data
                    </span>
                  </div>
                </div>
                <Database size={14} strokeWidth={1.5} className="text-[#7a8296] shrink-0 mt-1" />
              </div>

              <p className="text-xs text-[#a3a9b8] leading-relaxed">
                Immediately signs out all active devices, blocks login, and pauses scheduled outreach and automation without deleting any records.
              </p>

              <ul className="space-y-1.5 text-[11px] text-[#7a8296] pt-1 border-t border-white/[0.06]">
                <li>Revokes all active access and refresh sessions immediately</li>
                <li>Preserves profile, jobs, resume PDF, outreach threads, and settings</li>
                <li>Can be reactivated later by a platform administrator</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleOpenModal("revoke_access")}
              className="w-full px-3.5 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserX size={14} strokeWidth={1.5} />
              <span>Remove platform access</span>
            </button>
          </div>

          {/* Option 2: Delete User Completely */}
          <div className="bg-[#0d1018] border border-rose-500/25 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                    <Trash2 size={15} strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-[#eef0f5]">
                      Delete account &amp; all data
                    </h3>
                    <span className="text-[11px] text-rose-400 font-medium">
                      Permanent &amp; irreversible
                    </span>
                  </div>
                </div>
                <AlertTriangle size={14} strokeWidth={1.5} className="text-rose-400 shrink-0 mt-1" />
              </div>

              <p className="text-xs text-[#a3a9b8] leading-relaxed">
                Permanently removes your user account from the platform and purges all personal records, tokens, emails, and stored resumes.
              </p>

              <ul className="space-y-1.5 text-[11px] text-[#7a8296] pt-1 border-t border-white/[0.06]">
                <li>Erases user profile, sessions, jobs, agencies, emails, and campaigns</li>
                <li>Deletes uploaded master and tailored PDF resumes from Cloudinary</li>
                <li>Cannot be undone after confirmation</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleOpenModal("delete_completely")}
              className="w-full px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 size={14} strokeWidth={1.5} />
              <span>Delete account permanently</span>
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-removal-title"
        >
          <div
            className="w-full max-w-md bg-[#121622] border border-white/[0.1] rounded-2xl p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    modalMode === "delete_completely"
                      ? "bg-rose-500/10 border-rose-500/20 text-rose-400"
                      : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                  }`}
                >
                  {modalMode === "delete_completely" ? (
                    <AlertTriangle size={18} strokeWidth={1.5} />
                  ) : (
                    <UserX size={18} strokeWidth={1.5} />
                  )}
                </div>
                <div>
                  <h3 id="account-removal-title" className="text-sm font-medium text-[#eef0f5]">
                    {modalMode === "delete_completely"
                      ? "Permanently delete account"
                      : "Remove platform access"}
                  </h3>
                  <p className="text-xs text-[#7a8296] mt-1 leading-relaxed">
                    {modalMode === "delete_completely"
                      ? "All user records, emails, jobs, outreach campaigns, and Cloudinary resumes will be permanently deleted."
                      : "Your active sessions will end immediately and login will be disabled, while your saved data stays in the database."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={isLoading}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-[#7a8296] hover:text-[#eef0f5] hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleConfirm} className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
                  Confirm with current password
                </label>
                <div className="relative">
                  <KeyRound
                    size={14}
                    strokeWidth={1.5}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7a8296] pointer-events-none"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    autoFocus
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0d1018] border border-white/[0.08] focus:border-blue-500/60 text-xs text-[#eef0f5] placeholder:text-[#7a8296] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              {requiresDeleteWord && (
                <div>
                  <label className="block text-[11px] font-medium text-[#a3a9b8] mb-1.5">
                    Type <span className="font-mono text-rose-400">DELETE</span> to confirm permanent removal
                  </label>
                  <input
                    type="text"
                    value={confirmationText}
                    onChange={(e) => setConfirmationText(e.target.value)}
                    placeholder="DELETE"
                    className="w-full h-9 px-3 rounded-lg bg-[#0d1018] border border-white/[0.08] focus:border-rose-500/60 text-xs font-mono text-[#eef0f5] placeholder:text-[#7a8296] focus:outline-none transition-colors"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isLoading}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-[#22283a] text-[#a3a9b8] hover:text-[#eef0f5] text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isConfirmReady || isLoading}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer ${
                    modalMode === "delete_completely"
                      ? "bg-rose-600 hover:bg-rose-500"
                      : "bg-amber-600 hover:bg-amber-500"
                  }`}
                >
                  {isLoading && <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />}
                  <span>
                    {modalMode === "delete_completely"
                      ? isLoading
                        ? "Deleting account..."
                        : "Permanently delete"
                      : isLoading
                        ? "Removing access..."
                        : "Remove access"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
