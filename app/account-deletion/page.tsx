'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export default function AccountDeletionPage() {
  const { customer, signOutCustomer, showToast, signInWithGoogle } = useStore();

  const [hasServerSession, setHasServerSession] = useState<boolean>(false);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);
  const [orderId, setOrderId] = useState('');
  const [phone, setPhone] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [reason, setReason] = useState('');
  const [confirmedCheck, setConfirmedCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<{ requestId: string; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/customer/session', { cache: 'no-store', credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        setHasServerSession(Boolean(d?.authenticated));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [customer]);

  const handleVerifyOrderOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanOrderId = orderId.trim();
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!cleanOrderId || cleanPhone.length !== 10) {
      setError('Please enter a valid Order ID and your registered 10-digit mobile number.');
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch('/api/customer/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ orderId: cleanOrderId, phone: cleanPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Verification failed. Check your Order ID and mobile number.');
        return;
      }
      setHasServerSession(true);
      showToast('Account ownership verified. You may now submit your deletion request.');
    } catch {
      setError('Network error while verifying ownership.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmitDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!confirmedCheck) {
      setError('Please confirm that you understand active customer sessions will be revoked.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/customer/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: reason.trim() || 'User-initiated account deletion via public portal' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setHasServerSession(false);
        }
        setError(data?.error || 'Could not process deletion request.');
        return;
      }

      setReceipt({
        requestId: data.requestId || 'RECORDED',
        message:
          data.message ||
          'Your account deletion request has been recorded and your active customer session has been revoked.',
      });
      showToast('Account deletion request submitted.');
      await signOutCustomer().catch(() => {});
    } catch {
      setError('Network error while submitting deletion request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F3F6] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/account"
            className="text-xs font-bold text-[#1A56DB] hover:underline inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Customer Account</span>
          </Link>
          <span className="text-[11px] font-extrabold text-gray-500 uppercase tracking-wider">
            Lapiez Privacy &amp; Data Safety
          </span>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-2xs space-y-6">
          <div className="flex items-start gap-3.5 border-b border-gray-100 pb-5">
            <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0 text-red-600">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-[#111827]">
                Lapiez Account &amp; Data Deletion Request
              </h1>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Submit a verified request to delete your personal Lapiez customer account profile, saved delivery details, and active authentication sessions (`com.lapiez.app` &amp; `lapiez.com`).
              </p>
            </div>
          </div>

          {/* Transparency & Statutory Retention Notice */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 space-y-1">
              <div className="font-extrabold text-[#1E3A8A] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1A56DB]" />
                <span>Data Deleted / Revoked</span>
              </div>
              <p className="text-gray-600 leading-relaxed">
                Active customer session tokens, saved profile identity details, saved delivery addresses, and promotional preferences.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
              <div className="font-extrabold text-amber-900 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-700" />
                <span>Statutory Legal Retention</span>
              </div>
              <p className="text-gray-600 leading-relaxed">
                18% GST tax invoices and hardware serial warranty audit records are retained solely as required under Indian GST law.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {receipt ? (
            <div className="p-5 rounded-xl bg-green-50 border border-green-200 space-y-2.5 text-xs text-green-900">
              <div className="flex items-center gap-2 font-black text-sm text-green-800">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
                <span>Account Deletion Request Confirmed (#{receipt.requestId})</span>
              </div>
              <p className="leading-relaxed">{receipt.message}</p>
              <div className="pt-2">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold text-xs"
                >
                  <span>Return to Lapiez Store</span>
                </Link>
              </div>
            </div>
          ) : checkingSession ? (
            <div className="py-6 text-center text-xs text-gray-500">
              Verifying your current session status...
            </div>
          ) : hasServerSession ? (
            <form onSubmit={handleSubmitDeletion} className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-emerald-900">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Verified customer session active{customer?.email ? ` (${customer.email})` : ''}. You are authorized to submit a deletion request.
                </span>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Reason for account deletion (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  placeholder="Optional feedback or reason"
                  className="w-full h-10 bg-gray-50 border border-gray-200 rounded-lg px-3 text-xs text-gray-900 focus:outline-none focus:border-[#1A56DB] focus:bg-white"
                />
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer text-gray-700">
                <input
                  type="checkbox"
                  checked={confirmedCheck}
                  onChange={(e) => setConfirmedCheck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-red-600"
                />
                <span className="leading-relaxed">
                  I confirm that I want to delete my Lapiez customer account profile and revoke all active sessions immediately.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto h-10 px-6 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{submitting ? 'Submitting Deletion Request...' : 'Submit Account Deletion Request'}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-5 text-xs">
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                <div className="font-extrabold text-[#111827] flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-[#1A56DB]" />
                  <span>Step 1: Verify Account Ownership</span>
                </div>
                <p className="text-gray-600 leading-relaxed">
                  To protect your account from unauthorized deletion requests, verify ownership using your Order ID &amp; registered mobile number, or sign in with your account.
                </p>

                <form onSubmit={handleVerifyOrderOwnership} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-gray-700 block mb-1">Order ID *</label>
                      <input
                        type="text"
                        value={orderId}
                        onChange={(e) => setOrderId(e.target.value)}
                        placeholder="e.g., LPZ-123456"
                        required
                        className="w-full h-9.5 bg-white border border-gray-200 rounded-lg px-3 text-xs text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-gray-700 block mb-1">Registered 10-Digit Mobile *</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        required
                        className="w-full h-9.5 bg-white border border-gray-200 rounded-lg px-3 font-mono text-xs text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={verifying}
                      className="h-9.5 px-5 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold text-xs transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {verifying ? 'Verifying...' : 'Verify Ownership'}
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithGoogle('/account-deletion')}
                      className="h-9.5 px-4 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 font-bold text-xs transition-colors cursor-pointer"
                    >
                      Sign In Instead
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-gray-100 text-[11px] text-gray-400 flex flex-wrap items-center justify-between gap-2">
            <span>Support: +91 9608828288 • lappysolution2018@gmail.com</span>
            <Link href="/privacy" className="text-[#1A56DB] font-semibold hover:underline">
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
