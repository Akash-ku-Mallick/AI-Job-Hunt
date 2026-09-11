"use client";

import { usePathname } from "next/navigation";
import ReferralProgramHeader from "./components/ReferralProgramHeader";

export default function ReferralProgramLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMainHubRoute = pathname === "/referral-program" || pathname === "/referral-program/history";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {isMainHubRoute && <ReferralProgramHeader />}
      {children}
    </div>
  );
}
