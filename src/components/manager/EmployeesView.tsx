import { KeyRound, Plus, Power, UserCheck, Users, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { AssignedShop, EmployeeItem } from '../../types';

export const EmployeesView: React.FC<{ shops: AssignedShop[] }> = ({ shops }) => {
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<EmployeeItem | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'seller' | 'manager'>('seller');
  const [selectedShopIds, setSelectedShopIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ employees: EmployeeItem[] }>('/api/manager/employees');
      setEmployees(res.employees);
    } catch (err: any) {
      setError(err?.message || 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setUsername('');
    setEmail('');
    setPassword('');
    setRole('seller');
    setSelectedShopIds(shops[0]?.id ? [shops[0].id] : []);
    setError(null);
    setShowModal(true);
  };

  const openEdit = (emp: EmployeeItem) => {
    setEditing(emp);
    setFullName(emp.fullName);
    setUsername(emp.username || '');
    setEmail(emp.email || '');
    setPassword('');
    setRole(emp.role);
    setSelectedShopIds(emp.shopIds);
    setError(null);
    setShowModal(true);
  };

  const toggleShop = (shopId: number) => {
    setSelectedShopIds((prev) =>
      prev.includes(shopId) ? prev.filter((id) => id !== shopId) : [...prev, shopId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiRequest(`/api/manager/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: fullName.trim(),
            role,
            shopIds: role === 'manager' ? [] : selectedShopIds,
            ...(password ? { password } : {}),
          }),
        });
      } else {
        await apiRequest('/api/manager/employees', {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName.trim(),
            username: username.trim() || null,
            email: email.trim() || null,
            password: password || undefined,
            role,
            shopIds: role === 'manager' ? [] : selectedShopIds,
          }),
        });
      }
      setShowModal(false);
      await loadEmployees();
    } catch (err: any) {
      setError(err?.message || 'Failed to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (emp: EmployeeItem) => {
    setError(null);
    try {
      await apiRequest(`/api/manager/employees/${emp.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !emp.isActive }),
      });
      await loadEmployees();
    } catch (err: any) {
      setError(err?.message || 'Failed to update employee status.');
    }
  };

  const shopNameMap = new Map(shops.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 text-teal-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Employees &amp; Shop Permissions</h2>
            <p className="text-xs text-slate-500">
              Create seller accounts with username/password or Google email and assign specific shops.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="h-10 px-4 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Seller / Staff</span>
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading employees...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-3">Login Credentials</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Assigned Shops</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.id} className={!emp.isActive ? 'opacity-55 bg-slate-50/50' : ''}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{emp.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {emp.isActive ? 'Active' : 'Deactivated'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono">
                      {emp.username && <div>@{emp.username}</div>}
                      {emp.email && <div>{emp.email}</div>}
                    </td>
                    <td className="py-3 px-3 text-xs font-semibold capitalize text-slate-800">
                      {emp.role}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {emp.role === 'manager'
                        ? 'All Shops (Admin)'
                        : emp.shopIds.map((id) => shopNameMap.get(id) || `Shop ${id}`).join(', ') || 'None'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Edit / Reset Password
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(emp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{emp.isActive ? 'Deactivate' : 'Activate'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? 'Update Employee' : 'Add Employee Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Grace Wanjiku"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {!editing && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Seller Username (for shop device login)
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. grace_kiosk"
                      className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Google Email (optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seller@example.com"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editing ? 'Reset Password (leave blank to keep current)' : 'Password (required for username login)'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editing ? 'New password (min 4 chars)' : 'Set seller password'}
                    className="w-full h-10 pl-9 pr-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'seller' | 'manager')}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="seller">Seller (Restricted to Assigned Shop)</option>
                  <option value="manager">Manager (Full Admin Access)</option>
                </select>
              </div>

              {role === 'seller' && (
                <div>
                  <div className="text-xs font-medium text-slate-700 mb-1.5">Assign Shops</div>
                  <div className="space-y-1.5">
                    {shops.map((s) => (
                      <label
                        key={s.id}
                        className="flex items-center gap-2.5 text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedShopIds.includes(s.id)}
                          onChange={() => toggleShop(s.id)}
                        />
                        <span>{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
