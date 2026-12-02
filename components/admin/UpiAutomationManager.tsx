'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Mail,
  ShieldCheck,
  Zap,
  AlertCircle,
  Key,
  Save,
  Activity,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';

interface VerifiedAlertLog {
  id: string;
  bank: string;
  amount: number;
  utr: string;
  sender: string;
  remark?: string;
  matchedOrderId?: string;
  matchedTier?: string;
  receivedAt: number;
}

export const UpiAutomationManager: React.FC<{ usePlainFetch?: boolean }> = ({
  usePlainFetch = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [enableMicroOffset, setEnableMicroOffset] = useState(true);
  const [allowUnauthenticatedEmails, setAllowUnauthenticatedEmails] = useState(false);
  const [gmailAddress, setGmailAddress] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [hasAppPassword, setHasAppPassword] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncStatus, setLastSyncStatus] = useState<string | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<VerifiedAlertLog[]>([]);
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [activeSessionsCount, setActiveSessionsCount] = useState(0);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const apiCall = useCallback(
    async (url: string, init?: RequestInit) => {
      if (usePlainFetch) {
        return fetch(url, {
          ...init,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
          },
        });
      }
      return adminFetch(url, init);
    },
    [usePlainFetch]
  );

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall('/api/upilerify/config');
      if (res.ok) {
        const data = await res.json();
        const cfg = data.config || {};
        setEnabled(Boolean(cfg.enabled));
        setEnableMicroOffset(cfg.enableMicroOffset !== false);
        setAllowUnauthenticatedEmails(Boolean(cfg.allowUnauthenticatedEmails));
        setGmailAddress(cfg.gmailAddress || '');
        setHasAppPassword(Boolean(cfg.hasAppPassword));
        setLastSyncAt(cfg.lastSyncAt || null);
        setLastSyncStatus(cfg.lastSyncStatus || null);
        setRecentAlerts(data.recentAlerts || []);
        setVerifiedCount(data.verifiedCount || 0);
        setActiveSessionsCount(data.activeSessionsCount || 0);
      }
    } catch (err) {
      console.error('Error loading UPILerify config:', err);
    } finally {
      setLoading(false);
    }
  }, [apiCall]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/upilerify/config', {
        method: 'POST',
        body: JSON.stringify({
          enabled,
          enableMicroOffset,
          allowUnauthenticatedEmails,
          gmailAddress,
          ...(appPassword.trim() ? { appPassword: appPassword.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({ type: 'ok', text: data.message || 'UPILerify settings saved!' });
        setAppPassword('');
        await loadTelemetry();
      } else {
        setBanner({ type: 'err', text: data.error || 'Could not save settings.' });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error saving UPILerify settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestImap = async () => {
    setTesting(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/upilerify/imap-test', {
        method: 'POST',
        body: JSON.stringify({
          gmailAddress,
          ...(appPassword.trim() ? { appPassword: appPassword.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({ type: 'ok', text: data.message });
      } else {
        setBanner({ type: 'err', text: data.error || data.message || 'IMAP connection failed.' });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error testing IMAP.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/upilerify/sync', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({
          type: 'ok',
          text: `Bank Sync Complete: ${data.newAlerts} alert(s) parsed • ${data.matchedSessions} checkout session(s) + ${data.upgradedOrders} pending order(s) auto-verified!`,
        });
        await loadTelemetry();
      } else {
        setBanner({
          type: 'err',
          text: data.error || 'Sync failed — Gmail Address & App Password save karein.',
        });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error syncing mailbox.' });
    } finally {
      setSyncing(false);
    }
  };

  const isAutomationReady = enabled && Boolean(gmailAddress) && hasAppPassword;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center flex-shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-black text-sm sm:text-base text-slate-900">
                UPILerify Zero-Fee Auto Payment Verification
              </h3>
              <span
                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                  isAutomationReady
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isAutomationReady ? '● IMAP AUTO-VERIFY ACTIVE' : 'SETUP REQUIRED'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              16+ Indian banks ke email alerts + micro-offset amount (+₹0.01..₹0.99) + 12-digit UTR replay shield se bina manual approval ke orders automatically <strong>Paid</strong> mark ho jate hain.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSyncNow}
          disabled={syncing || loading}
          className="h-9 px-3.5 rounded-xl bg-[#1A56DB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Scanning Bank Emails...' : 'Sync Bank Emails Now'}</span>
        </button>
      </div>

      {/* Live Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Auto-Verified UTRs</span>
          <strong className="text-lg font-black text-emerald-700">{verifiedCount}</strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Active Checkouts</span>
          <strong className="text-lg font-black text-[#1A56DB]">{activeSessionsCount}</strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Recent Bank Alerts</span>
          <strong className="text-lg font-black text-slate-900">{recentAlerts.length}</strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Last IMAP Sync</span>
          <strong className="text-[11px] font-bold text-slate-800 block truncate mt-1">
            {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString() : 'Not synced yet'}
          </strong>
          {lastSyncStatus && (
            <span className="text-[10px] text-slate-500 truncate block">{lastSyncStatus}</span>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="px-2 font-black cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* IMAP Config Form */}
      <form onSubmit={handleSave} className="space-y-4 bg-slate-50/70 border border-slate-200 rounded-2xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#1A56DB]" />
              <span>Bank Alert Gmail Address *</span>
            </label>
            <input
              type="email"
              required
              placeholder="e.g. lapiezofficial@gmail.com"
              value={gmailAddress}
              onChange={(e) => setGmailAddress(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-600" />
              <span>
                16-Char Gmail App Password{' '}
                {hasAppPassword && <span className="text-emerald-700">(Saved &amp; Encrypted ✓)</span>}
              </span>
            </label>
            <input
              type="password"
              placeholder={hasAppPassword ? 'Leave blank to keep existing App Password' : 'xxxx xxxx xxxx xxxx'}
              value={appPassword}
              onChange={(e) => setAppPassword(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 font-mono focus:outline-none focus:border-[#1A56DB]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>Enable Automated UPI Verification</span>
          </label>

          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={enableMicroOffset}
              onChange={(e) => setEnableMicroOffset(e.target.checked)}
              className="w-4 h-4 accent-[#1A56DB]"
            />
            <span>Use Unique Micro-Offset (+₹0.01..₹0.99) for instant matching</span>
          </label>

          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowUnauthenticatedEmails}
              onChange={(e) => setAllowUnauthenticatedEmails(e.target.checked)}
              className="w-4 h-4 accent-amber-600"
            />
            <span>Allow Forwarded Emails (bypass strict DKIM/SPF)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={handleTestImap}
            disabled={testing}
            className="h-9 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#1A56DB]" />
            <span>{testing ? 'Testing Gmail Connection...' : 'Test Gmail IMAP Connection'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="h-9 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving Encrypted Config...' : 'Save Automation Settings'}</span>
          </button>
        </div>
      </form>

      {/* Recent Matched Bank Alerts */}
      <div className="space-y-2">
        <h4 className="font-black text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[#1A56DB]" />
          Recent Verified Bank Credit Alerts
        </h4>
        {recentAlerts.length === 0 ? (
          <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
            Abhi tak koi bank UPI credit alert sync nahi hua. Upar Gmail App Password save karke <strong>Sync Bank Emails Now</strong> dabayein.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Bank</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">12-Digit UTR</th>
                  <th className="px-3 py-2">Sender</th>
                  <th className="px-3 py-2">Order Matched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentAlerts.slice(0, 12).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-bold text-slate-800">{a.bank}</td>
                    <td className="px-3 py-2 font-black text-emerald-700">
                      ₹{Number(a.amount || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-slate-700">{a.utr}</td>
                    <td className="px-3 py-2 text-slate-600">{a.sender}</td>
                    <td className="px-3 py-2">
                      {a.matchedOrderId ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10.5px]">
                          ✓ #{a.matchedOrderId}
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-slate-400">Unmatched Alert</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
