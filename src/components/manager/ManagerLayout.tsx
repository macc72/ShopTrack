import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  Store,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { apiRequest } from '../../lib/apiClient';
import { getPendingReports } from '../../lib/offlineDb';
import { AssignedShop, NotificationItem } from '../../types';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { SellerWorkspace } from '../seller/SellerWorkspace';
import { DashboardView } from './DashboardView';
import { EmployeesView } from './EmployeesView';
import { InventoryView } from './InventoryView';
import { AuditAndSettingsView, NotificationsView } from './NotificationsAndAuditView';
import { ProductsView } from './ProductsView';
import { ReportsView } from './ReportsView';
import { ShopsView } from './ShopsView';

type ManagerTab =
  | 'dashboard'
  | 'shops'
  | 'products'
  | 'inventory'
  | 'adjustments'
  | 'reports'
  | 'closings'
  | 'employees'
  | 'notifications'
  | 'settings';

const NAV_ITEMS: Array<{ id: ManagerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'shops', label: 'Shops', icon: Store },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'adjustments', label: 'Stock Adjustments', icon: ArrowLeftRight },
  { id: 'reports', label: 'Sales Reports', icon: BarChart3 },
  { id: 'closings', label: 'Daily Closings', icon: ClipboardCheck },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Audit & Settings', icon: Settings },
];

export const ManagerLayout: React.FC = () => {
  const { user, signOut } = useAuth();
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<ManagerTab>('dashboard');
  const [sellerPreviewMode, setSellerPreviewMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [shops, setShops] = useState<AssignedShop[]>(user?.assignedShops ?? []);
  const [selectedShopId, setSelectedShopId] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const refreshShellMeta = useCallback(async () => {
    try {
      const [shopsRes, notifRes, pending] = await Promise.all([
        apiRequest<{ shops: AssignedShop[] }>('/api/manager/shops'),
        apiRequest<{ notifications: NotificationItem[] }>('/api/manager/notifications'),
        getPendingReports(),
      ]);
      setShops(shopsRes.shops);
      setUnreadCount(notifRes.notifications.filter((n) => !n.isRead).length);
      setPendingSyncCount(pending.length);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    refreshShellMeta();
  }, [refreshShellMeta]);

  if (sellerPreviewMode) {
    return <SellerWorkspace onBackToManager={() => setSellerPreviewMode(false)} />;
  }

  const currentTabLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display">ShopTrack</span>
          <span className="text-xs font-medium text-teal-700">Manager</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="font-mono text-xs font-bold text-amber-700">{unreadCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={() => setSellerPreviewMode(true)}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Open Shop Sales Sheet
          </button>
          <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate max-w-[140px]">{user?.fullName}</span>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col z-10 border-r border-slate-200">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900 font-display">ShopTrack</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-teal-50 text-teal-800 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="font-mono text-xs font-bold text-amber-700">{unreadCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSellerPreviewMode(true);
                }}
                className="w-full py-2 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Open Shop Sales Sheet
              </button>
              <button
                type="button"
                onClick={signOut}
                className="w-full py-2 px-3 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline">Operations</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentTabLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </span>
            )}

            <select
              aria-label="Filter by shop"
              value={selectedShopId ?? ''}
              onChange={(e) => setSelectedShopId(e.target.value ? Number(e.target.value) : null)}
              className="h-9 px-3 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none max-w-[180px]"
            >
              <option value="">All Shops ({shops.length})</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-amber-600 text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              selectedShopId={selectedShopId}
              pendingLocalSyncCount={pendingSyncCount}
              onNavigate={(tab) => setActiveTab(tab as ManagerTab)}
            />
          )}
          {activeTab === 'shops' && <ShopsView onShopsUpdated={refreshShellMeta} />}
          {activeTab === 'products' && <ProductsView shops={shops} />}
          {activeTab === 'inventory' && (
            <InventoryView shops={shops} selectedShopId={selectedShopId} initialSubTab="stock" />
          )}
          {activeTab === 'adjustments' && (
            <InventoryView shops={shops} selectedShopId={selectedShopId} initialSubTab="adjust" />
          )}
          {activeTab === 'reports' && (
            <ReportsView selectedShopId={selectedShopId} initialMode="summary" />
          )}
          {activeTab === 'closings' && (
            <ReportsView selectedShopId={selectedShopId} initialMode="closings" />
          )}
          {activeTab === 'employees' && <EmployeesView shops={shops} />}
          {activeTab === 'notifications' && <NotificationsView onReadChange={refreshShellMeta} />}
          {activeTab === 'settings' && <AuditAndSettingsView />}
        </main>
      </div>
    </div>
  );
};
