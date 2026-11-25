import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import StoreProvider from "@/components/providers/StoreProvider";
import AuthGuard from "@/components/auth/AuthGuard";
import ConfigDiagnosticsModal from "@/components/ui/ConfigDiagnosticsModal";
import { ConfirmModalProvider } from "@/components/ui/ConfirmModalProvider";
import { Toaster } from "react-hot-toast";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI Job Hunt Agent - Autonomous Outreach & Application Hub",
  description: "AI-powered job scraping, resume tailoring, real-time SMTP verification, and automated HR outreach agent.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500 selection:text-white font-sans"
      >
        <StoreProvider>
          <ConfirmModalProvider>
            <ConfigDiagnosticsModal />
            <AuthGuard>
              <Toaster
                position="top-right"
                toastOptions={{
                  style: {
                    background: '#0f172a',
                    color: '#f8fafc',
                    border: '1px solid #334155'
                  }
                }}
              />
              {children}
            </AuthGuard>
          </ConfirmModalProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
