'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Shield, Users, Check, Lock, RefreshCw, Plus, Wallet } from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';
import { useStore } from '@/context/StoreContext';

export const RolesPermissionsManager: React.FC = () => {
  const { showToast } = useStore();
  const [subTab, setSubTab] = useState<'employees' | 'matrix' | 'settings'>('employees');
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [permissionKeys, setPermissionKeys] = useState<string[]>([]);
  const [permissionLabels, setPermissionLabels] = useState<Record<string, string>>({});
  const [roleDefaults, setRoleDefaults] = useState<Record<string, Record<string, boolean>>>({});
  const [opsConfig, setOpsConfig] = useState({
    requireDeliveryPhotoProof: false,
    allowManagerRateChanges: false,
    allowManagerPriceEdit: false,
  });

  const [selectedEntity, setSelectedEntity] = useState<{
    type: 'STAFF' | 'RIDER';
    item: any;
    permissions: Record<string, boolean>;
    role: string;
    salaryModel: string;
    monthlySalary: string;
    incentive: string;
    assignedVehicleId: string;
    newPassword: string;
  } | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newEmp, setNewEmp] = useState({
    name: '',
    phone: '',
    role: 'COUNTER',
    password: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetch('/api/ops/permissions');
      if (res.ok) {
        const d = await res.json();
        setStaff(Array.isArray(d.staff) ? d.staff : []);
        setRiders(Array.isArray(d.riders) ? d.riders : []);
        setVehicles(Array.isArray(d.vehicles) ? d.vehicles : []);
        setPermissionKeys(Array.isArray(d.permissionKeys) ? d.permissionKeys : []);
        setPermissionLabels(d.permissionLabels || {});
        setRoleDefaults(d.roleDefaults || {});
        if (d.opsSettings) setOpsConfig((prev) => ({ ...prev, ...d.opsSettings }));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntity) return;
    const payload: any = {
      entityType: selectedEntity.type,
      id: selectedEntity.item.id,
      permissions: selectedEntity.permissions,
      salaryModel: selectedEntity.salaryModel,
      monthlySalary: Number(selectedEntity.monthlySalary) || 0,
      ...(selectedEntity.type === 'STAFF'
        ? {
            role: selectedEntity.role,
            perDeliveryIncentive: Number(selectedEntity.incentive) || 0,
          }
        : {
            commissionPerOrder: Number(selectedEntity.incentive) || 0,
            assignedVehicleId: selectedEntity.assignedVehicleId,
          }),
      ...(selectedEntity.newPassword.trim() ? { newPassword: selectedEntity.newPassword.trim() } : {}),
    };

    const res = await adminFetch('/api/ops/permissions', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast('Permissions saved.');
      setSelectedEntity(null);
      loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to save.');
    }
  };

  const handleToggleActive = async (type: 'STAFF' | 'RIDER', item: any) => {
    const res = await adminFetch('/api/ops/permissions', {
      method: 'PATCH',
      body: JSON.stringify({
        entityType: type,
        id: item.id,
        isBlocked: !item.isBlocked,
      }),
    });
    if (res.ok) {
      showToast(`${item.name} ${item.isBlocked ? 'activated' : 'deactivated'}.`);
      loadAll();
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify(newEmp),
    });
    if (res.ok) {
      setShowCreateForm(false);
      setNewEmp({ name: '', phone: '', role: 'COUNTER', password: '' });
      showToast('Employee account created.');
      loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to create employee.');
    }
  };

  const handleSaveOpsConfig = async () => {
    const res = await adminFetch('/api/ops/permissions', {
      method: 'PATCH',
      body: JSON.stringify({ opsSettings: opsConfig }),
    });
    if (res.ok) showToast('Settings saved.');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#2563EB]" />
          <h2 className="text-lg font-bold text-slate-900">Roles &amp; Permissions</h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(['employees', 'matrix', 'settings'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                subTab === t ? 'bg-[#EFF6FF] text-[#2563EB]' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {t === 'matrix' ? 'Role Matrix' : t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => loadAll()}
            className="h-8 px-2.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {subTab === 'employees' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="h-9 px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Employee</span>
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreateEmployee}
              className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newEmp.name}
                onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })}
                className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
              />
              <input
                type="text"
                required
                placeholder="Phone"
                value={newEmp.phone}
                onChange={(e) => setNewEmp({ ...newEmp, phone: e.target.value })}
                className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
              />
              <select
                value={newEmp.role}
                onChange={(e) => setNewEmp({ ...newEmp, role: e.target.value })}
                className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
              >
                <option value="MANAGER">Manager</option>
                <option value="COUNTER">Staff (Counter / Packing)</option>
                <option value="TECHNICIAN">Technician</option>
              </select>
              <input
                type="password"
                required
                placeholder="Initial Password"
                value={newEmp.password}
                onChange={(e) => setNewEmp({ ...newEmp, password: e.target.value })}
                className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
              >
                Create Account
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {staff.map((s) => (
              <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-slate-900">{s.name}</strong>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] font-semibold">
                      {s.role}
                    </span>
                    <span className="text-slate-400">{s.staffCode}</span>
                  </div>
                  <span className="text-slate-500">
                    {s.phone} • {s.salaryModel} • ₹{Number(s.monthlySalary || 0).toLocaleString('en-IN')}/mo
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedEntity({
                        type: 'STAFF',
                        item: s,
                        permissions: { ...(s.effectivePermissions || {}) },
                        role: s.role,
                        salaryModel: s.salaryModel || 'FIXED_MONTHLY',
                        monthlySalary: String(s.monthlySalary ?? 12000),
                        incentive: String(s.perDeliveryIncentive ?? 0),
                        assignedVehicleId: '',
                        newPassword: '',
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Permissions
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive('STAFF', s)}
                    className={`h-8 px-3 rounded-lg font-medium cursor-pointer ${
                      s.isBlocked ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {s.isBlocked ? 'Activate' : 'Deactivate'}
                  </button>
                </div>
              </div>
            ))}

            {riders.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-slate-900">{r.name}</strong>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      RIDER
                    </span>
                    <span className="text-slate-400">{r.riderCode || ''}</span>
                  </div>
                  <span className="text-slate-500">
                    {r.phone} • {r.vehicleType} • ₹{Number(r.commissionPerOrder || 0)}/order
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedEntity({
                        type: 'RIDER',
                        item: r,
                        permissions: { ...(r.effectivePermissions || {}) },
                        role: 'RIDER',
                        salaryModel: r.salaryModel || 'PER_DELIVERY',
                        monthlySalary: String(r.monthlySalary ?? 0),
                        incentive: String(r.commissionPerOrder ?? 25),
                        assignedVehicleId: r.assignedVehicleId || '',
                        newPassword: '',
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Configure
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive('RIDER', r)}
                    className={`h-8 px-3 rounded-lg font-medium cursor-pointer ${
                      r.isBlocked ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {r.isBlocked ? 'Activate' : 'Deactivate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'matrix' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left p-3 font-semibold">Permission</th>
                <th className="p-3 font-semibold">Admin</th>
                <th className="p-3 font-semibold">Manager</th>
                <th className="p-3 font-semibold">Staff</th>
                <th className="p-3 font-semibold">Rider</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {permissionKeys.map((key) => (
                <tr key={key}>
                  <td className="p-3 font-medium text-slate-800">{permissionLabels[key] || key}</td>
                  {(['ADMIN', 'MANAGER', 'STAFF', 'RIDER'] as const).map((r) => (
                    <td key={r} className="p-3 text-center">
                      {roleDefaults[r]?.[key] ? (
                        <Check className="w-4 h-4 text-emerald-600 inline" />
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'settings' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs max-w-lg">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-semibold text-slate-800">Enable delivery photo proof option</span>
            <input
              type="checkbox"
              checked={opsConfig.requireDeliveryPhotoProof}
              onChange={(e) => setOpsConfig({ ...opsConfig, requireDeliveryPhotoProof: e.target.checked })}
              className="w-4 h-4 accent-[#2563EB]"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveOpsConfig}
            className="h-9 px-4 rounded-xl bg-[#2563EB] text-white font-semibold cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      )}

      {selectedEntity && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployee}
            className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <strong className="text-sm text-slate-900">{selectedEntity.item.name}</strong>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="text-slate-500 font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {selectedEntity.type === 'STAFF' ? (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Role</label>
                  <select
                    value={selectedEntity.role}
                    onChange={(e) => setSelectedEntity({ ...selectedEntity, role: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <option value="MANAGER">Manager</option>
                    <option value="COUNTER">Staff</option>
                    <option value="TECHNICIAN">Technician</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Assigned Vehicle</label>
                  <select
                    value={selectedEntity.assignedVehicleId}
                    onChange={(e) =>
                      setSelectedEntity({ ...selectedEntity, assignedVehicleId: e.target.value })
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <option value="">Match Vehicle Type</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.maxPayloadWeightKg} kg)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Salary Model</label>
                <select
                  value={selectedEntity.salaryModel}
                  onChange={(e) => setSelectedEntity({ ...selectedEntity, salaryModel: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <option value="FIXED_MONTHLY">Fixed Monthly</option>
                  <option value="PER_DELIVERY">Per Delivery</option>
                  <option value="FIXED_PLUS_INCENTIVE">Fixed + Incentive</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Monthly Salary (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={selectedEntity.monthlySalary}
                  onChange={(e) => setSelectedEntity({ ...selectedEntity, monthlySalary: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Per Delivery (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={selectedEntity.incentive}
                  onChange={(e) => setSelectedEntity({ ...selectedEntity, incentive: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Reset Password (optional)</label>
                <input
                  type="password"
                  placeholder="Leave blank to keep unchanged"
                  value={selectedEntity.newPassword}
                  onChange={(e) => setSelectedEntity({ ...selectedEntity, newPassword: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              <strong className="text-slate-800 block">Custom Permissions</strong>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {permissionKeys
                  .filter((k) => !['payment_settings', 'role_permissions', 'system_settings'].includes(k))
                  .map((k) => (
                    <label key={k} className="flex items-center gap-2 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedEntity.permissions[k])}
                        onChange={(e) =>
                          setSelectedEntity({
                            ...selectedEntity,
                            permissions: { ...selectedEntity.permissions, [k]: e.target.checked },
                          })
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>{permissionLabels[k] || k}</span>
                    </label>
                  ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="h-9 px-4 rounded-xl bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-xl bg-[#2563EB] text-white font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const AdminFinanceConsole: React.FC = () => {
  const { showToast } = useStore();
  const [codData, setCodData] = useState<any>({ summary: {}, collections: [], settlements: [] });
  const [reports, setReports] = useState<any>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const loadAll = useCallback(async () => {
    const [codRes, repRes] = await Promise.all([
      adminFetch('/api/ops/cod'),
      adminFetch('/api/ops/reports?period=monthly'),
    ]);
    if (codRes.ok) setCodData(await codRes.json());
    if (repRes.ok) setReports(await repRes.json());
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const confirmSettlement = async (settlementId: string) => {
    const res = await adminFetch('/api/ops/cod', {
      method: 'PATCH',
      body: JSON.stringify({ settlementId }),
    });
    if (res.ok) {
      showToast('COD settlement confirmed.');
      loadAll();
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const res = await adminFetch(`/api/ops/expenses?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Expense deleted.');
      loadAll();
    }
  };

  const mergedLogs = React.useMemo(() => {
    const list: Array<{
      id: string;
      actorName: string;
      actorRole: string;
      action: string;
      detailText: string;
      createdAt: string;
    }> = [];
    for (const log of reports?.auditLogs || []) {
      const d = log.details || {};
      const detailText =
        d.summary ||
        (d.reason ? `Reason: ${d.reason}` : '') ||
        (d.orderStatus || d.paymentStatus
          ? `${log.entityType} #${log.entityId}: ${d.orderStatus || ''} ${d.paymentStatus || ''}`.trim()
          : `${log.entityType} ${log.entityId ? `#${log.entityId}` : ''}`);
      list.push({
        id: `aud-${log.id}`,
        actorName: log.actorName || 'System',
        actorRole: log.actorRole || '',
        action: log.action,
        detailText,
        createdAt: log.createdAt,
      });
    }
    for (const sl of reports?.shopManagerActivities || []) {
      list.push({
        id: `shop-${sl.id}`,
        actorName: sl.actorName || 'Manager',
        actorRole: sl.actorRole || 'MANAGER',
        action: `SHOP_${sl.action}`,
        detailText: `${sl.ticketCode ? `[${sl.ticketCode}] ` : ''}${sl.summary}`,
        createdAt: sl.createdAt,
      });
    }
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const q = auditSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.actorName.toLowerCase().includes(q) ||
        item.action.toLowerCase().includes(q) ||
        item.detailText.toLowerCase().includes(q)
    );
  }, [reports, auditSearch]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wallet className="w-5 h-5 text-[#2563EB]" />
          <h2 className="text-lg font-bold text-slate-900">Finance &amp; Cash Collections</h2>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="h-8 px-3 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
        >
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-slate-500 block">Monthly Sales</span>
          <strong className="text-lg font-bold text-slate-900">
            ₹{Number(reports?.summary?.grossSales || 0).toLocaleString('en-IN')}
          </strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-slate-500 block">COD Collected</span>
          <strong className="text-lg font-bold text-slate-900">
            ₹{Number(codData.summary?.totalCollected || 0).toLocaleString('en-IN')}
          </strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-slate-500 block">COD Reconciled</span>
          <strong className="text-lg font-bold text-emerald-700">
            ₹{Number(codData.summary?.reconciledTotal || 0).toLocaleString('en-IN')}
          </strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-slate-500 block">Monthly Expenses</span>
          <strong className="text-lg font-bold text-rose-700">
            ₹{Number(reports?.summary?.totalExpenses || 0).toLocaleString('en-IN')}
          </strong>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
        <strong className="text-sm text-slate-900 block">COD Settlements</strong>
        {(codData.settlements || []).length === 0 ? (
          <p className="text-slate-400 py-4 text-center">No settlements yet</p>
        ) : (
          codData.settlements.map((s: any) => (
            <div key={s.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between">
              <div>
                <strong className="text-slate-900 block">
                  {s.settlementNumber} • {s.riderName}
                </strong>
                <span className="text-slate-500">
                  Submitted ₹{Number(s.amountSubmitted || 0).toLocaleString('en-IN')} • {s.status}
                </span>
              </div>
              {s.status === 'SUBMITTED' && (
                <button
                  type="button"
                  onClick={() => confirmSettlement(s.id)}
                  className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Confirm
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Itemized Expenses with Reason & Recorder */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
        <strong className="text-sm text-slate-900 block">
          Recorded Expenses &amp; Reasons ({(reports?.expenses || []).length})
        </strong>
        {(reports?.expenses || []).length === 0 ? (
          <p className="text-slate-400 py-4 text-center">No expenses recorded yet</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {(reports?.expenses || []).map((ex: { id: string; title: string; notes?: string | null; category: string; paymentMode: string; expenseDate: string; recordedByName?: string | null; amount: number }) => (
              <div key={ex.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <strong className="text-slate-900 block">{ex.title}</strong>
                  <span className="text-slate-700 block">
                    Reason: <strong>{ex.notes || 'Not specified'}</strong>
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {ex.category} • {ex.paymentMode} • {ex.expenseDate} • By {ex.recordedByName || 'Manager'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <strong className="text-rose-700">₹{Number(ex.amount || 0).toLocaleString('en-IN')}</strong>
                  <button
                    type="button"
                    onClick={() => handleDeleteExpense(ex.id)}
                    className="px-2 py-1 rounded-md bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm text-slate-900 block">
            All Manager &amp; Ops Activity Log ({mergedLogs.length})
          </strong>
          <input
            type="text"
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
            placeholder="Filter manager, inquiry, service, expense..."
            className="h-8 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
          />
        </div>
        {mergedLogs.length === 0 ? (
          <p className="text-slate-400 py-4 text-center">No matching activity logged yet</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {mergedLogs.slice(0, 120).map((log) => (
              <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="block">
                    <strong className="text-slate-900">{log.actorName}</strong> ({log.actorRole}) —{' '}
                    <span className="font-semibold text-[#2563EB]">{log.action}</span>
                  </span>
                  {log.detailText ? <span className="text-slate-600 block">{log.detailText}</span> : null}
                </div>
                <span className="text-slate-400 shrink-0">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
