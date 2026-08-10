"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, Settings2, User, SearchCode, Users, Calendar } from "lucide-react";

export default function Navigation() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-4 p-4 border-b bg-white sticky top-0 z-10">
      <Link
        href="/"
        className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/"
          ? "border-blue-500 text-gray-900"
          : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
      >
        <Briefcase size={18} />
        Jobs
      </Link>
      <Link
        href="/profile"
        className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/profile"
          ? "border-blue-500 text-gray-900"
          : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
      >
        <User size={18} />
        Profile
      </Link>
      <Link href="/configs" className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/configs"
        ? "border-blue-500 text-gray-900"
        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
        }`}>
        <Settings2 size={18} />
        Configs
      </Link>
      <Link href="/scraper" className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/scraper"
        ? "border-blue-500 text-gray-900"
        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
        }`}>
        <SearchCode size={18} />
        Scraper
      </Link>
      <Link href="/hr-pipeline" className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/hr-pipeline"
        ? "border-blue-500 text-gray-900"
        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
        }`}>
        <Users size={18} />
        HR Pipeline
      </Link>
      <Link href="/activity" className={`inline-flex items-center gap-2 px-1 pt-1 border-b-2 text-sm font-medium ${pathname === "/activity"
        ? "border-blue-500 text-gray-900"
        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
        }`}>
        <Calendar size={18} />
        Activity Calendar
      </Link>
    </nav>
  );
}
