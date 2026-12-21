import Dexie, { Table } from 'dexie';
import { AuthUser, CatalogItem, LocalReport, SalesDraft } from '../types';

export interface CachedSessionRecord {
  id: string; // 'active_user'
  user: AuthUser;
  cachedAt: string;
}

export interface CachedCatalogRecord {
  key: string; // `${shopId}_${productId}`
  shopId: number;
  productId: number;
  item: CatalogItem;
  cachedAt: string;
}

class ShopTrackOfflineDB extends Dexie {
  cachedSessions!: Table<CachedSessionRecord, string>;
  cachedCatalog!: Table<CachedCatalogRecord, string>;
  salesDrafts!: Table<SalesDraft, string>;
  localReports!: Table<LocalReport, string>;

  constructor() {
    super('shoptrack_offline_v1');
    this.version(1).stores({
      cachedSessions: 'id',
      cachedCatalog: 'key, shopId, productId',
      salesDrafts: 'id, shopId, businessDate',
      localReports: 'id, shopId, businessDate, syncState, submittedAt',
    });
  }
}

export const offlineDb = new ShopTrackOfflineDB();

export async function saveCachedCatalog(shopId: number, items: CatalogItem[]): Promise<void> {
  const now = new Date().toISOString();
  await offlineDb.transaction('rw', offlineDb.cachedCatalog, async () => {
    await offlineDb.cachedCatalog.where('shopId').equals(shopId).delete();
    await offlineDb.cachedCatalog.bulkPut(
      items.map((item) => ({
        key: `${shopId}_${item.productId}`,
        shopId,
        productId: item.productId,
        item,
        cachedAt: now,
      }))
    );
  });
}

export async function getCachedCatalog(shopId: number): Promise<CatalogItem[]> {
  const rows = await offlineDb.cachedCatalog.where('shopId').equals(shopId).toArray();
  return rows.map((r) => r.item).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveDraft(draft: SalesDraft): Promise<void> {
  await offlineDb.salesDrafts.put(draft);
}

export async function getDraft(shopId: number, businessDate: string): Promise<SalesDraft | undefined> {
  return offlineDb.salesDrafts.get(`${shopId}_${businessDate}`);
}

export async function deleteDraft(shopId: number, businessDate: string): Promise<void> {
  await offlineDb.salesDrafts.delete(`${shopId}_${businessDate}`);
}

export async function saveLocalReport(report: LocalReport): Promise<void> {
  await offlineDb.localReports.put(report);
}

export async function getLocalReportsForShop(shopId: number): Promise<LocalReport[]> {
  const rows = await offlineDb.localReports.where('shopId').equals(shopId).toArray();
  return rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

export async function getPendingReports(): Promise<LocalReport[]> {
  const all = await offlineDb.localReports.toArray();
  return all.filter(
    (r) => r.syncState === 'submitted_local' || r.syncState === 'pending_sync' || r.syncState === 'sync_failed'
  );
}
