"use client";

import JdAutomationHeader from "./components/JdAutomationHeader";
import { Toaster } from "react-hot-toast";

export default function JdAutomationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-slate-950">
      <Toaster position="top-right" reverseOrder={false} />
      <JdAutomationHeader />
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-8">{children}</div>
      </div>
    </div>
  );
}
