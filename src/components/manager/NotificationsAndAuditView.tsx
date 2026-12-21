import { AlertTriangle, Bell, CheckCheck, FileText, History, PackageX, ShieldCheck } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { AuditLogItem, NotificationItem } from '../../types';
import { PWAInstallButton } from '../common/PWAInstallButton';

export const NotificationsView: React.FC<{ onReadChange: () => void }> = ({ onReadChange }) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/manager/notifications');
      setItems(res.notifications);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: number) => {
    await apiRequest(`/api/manager/notifications/${id}/read`, { method: 'PATCH' });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    onReadChange();
  };

  const markAllRead = async () => {
    await apiRequest('/api/manager/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onReadChange();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-teal-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Notifications &amp; Stock Alerts</h2>
            <p className="text-xs text-slate-500">Low stock, out of stock, discrepancy warnings, and submitted daily reports</p>
          </div>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>Mark All Read</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-4 flex items-start justify-between gap-4 ${
                !n.isRead ? 'bg-teal-50/30' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  {n.type === 'out_of_stock' ? (
                    <PackageX className="w-4 h-4 text-red-600" />
                  ) : n.type === 'low_stock' || n.type === 'stock_discrepancy' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  ) : (
                    <FileText className="w-4 h-4 text-teal-700" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const AuditAndSettingsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ logs: AuditLogItem[] }>('/api/manager/audit-logs')
      .then((res) => setLogs(res.logs))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      {/* Settings / PWA Install Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-700 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Workspace &amp; Offline PWA Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Central PostgreSQL database connected · IndexedDB offline cache &amp; idempotent report sync active · Currency: KSh (KES)
            </p>
          </div>
        </div>
        <PWAInstallButton />
      </div>

      {/* Audit History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-600" />
          <h3 className="text-base font-bold text-slate-900">Immutable Audit Log</h3>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading audit logs...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-3">Manager / User</th>
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-3">Entity</th>
                  <th className="py-3 px-3">Previous Value</th>
                  <th className="py-3 px-4">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{log.userNameSnapshot}</td>
                    <td className="py-2.5 px-3 capitalize font-medium text-teal-800">
                      {log.action.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {log.entityType}:{log.entityId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 max-w-[200px] truncate">{log.previousValue || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-800 max-w-[260px] truncate">{log.newValue || '—'}</td>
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
