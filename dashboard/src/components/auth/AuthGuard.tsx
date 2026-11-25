'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/store/hooks';
import { useGetMeQuery } from '@/lib/store/api/authApi';
import { Sparkles, ShieldAlert } from 'lucide-react';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isInitialized } = useAppSelector((state) => state.auth);
  const [isAdminSubdomain, setIsAdminSubdomain] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.toLowerCase();
      setIsAdminSubdomain(host.startsWith('admin.'));
    }
  }, []);

  const isPublicPage =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/admin/login';

  const isAdminRoute = isAdminSubdomain || pathname === '/admin' || pathname.startsWith('/admin/');
  const isAdminUser = user?.userType === 'admin' || user?.userType === 'superadmin';

  // Pull the latest user record (profile, resume, resumeContext, userType) from the DB into the auth slice
  useGetMeQuery(undefined, { skip: !isInitialized || !isAuthenticated || isPublicPage });

  useEffect(() => {
    if (!isInitialized) return;

    if (!isAuthenticated && !isPublicPage) {
      router.replace('/login');
    } else if (isAuthenticated && isPublicPage) {
      if (isAdminRoute && !isAdminUser) {
        return;
      }
      router.replace('/');
    }
  }, [isAuthenticated, isInitialized, isPublicPage, isAdminRoute, isAdminUser, router]);

  // Prevent flicker before local storage auth state is read
  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center animate-pulse mb-4">
          <Sparkles className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-xs uppercase tracking-widest font-mono text-slate-500">
          Initializing Session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated && !isPublicPage) {
    return null;
  }

  if (isAuthenticated && isAdminRoute && !isPublicPage && !isAdminUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-slate-200 space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-semibold">Admin Access Required</h1>
        <p className="text-xs text-slate-400 max-w-sm">
          This account does not have administrator privileges. Sign in with a seeded admin account on the admin subdomain.
        </p>
        <button
          type="button"
          onClick={() => router.replace('/login')}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
        >
          Go to Admin Login
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
