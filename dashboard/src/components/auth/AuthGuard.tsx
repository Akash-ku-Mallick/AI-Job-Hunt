'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/store/hooks';
import { useGetMeQuery } from '@/lib/store/api/authApi';
import { Sparkles } from 'lucide-react';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isInitialized } = useAppSelector((state) => state.auth);

  const isPublicPage = pathname === '/login' || pathname === '/register';

  // Pull the latest user record (profile, resume, resumeContext) from the DB into the auth slice
  useGetMeQuery(undefined, { skip: !isInitialized || !isAuthenticated || isPublicPage });

  useEffect(() => {
    if (!isInitialized) return;

    if (!isAuthenticated && !isPublicPage) {
      router.replace('/login');
    } else if (isAuthenticated && isPublicPage) {
      router.replace('/');
    }
  }, [isAuthenticated, isInitialized, isPublicPage, router]);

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

  // If unauthenticated and on protected page, don't show content while redirecting
  if (!isAuthenticated && !isPublicPage) {
    return null;
  }

  return <>{children}</>;
}
