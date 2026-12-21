import { CatalogItem, LocalReport } from '../types';
import { apiRequest } from './apiClient';
import { getPendingReports, offlineDb, saveCachedCatalog } from './offlineDb';

export interface SyncRunResult {
  attempted: number;
  synced: number;
  failed: number;
}

let isSyncRunning = false;

export async function syncSingleReport(report: LocalReport): Promise<boolean> {
  try {
    await offlineDb.localReports.update(report.id, {
      syncState: 'pending_sync',
    });

    const response = await apiRequest<{
      status: string;
      duplicate: boolean;
      reportId: string;
      syncedAt: string;
    }>('/api/reports/sync', {
      method: 'POST',
      body: JSON.stringify({
        id: report.id,
        shopId: report.shopId,
        businessDate: report.businessDate,
        notes: report.notes,
        submittedAt: report.submittedAt,
        lines: report.lines.map((l) => ({
          productId: l.productId,
          quantitySold: l.quantitySold,
          sellingPriceSnapshot: l.sellingPriceSnapshot,
        })),
      }),
    });

    await offlineDb.localReports.update(report.id, {
      syncState: 'synced',
      syncedAt: response.syncedAt || new Date().toISOString(),
      lastError: null,
    });

    // Refresh shop catalog after sync so updated prices/stock reflect immediately
    try {
      const cat = await apiRequest<{ items: CatalogItem[] }>(`/api/shops/${report.shopId}/catalog`);
      await saveCachedCatalog(report.shopId, cat.items);
    } catch {
      // Non-fatal if catalog refresh fails right after sync
    }

    return true;
  } catch (err: any) {
    const message = err?.message || 'Network unavailable';
    const isConflict = err?.status === 409;
    await offlineDb.localReports.update(report.id, {
      syncState: isConflict ? 'sync_failed' : 'pending_sync',
      lastError: message,
      retryCount: (report.retryCount ?? 0) + 1,
    });
    return false;
  }
}

export async function runPendingSync(): Promise<SyncRunResult> {
  if (isSyncRunning || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { attempted: 0, synced: 0, failed: 0 };
  }

  isSyncRunning = true;
  let synced = 0;
  let failed = 0;
  let attempted = 0;

  try {
    const pending = await getPendingReports();
    attempted = pending.length;
    for (const report of pending) {
      const ok = await syncSingleReport(report);
      if (ok) synced++;
      else failed++;
    }
  } finally {
    isSyncRunning = false;
  }

  return { attempted, synced, failed };
}
