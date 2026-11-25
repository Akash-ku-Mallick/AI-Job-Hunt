'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Layers, Mail, Lock, Eye, EyeOff, ArrowRight, KeyRound } from 'lucide-react';
import { useLoginMutation } from '@/lib/store/api/authApi';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const router = useRouter();
  const [login, { isLoading }] = useLoginMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Please enter both email and password.');
      return;
    }

    try {
      const res = await login({ email, password }).unwrap();
      toast.success(res.message || 'Authenticated successfully.');
      router.push('/');
    } catch (err: any) {
      const msg = err?.data?.error || err?.error || 'Authentication failed. Please check credentials.';
      toast.error(msg);
    }
  };

  const handleFillDemo = () => {
    setEmail('akashkumarmallick@outlook.com');
    setPassword('Password@1234');
    toast.success('Filled with default credentials');
  };

  return (
    <div className="min-h-screen w-full bg-[var(--background)] flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 font-sans antialiased relative">
      <div className="w-full max-w-sm z-10 space-y-6">
        {/* App Logo & Header */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-200 mb-1">
            <Layers className="w-5 h-5 text-slate-200" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            AI Job Hunt
          </h1>
          <p className="text-xs text-slate-500">
            Career intelligence & outreach dispatch
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
            <h2 className="text-sm font-semibold text-slate-100">
              Sign in to workspace
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] text-slate-400 border border-white/[0.08]">
              Role: user
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Email address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Mail size={15} />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="block w-full pl-9 pr-3 py-2 bg-black/30 border border-white/[0.08] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/20 text-xs sm:text-sm font-mono transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock size={15} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="block w-full pl-9 pr-9 py-2 bg-black/30 border border-white/[0.08] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20 focus:ring-1 focus:ring-white/20 text-xs sm:text-sm font-mono transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 mt-2"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Credentials */}
          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={handleFillDemo}
              className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-xs font-mono"
            >
              <KeyRound size={13} />
              <span>Fill default credentials</span>
            </button>
          </div>
        </div>

        {/* Register link */}
        <p className="text-center text-xs text-slate-500">
          Don&apos;t have an account yet?{' '}
          <Link
            href="/register"
            className="text-slate-300 hover:text-white font-medium underline underline-offset-4 transition-colors"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
