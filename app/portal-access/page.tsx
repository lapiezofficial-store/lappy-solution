'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Lock,
  Key,
  AlertCircle,
  Eye,
  EyeOff,
  Store,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { BRAND_ASSETS } from '../../data/storeData';
import { setAdminToken } from '../../lib/adminApi';

const MAX_PASSKEY_LENGTH = 128;

export default function PortalAccessPage() {
  const router = useRouter();
  const { siteSettings, showToast } = useStore();

  const [passkey, setPasskey] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState('');
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  const submitGuard = useRef(false);

  // Probe existing session safely with cancellation guard
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data) => {
        if (!cancelled && data?.authenticated === true) {
          router.replace('/admin');
        }
      })
      .catch(() => {
        /* network error — stay on login page */
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Countdown timer driven by server Retry-After (no side effects inside state updater)
  useEffect(() => {
    if (lockoutTimer <= 0) return;
    const id = setInterval(() => {
      setLockoutTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutTimer]);

  useEffect(() => {
    if (lockoutTimer === 0 && isLockedOut) {
      setIsLockedOut(false);
      setError('');
    }
  }, [lockoutTimer, isLockedOut]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setPasskey(e.target.value);
      if (error) setError('');
    },
    [error]
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitGuard.current || isAuthenticating || isLockedOut) return;

      if (!passkey) {
        setError('Please enter master passkey / PIN');
        return;
      }
      if (passkey.length > MAX_PASSKEY_LENGTH) {
        setError('Passkey is too long');
        return;
      }

      submitGuard.current = true;
      setIsAuthenticating(true);
      setError('');

      let clientDeviceId = '';
      if (typeof window !== 'undefined') {
        clientDeviceId = localStorage.getItem('lapiez_admin_device_id') || '';
        if (!clientDeviceId) {
          clientDeviceId = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
          localStorage.setItem('lapiez_admin_device_id', clientDeviceId);
        }
      }
      const clientDeviceInfo =
        typeof navigator !== 'undefined'
          ? `${navigator.platform || 'Device'} • ${navigator.userAgent.includes('Mobile') ? 'Mobile' : 'Desktop Browser'}`
          : 'Web Client';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({
            password: passkey,
            deviceId: clientDeviceId,
            deviceInfo: clientDeviceInfo,
          }),
        });

        const data = await res.json().catch(() => null);

        if (res.ok && data) {
          setPasskey('');
          if (data.token) {
            setAdminToken(data.token);
          }
          if (data.requiresDeviceApproval) {
            showToast('Password verified! Complete device approval on Admin Console.');
          } else {
            showToast('Master passkey accepted! Redirecting to Merchant Portal...');
          }
          router.replace('/admin');
          return;
        }

        if (res.status === 429) {
          const retryAfter = Math.max(1, Number(res.headers.get('Retry-After')) || 30);
          setIsLockedOut(true);
          setLockoutTimer(retryAfter);
          setError(`Too many attempts. Please wait ${retryAfter}s.`);
          setPasskey('');
          return;
        }

        if (res.status === 401 || res.status === 403) {
          setError('Invalid credentials. Please try again.');
          setPasskey('');
          return;
        }

        setError('Authentication failed. Please try again.');
        setPasskey('');
      } catch {
        setError('Connection error. Please check your network.');
      } finally {
        submitGuard.current = false;
        setIsAuthenticating(false);
      }
    },
    [passkey, isAuthenticating, isLockedOut, router, showToast]
  );

  const submitDisabled = isLockedOut || isAuthenticating || passkey.length === 0;

  return (
    <div className="min-h-screen bg-[#070D1E] flex items-center justify-center p-4 relative overflow-hidden font-sans">
      <div className="absolute w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-3xl pointer-events-none -top-24 -left-24" />
      <div className="absolute w-[500px] h-[500px] bg-emerald-600/10 rounded-full blur-3xl pointer-events-none -bottom-24 -right-24" />

      <div className="max-w-md w-full bg-[#0F1D3D] border border-blue-900/60 rounded-3xl shadow-2xl p-6 sm:p-8 relative z-10 text-white">
        <div className="text-center space-y-2 mb-6">
          <div className="w-16 h-16 rounded-2xl bg-white border border-blue-400/30 flex items-center justify-center mx-auto shadow-xl overflow-hidden p-1.5">
            <img src={BRAND_ASSETS.APP_ICON_URL} alt="Lapiez" className="w-full h-full object-contain rounded-xl" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-400/20 text-blue-300 text-[11px] font-bold uppercase tracking-wider">
            <Lock className="w-3 h-3 text-blue-400" aria-hidden="true" />
            <span>Merchant Portal Login</span>
          </div>

          <h1 className="text-2xl font-black tracking-tight text-white">
            {siteSettings?.siteName || 'Lapiez'} Console
          </h1>

          <p className="text-xs text-blue-200/80 leading-relaxed">
            {siteSettings?.address || 'Chiniya Road, Garhwa'} &bull; Secure merchant access. Please authenticate with your master passkey.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="portal-passkey"
              className="block text-[11.5px] font-bold uppercase tracking-wider text-blue-200 mb-1.5"
            >
              Showroom Master Passkey / PIN
            </label>

            <div className="relative">
              <input
                id="portal-passkey"
                name="password"
                type={showPasskey ? 'text' : 'password'}
                placeholder="Enter master passkey..."
                value={passkey}
                onChange={handleChange}
                disabled={isLockedOut || isAuthenticating}
                maxLength={MAX_PASSKEY_LENGTH}
                autoComplete="current-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={error ? 'portal-passkey-error' : undefined}
                className="w-full bg-[#0A1633] border border-blue-800/80 rounded-xl px-4 py-3 text-sm text-white placeholder-blue-300/40 focus:outline-none focus:border-[#4ADE80] transition-colors pr-10 disabled:opacity-60"
                autoFocus
              />

              <button
                type="button"
                onClick={() => setShowPasskey((v) => !v)}
                aria-label={showPasskey ? 'Hide passkey' : 'Show passkey'}
                aria-pressed={showPasskey}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-300/60 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80] rounded cursor-pointer"
              >
                {showPasskey ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div id="portal-passkey-error" role="alert" aria-live="polite" className="min-h-[1.25rem] mt-1.5">
              {error && (
                <p className="text-xs text-rose-400 font-semibold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}
              {isLockedOut && (
                <p className="text-xs text-amber-300 font-semibold">Retry in {lockoutTimer}s</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitDisabled}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#1A56DB] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] text-white font-extrabold text-sm shadow-md transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {isAuthenticating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-white" aria-hidden="true" />
                <span>Authenticating Console...</span>
              </>
            ) : (
              <>
                <Key className="w-4 h-4" aria-hidden="true" />
                <span>Authenticate &amp; Access Console</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10 text-center space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/manager"
              className="p-2.5 rounded-xl bg-indigo-900/40 hover:bg-indigo-800/60 border border-indigo-700/50 text-indigo-200 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              <span>Manager</span>
            </Link>
            <Link
              href="/staff"
              className="p-2.5 rounded-xl bg-blue-900/40 hover:bg-blue-800/60 border border-blue-700/50 text-blue-200 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <Store className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>Staff Desk</span>
            </Link>
            <Link
              href="/rider"
              className="p-2.5 rounded-xl bg-emerald-900/40 hover:bg-emerald-800/60 border border-emerald-700/50 text-emerald-200 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Rider App</span>
            </Link>
          </div>

          <div className="text-[11px] text-blue-300/60 font-mono">
            Showroom Server &bull; Server-Verified Session
          </div>

          <div>
            <Link
              href="/"
              className="text-xs text-blue-400 hover:text-blue-300 font-semibold inline-flex items-center gap-1"
            >
              <span>&larr; Return to Public Storefront</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
