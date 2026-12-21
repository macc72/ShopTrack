import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  FileText,
  Lock,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Search,
  Store,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { apiRequest } from '../../lib/apiClient';
import { formatKSh } from '../../lib/exportUtils';
import {
  deleteDraft,
  getCachedCatalog,
  getDraft,
  getLocalReportsForShop,
  saveCachedCatalog,
  saveDraft,
  saveLocalReport,
} from '../../lib/offlineDb';
import { runPendingSync, syncSingleReport } from '../../lib/syncEngine';
import { CatalogItem, LocalReport, ServerReport } from '../../types';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface SellerWorkspaceProps {
  onBackToManager?: () => void;
}

export const SellerWorkspace: React.FC<SellerWorkspaceProps> = ({ onBackToManager }) => {
  const { user, signOut } = useAuth();
  const isOnline = useOnlineStatus();

  const assignedShops = user?.assignedShops ?? [];
  const [selectedShopId, setSelectedShopId] = useState<number>(() => assignedShops[0]?.id ?? 0);
  const [businessDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [activeTab, setActiveTab] = useState<'sheet' | 'history'>('sheet');

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogSource, setCatalogSource] = useState<'server' | 'cache'>('server');

  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const [localReports, setLocalReports] = useState<LocalReport[]>([]);
  const [serverReports, setServerReports] = useState<ServerReport[]>([]);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const draftTimerRef = useRef<number | null>(null);

  const currentShop = useMemo(
    () => assignedShops.find((s) => s.id === selectedShopId) ?? assignedShops[0] ?? null,
    [assignedShops, selectedShopId]
  );

  useEffect(() => {
    if (!selectedShopId && assignedShops.length > 0) {
      setSelectedShopId(assignedShops[0].id);
    }
  }, [assignedShops, selectedShopId]);

  const showToast = useCallback((type: 'success' | 'warning' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  }, []);

  const loadShopData = useCallback(async () => {
    if (!selectedShopId) {
      setLoadingCatalog(false);
      return;
    }
    setLoadingCatalog(true);

    // Load local draft and local reports immediately from IndexedDB
    const [existingDraft, locals] = await Promise.all([
      getDraft(selectedShopId, businessDate),
      getLocalReportsForShop(selectedShopId),
    ]);
    setLocalReports(locals);

    if (existingDraft) {
      setQuantities(existingDraft.quantities || {});
      setNotes(existingDraft.notes || '');
      setDraftSavedAt(existingDraft.updatedAt);
    } else {
      setQuantities({});
      setNotes('');
      setDraftSavedAt(null);
    }

    if (isOnline) {
      try {
        const [catRes, repRes] = await Promise.all([
          apiRequest<{ items: CatalogItem[] }>(`/api/shops/${selectedShopId}/catalog`),
          apiRequest<{ reports: ServerReport[] }>(`/api/shops/${selectedShopId}/reports`),
        ]);
        setCatalog(catRes.items);
        setCatalogSource('server');
        await saveCachedCatalog(selectedShopId, catRes.items);
        setServerReports(repRes.reports);
        setLoadingCatalog(false);
        return;
      } catch {
        // Fallback to cached catalog below
      }
    }

    const cached = await getCachedCatalog(selectedShopId);
    setCatalog(cached);
    setCatalogSource('cache');
    setLoadingCatalog(false);
  }, [selectedShopId, businessDate, isOnline]);

  useEffect(() => {
    loadShopData();
  }, [loadShopData]);

  // Automatic sync when online & periodic retry every 15s
  const triggerSync = useCallback(
    async (silent = false) => {
      if (!isOnline || syncingNow) return;
      setSyncingNow(true);
      try {
        const result = await runPendingSync();
        if (selectedShopId) {
          const locals = await getLocalReportsForShop(selectedShopId);
          setLocalReports(locals);
          try {
            const [catRes, repRes] = await Promise.all([
              apiRequest<{ items: CatalogItem[] }>(`/api/shops/${selectedShopId}/catalog`),
              apiRequest<{ reports: ServerReport[] }>(`/api/shops/${selectedShopId}/reports`),
            ]);
            setCatalog(catRes.items);
            setCatalogSource('server');
            await saveCachedCatalog(selectedShopId, catRes.items);
            setServerReports(repRes.reports);
          } catch {
            // ignore
          }
        }
        if (!silent && result.attempted > 0) {
          if (result.synced > 0) {
            showToast('success', `Synced ${result.synced} pending report(s) to central server.`);
          } else if (result.failed > 0) {
            showToast('warning', 'Some reports could not sync yet. Will retry automatically.');
          }
        }
      } finally {
        setSyncingNow(false);
      }
    },
    [isOnline, syncingNow, selectedShopId, showToast]
  );

  useEffect(() => {
    if (isOnline) {
      triggerSync(true);
    }
    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        triggerSync(true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isOnline, triggerSync]);

  // Check if today's day has already been closed & submitted (locally or on server)
  const closedTodayReport = useMemo(() => {
    const localMatch = localReports.find(
      (r) => r.shopId === selectedShopId && r.businessDate === businessDate
    );
    if (localMatch) return { source: 'local' as const, report: localMatch };

    const serverMatch = serverReports.find(
      (r) => r.shopId === selectedShopId && r.businessDate === businessDate && r.status === 'synced'
    );
    if (serverMatch) return { source: 'server' as const, report: serverMatch };

    return null;
  }, [localReports, serverReports, selectedShopId, businessDate]);

  // Persist draft automatically after short delay
  const persistDraftNow = useCallback(
    async (nextQuantities: Record<number, string>, nextNotes: string) => {
      if (!selectedShopId || closedTodayReport) return;
      const now = new Date().toISOString();
      await saveDraft({
        id: `${selectedShopId}_${businessDate}`,
        shopId: selectedShopId,
        businessDate,
        quantities: nextQuantities,
        notes: nextNotes,
        updatedAt: now,
      });
      setDraftSavedAt(now);
    },
    [selectedShopId, businessDate, closedTodayReport]
  );

  const scheduleDraftSave = useCallback(
    (nextQuantities: Record<number, string>, nextNotes: string) => {
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = window.setTimeout(() => {
        persistDraftNow(nextQuantities, nextNotes);
      }, 350);
    },
    [persistDraftNow]
  );

  const handleQuantityChange = (productId: number, raw: string) => {
    if (closedTodayReport) return;
    // Allow empty string or positive numeric/decimal values
    if (raw !== '' && !/^\d*\.?\d{0,3}$/.test(raw)) return;
    const next = { ...quantities, [productId]: raw };
    setQuantities(next);
    scheduleDraftSave(next, notes);
  };

  const stepQuantity = (productId: number, delta: number) => {
    if (closedTodayReport) return;
    const current = parseFloat(quantities[productId] || '0') || 0;
    const nextVal = Math.max(0, Number((current + delta).toFixed(3)));
    const next = { ...quantities, [productId]: nextVal === 0 ? '' : String(nextVal) };
    setQuantities(next);
    scheduleDraftSave(next, notes);
  };

  const categoriesList = useMemo(() => {
    const set = new Set<string>(['All']);
    catalog.forEach((item) => set.add(item.categoryName));
    return Array.from(set);
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (selectedCategory !== 'All' && item.categoryName !== selectedCategory) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
    });
  }, [catalog, selectedCategory, searchQuery]);

  // Automatic calculations
  const summary = useMemo(() => {
    let totalProductsSold = 0;
    let totalQuantitySold = 0;
    let totalRevenue = 0;
    const warnings: string[] = [];
    const preparedLines: LocalReport['lines'] = [];

    for (const item of catalog) {
      const qty = parseFloat(quantities[item.productId] || '0');
      if (!Number.isFinite(qty) || qty <= 0) continue;
      totalProductsSold++;
      totalQuantitySold = Number((totalQuantitySold + qty).toFixed(3));
      const lineRevenue = Number((qty * item.sellingPrice).toFixed(2));
      totalRevenue = Number((totalRevenue + lineRevenue).toFixed(2));

      if (qty > item.currentStock) {
        warnings.push(
          `${item.name}: entered ${qty} ${item.unitOfMeasure} exceeds recorded stock (${item.currentStock}).`
        );
      }

      preparedLines.push({
        productId: item.productId,
        productNameSnapshot: item.name,
        skuSnapshot: item.sku,
        unitSnapshot: item.unitOfMeasure,
        quantitySold: qty,
        sellingPriceSnapshot: item.sellingPrice,
        lineRevenue,
      });
    }

    return {
      totalProductsSold,
      totalQuantitySold,
      totalRevenue,
      warnings,
      preparedLines,
    };
  }, [catalog, quantities]);

  const pendingSyncCount = useMemo(
    () =>
      localReports.filter(
        (r) => r.syncState === 'pending_sync' || r.syncState === 'submitted_local' || r.syncState === 'sync_failed'
      ).length,
    [localReports]
  );

  const handleConfirmCloseDay = async () => {
    if (!currentShop || !user || summary.preparedLines.length === 0) return;
    setSubmitting(true);
    try {
      const reportId = uuidv4();
      const newReport: LocalReport = {
        id: reportId,
        shopId: currentShop.id,
        shopNameSnapshot: currentShop.name,
        sellerId: user.id,
        sellerNameSnapshot: user.fullName,
        businessDate,
        syncState: isOnline ? 'submitted_local' : 'pending_sync',
        totalQuantity: summary.totalQuantitySold,
        totalRevenue: summary.totalRevenue,
        notes: notes.trim(),
        lines: summary.preparedLines,
        submittedAt: new Date().toISOString(),
        syncedAt: null,
        lastError: null,
        retryCount: 0,
      };

      await saveLocalReport(newReport);
      await deleteDraft(currentShop.id, businessDate);
      setDraftSavedAt(null);

      let synced = false;
      if (isOnline) {
        synced = await syncSingleReport(newReport);
      }

      const updatedLocals = await getLocalReportsForShop(currentShop.id);
      setLocalReports(updatedLocals);

      if (synced) {
        try {
          const repRes = await apiRequest<{ reports: ServerReport[] }>(`/api/shops/${currentShop.id}/reports`);
          setServerReports(repRes.reports);
        } catch {
          // ignore
        }
        showToast('success', 'Day closed and synced with central database.');
      } else {
        showToast(
          'warning',
          'Day closed locally (Pending Sync). Report is locked and will sync automatically when online.'
        );
      }
      setShowConfirmModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to close day.');
    } finally {
      setSubmitting(false);
    }
  };

  // Merge local pending reports with server reports for read-only history
  const combinedHistory = useMemo(() => {
    const serverIds = new Set(serverReports.map((r) => r.id));
    const localOnly = localReports.filter((lr) => !serverIds.has(lr.id));
    return [
      ...localOnly.map((lr) => ({
        id: lr.id,
        businessDate: lr.businessDate,
        sellerNameSnapshot: lr.sellerNameSnapshot,
        totalQuantity: lr.totalQuantity,
        totalRevenue: lr.totalRevenue,
        notes: lr.notes,
        submittedAt: lr.submittedAt,
        syncState: lr.syncState,
        lastError: lr.lastError,
        lines: lr.lines,
      })),
      ...serverReports.map((sr) => ({
        id: sr.id,
        businessDate: sr.businessDate,
        sellerNameSnapshot: sr.sellerNameSnapshot,
        totalQuantity: sr.totalQuantity,
        totalRevenue: sr.totalRevenue,
        notes: sr.notes,
        submittedAt: sr.submittedAt,
        syncState: (sr.status === 'corrected' ? 'corrected' : 'synced') as string,
        lastError: null as string | null,
        lines: sr.lines,
      })),
    ].sort((a, b) => b.businessDate.localeCompare(a.businessDate) || b.submittedAt.localeCompare(a.submittedAt));
  }, [localReports, serverReports]);

  if (assignedShops.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <Store className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="mt-4 text-lg font-bold text-slate-900">No Shop Assigned</h2>
          <p className="mt-2 text-sm text-slate-600">
            Your seller account is active, but no shop has been assigned yet. Ask your ShopTrack manager to assign a shop in Employees.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="mt-6 w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
              ShopTrack
            </span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
            {assignedShops.length > 1 ? (
              <select
                aria-label="Select shop"
                value={selectedShopId}
                onChange={(e) => setSelectedShopId(Number(e.target.value))}
                className="text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-600/20 truncate max-w-[190px]"
              >
                {assignedShops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-sm font-semibold text-slate-800 truncate">{currentShop?.name}</span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Real connectivity & sync indicator */}
            {!isOnline ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs font-medium text-amber-800 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </span>
            ) : pendingSyncCount > 0 ? (
              <button
                type="button"
                onClick={() => triggerSync(false)}
                disabled={syncingNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                <span>{syncingNow ? 'Syncing...' : `${pendingSyncCount} Pending Sync`}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
                <Wifi className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Synced</span>
              </span>
            )}

            <PWAInstallButton compact />

            {onBackToManager && (
              <button
                type="button"
                onClick={onBackToManager}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                Manager View
              </button>
            )}

            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Seller Shift Metadata & Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {currentShop?.name} Daily Sales
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Seller: <strong className="text-slate-700 font-medium">{user?.fullName}</strong></span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Date: {businessDate}</span>
              <span aria-hidden="true">·</span>
              <span>{catalogSource === 'cache' ? 'Cached catalog' : 'Live catalog'}</span>
              {draftSavedAt && !closedTodayReport && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-700">
                    Draft saved {new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('sheet')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'sheet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Today&apos;s Sales Sheet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Submitted Reports ({combinedHistory.length})
            </button>
          </div>
        </div>

        {toast && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : toast.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="p-1 hover:opacity-70">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'sheet' ? (
          <>
            {closedTodayReport && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-slate-100 text-slate-700 shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Day Closed &amp; Read-Only ({businessDate})
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Report ID <span className="font-mono">{closedTodayReport.report.id.slice(0, 8)}</span> ·{' '}
                      {closedTodayReport.source === 'local' &&
                      (closedTodayReport.report as LocalReport).syncState !== 'synced'
                        ? 'Pending Sync (saved safely on this device)'
                        : 'Synced with central server'}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-xs text-slate-500">Closed Total Revenue</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-teal-800">
                    {formatKSh(closedTodayReport.report.totalRevenue)}
                  </div>
                </div>
              </div>
            )}

            {/* Search & Category Filter */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product name or SKU..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {categoriesList.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Spreadsheet-Style Sales Form */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {loadingCatalog ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading shop products...</div>
              ) : filteredCatalog.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No products match your filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Product</th>
                        <th className="py-3 px-3 text-right">Selling Price</th>
                        <th className="py-3 px-3 text-center w-48 sm:w-56">Quantity Sold</th>
                        <th className="py-3 px-4 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCatalog.map((item, idx) => {
                        const rawQty = closedTodayReport
                          ? String(
                              closedTodayReport.report.lines.find((l) => l.productId === item.productId)
                                ?.quantitySold ?? ''
                            )
                          : quantities[item.productId] ?? '';
                        const qtyNum = parseFloat(rawQty || '0') || 0;
                        const lineTotal = qtyNum * item.sellingPrice;
                        const lowStock = item.currentStock <= item.lowStockThreshold && item.currentStock > 0;
                        const outOfStock = item.currentStock <= 0;

                        return (
                          <tr
                            key={item.productId}
                            className={`transition-colors ${
                              qtyNum > 0 ? 'bg-teal-50/40' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-sm text-slate-900">{item.name}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                <span className="font-mono">{item.sku}</span>
                                <span aria-hidden="true">·</span>
                                <span>{item.unitOfMeasure}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    outOfStock
                                      ? 'text-red-600 font-medium'
                                      : lowStock
                                        ? 'text-amber-700 font-medium'
                                        : 'text-slate-500'
                                  }
                                >
                                  Stock: {item.currentStock}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right font-mono tabular-nums text-sm font-medium text-slate-800 whitespace-nowrap">
                              {formatKSh(item.sellingPrice)}
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!!closedTodayReport}
                                  onClick={() => stepQuantity(item.productId, -1)}
                                  className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                  aria-label={`Decrease ${item.name}`}
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                <input
                                  ref={(el) => {
                                    inputRefs.current[item.productId] = el;
                                  }}
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min="0"
                                  disabled={!!closedTodayReport}
                                  value={rawQty}
                                  placeholder="0"
                                  aria-label={`Quantity sold for ${item.name}`}
                                  onChange={(e) => handleQuantityChange(item.productId, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const nextItem = filteredCatalog[idx + 1];
                                      if (nextItem) inputRefs.current[nextItem.productId]?.focus();
                                    }
                                  }}
                                  className="w-20 min-h-[44px] text-center font-mono tabular-nums text-base font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-100 disabled:text-slate-600"
                                />
                                <button
                                  type="button"
                                  disabled={!!closedTodayReport}
                                  onClick={() => stepQuantity(item.productId, 1)}
                                  className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                  aria-label={`Increase ${item.name}`}
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-bold text-slate-900 whitespace-nowrap">
                              {lineTotal > 0 ? formatKSh(lineTotal) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {!closedTodayReport && (
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <label htmlFor="day-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Daily Shift Notes (optional)
                </label>
                <input
                  id="day-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    scheduleDraftSave(quantities, e.target.value);
                  }}
                  placeholder="Any notes for the manager (e.g. packaging issue, customer requests)..."
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}
          </>
        ) : (
          /* Submitted Reports Read-Only Tab */
          <div className="space-y-3">
            {combinedHistory.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No submitted daily sales reports yet for {currentShop?.name}.
              </div>
            ) : (
              combinedHistory.map((rep) => {
                const isExpanded = expandedReportId === rep.id;
                return (
                  <div key={rep.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedReportId(isExpanded ? null : rep.id)}
                      className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm text-slate-900">{rep.businessDate}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-xs text-slate-600">By {rep.sellerNameSnapshot}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-xs font-mono text-slate-500">ID {rep.id.slice(0, 8)}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs">
                          {rep.syncState === 'synced' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Synced
                            </span>
                          ) : rep.syncState === 'corrected' ? (
                            <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                              <FileText className="w-3.5 h-3.5" />
                              Corrected by Manager
                            </span>
                          ) : rep.syncState === 'sync_failed' ? (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Sync Failed {rep.lastError ? `(${rep.lastError})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <CloudOff className="w-3.5 h-3.5" />
                              Pending Sync
                            </span>
                          )}
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500">Read-only</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-6 sm:text-right">
                        <div>
                          <div className="text-xs text-slate-500">Qty Sold</div>
                          <div className="font-mono tabular-nums text-sm font-semibold text-slate-800">
                            {rep.totalQuantity}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Daily Revenue</div>
                          <div className="font-mono tabular-nums text-base font-bold text-teal-800">
                            {formatKSh(rep.totalRevenue)}
                          </div>
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-slate-500 border-b border-slate-200">
                              <th className="py-2">Product</th>
                              <th className="py-2 text-right">Price</th>
                              <th className="py-2 text-right">Qty</th>
                              <th className="py-2 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {rep.lines.map((line, i) => (
                              <tr key={`${rep.id}-${i}`}>
                                <td className="py-2 font-medium text-slate-800">
                                  {line.productNameSnapshot}{' '}
                                  <span className="text-slate-400 font-mono">({line.skuSnapshot})</span>
                                </td>
                                <td className="py-2 text-right font-mono tabular-nums text-slate-700">
                                  {formatKSh(line.sellingPriceSnapshot)}
                                </td>
                                <td className="py-2 text-right font-mono tabular-nums text-slate-700">
                                  {line.quantitySold} {line.unitSnapshot}
                                </td>
                                <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {formatKSh(line.lineRevenue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {rep.notes && (
                          <p className="mt-3 text-xs text-slate-600">
                            <strong>Notes:</strong> {rep.notes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </main>

      {/* Sticky Bottom Summary & Actions Bar (only on Today's Sheet when not closed) */}
      {activeTab === 'sheet' && !closedTodayReport && (
        <div className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-4 sm:px-6 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-slate-500 truncate">
                {summary.totalProductsSold} products · <span className="font-mono tabular-nums">{summary.totalQuantitySold}</span> units
              </div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatKSh(summary.totalRevenue)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await persistDraftNow(quantities, notes);
                  showToast('success', 'Draft saved locally on this device.');
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>Save Draft</span>
              </button>

              <button
                type="button"
                disabled={summary.preparedLines.length === 0}
                onClick={() => setShowConfirmModal(true)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-xl bg-teal-700 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                <span>Close &amp; Submit Day</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close & Submit Day Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Confirm End-of-Day Closing</h3>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Once submitted, today&apos;s report becomes read-only and cannot be edited by sellers.
            </p>

            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Shop</span>
                <span className="font-semibold text-slate-900">{currentShop?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Business Date</span>
                <span className="font-mono font-semibold text-slate-900">{businessDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Products Sold</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {summary.totalProductsSold}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total Quantities</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {summary.totalQuantitySold}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                <span className="font-semibold text-slate-900">Total Daily Revenue</span>
                <span className="text-lg font-bold font-mono tabular-nums text-teal-800">
                  {formatKSh(summary.totalRevenue)}
                </span>
              </div>
            </div>

            {summary.warnings.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Stock Warnings ({summary.warnings.length})</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5">
                  {summary.warnings.slice(0, 4).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {!isOnline && (
              <div className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                <span>You are offline. This report will save locally and auto-sync when connected.</span>
              </div>
            )}

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmCloseDay}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Confirm & Lock Day'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
