"use client";

import { useState } from "react";
import {
  Bell,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Smartphone,
  Square,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { type ConfirmOptions, useConfirm } from "@/components/ui/ConfirmModalProvider";
import {
  useClearRunReportsMutation,
  useControlReportTunnelMutation,
  useCreateFcmPairLinkMutation,
  useDeleteFcmTokenMutation,
  useDeleteRunReportMutation,
  useGetNotificationsStatusQuery,
  useRegisterFcmTokenMutation,
  useSendTestRunNotificationMutation,
} from "@/lib/store/api/notificationsApi";

function extractErrorMessage(err: unknown, fallback: string): string {
  const apiMsg = (err as { data?: { error?: string } })?.data?.error;
  if (apiMsg) return apiMsg;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

interface ConfirmTrashButtonProps {
  title: string;
  label?: string;
  busy?: boolean;
  disabled?: boolean;
  confirmOptions: Omit<ConfirmOptions, "variant" | "cancelText">;
  onConfirmed: () => Promise<void>;
}

/** Destructive button that opens the shared confirmation dialog before running an action. */
function ConfirmTrashButton({
  title,
  label,
  busy = false,
  disabled = false,
  confirmOptions,
  onConfirmed,
}: ConfirmTrashButtonProps) {
  const confirm = useConfirm();
  const isDisabled = busy || disabled;
  const iconSize = label ? 11 : 12;

  const handleClick = async () => {
    if (isDisabled) return;
    const ok = await confirm({
      ...confirmOptions,
      cancelText: "Cancel",
      variant: "danger",
    });
    if (ok) {
      await onConfirmed();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isDisabled}
      title={title}
      className={
        label
          ? "inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-[11px] font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          : "p-1 rounded text-[#7a8296] hover:text-rose-400 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      }
    >
      {busy ? (
        <Loader2 size={iconSize} className="animate-spin text-rose-400" />
      ) : (
        <Trash2 size={iconSize} />
      )}
      {label}
    </button>
  );
}

export default function NotificationsPushConfigurator() {
  const {
    data,
    isLoading,
    isFetching,
    refetch,
  } = useGetNotificationsStatusQuery();

  const [controlTunnel, { isLoading: togglingTunnel }] = useControlReportTunnelMutation();
  const [registerToken, { isLoading: registeringBrowser }] = useRegisterFcmTokenMutation();
  const [deleteToken] = useDeleteFcmTokenMutation();
  const [createPairLink, { isLoading: creatingPairLink }] = useCreateFcmPairLinkMutation();
  const [deleteRunReport] = useDeleteRunReportMutation();
  const [clearRunReports, { isLoading: clearingReports }] = useClearRunReportsMutation();
  const [sendTest, { isLoading: sendingTest }] = useSendTestRunNotificationMutation();

  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [pairUrl, setPairUrl] = useState<string | null>(null);

  const tunnel = data?.tunnel;
  const webConfig = data?.webConfig ?? null;
  const devices = data?.devices ?? [];
  const reports = data?.recentReports ?? [];

  const handleTunnelAction = async (action: "start" | "stop") => {
    try {
      const res = await controlTunnel({ action }).unwrap();
      if (action === "start") {
        toast.success(
          res.public_url
            ? "Quick Tunnel active over HTTPS"
            : "Local report server started on localhost"
        );
      } else {
        toast.success("Quick Tunnel stopped");
        setPairUrl(null);
      }
      await refetch();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Tunnel action failed"));
    }
  };

  const handleEnableBrowserPush = async () => {
    if (!webConfig) {
      toast.error("Configure FIREBASE_WEB_* and FIREBASE_VAPID_KEY in .env first.");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
      toast.error("This browser does not support Web Push notifications.");
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast.error(`Notification permission is "${perm}".`);
        return;
      }

      const [{ initializeApp, getApps }, { getMessaging, getToken }] = await Promise.all([
        import("firebase/app"),
        import("firebase/messaging"),
      ]);

      const cfgObj = {
        apiKey: webConfig.apiKey,
        authDomain: webConfig.authDomain,
        projectId: webConfig.projectId,
        messagingSenderId: webConfig.messagingSenderId,
        appId: webConfig.appId,
      };
      const app = getApps().length ? getApps()[0] : initializeApp(cfgObj);

      const swUrl = `/firebase-messaging-sw.js?cfg=${encodeURIComponent(JSON.stringify(cfgObj))}`;
      const swReg = await navigator.serviceWorker.register(swUrl);
      const messaging = getMessaging(app);
      const token = await getToken(messaging, {
        vapidKey: webConfig.vapidKey,
        serviceWorkerRegistration: swReg,
      });

      if (!token) {
        toast.error("Could not acquire FCM registration token.");
        return;
      }

      await registerToken({
        token,
        deviceLabel: `${navigator.platform || "Desktop"} Chrome`,
        userAgent: navigator.userAgent,
      }).unwrap();

      toast.success("Browser registered for FCM push notifications.");
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Failed to register browser push"));
    }
  };

  const handleGenerateMobilePair = async () => {
    try {
      const res = await createPairLink().unwrap();
      setPairUrl(res.pairUrl);
      toast.success("Mobile HTTPS pairing link ready (valid 10m).");
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Could not generate pairing link"));
    }
  };

  const runDelete = async (
    key: string | undefined,
    action: () => Promise<string>,
    errorFallback: string
  ) => {
    if (key) setDeletingKey(key);
    try {
      const successMsg = await action();
      toast.success(successMsg);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, errorFallback));
    } finally {
      if (key) {
        setDeletingKey((prev) => (prev === key ? null : prev));
      }
    }
  };

  const handleSendTest = async () => {
    try {
      const res = await sendTest().unwrap();
      const fcmSent = res.fcm?.sent ?? 0;
      toast.success(
        `Sample report created. Telegram: ${res.telegram_sent ? "sent" : "not configured"} · FCM: ${fcmSent} device(s)`
      );
      await refetch();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Test dispatch failed"));
    }
  };

  return (
    <section className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] flex items-center justify-center shrink-0">
            <Bell size={18} strokeWidth={1.5} className="text-blue-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#eef0f5]">
              Run Reports, Cloudflare Tunnel &amp; Push Alerts
            </h2>
            <p className="text-xs text-[#a3a9b8] mt-0.5">
              Hosts static HTML reports from gitignored <code>reports/</code> over a Cloudflare Quick Tunnel and notifies via Telegram &amp; FCM.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#a3a9b8] hover:text-[#eef0f5] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={isFetching ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleSendTest}
            disabled={sendingTest}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {sendingTest ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            Generate Sample Report &amp; Test Alerts
          </button>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" aria-busy="true" aria-label="Loading notification configuration">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="bg-[#0d1018] border border-white/[0.08] rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#a3a9b8]">
                  <Loader2 size={14} className="animate-spin text-blue-400" />
                  <span>{idx === 0 ? "Checking report server & Quick Tunnel..." : "Loading registered FCM devices..."}</span>
                </div>
                <div className="h-5 w-20 rounded bg-white/[0.06] animate-pulse" />
              </div>
              <div className="space-y-2">
                <div className="h-3.5 w-3/4 rounded bg-white/[0.05] animate-pulse" />
                <div className="h-3.5 w-1/2 rounded bg-white/[0.05] animate-pulse" />
              </div>
              <div className="flex gap-2 pt-1">
                <div className="h-7 w-32 rounded-lg bg-white/[0.06] animate-pulse" />
                <div className="h-7 w-28 rounded-lg bg-white/[0.04] animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Tunnel Status Card */}
          <div className="bg-[#0d1018] border border-white/[0.08] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#eef0f5]">
                <Globe size={15} strokeWidth={1.5} className="text-blue-400" />
                <span>Laptop Report Host &amp; Quick Tunnel</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  tunnel?.tunnel_alive
                    ? "bg-emerald-500/10 text-[#4cc38a] border-emerald-500/25"
                    : tunnel?.server_ok
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/25"
                      : "bg-white/[0.04] text-[#7a8296] border-white/[0.08]"
                }`}
              >
                {tunnel?.tunnel_alive
                  ? "Tunnel Live"
                  : tunnel?.server_ok
                    ? "Local Only"
                    : "Standby"}
              </span>
            </div>

            <div className="text-xs text-[#a3a9b8] space-y-1 font-mono tabular-nums">
              <div>
                Local Host:{" "}
                <span className="text-[#eef0f5]">http://127.0.0.1:{tunnel?.port ?? 8787}</span>
                {tunnel?.server_ok ? " (listening)" : " (auto-starts on run)"}
              </div>
              <div>
                cloudflared CLI:{" "}
                <span className={tunnel?.cloudflared_installed ? "text-[#4cc38a]" : "text-amber-300"}>
                  {tunnel?.cloudflared_installed ? "Installed" : "Not detected"}
                </span>
              </div>
              {tunnel?.public_url && (
                <div className="truncate">
                  HTTPS Base:{" "}
                  <span className="text-blue-400">{tunnel.public_url}</span>
                </div>
              )}
              {tunnel?.tunnel_alive && tunnel?.index_url && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <a
                    href={tunnel.index_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-400 hover:underline inline-flex items-center gap-1 truncate"
                  >
                    Open Forwarded Reports List <ExternalLink size={11} />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(tunnel.index_url || "");
                      toast.success("Copied forwarded reports list link");
                    }}
                    className="p-1 rounded bg-white/[0.06] text-[#eef0f5] hover:bg-white/[0.1] cursor-pointer shrink-0"
                    title="Copy forwarded reports list URL"
                  >
                    <Copy size={11} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleTunnelAction("start")}
                disabled={togglingTunnel}
                className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-medium text-[#eef0f5] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {togglingTunnel ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} className="text-[#4cc38a]" />}
                Start Quick Tunnel
              </button>
              {tunnel?.tunnel_alive && (
                <button
                  type="button"
                  onClick={() => handleTunnelAction("stop")}
                  disabled={togglingTunnel}
                  className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-rose-500/10 border border-white/[0.08] text-xs font-medium text-[#a3a9b8] hover:text-rose-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Square size={12} /> Stop Tunnel
                </button>
              )}
            </div>
          </div>

          {/* FCM Devices Card */}
          <div className="bg-[#0d1018] border border-white/[0.08] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#eef0f5]">
                <Smartphone size={15} strokeWidth={1.5} className="text-blue-400" />
                <span>FCM Push Devices ({devices.length})</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  data?.fcmServiceAccountConfigured && webConfig
                    ? "bg-emerald-500/10 text-[#4cc38a] border-emerald-500/25"
                    : "bg-amber-500/10 text-amber-300 border-amber-500/25"
                }`}
              >
                {data?.fcmServiceAccountConfigured && webConfig
                  ? "Firebase Ready"
                  : "Needs Firebase Keys"}
              </span>
            </div>

            {(!data?.fcmServiceAccountConfigured || !webConfig) && (
              <p className="text-[11px] text-[#a3a9b8] leading-relaxed">
                Add <code>firebase_service_account.json</code> and <code>FIREBASE_WEB_*</code> +{" "}
                <code>FIREBASE_VAPID_KEY</code> in <code>.env</code> to activate FCM push. Telegram inline report links work without Firebase.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleEnableBrowserPush}
                disabled={registeringBrowser || !webConfig}
                className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-medium text-[#eef0f5] flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {registeringBrowser ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={12} className="text-blue-400" />
                )}
                Register This Browser
              </button>
              <button
                type="button"
                onClick={handleGenerateMobilePair}
                disabled={creatingPairLink || !webConfig}
                className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-medium text-[#eef0f5] flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatingPairLink ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Smartphone size={12} className="text-[#4cc38a]" />
                )}
                Pair Phone (HTTPS Link)
              </button>
            </div>

            {pairUrl && (
              <div className="p-2.5 rounded-lg bg-[#121622] border border-blue-500/30 text-[11px] font-mono space-y-1.5">
                <div className="text-[#a3a9b8]">Open this HTTPS link on your phone Chrome within 10 minutes:</div>
                <div className="flex items-center justify-between gap-2">
                  <a href={pairUrl} target="_blank" rel="noreferrer" className="text-blue-400 truncate hover:underline">
                    {pairUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(pairUrl);
                      toast.success("Copied pairing link");
                    }}
                    className="p-1 rounded bg-white/[0.06] text-[#eef0f5] cursor-pointer shrink-0"
                    title="Copy pairing link"
                  >
                    <Copy size={12} />
                  </button>
                </div>
              </div>
            )}

            {devices.length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto pt-1">
                {devices.map((dev) => (
                  <div
                    key={dev._id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#121622] border border-white/[0.06] text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-[#eef0f5] font-medium">{dev.deviceLabel}</span>
                      <span className="ml-2 text-[11px] font-mono text-[#7a8296]">{dev.tokenTail}</span>
                    </div>
                    <ConfirmTrashButton
                      title="Remove device"
                      busy={deletingKey === `device:${dev._id}`}
                      confirmOptions={{
                        title: "Remove Push Device",
                        description:
                          "Stop sending run-report push alerts to this registered device.",
                        entityName: dev.deviceLabel,
                        confirmText: "Remove Device",
                      }}
                      onConfirmed={() =>
                        runDelete(
                          `device:${dev._id}`,
                          async () => {
                            await deleteToken(dev._id).unwrap();
                            return "Device removed.";
                          },
                          "Could not remove device"
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent Generated Reports */}
      <div className="bg-[#0d1018] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#eef0f5] flex items-center gap-2">
            <FileCode2 size={14} strokeWidth={1.5} className="text-blue-400" />
            Recent HTML Run Reports
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            {tunnel?.tunnel_alive && tunnel?.index_url && (
              <a
                href={tunnel.index_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 text-[11px] font-medium"
                title="View full HTML reports directory over Quick Tunnel"
              >
                Forwarded Index <ExternalLink size={11} />
              </a>
            )}
            <span className="text-[11px] font-mono text-[#7a8296] tabular-nums inline-flex items-center gap-1.5">
              {isFetching && <Loader2 size={11} className="animate-spin text-blue-400" />}
              {isLoading && !data ? "Loading..." : `${reports.length} stored`}
            </span>
            {reports.length > 0 && (
              <ConfirmTrashButton
                title="Delete all generated reports and local files"
                label="Clear All"
                busy={clearingReports}
                confirmOptions={{
                  title: "Clear All Run Reports",
                  description:
                    "This will permanently remove all stored run report entries and delete their local HTML files from reports/.",
                  entityName: `${reports.length} report(s)`,
                  confirmText: "Clear All Reports",
                }}
                onConfirmed={() =>
                  runDelete(
                    undefined,
                    async () => {
                      const res = await clearRunReports().unwrap();
                      return `Cleared ${res.deletedCount ?? reports.length} report(s).`;
                    },
                    "Could not clear reports"
                  )
                }
              />
            )}
          </div>
        </div>

        {isLoading && !data ? (
          <div className="space-y-2 py-1" aria-busy="true" aria-label="Loading recent HTML run reports">
            <div className="flex items-center gap-2 text-xs font-mono text-[#7a8296] pb-1">
              <Loader2 size={13} className="animate-spin text-blue-400" />
              <span>Fetching recent HTML run reports...</span>
            </div>
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.05]"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="h-4 w-16 rounded bg-white/[0.06] animate-pulse shrink-0" />
                  <div className="h-4 w-48 max-w-full rounded bg-white/[0.05] animate-pulse" />
                </div>
                <div className="h-6 w-24 rounded-md bg-white/[0.06] animate-pulse shrink-0" />
              </div>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <p className="text-xs text-[#7a8296] py-2">
            No run reports generated yet. Run automation, scrape jobs, or click Generate Sample Report above.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {reports.map((r) => {
              const liveForwardedUrl =
                tunnel?.tunnel_alive && tunnel?.public_url && r.filename
                  ? `${tunnel.public_url}/r/${r.filename}`
                  : null;
              const targetUrl = liveForwardedUrl || r.localUrl || r.publicUrl;
              return (
                <div key={r._id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#1a1f2e] border border-white/[0.08] font-mono text-[10px] text-[#a3a9b8]">
                      {r.processType}
                    </span>
                    <span className="text-[#eef0f5] font-medium truncate">{r.headline}</span>
                    {r.createdAt && (
                      <span className="text-[11px] font-mono text-[#7a8296] tabular-nums">
                        {new Date(r.createdAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {r.localUrl && (
                      <a
                        href={r.localUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-mono text-[#a3a9b8] hover:text-[#eef0f5]"
                      >
                        Local
                      </a>
                    )}
                    {liveForwardedUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(liveForwardedUrl);
                          toast.success("Copied live forwarded report link");
                        }}
                        className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] cursor-pointer"
                        title="Copy live forwarded URL"
                      >
                        <Copy size={11} />
                      </button>
                    )}
                    {targetUrl && (
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 text-[11px] font-medium"
                      >
                        {liveForwardedUrl ? "Open Forwarded" : "Open Report"} <ExternalLink size={11} />
                      </a>
                    )}
                    <ConfirmTrashButton
                      title="Remove report"
                      busy={deletingKey === `report:${r._id}` || clearingReports}
                      confirmOptions={{
                        title: "Remove Run Report",
                        description:
                          "This will permanently delete this run report entry and its local HTML file from reports/.",
                        entityName: r.headline || r.filename,
                        confirmText: "Remove Report",
                      }}
                      onConfirmed={() =>
                        runDelete(
                          `report:${r._id}`,
                          async () => {
                            await deleteRunReport(r._id).unwrap();
                            return "Report deleted.";
                          },
                          "Could not delete report"
                        )
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
