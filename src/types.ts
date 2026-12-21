export interface AssignedShop {
  id: number;
  name: string;
  location: string;
  isActive: boolean;
}

export interface AuthUser {
  id: number;
  uid: string | null;
  email: string | null;
  fullName: string;
  username: string | null;
  role: 'manager' | 'seller';
  isActive: boolean;
  assignedShops: AssignedShop[];
}

export interface CatalogItem {
  shopProductId: number;
  shopId: number;
  productId: number;
  name: string;
  sku: string;
  categoryId: number | null;
  categoryName: string;
  unitOfMeasure: string;
  barcode: string;
  sellingPrice: number;
  purchaseCost?: number;
  currentStock: number;
  lowStockThreshold: number;
  isAvailable: boolean;
}

export interface SalesDraft {
  id: string; // `${shopId}_${businessDate}`
  shopId: number;
  businessDate: string;
  quantities: Record<number, string>;
  notes: string;
  updatedAt: string;
}

export type ReportSyncState =
  | 'draft'
  | 'submitted_local'
  | 'pending_sync'
  | 'synced'
  | 'sync_failed';

export interface LocalReportLine {
  productId: number;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitSnapshot: string;
  quantitySold: number;
  sellingPriceSnapshot: number;
  lineRevenue: number;
}

export interface LocalReport {
  id: string; // UUID
  shopId: number;
  shopNameSnapshot: string;
  sellerId: number;
  sellerNameSnapshot: string;
  businessDate: string;
  syncState: ReportSyncState;
  totalQuantity: number;
  totalRevenue: number;
  notes: string;
  lines: LocalReportLine[];
  submittedAt: string;
  syncedAt: string | null;
  lastError: string | null;
  retryCount: number;
}

export interface ServerReportLine {
  id: number;
  productId: number;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitSnapshot: string;
  quantitySold: number;
  sellingPriceSnapshot: number;
  costPriceSnapshot?: number;
  lineRevenue: number;
  lineCogs?: number;
  lineGrossProfit?: number;
}

export interface ServerReport {
  id: string;
  shopId: number;
  sellerId: number;
  sellerNameSnapshot: string;
  shopNameSnapshot: string;
  businessDate: string;
  status: string;
  totalQuantity: number;
  totalRevenue: number;
  totalCogs?: number;
  totalGrossProfit?: number;
  hasStockDiscrepancy?: boolean;
  notes: string;
  correctionOfReportId: string | null;
  submittedAt: string;
  syncedAt: string;
  lines: ServerReportLine[];
}

export interface CategoryItem {
  id: number;
  name: string;
  description: string;
}

export interface ShopProductConfig {
  id: number;
  shopId: number;
  productId: number;
  sellingPrice: number;
  purchaseCost: number;
  openingStock: number;
  currentStock: number;
  lowStockThreshold: number;
  isAvailable: boolean;
}

export interface ManagerProduct {
  id: number;
  name: string;
  sku: string;
  categoryId: number | null;
  categoryName: string;
  unitOfMeasure: string;
  description: string;
  defaultPurchaseCost: number;
  defaultSellingPrice: number;
  defaultLowStockThreshold: number;
  barcode: string;
  isActive: boolean;
  createdAt: string;
  shopConfigs: ShopProductConfig[];
}

export interface InventoryItem {
  shopProductId: number;
  shopId: number;
  shopName: string;
  productId: number;
  productName: string;
  sku: string;
  categoryName: string;
  unitOfMeasure: string;
  sellingPrice: number;
  purchaseCost: number;
  openingStock: number;
  currentStock: number;
  lowStockThreshold: number;
  isAvailable: boolean;
  productIsActive: boolean;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface InventoryMovementItem {
  id: number;
  shopId: number;
  shopName: string;
  productId: number;
  productName: string;
  sku: string;
  movementType: string;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceType: string;
  referenceId: string;
  userNameSnapshot: string;
  createdAt: string;
}

export interface EmployeeItem {
  id: number;
  fullName: string;
  username: string | null;
  email: string | null;
  role: 'manager' | 'seller';
  isActive: boolean;
  createdAt: string;
  shopIds: number[];
}

export interface NotificationItem {
  id: number;
  shopId: number | null;
  productId: number | null;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  userId: number;
  userNameSnapshot: string;
  shopId: number | null;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: string;
  newValue: string;
  createdAt: string;
}
