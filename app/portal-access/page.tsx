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

  const [identifier, setIdentifier] = useState('');
  const [passkey, setPasskey] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState('');
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  const submitGuard = useRef(false);

  // Probe existing role session safely and redirect to role dashboard
  useEffect(() => {
    let cancelled = false;
    fetch('/api/ops/session', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data) => {
        if (!cancelled && data?.authenticated === true && data?.redirectTo) {
          router.replace(data.redirectTo);
        }
      })
      .catch(() => {});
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
        if (identifier.trim()) {
          const opsRes = await fetch('/api/ops/session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'include',
            body: JSON.stringify({
              identifier: identifier.trim(),
              password: passkey,
            }),
          });
          const opsData = await opsRes.json().catch(() => null);
          if (opsRes.ok && opsData?.success) {
            setPasskey('');
            if (opsData.token && opsData.role === 'ADMIN') setAdminToken(opsData.token);
            router.replace(opsData.redirectTo || '/staff');
            return;
          }
          if (opsRes.status === 429) {
            const retryAfter = Math.max(1, Number(opsRes.headers.get('Retry-After')) || 30);
            setIsLockedOut(true);
            setLockoutTimer(retryAfter);
            setError(`Too many attempts. Please wait ${retryAfter}s.`);
            setPasskey('');
            return;
          }
          setError(opsData?.error || 'Invalid credentials.');
          setPasskey('');
          return;
        }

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
    [identifier, passkey, isAuthenticating, isLockedOut, router, showToast]
  );

  const submitDisabled = isLockedOut || isAuthenticating || passkey.length === 0;

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4 font-sans">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl shadow-sm p-6 sm:p-8 text-slate-900">
        <div className="text-center space-y-2 mb-6">
          <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto overflow-hidden p-1.5">
            <img src={BRAND_ASSETS.APP_ICON_URL} alt="Lapiez" className="w-full h-full object-contain rounded-xl" />
          </div>

          <h1 className="text-2xl font-black tracking-tight text-slate-900">
            {siteSettings?.siteName || 'Lapiez'} Admin
          </h1>

          <p className="text-xs text-slate-500 leading-relaxed">
            Sign in with your administrator passkey to access the dashboard.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="portal-identifier"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Employee ID or Phone (leave blank for Admin)
            </label>
            <input
              id="portal-identifier"
              type="text"
              placeholder="Staff / Manager / Rider ID or Phone"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (error) setError('');
              }}
              disabled={isLockedOut || isAuthenticating}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#1A56DB] focus:bg-white transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="portal-passkey"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Password / Passkey
            </label>

            <div className="relative">
              <input
                id="portal-passkey"
                name="password"
                type={showPasskey ? 'text' : 'password'}
                placeholder="Enter passkey"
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
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#1A56DB] focus:bg-white transition-colors pr-10 disabled:opacity-60"
                autoFocus
              />

              <button
                type="button"
                onClick={() => setShowPasskey((v) => !v)}
                aria-label={showPasskey ? 'Hide passkey' : 'Show passkey'}
                aria-pressed={showPasskey}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A56DB] rounded cursor-pointer"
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
                <p className="text-xs text-rose-600 font-semibold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}
              {isLockedOut && (
                <p className="text-xs text-amber-700 font-semibold">Retry in {lockoutTimer}s</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitDisabled}
            className="w-full h-11 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-sm shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {isAuthenticating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-white" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <Key className="w-4 h-4" aria-hidden="true" />
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100 text-center space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/manager"
              className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
              <span>Manager</span>
            </Link>
            <Link
              href="/staff"
              className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <Store className="w-3.5 h-3.5 text-[#1A56DB]" aria-hidden="true" />
              <span>Staff Desk</span>
            </Link>
            <Link
              href="/rider"
              className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 transition-colors text-[11px]"
            >
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Rider</span>
            </Link>
          </div>

          <div>
            <Link
              href="/"
              className="text-xs text-[#1A56DB] hover:underline font-semibold inline-flex items-center gap-1"
            >
              <span>&larr; Return to Store</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
