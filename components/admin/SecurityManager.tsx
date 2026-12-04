'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Laptop,
  Smartphone,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Trash2,
  Lock,
  Key,
  AlertTriangle,
  Clock,
  Eye,
  EyeOff,
  Users,
  Bike,
  Search,
  Save,
  Copy,
  UserPlus,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';

interface DeviceItem {
  deviceId: string;
  deviceName?: string;
  deviceInfo?: string;
  deviceCode?: string;
  ip?: string;
  approvedAt?: string;
  approvedBy?: string;
  requestedAt?: string;
  lastUsedAt?: string;
  status?: string;
}

interface EmergencyKeyItem {
  id: string;
  passkey: string;
  name: string;
  ownerPhone: string;
  maxUses: number;
  usedCount: number;
  remainingUses: number;
  isExpired: boolean;
}

interface StaffCredentialItem {
  id: string;
  staffCode: string;
  name: string;
  phone: string;
  role: string;
  isBlocked: boolean;
  savedPassword: string | null;
}

interface RiderCredentialItem {
  id: string;
  riderCode: string;
  name: string;
  phone: string;
  city: string;
  approvalStatus: string;
  isBlocked: boolean;
  savedPassword: string | null;
}

interface VaultData {
  adminPassword: string | null;
  staffPin: string;
  ownerMasterPin: string;
  ownerCoPin: string;
  staffAccounts: StaffCredentialItem[];
  riderAccounts: RiderCredentialItem[];
}

export const SecurityManager: React.FC = () => {
  const [approvedDevices, setApprovedDevices] = useState<DeviceItem[]>([]);
  const [pendingDevices, setPendingDevices] = useState<DeviceItem[]>([]);
  const [emergencyKeys, setEmergencyKeys] = useState<EmergencyKeyItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [showOwnerPin, setShowOwnerPin] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');

  // Unified Passwords & Credential Vault state
  const [vault, setVault] = useState<VaultData | null>(null);
  const [isVaultLoading, setIsVaultLoading] = useState<boolean>(false);
  const [vaultSearch, setVaultSearch] = useState<string>('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [draftPasswords, setDraftPasswords] = useState<Record<string, string>>({});
  const [draftOwnerMasterPin, setDraftOwnerMasterPin] = useState<string>('');
  const [draftOwnerCoPin, setDraftOwnerCoPin] = useState<string>('');
  const [savingTargetKey, setSavingTargetKey] = useState<string | null>(null);
  const [vaultBanner, setVaultBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showCreateCredential, setShowCreateCredential] = useState<boolean>(false);
  const [creatingAccount, setCreatingAccount] = useState<boolean>(false);
  const [newAccRole, setNewAccRole] = useState<'MANAGER' | 'STAFF' | 'RIDER'>('STAFF');
  const [newAccName, setNewAccName] = useState<string>('');
  const [newAccPhone, setNewAccPhone] = useState<string>('');
  const [newAccPassword, setNewAccPassword] = useState<string>('');

  const fetchVault = async () => {
    setIsVaultLoading(true);
    try {
      const res = await adminFetch('/api/admin/credentials');
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setVault({
          adminPassword: data.adminPassword ?? null,
          staffPin: data.staffPin || '',
          ownerMasterPin: data.ownerMasterPin || '',
          ownerCoPin: data.ownerCoPin || '',
          staffAccounts: data.staffAccounts || [],
          riderAccounts: data.riderAccounts || [],
        });
      } else {
        setVaultBanner({ type: 'err', text: data.error || 'Failed to load Admin Credentials Vault.' });
      }
    } catch (err) {
      console.error('Error loading credential vault:', err);
      setVaultBanner({ type: 'err', text: 'Network error while loading credentials vault.' });
    } finally {
      setIsVaultLoading(false);
    }
  };

  const handleCreateAccountWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim() || !newAccPhone.trim() || newAccPassword.trim().length < 4) {
      setVaultBanner({ type: 'err', text: 'Enter full name, 10-digit phone number, and password (min 4 chars).' });
      return;
    }
    setCreatingAccount(true);
    setVaultBanner(null);
    try {
      const res = await adminFetch('/api/ops/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType: newAccRole,
          name: newAccName.trim(),
          phone: newAccPhone.trim(),
          password: newAccPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const createdId = data.staff?.staffCode || data.rider?.riderCode || newAccPhone.trim();
        setVaultBanner({
          type: 'ok',
          text: `Credentials created! User ID: ${createdId} | Password: ${newAccPassword.trim()}`,
        });
        setNewAccName('');
        setNewAccPhone('');
        setNewAccPassword('');
        setShowCreateCredential(false);
        await fetchVault();
      } else {
        setVaultBanner({ type: 'err', text: data.error || 'Password & user creation failed.' });
      }
    } catch {
      setVaultBanner({ type: 'err', text: 'Network error while creating user credentials.' });
    } finally {
      setCreatingAccount(false);
    }
  };

  const copyCredPair = (idLabel: string, passValue: string | null) => {
    const text = `Login ID: ${idLabel}\nPassword: ${passValue || '(Not saved yet — reset below)'}`;
    navigator.clipboard?.writeText(text).then(() => {
      setVaultBanner({ type: 'ok', text: `Copied credentials for ${idLabel}` });
    }).catch(() => {});
  };

  const toggleReveal = (key: string) => {
    setRevealedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleResetCredential = async (
    targetType: 'ADMIN' | 'STAFF_PIN' | 'OWNER_PINS' | 'STAFF' | 'RIDER',
    targetId?: string,
    keyOverride?: string
  ) => {
    const key = keyOverride || `${targetType}:${targetId || 'root'}`;
    setVaultBanner(null);

    if (targetType === 'OWNER_PINS') {
      if (!draftOwnerMasterPin.trim() && !draftOwnerCoPin.trim()) {
        setVaultBanner({ type: 'err', text: 'Please enter an Owner PIN (minimum 6 digits).' });
        return;
      }
      setSavingTargetKey(key);
      try {
        const res = await adminFetch('/api/admin/credentials', {
          method: 'POST',
          body: JSON.stringify({
            targetType: 'OWNER_PINS',
            ...(draftOwnerMasterPin.trim() ? { ownerMasterPin: draftOwnerMasterPin.trim() } : {}),
            ...(draftOwnerCoPin.trim() ? { ownerCoPin: draftOwnerCoPin.trim() } : {}),
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setVaultBanner({ type: 'ok', text: data.message || 'Owner PINs updated!' });
          setDraftOwnerMasterPin('');
          setDraftOwnerCoPin('');
          await fetchVault();
        } else {
          setVaultBanner({ type: 'err', text: data.error || 'Owner PIN update failed.' });
        }
      } catch {
        setVaultBanner({ type: 'err', text: 'Network error while updating Owner PINs.' });
      } finally {
        setSavingTargetKey(null);
      }
      return;
    }

    const newPassword = (draftPasswords[key] || '').trim();
    if (!newPassword) {
      setVaultBanner({ type: 'err', text: 'Please enter a new password or PIN first.' });
      return;
    }

    setSavingTargetKey(key);
    try {
      const res = await adminFetch('/api/admin/credentials', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          newPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVaultBanner({ type: 'ok', text: data.message || 'Password updated successfully!' });
        setDraftPasswords((prev) => ({ ...prev, [key]: '' }));
        setRevealedIds((prev) => ({ ...prev, [key]: true }));
        await fetchVault();
      } else {
        setVaultBanner({ type: 'err', text: data.error || 'Password update failed.' });
      }
    } catch {
      setVaultBanner({ type: 'err', text: 'Network error while updating credential.' });
    } finally {
      setSavingTargetKey(null);
    }
  };

  const fetchDevices = async () => {
    setIsLoading(true);
    try {
      const res = await adminFetch('/api/admin/devices');
      if (res.ok) {
        const data = await res.json();
        setApprovedDevices(data.approved || []);
        setPendingDevices(data.pending || []);
        if (data.emergencyKeys) {
          setEmergencyKeys(data.emergencyKeys);
        }
      }
    } catch (err) {
      console.error('Error fetching devices:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDevices();
    fetchVault();
    const interval = setInterval(fetchDevices, 15000); // Poll every 15s for new pending logins
    return () => clearInterval(interval);
  }, []);

  const handleApprove = async (deviceId: string, deviceName?: string) => {
    setIsProcessing(true);
    setStatusMessage('');
    try {
      const res = await adminFetch('/api/admin/devices', {
        method: 'POST',
        body: JSON.stringify({ action: 'approve', deviceId, deviceName }),
      });
      if (res.ok) {
        setStatusMessage('Device approved successfully! It can now login seamlessly.');
        await fetchDevices();
      }
    } catch {
      setStatusMessage('Error approving device.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async (deviceId: string) => {
    setIsProcessing(true);
    try {
      const res = await adminFetch('/api/admin/devices', {
        method: 'POST',
        body: JSON.stringify({ action: 'remove', deviceId }),
      });
      if (res.ok) {
        setStatusMessage('Device request rejected.');
        await fetchDevices();
      }
    } catch {
      setStatusMessage('Error rejecting device.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRevoke = async (deviceId: string) => {
    if (!window.confirm('Are you sure you want to revoke access for this device? It will be logged out immediately.')) {
      return;
    }
    setIsProcessing(true);
    try {
      const res = await adminFetch('/api/admin/devices', {
        method: 'POST',
        body: JSON.stringify({ action: 'revoke', deviceId }),
      });
      if (res.ok) {
        setStatusMessage('Device authorization revoked.');
        await fetchDevices();
      }
    } catch {
      setStatusMessage('Error revoking device.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* 1. TOP 256-BIT SECURITY PROTOCOL STATUS BANNER */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-[#1A56DB] flex items-center justify-center flex-shrink-0 shadow-2xs">
              <ShieldCheck className="w-6 h-6 text-[#1A56DB]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  256-Bit Hardware & Session Protection
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  ACTIVE
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Every new computer or phone requires Store Owner approval before signing in, even with the password.
              </p>
            </div>
          </div>

          {/* Dual Master Owners PIN Status (managed via server env, never bundled in client) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-shrink-0">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center gap-2.5">
              <div>
                <span className="text-[9.5px] uppercase font-bold text-slate-500 block tracking-wider">
                  Owner 1 (Primary Owner PIN)
                </span>
                <span className="font-mono font-bold text-xs text-slate-900 tracking-wider">
                  {showOwnerPin ? (vault?.ownerMasterPin || 'Loading...') : '••••••'}
                </span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center gap-2.5">
              <div>
                <span className="text-[9.5px] uppercase font-bold text-slate-500 block tracking-wider">
                  Owner 2 PIN
                </span>
                <span className="font-mono font-bold text-xs text-slate-900 tracking-wider">
                  {showOwnerPin ? (vault?.ownerCoPin || 'Loading...') : '••••••'}
                </span>
              </div>
            </div>

            {/* Info Toggle */}
            <button
              type="button"
              onClick={() => setShowOwnerPin(!showOwnerPin)}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer self-center"
              title={showOwnerPin ? 'Hide Config Info' : 'Show Config Info'}
            >
              {showOwnerPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* 2-Use Emergency Master Passkeys */}
        <div className="mt-4 pt-3.5 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-600" />
              <span>Two-Use Emergency Master Passkeys (Strictly 2 Uses Each)</span>
            </span>
            <span className="text-[10px] text-slate-400">
              Only for the 2 Master Admins to unlock in emergency
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {emergencyKeys.map((k) => (
              <div
                key={k.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${k.isExpired
                    ? 'bg-rose-50/50 border-rose-200 text-rose-800'
                    : 'bg-emerald-50/40 border-emerald-200 text-emerald-900'
                  }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">{k.name}</span>
                    <span
                      className={`text-[9.5px] font-black px-1.5 py-0.2 rounded-full ${k.isExpired
                          ? 'bg-rose-200 text-rose-800'
                          : 'bg-emerald-200 text-emerald-900'
                        }`}
                    >
                      {k.isExpired ? 'EXPIRED (0 Left)' : `${k.remainingUses} of ${k.maxUses} Uses Left`}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-black tracking-wider text-slate-900 select-all block mt-0.5">
                    {k.passkey}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {statusMessage && (
          <div className="mt-3.5 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-[#1A56DB] flex items-center justify-between animate-in fade-in">
            <span>{statusMessage}</span>
            <button onClick={() => setStatusMessage('')} className="text-slate-400 hover:text-slate-600 font-bold">×</button>
          </div>
        )}
      </div>

      {/* 2. PENDING DEVICE APPROVAL REQUESTS */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" />
            <h3 className="font-black text-sm text-slate-900 uppercase tracking-wider">
              Pending Device Authorizations ({pendingDevices.length})
            </h3>
          </div>
          <button
            onClick={fetchDevices}
            disabled={isLoading}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A56DB] hover:text-[#1E40AF] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {pendingDevices.length === 0 ? (
          <div className="py-8 text-center text-slate-400 space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto opacity-70" />
            <p className="text-xs font-semibold text-slate-600">
              No pending authorization requests.
            </p>
            <p className="text-[11px] text-slate-400">
              When a new device attempts to log in, its verification code will appear here for 1-click approval.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {pendingDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 flex flex-col justify-between gap-3 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                      Requires Approval
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      IP: {dev.ip || 'Unknown'}
                    </span>
                  </div>

                  {/* 6-Digit Code */}
                  <div className="my-2.5 p-3 rounded-xl bg-white border border-amber-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Verification Code
                    </span>
                    <div className="text-2xl font-mono font-black text-slate-900 tracking-widest">
                      {dev.deviceCode}
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 font-medium">
                    {dev.deviceInfo || 'Web Browser'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    ID: {dev.deviceId}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-amber-200/60">
                  <button
                    onClick={() => handleApprove(dev.deviceId, dev.deviceInfo)}
                    disabled={isProcessing}
                    className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve Device</span>
                  </button>
                  <button
                    onClick={() => handleReject(dev.deviceId)}
                    disabled={isProcessing}
                    className="h-9 px-3 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. AUTHORIZED / WHITELISTED DEVICES */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h3 className="font-black text-sm text-slate-900 uppercase tracking-wider">
              Whitelisted Devices ({approvedDevices.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            256-bit Persistent Token Active
          </span>
        </div>

        {approvedDevices.length === 0 ? (
          <div className="py-8 text-center text-slate-400 space-y-2">
            <ShieldAlert className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              No whitelisted devices registered yet.
            </p>
            <p className="text-[11px] text-slate-400">
              You can whitelist your current device on the login screen using the Owner PIN.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {approvedDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                    {dev.deviceInfo?.toLowerCase().includes('mobile') ? (
                      <Smartphone className="w-4 h-4" />
                    ) : (
                      <Laptop className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900">
                        {dev.deviceName || dev.deviceInfo || 'Authorized Device'}
                      </span>
                      <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Whitelisted
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] text-slate-400 mt-0.5 font-mono">
                      <span>IP: {dev.ip || 'Verified'}</span>
                      <span>•</span>
                      <span>Approved: {dev.approvedAt ? new Date(dev.approvedAt).toLocaleDateString() : 'Active'}</span>
                      {dev.approvedBy && (
                        <>
                          <span>•</span>
                          <span className="text-slate-500">{dev.approvedBy}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    onClick={() => handleRevoke(dev.deviceId)}
                    disabled={isProcessing}
                    className="h-8 px-3 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Revoke device access"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke Access</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. UNIFIED PASSWORDS & ACCESS VAULT */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center flex-shrink-0">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm text-slate-900 uppercase tracking-wider">
                All Accounts Password & PIN Vault
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                View saved credentials for Admin, Owner PIN, Counter Staff PIN, Manager/Staff, and all Riders, or set a new password directly without the previous one.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowCreateCredential((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#1A56DB] hover:bg-[#1E40AF] px-3 py-1.5 rounded-lg cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showCreateCredential ? 'Close Form' : '+ Create ID & Password'}</span>
            </button>
            <button
              type="button"
              onClick={fetchVault}
              disabled={isVaultLoading}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A56DB] hover:text-[#1E40AF] bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isVaultLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Vault</span>
            </button>
          </div>
        </div>

        {showCreateCredential && (
          <form onSubmit={handleCreateAccountWithPassword} className="p-4 rounded-xl bg-blue-50/50 border border-blue-200 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
            <select
              value={newAccRole}
              onChange={(e) => setNewAccRole(e.target.value as 'MANAGER' | 'STAFF' | 'RIDER')}
              className="h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
            >
              <option value="MANAGER">Manager</option>
              <option value="STAFF">Staff (Counter)</option>
              <option value="RIDER">Delivery Rider</option>
            </select>
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newAccName}
              onChange={(e) => setNewAccName(e.target.value)}
              className="h-9 px-3 rounded-lg bg-white border border-slate-200"
            />
            <input
              type="text"
              required
              placeholder="10-digit Phone"
              value={newAccPhone}
              onChange={(e) => setNewAccPhone(e.target.value)}
              className="h-9 px-3 rounded-lg bg-white border border-slate-200 font-mono"
            />
            <input
              type="text"
              required
              placeholder="Password (min 4 chars)"
              value={newAccPassword}
              onChange={(e) => setNewAccPassword(e.target.value)}
              className="h-9 px-3 rounded-lg bg-white border border-slate-200 font-mono"
            />
            <button
              type="submit"
              disabled={creatingAccount}
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {creatingAccount ? 'Creating...' : 'Create User'}
            </button>
          </form>
        )}

        {vaultBanner && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
              vaultBanner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{vaultBanner.text}</span>
            <button
              type="button"
              onClick={() => setVaultBanner(null)}
              className="text-slate-400 hover:text-slate-700 font-black px-1 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {/* Master Admin + Staff PIN + Owner 2FA PINs */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
          {/* Master Admin Password */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Master Admin Password
              </span>
              <button
                type="button"
                onClick={() => toggleReveal('ADMIN:root')}
                className="text-slate-500 hover:text-slate-900 p-1 rounded cursor-pointer"
                title={revealedIds['ADMIN:root'] ? 'Hide' : 'Show Saved Password'}
              >
                {revealedIds['ADMIN:root'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-mono text-xs font-bold text-slate-900 flex items-center justify-between">
              <span className="truncate select-all">
                {revealedIds['ADMIN:root']
                  ? vault?.adminPassword || 'Not saved yet — set new below'
                  : vault?.adminPassword
                  ? '••••••••••'
                  : 'Encrypted (Reset below)'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="New password (8-14 chars)"
                maxLength={14}
                value={draftPasswords['ADMIN:root'] || ''}
                onChange={(e) => setDraftPasswords((p) => ({ ...p, 'ADMIN:root': e.target.value }))}
                className="flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
              />
              <button
                type="button"
                disabled={savingTargetKey === 'ADMIN:root'}
                onClick={() => handleResetCredential('ADMIN', undefined, 'ADMIN:root')}
                className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer flex-shrink-0"
              >
                <Save className="w-3 h-3" />
                <span>{savingTargetKey === 'ADMIN:root' ? 'Saving...' : 'Change'}</span>
              </button>
            </div>
          </div>

          {/* Counter Staff PIN */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#1A56DB]" />
                Counter Staff PIN
              </span>
              <button
                type="button"
                onClick={() => toggleReveal('STAFF_PIN:root')}
                className="text-slate-500 hover:text-slate-900 p-1 rounded cursor-pointer"
                title={revealedIds['STAFF_PIN:root'] ? 'Hide' : 'Show Staff PIN'}
              >
                {revealedIds['STAFF_PIN:root'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-mono text-xs font-bold text-slate-900">
              <span className="select-all">
                {revealedIds['STAFF_PIN:root'] ? vault?.staffPin || 'Not set' : '••••••'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="New 4-12 char Staff PIN"
                maxLength={12}
                value={draftPasswords['STAFF_PIN:root'] || ''}
                onChange={(e) => setDraftPasswords((p) => ({ ...p, 'STAFF_PIN:root': e.target.value }))}
                className="flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
              />
              <button
                type="button"
                disabled={savingTargetKey === 'STAFF_PIN:root'}
                onClick={() => handleResetCredential('STAFF_PIN', undefined, 'STAFF_PIN:root')}
                className="h-8 px-3 rounded-lg bg-[#1A56DB] hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer flex-shrink-0"
              >
                <Save className="w-3 h-3" />
                <span>{savingTargetKey === 'STAFF_PIN:root' ? 'Saving...' : 'Change'}</span>
              </button>
            </div>
          </div>

          {/* Owner 1 & Owner 2 PINs */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Owner 2FA PINs (6 Digits)
              </span>
              <button
                type="button"
                onClick={() => toggleReveal('OWNER_PINS:root')}
                className="text-slate-500 hover:text-slate-900 p-1 rounded cursor-pointer"
                title={revealedIds['OWNER_PINS:root'] ? 'Hide' : 'Show Owner PINs'}
              >
                {revealedIds['OWNER_PINS:root'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono font-bold text-slate-900">
                <span className="text-[9px] text-slate-400 block uppercase">Owner 1</span>
                {revealedIds['OWNER_PINS:root'] ? vault?.ownerMasterPin || '—' : '••••••'}
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono font-bold text-slate-900">
                <span className="text-[9px] text-slate-400 block uppercase">Owner 2</span>
                {revealedIds['OWNER_PINS:root'] ? vault?.ownerCoPin || '—' : '••••••'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="New PIN 1"
                maxLength={10}
                value={draftOwnerMasterPin}
                onChange={(e) => setDraftOwnerMasterPin(e.target.value)}
                className="w-20 flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
              />
              <input
                type="text"
                placeholder="New PIN 2"
                maxLength={10}
                value={draftOwnerCoPin}
                onChange={(e) => setDraftOwnerCoPin(e.target.value)}
                className="w-20 flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
              />
              <button
                type="button"
                disabled={savingTargetKey === 'OWNER_PINS:root'}
                onClick={() => handleResetCredential('OWNER_PINS', undefined, 'OWNER_PINS:root')}
                className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer flex-shrink-0"
              >
                <Save className="w-3 h-3" />
                <span>{savingTargetKey === 'OWNER_PINS:root' ? '...' : 'Save'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search Filter for Staff & Riders */}
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search staff or rider by name, phone, or code..."
            value={vaultSearch}
            onChange={(e) => setVaultSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
          />
        </div>

        {/* Staff Accounts Passwords */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-600" />
            <h4 className="font-black text-xs text-slate-800 uppercase tracking-wider">
              Manager & Staff Accounts ({vault?.staffAccounts.length || 0})
            </h4>
          </div>
          {!vault || vault.staffAccounts.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No staff accounts registered.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {vault.staffAccounts
                .filter((s) => {
                  const q = vaultSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    s.staffCode.toLowerCase().includes(q) ||
                    s.phone.toLowerCase().includes(q) ||
                    s.role.toLowerCase().includes(q)
                  );
                })
                .map((s) => {
                  const rowKey = `STAFF:${s.id}`;
                  const isRevealed = !!revealedIds[rowKey];
                  return (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-slate-900 truncate">{s.name}</span>
                            <span className="px-1.5 py-0.2 rounded bg-violet-100 text-violet-800 text-[9.5px] font-bold">
                              {s.role}
                            </span>
                            {s.isBlocked && (
                              <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[9.5px] font-bold">
                                Blocked
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-500 font-mono mt-0.5">
                            {s.staffCode} • {s.phone}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyCredPair(`${s.staffCode} / ${s.phone}`, s.savedPassword)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer flex-shrink-0"
                            title="Copy User ID & Password"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleReveal(rowKey)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer flex-shrink-0"
                            title={isRevealed ? 'Hide Password' : 'Show Saved Password'}
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-800 flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold mr-2">Saved:</span>
                        <span className="truncate select-all">
                          {isRevealed
                            ? s.savedPassword || 'Legacy encrypted — set new below'
                            : s.savedPassword
                            ? '••••••••'
                            : 'Encrypted'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Set new password (min 4 chars)"
                          value={draftPasswords[rowKey] || ''}
                          onChange={(e) => setDraftPasswords((p) => ({ ...p, [rowKey]: e.target.value }))}
                          className="flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
                        />
                        <button
                          type="button"
                          disabled={savingTargetKey === rowKey}
                          onClick={() => handleResetCredential('STAFF', s.id, rowKey)}
                          className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer flex-shrink-0"
                        >
                          {savingTargetKey === rowKey ? 'Saving...' : 'Reset'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* Rider Accounts Passwords */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <Bike className="w-4 h-4 text-emerald-600" />
            <h4 className="font-black text-xs text-slate-800 uppercase tracking-wider">
              Delivery Rider Accounts ({vault?.riderAccounts.length || 0})
            </h4>
          </div>
          {!vault || vault.riderAccounts.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No rider accounts registered.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {vault.riderAccounts
                .filter((r) => {
                  const q = vaultSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    r.name.toLowerCase().includes(q) ||
                    r.riderCode.toLowerCase().includes(q) ||
                    r.phone.toLowerCase().includes(q) ||
                    r.city.toLowerCase().includes(q)
                  );
                })
                .map((r) => {
                  const rowKey = `RIDER:${r.id}`;
                  const isRevealed = !!revealedIds[rowKey];
                  return (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-slate-900 truncate">{r.name}</span>
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                                r.approvalStatus === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.approvalStatus === 'PENDING'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {r.approvalStatus}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-slate-500 font-mono mt-0.5">
                            {r.riderCode} • {r.phone} • {r.city}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyCredPair(`${r.riderCode || r.phone} / ${r.phone}`, r.savedPassword)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer flex-shrink-0"
                            title="Copy Rider ID & Password"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleReveal(rowKey)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer flex-shrink-0"
                            title={isRevealed ? 'Hide Password' : 'Show Saved Password'}
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-800 flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold mr-2">Saved:</span>
                        <span className="truncate select-all">
                          {isRevealed
                            ? r.savedPassword || 'Legacy encrypted — set new below'
                            : r.savedPassword
                            ? '••••••••'
                            : 'Encrypted'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Set new password (min 4 chars)"
                          value={draftPasswords[rowKey] || ''}
                          onChange={(e) => setDraftPasswords((p) => ({ ...p, [rowKey]: e.target.value }))}
                          className="flex-1 min-w-0 h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#1A56DB]"
                        />
                        <button
                          type="button"
                          disabled={savingTargetKey === rowKey}
                          onClick={() => handleResetCredential('RIDER', r.id, rowKey)}
                          className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer flex-shrink-0"
                        >
                          {savingTargetKey === rowKey ? 'Saving...' : 'Reset'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* 5. SECURITY DIRECTIVES NOTE */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1.5">
        <strong className="text-slate-900 font-black block uppercase tracking-wider text-[11px]">
          Security Directives (Admin Security Rules)
        </strong>
        <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-slate-600">
          <li>Even if someone learns the master password, they cannot open the console without your device verification approval.</li>
          <li>You can immediately sign out any unwanted or old device at any time using <strong>Revoke Access</strong> in the list above.</li>
          <li>To authorize a new device directly on-site, enter your <strong>Owner Master PIN</strong> on that device&apos;s login screen.</li>
        </ul>
      </div>
    </div>
  );
};

