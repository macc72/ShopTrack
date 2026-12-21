import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').unique(),
  fullName: text('full_name').notNull(),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('seller'), // 'manager' | 'seller'
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shops = pgTable('shops', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userShops = pgTable(
  'user_shops',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('user_shops_user_shop_idx').on(table.userId, table.shopId)]
);

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  sku: text('sku').notNull().unique(),
  categoryId: integer('category_id').references(() => categories.id),
  unitOfMeasure: text('unit_of_measure').notNull().default('Piece'),
  description: text('description').notNull().default(''),
  defaultPurchaseCost: doublePrecision('default_purchase_cost').notNull().default(0),
  defaultSellingPrice: doublePrecision('default_selling_price').notNull().default(0),
  defaultLowStockThreshold: doublePrecision('default_low_stock_threshold').notNull().default(5),
  barcode: text('barcode').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shopProducts = pgTable(
  'shop_products',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    sellingPrice: doublePrecision('selling_price').notNull(),
    purchaseCost: doublePrecision('purchase_cost').notNull(),
    openingStock: doublePrecision('opening_stock').notNull().default(0),
    currentStock: doublePrecision('current_stock').notNull().default(0),
    lowStockThreshold: doublePrecision('low_stock_threshold').notNull().default(5),
    isAvailable: boolean('is_available').notNull().default(true),
  },
  (table) => [uniqueIndex('shop_products_shop_product_idx').on(table.shopId, table.productId)]
);

export const dailySalesReports = pgTable('daily_sales_reports', {
  id: text('id').primaryKey(), // Client-generated UUID for idempotent sync
  shopId: integer('shop_id')
    .references(() => shops.id)
    .notNull(),
  sellerId: integer('seller_id')
    .references(() => users.id)
    .notNull(),
  sellerNameSnapshot: text('seller_name_snapshot').notNull(),
  shopNameSnapshot: text('shop_name_snapshot').notNull(),
  businessDate: text('business_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('synced'), // 'synced' | 'corrected'
  totalQuantity: doublePrecision('total_quantity').notNull().default(0),
  totalRevenue: doublePrecision('total_revenue').notNull().default(0),
  totalCogs: doublePrecision('total_cogs').notNull().default(0),
  totalGrossProfit: doublePrecision('total_gross_profit').notNull().default(0),
  hasStockDiscrepancy: boolean('has_stock_discrepancy').notNull().default(false),
  notes: text('notes').notNull().default(''),
  correctionOfReportId: text('correction_of_report_id'),
  submittedAt: timestamp('submitted_at').notNull(),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesReportLines = pgTable('sales_report_lines', {
  id: serial('id').primaryKey(),
  reportId: text('report_id')
    .references(() => dailySalesReports.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productNameSnapshot: text('product_name_snapshot').notNull(),
  skuSnapshot: text('sku_snapshot').notNull(),
  unitSnapshot: text('unit_snapshot').notNull().default('Piece'),
  quantitySold: doublePrecision('quantity_sold').notNull(),
  sellingPriceSnapshot: doublePrecision('selling_price_snapshot').notNull(),
  costPriceSnapshot: doublePrecision('cost_price_snapshot').notNull(),
  lineRevenue: doublePrecision('line_revenue').notNull(),
  lineCogs: doublePrecision('line_cogs').notNull(),
  lineGrossProfit: doublePrecision('line_gross_profit').notNull(),
});

export const inventoryMovements = pgTable('inventory_movements', {
  id: serial('id').primaryKey(),
  shopId: integer('shop_id')
    .references(() => shops.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  movementType: text('movement_type').notNull(),
  quantityChange: doublePrecision('quantity_change').notNull(),
  previousStock: doublePrecision('previous_stock').notNull(),
  newStock: doublePrecision('new_stock').notNull(),
  reason: text('reason').notNull().default(''),
  referenceType: text('reference_type').notNull(),
  referenceId: text('reference_id').notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  userNameSnapshot: text('user_name_snapshot').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  shopId: integer('shop_id').references(() => shops.id),
  productId: integer('product_id').references(() => products.id),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  userNameSnapshot: text('user_name_snapshot').notNull(),
  shopId: integer('shop_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  previousValue: text('previous_value').notNull().default(''),
  newValue: text('new_value').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  userShops: many(userShops),
  reports: many(dailySalesReports),
}));

export const shopsRelations = relations(shops, ({ many }) => ({
  userShops: many(userShops),
  shopProducts: many(shopProducts),
  reports: many(dailySalesReports),
}));

export const userShopsRelations = relations(userShops, ({ one }) => ({
  user: one(users, { fields: [userShops.userId], references: [users.id] }),
  shop: one(shops, { fields: [userShops.shopId], references: [shops.id] }),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  shopProducts: many(shopProducts),
}));

export const shopProductsRelations = relations(shopProducts, ({ one }) => ({
  shop: one(shops, { fields: [shopProducts.shopId], references: [shops.id] }),
  product: one(products, { fields: [shopProducts.productId], references: [products.id] }),
}));

export const dailySalesReportsRelations = relations(dailySalesReports, ({ one, many }) => ({
  shop: one(shops, { fields: [dailySalesReports.shopId], references: [shops.id] }),
  seller: one(users, { fields: [dailySalesReports.sellerId], references: [users.id] }),
  lines: many(salesReportLines),
}));

export const salesReportLinesRelations = relations(salesReportLines, ({ one }) => ({
  report: one(dailySalesReports, { fields: [salesReportLines.reportId], references: [dailySalesReports.id] }),
  product: one(products, { fields: [salesReportLines.productId], references: [products.id] }),
}));
