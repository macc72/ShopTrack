import { AlertCircle, ArrowRight, KeyRound, Lock, ShieldCheck, Store, WifiOff } from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { PWAInstallButton } from '../common/PWAInstallButton';

export const LoginScreen: React.FC = () => {
  const { signInWithGoogle, signInAsSeller, loading, error, clearError } = useAuth();
  const isOnline = useOnlineStatus();
  const [mode, setMode] = useState<'google' | 'seller'>('google');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleSellerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    await signInAsSeller(username.trim(), password);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between gap-8">
        <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          ShopTrack
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
              <WifiOff className="w-3.5 h-3.5" />
              Offline
            </span>
          )}
          <PWAInstallButton />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="lg:col-span-6 bg-slate-900 text-white p-8 lg:p-10 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-300 tracking-tight">
                <Store className="w-4 h-4" />
                <span>Multi-Shop Inventory &amp; Daily Sales</span>
              </div>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance leading-tight">
                Digital daily sales sheets and live stock across every shop.
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                Replace paper sales books with instant line totals, immutable end-of-day closing reports, gross profit analytics, and offline-first synchronization.
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <span>Role-based access separates shop sellers from manager cost &amp; profit margins.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <span>Closed daily reports lock automatically and queue safely offline until synced.</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center">
            <h2 className="text-xl font-bold text-slate-900">Sign in to ShopTrack</h2>
            <p className="mt-1 text-sm text-slate-500">
              Choose Manager / Google Workspace login or Shop Seller credentials.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  clearError();
                  setMode('google');
                }}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'google'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Manager / Google
              </button>
              <button
                type="button"
                onClick={() => {
                  clearError();
                  setMode('seller');
                }}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'seller'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Shop Seller Login
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'google' ? (
              <div className="mt-6 space-y-4">
                <button
                  type="button"
                  disabled={loading || !isOnline}
                  onClick={signInWithGoogle}
                  className="w-full min-h-[44px] flex items-center justify-center gap-3 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <p className="text-xs text-slate-500 leading-relaxed">
                  The first user to sign in becomes the central business manager with access to all three shops. Invited sellers can also sign in with their registered Google email.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSellerSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="seller-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Seller Username
                  </label>
                  <input
                    id="seller-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. mary_dogfood"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="seller-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    id="seller-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter seller password"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || !isOnline}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Signing in...' : 'Sign In to Shop Sheet'}</span>
                </button>
                <p className="text-xs text-slate-500">
                  Seller accounts are created by the Manager under Employees.
                </p>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
