import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.ts';
import {
  auditLogs,
  categories,
  dailySalesReports,
  inventoryMovements,
  notifications,
  products,
  salesReportLines,
  shopProducts,
  shops,
  userShops,
  users,
} from '../db/schema.ts';
import { hashPassword, signSellerToken, verifyPassword } from '../lib/password.ts';
import { AuthRequest, canAccessShop, requireAuth, requireManager } from '../middleware/auth.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'shoptrack' });
});

// Seller username + password login
apiRouter.post('/auth/seller-login', async (req, res) => {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const found = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${username}`)
      .limit(1);

    const userRow = found[0];
    if (!userRow || !userRow.passwordHash || !verifyPassword(password, userRow.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!userRow.isActive) {
      return res.status(403).json({ error: 'This account has been deactivated. Contact your manager.' });
    }

    const token = signSellerToken(userRow.id, userRow.role);

    let assignedShops: Array<{ id: number; name: string; location: string; isActive: boolean }> = [];
    if (userRow.role === 'manager') {
      assignedShops = await db.select().from(shops).orderBy(shops.id);
    } else {
      const rows = await db
        .select({
          id: shops.id,
          name: shops.name,
          location: shops.location,
          isActive: shops.isActive,
        })
        .from(userShops)
        .innerJoin(shops, eq(userShops.shopId, shops.id))
        .where(eq(userShops.userId, userRow.id))
        .orderBy(shops.id);
      assignedShops = rows.filter((s) => s.isActive);
    }

    return res.json({
      token,
      user: {
        id: userRow.id,
        fullName: userRow.fullName,
        username: userRow.username,
        email: userRow.email,
        role: userRow.role,
        isActive: userRow.isActive,
        assignedShops,
      },
    });
  } catch (error) {
    console.error('Seller login failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

// Authenticated session bootstrap (Firebase Google Sign-In or Seller Token)
apiRouter.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  return res.json({ user: req.authUser });
});

apiRouter.post('/auth/session', requireAuth, (req: AuthRequest, res: Response) => {
  return res.json({ user: req.authUser });
});

// Seller & Manager: Shop product catalog (strips purchase costs for sellers!)
apiRouter.get('/shops/:shopId/catalog', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const shopId = Number(req.params.shopId);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }
    const authUser = req.authUser!;
    if (!canAccessShop(authUser, shopId)) {
      return res.status(403).json({ error: 'You are not assigned to this shop.' });
    }

    const shopRows = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    if (!shopRows[0]) {
      return res.status(404).json({ error: 'Shop not found.' });
    }

    const rows = await db
      .select({
        shopProductId: shopProducts.id,
        shopId: shopProducts.shopId,
        productId: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unitOfMeasure: products.unitOfMeasure,
        barcode: products.barcode,
        sellingPrice: shopProducts.sellingPrice,
        purchaseCost: shopProducts.purchaseCost,
        currentStock: shopProducts.currentStock,
        lowStockThreshold: shopProducts.lowStockThreshold,
        isAvailable: shopProducts.isAvailable,
        productIsActive: products.isActive,
      })
      .from(shopProducts)
      .innerJoin(products, eq(shopProducts.productId, products.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(
        and(
          eq(shopProducts.shopId, shopId),
          eq(shopProducts.isAvailable, true),
          eq(products.isActive, true)
        )
      )
      .orderBy(products.name);

    const isManager = authUser.role === 'manager';
    const sanitized = rows.map((row) => ({
      shopProductId: row.shopProductId,
      shopId: row.shopId,
      productId: row.productId,
      name: row.name,
      sku: row.sku,
      categoryId: row.categoryId,
      categoryName: row.categoryName || 'Uncategorized',
      unitOfMeasure: row.unitOfMeasure,
      barcode: row.barcode,
      sellingPrice: row.sellingPrice,
      ...(isManager ? { purchaseCost: row.purchaseCost } : {}),
      currentStock: row.currentStock,
      lowStockThreshold: row.lowStockThreshold,
      isAvailable: row.isAvailable,
    }));

    return res.json({ shop: shopRows[0], items: sanitized });
  } catch (error) {
    console.error('Failed to fetch shop catalog:', error);
    return res.status(500).json({ error: 'Failed to load shop catalog.' });
  }
});

// Seller & Manager: Read-only submitted reports for a specific shop (strips COGS/profit for sellers!)
apiRouter.get('/shops/:shopId/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const shopId = Number(req.params.shopId);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }
    const authUser = req.authUser!;
    if (!canAccessShop(authUser, shopId)) {
      return res.status(403).json({ error: 'You are not assigned to this shop.' });
    }

    const reportRows = await db
      .select()
      .from(dailySalesReports)
      .where(eq(dailySalesReports.shopId, shopId))
      .orderBy(desc(dailySalesReports.businessDate), desc(dailySalesReports.submittedAt))
      .limit(60);

    const reportIds = reportRows.map((r) => r.id);
    const lines =
      reportIds.length > 0
        ? await db.select().from(salesReportLines).where(inArray(salesReportLines.reportId, reportIds))
        : [];

    const isManager = authUser.role === 'manager';
    const linesByReport = new Map<string, typeof lines>();
    for (const line of lines) {
      const arr = linesByReport.get(line.reportId) ?? [];
      arr.push(line);
      linesByReport.set(line.reportId, arr);
    }

    const formatted = reportRows.map((r) => {
      const reportLines = (linesByReport.get(r.id) ?? []).map((l) => ({
        id: l.id,
        productId: l.productId,
        productNameSnapshot: l.productNameSnapshot,
        skuSnapshot: l.skuSnapshot,
        unitSnapshot: l.unitSnapshot,
        quantitySold: l.quantitySold,
        sellingPriceSnapshot: l.sellingPriceSnapshot,
        lineRevenue: l.lineRevenue,
        ...(isManager
          ? {
              costPriceSnapshot: l.costPriceSnapshot,
              lineCogs: l.lineCogs,
              lineGrossProfit: l.lineGrossProfit,
            }
          : {}),
      }));

      return {
        id: r.id,
        shopId: r.shopId,
        sellerId: r.sellerId,
        sellerNameSnapshot: r.sellerNameSnapshot,
        shopNameSnapshot: r.shopNameSnapshot,
        businessDate: r.businessDate,
        status: r.status,
        totalQuantity: r.totalQuantity,
        totalRevenue: r.totalRevenue,
        ...(isManager
          ? {
              totalCogs: r.totalCogs,
              totalGrossProfit: r.totalGrossProfit,
              hasStockDiscrepancy: r.hasStockDiscrepancy,
            }
          : {}),
        notes: r.notes,
        correctionOfReportId: r.correctionOfReportId,
        submittedAt: r.submittedAt,
        syncedAt: r.syncedAt,
        lines: reportLines,
      };
    });

    return res.json({ reports: formatted });
  } catch (error) {
    console.error('Failed to load shop reports:', error);
    return res.status(500).json({ error: 'Failed to load submitted reports.' });
  }
});

// Idempotent Daily Sales Report Sync (Seller & Manager)
apiRouter.post('/reports/sync', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    const { id, shopId, businessDate, notes, submittedAt, lines } = req.body ?? {};

    if (typeof id !== 'string' || id.trim().length < 8) {
      return res.status(400).json({ error: 'Valid report UUID is required.' });
    }
    const parsedShopId = Number(shopId);
    if (!Number.isInteger(parsedShopId) || parsedShopId <= 0) {
      return res.status(400).json({ error: 'Valid shop ID is required.' });
    }
    if (!canAccessShop(authUser, parsedShopId)) {
      return res.status(403).json({ error: 'You do not have permission to submit reports for this shop.' });
    }
    if (typeof businessDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
      return res.status(400).json({ error: 'Valid businessDate (YYYY-MM-DD) is required.' });
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'At least one sold product line is required.' });
    }

    // 1. Idempotency check: if UUID already exists, return immediately without duplicating inventory movements
    const existingById = await db
      .select()
      .from(dailySalesReports)
      .where(eq(dailySalesReports.id, id))
      .limit(1);

    if (existingById[0]) {
      return res.status(200).json({
        status: 'synced',
        duplicate: true,
        reportId: existingById[0].id,
        syncedAt: existingById[0].syncedAt,
      });
    }

    // Enforce single active daily report per shop per date (if another UUID was already submitted for same shop+date)
    const existingForDate = await db
      .select()
      .from(dailySalesReports)
      .where(
        and(
          eq(dailySalesReports.shopId, parsedShopId),
          eq(dailySalesReports.businessDate, businessDate),
          eq(dailySalesReports.status, 'synced')
        )
      )
      .limit(1);

    if (existingForDate[0]) {
      return res.status(409).json({
        error: `A daily report for ${businessDate} has already been submitted for this shop (ID ${existingForDate[0].id.slice(0, 8)}).`,
      });
    }

    const result = await db.transaction(async (tx) => {
      const shopRows = await tx.select().from(shops).where(eq(shops.id, parsedShopId)).limit(1);
      const shop = shopRows[0];
      if (!shop) {
        throw new Error('SHOP_NOT_FOUND');
      }

      const catalogRows = await tx
        .select({
          shopProductId: shopProducts.id,
          productId: products.id,
          name: products.name,
          sku: products.sku,
          unitOfMeasure: products.unitOfMeasure,
          sellingPrice: shopProducts.sellingPrice,
          purchaseCost: shopProducts.purchaseCost,
          currentStock: shopProducts.currentStock,
          lowStockThreshold: shopProducts.lowStockThreshold,
        })
        .from(shopProducts)
        .innerJoin(products, eq(shopProducts.productId, products.id))
        .where(eq(shopProducts.shopId, parsedShopId));

      const catalogMap = new Map(catalogRows.map((c) => [c.productId, c]));

      let totalQuantity = 0;
      let totalRevenue = 0;
      let totalCogs = 0;
      let hasStockDiscrepancy = false;

      const preparedLines: Array<{
        productId: number;
        productNameSnapshot: string;
        skuSnapshot: string;
        unitSnapshot: string;
        quantitySold: number;
        sellingPriceSnapshot: number;
        costPriceSnapshot: number;
        lineRevenue: number;
        lineCogs: number;
        lineGrossProfit: number;
        catalogItem: (typeof catalogRows)[number];
      }> = [];

      for (const rawLine of lines) {
        const productId = Number(rawLine?.productId);
        const qty = Number(rawLine?.quantitySold);
        if (!Number.isInteger(productId) || !Number.isFinite(qty) || qty <= 0) {
          continue;
        }
        const catalogItem = catalogMap.get(productId);
        if (!catalogItem) {
          throw new Error(`PRODUCT_NOT_IN_SHOP:${productId}`);
        }

        // Preserve offline selling price snapshot only if seller supplied a positive finite number
        // matching a valid sale snapshot; sellers cannot arbitrarily discount below 0 or set cost.
        // For security, if seller is online or didn't supply valid snapshot, use authoritative sellingPrice.
        const requestedPrice = Number(rawLine?.sellingPriceSnapshot);
        const sellingPriceSnapshot =
          Number.isFinite(requestedPrice) && requestedPrice > 0 ? requestedPrice : catalogItem.sellingPrice;
        const costPriceSnapshot = catalogItem.purchaseCost;

        const lineRevenue = Number((qty * sellingPriceSnapshot).toFixed(2));
        const lineCogs = Number((qty * costPriceSnapshot).toFixed(2));
        const lineGrossProfit = Number((lineRevenue - lineCogs).toFixed(2));

        totalQuantity = Number((totalQuantity + qty).toFixed(3));
        totalRevenue = Number((totalRevenue + lineRevenue).toFixed(2));
        totalCogs = Number((totalCogs + lineCogs).toFixed(2));

        if (catalogItem.currentStock - qty < 0) {
          hasStockDiscrepancy = true;
        }

        preparedLines.push({
          productId,
          productNameSnapshot: catalogItem.name,
          skuSnapshot: catalogItem.sku,
          unitSnapshot: catalogItem.unitOfMeasure,
          quantitySold: qty,
          sellingPriceSnapshot,
          costPriceSnapshot,
          lineRevenue,
          lineCogs,
          lineGrossProfit,
          catalogItem,
        });
      }

      if (preparedLines.length === 0) {
        throw new Error('NO_VALID_LINES');
      }

      const totalGrossProfit = Number((totalRevenue - totalCogs).toFixed(2));
      const parsedSubmittedAt = submittedAt ? new Date(submittedAt) : new Date();
      const validSubmittedAt = Number.isNaN(parsedSubmittedAt.getTime()) ? new Date() : parsedSubmittedAt;
      const syncedAt = new Date();

      const [insertedReport] = await tx
        .insert(dailySalesReports)
        .values({
          id,
          shopId: parsedShopId,
          sellerId: authUser.id,
          sellerNameSnapshot: authUser.fullName,
          shopNameSnapshot: shop.name,
          businessDate,
          status: 'synced',
          totalQuantity,
          totalRevenue,
          totalCogs,
          totalGrossProfit,
          hasStockDiscrepancy,
          notes: typeof notes === 'string' ? notes.slice(0, 500) : '',
          submittedAt: validSubmittedAt,
          syncedAt,
        })
        .returning();

      for (const line of preparedLines) {
        await tx.insert(salesReportLines).values({
          reportId: insertedReport.id,
          productId: line.productId,
          productNameSnapshot: line.productNameSnapshot,
          skuSnapshot: line.skuSnapshot,
          unitSnapshot: line.unitSnapshot,
          quantitySold: line.quantitySold,
          sellingPriceSnapshot: line.sellingPriceSnapshot,
          costPriceSnapshot: line.costPriceSnapshot,
          lineRevenue: line.lineRevenue,
          lineCogs: line.lineCogs,
          lineGrossProfit: line.lineGrossProfit,
        });

        const prevStock = line.catalogItem.currentStock;
        const newStock = Number((prevStock - line.quantitySold).toFixed(3));

        await tx
          .update(shopProducts)
          .set({ currentStock: newStock })
          .where(eq(shopProducts.id, line.catalogItem.shopProductId));

        await tx.insert(inventoryMovements).values({
          shopId: parsedShopId,
          productId: line.productId,
          movementType: 'sale',
          quantityChange: -line.quantitySold,
          previousStock: prevStock,
          newStock,
          reason: `Daily sales closing (${businessDate})`,
          referenceType: 'daily_report',
          referenceId: insertedReport.id,
          userId: authUser.id,
          userNameSnapshot: authUser.fullName,
        });

        if (newStock < 0) {
          await tx.insert(notifications).values({
            shopId: parsedShopId,
            productId: line.productId,
            type: 'stock_discrepancy',
            title: `Stock Discrepancy: ${line.productNameSnapshot}`,
            message: `${shop.name} sold ${line.quantitySold} ${line.unitSnapshot}(s) on ${businessDate}, leaving recorded stock at ${newStock}. Review stock balance.`,
            isRead: false,
          });
        } else if (newStock === 0) {
          await tx.insert(notifications).values({
            shopId: parsedShopId,
            productId: line.productId,
            type: 'out_of_stock',
            title: `Out of Stock: ${line.productNameSnapshot}`,
            message: `${line.productNameSnapshot} at ${shop.name} reached 0 stock after ${businessDate} sales.`,
            isRead: false,
          });
        } else if (newStock <= line.catalogItem.lowStockThreshold) {
          await tx.insert(notifications).values({
            shopId: parsedShopId,
            productId: line.productId,
            type: 'low_stock',
            title: `Low Stock: ${line.productNameSnapshot}`,
            message: `${line.productNameSnapshot} at ${shop.name} is down to ${newStock} ${line.unitSnapshot}(s).`,
            isRead: false,
          });
        }
      }

      await tx.insert(notifications).values({
        shopId: parsedShopId,
        productId: null,
        type: 'report_submitted',
        title: `Day Closed: ${shop.name}`,
        message: `${authUser.fullName} submitted ${businessDate} sales report totaling KSh ${totalRevenue.toLocaleString()}.`,
        isRead: false,
      });

      return insertedReport;
    });

    return res.status(201).json({
      status: 'synced',
      duplicate: false,
      reportId: result.id,
      syncedAt: result.syncedAt,
    });
  } catch (error: any) {
    if (error?.message === 'SHOP_NOT_FOUND') {
      return res.status(404).json({ error: 'Shop not found.' });
    }
    if (error?.message === 'NO_VALID_LINES') {
      return res.status(400).json({ error: 'Report must include at least one product with quantity > 0.' });
    }
    if (typeof error?.message === 'string' && error.message.startsWith('PRODUCT_NOT_IN_SHOP:')) {
      return res.status(400).json({ error: 'One or more products are not assigned to this shop.' });
    }
    console.error('Report sync error:', error);
    return res.status(500).json({ error: 'Failed to sync daily sales report.' });
  }
});

// ============================================================================
// MANAGER-ONLY ENDPOINTS
// ============================================================================

apiRouter.use('/manager', requireAuth, requireManager);

// Dashboard Analytics & Filters
apiRouter.get('/manager/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const shopIdParam = req.query.shopId ? Number(req.query.shopId) : null;
    const categoryIdParam = req.query.categoryId ? Number(req.query.categoryId) : null;
    const productIdParam = req.query.productId ? Number(req.query.productId) : null;
    const sellerIdParam = req.query.sellerId ? Number(req.query.sellerId) : null;
    const todayStr = new Date().toISOString().slice(0, 10);
    const weekAgoDate = new Date();
    weekAgoDate.setDate(weekAgoDate.getDate() - 6);
    const defaultStart = weekAgoDate.toISOString().slice(0, 10);
    const startDate =
      typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
        ? req.query.startDate
        : defaultStart;
    const endDate =
      typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
        ? req.query.endDate
        : todayStr;

    const allShops = await db.select().from(shops).orderBy(shops.id);
    const allCategories = await db.select().from(categories).orderBy(categories.name);
    const allProducts = await db.select().from(products).orderBy(products.name);
    const allSellers = await db
      .select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users)
      .orderBy(users.fullName);

    // Inventory snapshot
    const invRows = await db
      .select({
        shopId: shopProducts.shopId,
        productId: shopProducts.productId,
        categoryId: products.categoryId,
        sellingPrice: shopProducts.sellingPrice,
        purchaseCost: shopProducts.purchaseCost,
        currentStock: shopProducts.currentStock,
        lowStockThreshold: shopProducts.lowStockThreshold,
        isAvailable: shopProducts.isAvailable,
        productIsActive: products.isActive,
        productName: products.name,
        sku: products.sku,
        unitOfMeasure: products.unitOfMeasure,
      })
      .from(shopProducts)
      .innerJoin(products, eq(shopProducts.productId, products.id));

    const filteredInv = invRows.filter((item) => {
      if (!item.productIsActive || !item.isAvailable) return false;
      if (shopIdParam && item.shopId !== shopIdParam) return false;
      if (categoryIdParam && item.categoryId !== categoryIdParam) return false;
      if (productIdParam && item.productId !== productIdParam) return false;
      return true;
    });

    let totalInventoryValue = 0;
    let totalInventoryRetailValue = 0;
    let inStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const lowStockItems: Array<{
      shopId: number;
      shopName: string;
      productId: number;
      productName: string;
      sku: string;
      currentStock: number;
      lowStockThreshold: number;
      unitOfMeasure: string;
      status: 'out_of_stock' | 'low_stock';
    }> = [];

    const shopNameMap = new Map(allShops.map((s) => [s.id, s.name]));
    const lowStockByShop = new Map<number, number>();

    for (const item of filteredInv) {
      const safeStock = Math.max(0, item.currentStock);
      totalInventoryValue += safeStock * item.purchaseCost;
      totalInventoryRetailValue += safeStock * item.sellingPrice;

      if (item.currentStock <= 0) {
        outOfStockCount++;
        lowStockByShop.set(item.shopId, (lowStockByShop.get(item.shopId) ?? 0) + 1);
        lowStockItems.push({
          shopId: item.shopId,
          shopName: shopNameMap.get(item.shopId) || 'Shop',
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          currentStock: item.currentStock,
          lowStockThreshold: item.lowStockThreshold,
          unitOfMeasure: item.unitOfMeasure,
          status: 'out_of_stock',
        });
      } else if (item.currentStock <= item.lowStockThreshold) {
        lowStockCount++;
        lowStockByShop.set(item.shopId, (lowStockByShop.get(item.shopId) ?? 0) + 1);
        lowStockItems.push({
          shopId: item.shopId,
          shopName: shopNameMap.get(item.shopId) || 'Shop',
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          currentStock: item.currentStock,
          lowStockThreshold: item.lowStockThreshold,
          unitOfMeasure: item.unitOfMeasure,
          status: 'low_stock',
        });
      } else {
        inStockCount++;
      }
    }

    // Active reports (exclude superseded 'corrected' originals so revenue isn't double counted)
    const reportConditions = [
      eq(dailySalesReports.status, 'synced'),
      gte(dailySalesReports.businessDate, startDate),
      lte(dailySalesReports.businessDate, endDate),
    ];
    if (shopIdParam) reportConditions.push(eq(dailySalesReports.shopId, shopIdParam));
    if (sellerIdParam) reportConditions.push(eq(dailySalesReports.sellerId, sellerIdParam));

    const rangeReports = await db
      .select()
      .from(dailySalesReports)
      .where(and(...reportConditions))
      .orderBy(dailySalesReports.businessDate);

    const rangeReportIds = rangeReports.map((r) => r.id);
    const rangeLines =
      rangeReportIds.length > 0
        ? await db.select().from(salesReportLines).where(inArray(salesReportLines.reportId, rangeReportIds))
        : [];

    const prodCatMap = new Map(allProducts.map((p) => [p.id, p.categoryId]));
    const filteredLines = rangeLines.filter((l) => {
      if (categoryIdParam && prodCatMap.get(l.productId) !== categoryIdParam) return false;
      if (productIdParam && l.productId !== productIdParam) return false;
      return true;
    });

    const reportById = new Map(rangeReports.map((r) => [r.id, r]));

    let revenueToday = 0;
    let grossProfitToday = 0;
    let revenuePeriod = 0;
    let grossProfitPeriod = 0;
    let cogsPeriod = 0;

    const shopTotals = new Map<
      number,
      { revenueToday: number; profitToday: number; revenuePeriod: number; profitPeriod: number; reportsCount: number }
    >();
    for (const s of allShops) {
      shopTotals.set(s.id, {
        revenueToday: 0,
        profitToday: 0,
        revenuePeriod: 0,
        profitPeriod: 0,
        reportsCount: 0,
      });
    }

    const dailySeriesMap = new Map<string, { date: string; revenue: number; grossProfit: number }>();
    const bestProductsMap = new Map<
      number,
      { productId: number; name: string; sku: string; quantity: number; revenue: number; grossProfit: number }
    >();

    for (const line of filteredLines) {
      const rep = reportById.get(line.reportId);
      if (!rep) continue;

      revenuePeriod += line.lineRevenue;
      cogsPeriod += line.lineCogs;
      grossProfitPeriod += line.lineGrossProfit;

      if (rep.businessDate === todayStr) {
        revenueToday += line.lineRevenue;
        grossProfitToday += line.lineGrossProfit;
      }

      const st = shopTotals.get(rep.shopId);
      if (st) {
        st.revenuePeriod += line.lineRevenue;
        st.profitPeriod += line.lineGrossProfit;
        if (rep.businessDate === todayStr) {
          st.revenueToday += line.lineRevenue;
          st.profitToday += line.lineGrossProfit;
        }
      }

      const dayEntry = dailySeriesMap.get(rep.businessDate) ?? {
        date: rep.businessDate,
        revenue: 0,
        grossProfit: 0,
      };
      dayEntry.revenue += line.lineRevenue;
      dayEntry.grossProfit += line.lineGrossProfit;
      dailySeriesMap.set(rep.businessDate, dayEntry);

      const bp = bestProductsMap.get(line.productId) ?? {
        productId: line.productId,
        name: line.productNameSnapshot,
        sku: line.skuSnapshot,
        quantity: 0,
        revenue: 0,
        grossProfit: 0,
      };
      bp.quantity += line.quantitySold;
      bp.revenue += line.lineRevenue;
      bp.grossProfit += line.lineGrossProfit;
      bestProductsMap.set(line.productId, bp);
    }

    for (const rep of rangeReports) {
      const st = shopTotals.get(rep.shopId);
      if (st) st.reportsCount++;
    }

    const shopComparison = allShops.map((s) => {
      const st = shopTotals.get(s.id)!;
      return {
        shopId: s.id,
        shopName: s.name,
        location: s.location,
        isActive: s.isActive,
        revenueToday: Number(st.revenueToday.toFixed(2)),
        grossProfitToday: Number(st.profitToday.toFixed(2)),
        revenuePeriod: Number(st.revenuePeriod.toFixed(2)),
        grossProfitPeriod: Number(st.profitPeriod.toFixed(2)),
        lowStockItems: lowStockByShop.get(s.id) ?? 0,
        reportsCount: st.reportsCount,
      };
    });

    const unreadNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.isRead, false))
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    return res.json({
      kpis: {
        revenueToday: Number(revenueToday.toFixed(2)),
        revenuePeriod: Number(revenuePeriod.toFixed(2)),
        cogsPeriod: Number(cogsPeriod.toFixed(2)),
        grossProfitToday: Number(grossProfitToday.toFixed(2)),
        grossProfitPeriod: Number(grossProfitPeriod.toFixed(2)),
        totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
        totalInventoryRetailValue: Number(totalInventoryRetailValue.toFixed(2)),
        inStockCount,
        lowStockCount,
        outOfStockCount,
        unreadAlertsCount: unreadNotifications.length,
      },
      shopComparison,
      dailySeries: Array.from(dailySeriesMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      bestSellingProducts: Array.from(bestProductsMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
      lowStockWatchlist: lowStockItems.slice(0, 12),
      recentReports: rangeReports.slice(-8).reverse(),
      filters: {
        shops: allShops,
        categories: allCategories,
        products: allProducts,
        sellers: allSellers,
      },
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    return res.status(500).json({ error: 'Failed to load manager dashboard.' });
  }
});

// Shops CRUD
apiRouter.get('/manager/shops', async (_req, res) => {
  try {
    const rows = await db.select().from(shops).orderBy(shops.id);
    return res.json({ shops: rows });
  } catch (error) {
    console.error('Get shops failed:', error);
    return res.status(500).json({ error: 'Failed to load shops.' });
  }
});

apiRouter.post('/manager/shops', async (req: AuthRequest, res: Response) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
    if (!name) return res.status(400).json({ error: 'Shop name is required.' });

    const [created] = await db.insert(shops).values({ name, location, isActive: true }).returning();
    await db.insert(auditLogs).values({
      userId: req.authUser!.id,
      userNameSnapshot: req.authUser!.fullName,
      shopId: created.id,
      action: 'shop_created',
      entityType: 'shop',
      entityId: String(created.id),
      previousValue: '',
      newValue: `${created.name} (${created.location})`,
    });

    return res.status(201).json({ shop: created });
  } catch (error) {
    console.error('Create shop failed:', error);
    return res.status(500).json({ error: 'Failed to create shop.' });
  }
});

apiRouter.patch('/manager/shops/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid shop ID.' });

    const existing = await db.select().from(shops).where(eq(shops.id, id)).limit(1);
    if (!existing[0]) return res.status(404).json({ error: 'Shop not found.' });

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : existing[0].name;
    const location = typeof req.body?.location === 'string' ? req.body.location.trim() : existing[0].location;
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing[0].isActive;

    const [updated] = await db
      .update(shops)
      .set({ name, location, isActive })
      .where(eq(shops.id, id))
      .returning();

    await db.insert(auditLogs).values({
      userId: req.authUser!.id,
      userNameSnapshot: req.authUser!.fullName,
      shopId: id,
      action: 'shop_updated',
      entityType: 'shop',
      entityId: String(id),
      previousValue: JSON.stringify({ name: existing[0].name, location: existing[0].location, isActive: existing[0].isActive }),
      newValue: JSON.stringify({ name, location, isActive }),
    });

    return res.json({ shop: updated });
  } catch (error) {
    console.error('Update shop failed:', error);
    return res.status(500).json({ error: 'Failed to update shop.' });
  }
});

// Categories CRUD
apiRouter.get('/manager/categories', async (_req, res) => {
  try {
    const rows = await db.select().from(categories).orderBy(categories.name);
    return res.json({ categories: rows });
  } catch (error) {
    console.error('Get categories failed:', error);
    return res.status(500).json({ error: 'Failed to load categories.' });
  }
});

apiRouter.post('/manager/categories', async (req: AuthRequest, res: Response) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (!name) return res.status(400).json({ error: 'Category name is required.' });

    const [created] = await db.insert(categories).values({ name, description }).returning();
    return res.status(201).json({ category: created });
  } catch (error) {
    console.error('Create category failed:', error);
    return res.status(500).json({ error: 'Category already exists or failed to create.' });
  }
});

// Products & Shop-Specific Config
apiRouter.get('/manager/products', async (_req, res) => {
  try {
    const prodRows = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unitOfMeasure: products.unitOfMeasure,
        description: products.description,
        defaultPurchaseCost: products.defaultPurchaseCost,
        defaultSellingPrice: products.defaultSellingPrice,
        defaultLowStockThreshold: products.defaultLowStockThreshold,
        barcode: products.barcode,
        isActive: products.isActive,
        createdAt: products.createdAt,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(products.name);

    const spRows = await db.select().from(shopProducts);
    const spByProduct = new Map<number, typeof spRows>();
    for (const sp of spRows) {
      const arr = spByProduct.get(sp.productId) ?? [];
      arr.push(sp);
      spByProduct.set(sp.productId, arr);
    }

    const enriched = prodRows.map((p) => ({
      ...p,
      categoryName: p.categoryName || 'Uncategorized',
      shopConfigs: spByProduct.get(p.id) ?? [],
    }));

    return res.json({ products: enriched });
  } catch (error) {
    console.error('Get products failed:', error);
    return res.status(500).json({ error: 'Failed to load products.' });
  }
});

apiRouter.post('/manager/products', async (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      sku,
      categoryId,
      unitOfMeasure,
      description,
      defaultPurchaseCost,
      defaultSellingPrice,
      defaultLowStockThreshold,
      barcode,
      shopAssignments,
    } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim() || typeof sku !== 'string' || !sku.trim()) {
      return res.status(400).json({ error: 'Product name and SKU are required.' });
    }

    const cost = Number(defaultPurchaseCost ?? 0);
    const price = Number(defaultSellingPrice ?? 0);
    const threshold = Number(defaultLowStockThreshold ?? 5);

    const created = await db.transaction(async (tx) => {
      const [prod] = await tx
        .insert(products)
        .values({
          name: name.trim(),
          sku: sku.trim().toUpperCase(),
          categoryId: categoryId ? Number(categoryId) : null,
          unitOfMeasure: typeof unitOfMeasure === 'string' && unitOfMeasure.trim() ? unitOfMeasure.trim() : 'Piece',
          description: typeof description === 'string' ? description.trim() : '',
          defaultPurchaseCost: Number.isFinite(cost) ? cost : 0,
          defaultSellingPrice: Number.isFinite(price) ? price : 0,
          defaultLowStockThreshold: Number.isFinite(threshold) ? threshold : 5,
          barcode: typeof barcode === 'string' ? barcode.trim() : '',
          isActive: true,
        })
        .returning();

      if (Array.isArray(shopAssignments)) {
        for (const assign of shopAssignments) {
          const shopId = Number(assign.shopId);
          if (!Number.isInteger(shopId) || !assign.enabled) continue;
          const spPrice = Number(assign.sellingPrice ?? price);
          const spCost = Number(assign.purchaseCost ?? cost);
          const spOpening = Number(assign.openingStock ?? 0);
          const spThreshold = Number(assign.lowStockThreshold ?? threshold);

          await tx.insert(shopProducts).values({
            shopId,
            productId: prod.id,
            sellingPrice: spPrice,
            purchaseCost: spCost,
            openingStock: spOpening,
            currentStock: spOpening,
            lowStockThreshold: spThreshold,
            isAvailable: true,
          });

          if (spOpening !== 0) {
            await tx.insert(inventoryMovements).values({
              shopId,
              productId: prod.id,
              movementType: 'opening_stock',
              quantityChange: spOpening,
              previousStock: 0,
              newStock: spOpening,
              reason: 'Opening inventory on product creation',
              referenceType: 'initial',
              referenceId: `create-${prod.id}-${shopId}`,
              userId: req.authUser!.id,
              userNameSnapshot: req.authUser!.fullName,
            });
          }
        }
      }

      await tx.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: null,
        action: 'product_created',
        entityType: 'product',
        entityId: String(prod.id),
        previousValue: '',
        newValue: `${prod.name} (${prod.sku}) · KSh ${prod.defaultSellingPrice}`,
      });

      return prod;
    });

    return res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product failed:', error);
    return res.status(500).json({ error: 'Failed to create product. Ensure SKU is unique.' });
  }
});

apiRouter.patch('/manager/products/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product ID.' });

    const existingRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    const updates = {
      name: typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name,
      categoryId: req.body?.categoryId !== undefined ? (req.body.categoryId ? Number(req.body.categoryId) : null) : existing.categoryId,
      unitOfMeasure: typeof req.body?.unitOfMeasure === 'string' ? req.body.unitOfMeasure.trim() : existing.unitOfMeasure,
      description: typeof req.body?.description === 'string' ? req.body.description.trim() : existing.description,
      defaultPurchaseCost:
        req.body?.defaultPurchaseCost !== undefined ? Number(req.body.defaultPurchaseCost) : existing.defaultPurchaseCost,
      defaultSellingPrice:
        req.body?.defaultSellingPrice !== undefined ? Number(req.body.defaultSellingPrice) : existing.defaultSellingPrice,
      defaultLowStockThreshold:
        req.body?.defaultLowStockThreshold !== undefined
          ? Number(req.body.defaultLowStockThreshold)
          : existing.defaultLowStockThreshold,
      barcode: typeof req.body?.barcode === 'string' ? req.body.barcode.trim() : existing.barcode,
      isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive,
    };

    const [updated] = await db.update(products).set(updates).where(eq(products.id, id)).returning();

    if (existing.isActive !== updates.isActive) {
      await db.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: null,
        action: updates.isActive ? 'product_reactivated' : 'product_deactivated',
        entityType: 'product',
        entityId: String(id),
        previousValue: String(existing.isActive),
        newValue: String(updates.isActive),
      });
    } else {
      await db.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: null,
        action: 'product_updated',
        entityType: 'product',
        entityId: String(id),
        previousValue: `${existing.name} · Cost ${existing.defaultPurchaseCost} · Price ${existing.defaultSellingPrice}`,
        newValue: `${updates.name} · Cost ${updates.defaultPurchaseCost} · Price ${updates.defaultSellingPrice}`,
      });
    }

    return res.json({ product: updated });
  } catch (error) {
    console.error('Update product failed:', error);
    return res.status(500).json({ error: 'Failed to update product.' });
  }
});

// Shop-specific pricing, cost, threshold, and availability
apiRouter.put('/manager/shop-products', async (req: AuthRequest, res: Response) => {
  try {
    const shopId = Number(req.body?.shopId);
    const productId = Number(req.body?.productId);
    const sellingPrice = Number(req.body?.sellingPrice);
    const purchaseCost = Number(req.body?.purchaseCost);
    const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 5);
    const isAvailable = typeof req.body?.isAvailable === 'boolean' ? req.body.isAvailable : true;
    const openingStock = req.body?.openingStock !== undefined ? Number(req.body.openingStock) : 0;

    if (!Number.isInteger(shopId) || !Number.isInteger(productId)) {
      return res.status(400).json({ error: 'Valid shopId and productId are required.' });
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0 || !Number.isFinite(purchaseCost) || purchaseCost < 0) {
      return res.status(400).json({ error: 'Valid selling price and purchase cost are required.' });
    }

    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(shopProducts)
        .where(and(eq(shopProducts.shopId, shopId), eq(shopProducts.productId, productId)))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        const [created] = await tx
          .insert(shopProducts)
          .values({
            shopId,
            productId,
            sellingPrice,
            purchaseCost,
            openingStock,
            currentStock: openingStock,
            lowStockThreshold,
            isAvailable,
          })
          .returning();

        if (openingStock !== 0) {
          await tx.insert(inventoryMovements).values({
            shopId,
            productId,
            movementType: 'opening_stock',
            quantityChange: openingStock,
            previousStock: 0,
            newStock: openingStock,
            reason: 'Initial shop assignment opening stock',
            referenceType: 'initial',
            referenceId: `assign-${shopId}-${productId}`,
            userId: req.authUser!.id,
            userNameSnapshot: req.authUser!.fullName,
          });
        }

        await tx.insert(auditLogs).values({
          userId: req.authUser!.id,
          userNameSnapshot: req.authUser!.fullName,
          shopId,
          action: 'shop_product_assigned',
          entityType: 'shop_product',
          entityId: `${shopId}:${productId}`,
          previousValue: '',
          newValue: `Price KSh ${sellingPrice}, Cost KSh ${purchaseCost}, Stock ${openingStock}`,
        });

        return created;
      }

      const [updated] = await tx
        .update(shopProducts)
        .set({
          sellingPrice,
          purchaseCost,
          lowStockThreshold,
          isAvailable,
        })
        .where(eq(shopProducts.id, existing.id))
        .returning();

      if (existing.sellingPrice !== sellingPrice) {
        await tx.insert(auditLogs).values({
          userId: req.authUser!.id,
          userNameSnapshot: req.authUser!.fullName,
          shopId,
          action: 'selling_price_changed',
          entityType: 'shop_product',
          entityId: `${shopId}:${productId}`,
          previousValue: `KSh ${existing.sellingPrice}`,
          newValue: `KSh ${sellingPrice}`,
        });
      }

      if (existing.purchaseCost !== purchaseCost) {
        await tx.insert(auditLogs).values({
          userId: req.authUser!.id,
          userNameSnapshot: req.authUser!.fullName,
          shopId,
          action: 'purchase_cost_changed',
          entityType: 'shop_product',
          entityId: `${shopId}:${productId}`,
          previousValue: `KSh ${existing.purchaseCost}`,
          newValue: `KSh ${purchaseCost}`,
        });
      }

      return updated;
    });

    return res.json({ shopProduct: result });
  } catch (error) {
    console.error('Update shop product failed:', error);
    return res.status(500).json({ error: 'Failed to save shop product configuration.' });
  }
});

// Inventory & Movements History
apiRouter.get('/manager/inventory', async (req: AuthRequest, res: Response) => {
  try {
    const shopIdParam = req.query.shopId ? Number(req.query.shopId) : null;
    const productIdParam = req.query.productId ? Number(req.query.productId) : null;

    const invRows = await db
      .select({
        shopProductId: shopProducts.id,
        shopId: shopProducts.shopId,
        shopName: shops.name,
        productId: products.id,
        productName: products.name,
        sku: products.sku,
        categoryName: categories.name,
        unitOfMeasure: products.unitOfMeasure,
        sellingPrice: shopProducts.sellingPrice,
        purchaseCost: shopProducts.purchaseCost,
        openingStock: shopProducts.openingStock,
        currentStock: shopProducts.currentStock,
        lowStockThreshold: shopProducts.lowStockThreshold,
        isAvailable: shopProducts.isAvailable,
        productIsActive: products.isActive,
      })
      .from(shopProducts)
      .innerJoin(shops, eq(shopProducts.shopId, shops.id))
      .innerJoin(products, eq(shopProducts.productId, products.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(shops.id, products.name);

    const filteredInv = invRows.filter((r) => {
      if (shopIdParam && r.shopId !== shopIdParam) return false;
      if (productIdParam && r.productId !== productIdParam) return false;
      return true;
    });

    const movConditions = [];
    if (shopIdParam) movConditions.push(eq(inventoryMovements.shopId, shopIdParam));
    if (productIdParam) movConditions.push(eq(inventoryMovements.productId, productIdParam));

    const movRows = await db
      .select({
        id: inventoryMovements.id,
        shopId: inventoryMovements.shopId,
        shopName: shops.name,
        productId: inventoryMovements.productId,
        productName: products.name,
        sku: products.sku,
        movementType: inventoryMovements.movementType,
        quantityChange: inventoryMovements.quantityChange,
        previousStock: inventoryMovements.previousStock,
        newStock: inventoryMovements.newStock,
        reason: inventoryMovements.reason,
        referenceType: inventoryMovements.referenceType,
        referenceId: inventoryMovements.referenceId,
        userNameSnapshot: inventoryMovements.userNameSnapshot,
        createdAt: inventoryMovements.createdAt,
      })
      .from(inventoryMovements)
      .innerJoin(shops, eq(inventoryMovements.shopId, shops.id))
      .innerJoin(products, eq(inventoryMovements.productId, products.id))
      .where(movConditions.length > 0 ? and(...movConditions) : undefined)
      .orderBy(desc(inventoryMovements.createdAt))
      .limit(150);

    return res.json({
      inventory: filteredInv.map((i) => ({
        ...i,
        categoryName: i.categoryName || 'Uncategorized',
        stockStatus:
          i.currentStock <= 0
            ? 'out_of_stock'
            : i.currentStock <= i.lowStockThreshold
              ? 'low_stock'
              : 'in_stock',
      })),
      movements: movRows,
    });
  } catch (error) {
    console.error('Failed to load inventory:', error);
    return res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

// Stock Adjustments & Stock Receiving
apiRouter.post('/manager/stock-adjustments', async (req: AuthRequest, res: Response) => {
  try {
    const shopId = Number(req.body?.shopId);
    const productId = Number(req.body?.productId);
    const quantity = Number(req.body?.quantity);
    const adjustmentType = typeof req.body?.adjustmentType === 'string' ? req.body.adjustmentType : '';
    const direction = req.body?.direction === 'out' ? 'out' : 'in';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!Number.isInteger(shopId) || !Number.isInteger(productId)) {
      return res.status(400).json({ error: 'Valid shop and product are required.' });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ error: 'Quantity must be greater than zero.' });
    }
    const allowedTypes = ['stock_received', 'damaged', 'expired', 'lost', 'stock_correction', 'opening_inventory'];
    if (!allowedTypes.includes(adjustmentType)) {
      return res.status(400).json({ error: 'Invalid adjustment type.' });
    }

    const signedChange =
      adjustmentType === 'stock_received' || adjustmentType === 'opening_inventory'
        ? quantity
        : adjustmentType === 'damaged' || adjustmentType === 'expired' || adjustmentType === 'lost'
          ? -quantity
          : direction === 'out'
            ? -quantity
            : quantity;

    const result = await db.transaction(async (tx) => {
      const spRows = await tx
        .select()
        .from(shopProducts)
        .where(and(eq(shopProducts.shopId, shopId), eq(shopProducts.productId, productId)))
        .limit(1);

      const sp = spRows[0];
      if (!sp) {
        throw new Error('SHOP_PRODUCT_NOT_FOUND');
      }

      const prodRows = await tx.select().from(products).where(eq(products.id, productId)).limit(1);
      const shopRows = await tx.select().from(shops).where(eq(shops.id, shopId)).limit(1);
      const prod = prodRows[0];
      const shop = shopRows[0];

      const previousStock = sp.currentStock;
      const newStock = Number((previousStock + signedChange).toFixed(3));
      const refId = `adj-${uuidv4().slice(0, 8)}`;

      await tx.update(shopProducts).set({ currentStock: newStock }).where(eq(shopProducts.id, sp.id));

      const [movement] = await tx
        .insert(inventoryMovements)
        .values({
          shopId,
          productId,
          movementType: adjustmentType,
          quantityChange: signedChange,
          previousStock,
          newStock,
          reason: reason || adjustmentType.replace('_', ' '),
          referenceType: 'adjustment',
          referenceId: refId,
          userId: req.authUser!.id,
          userNameSnapshot: req.authUser!.fullName,
        })
        .returning();

      await tx.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId,
        action: 'stock_adjusted',
        entityType: 'shop_product',
        entityId: `${shopId}:${productId}`,
        previousValue: String(previousStock),
        newValue: `${newStock} (${adjustmentType}: ${signedChange > 0 ? '+' : ''}${signedChange})`,
      });

      if (newStock <= 0) {
        await tx.insert(notifications).values({
          shopId,
          productId,
          type: 'out_of_stock',
          title: `Out of Stock: ${prod?.name ?? 'Product'}`,
          message: `${prod?.name ?? 'Product'} at ${shop?.name ?? 'Shop'} is now at ${newStock} after ${adjustmentType}.`,
          isRead: false,
        });
      } else if (newStock <= sp.lowStockThreshold) {
        await tx.insert(notifications).values({
          shopId,
          productId,
          type: 'low_stock',
          title: `Low Stock: ${prod?.name ?? 'Product'}`,
          message: `${prod?.name ?? 'Product'} at ${shop?.name ?? 'Shop'} is at ${newStock} (threshold ${sp.lowStockThreshold}).`,
          isRead: false,
        });
      }

      return movement;
    });

    return res.status(201).json({ movement: result });
  } catch (error: any) {
    if (error?.message === 'SHOP_PRODUCT_NOT_FOUND') {
      return res.status(404).json({ error: 'This product is not assigned to the selected shop yet.' });
    }
    console.error('Stock adjustment failed:', error);
    return res.status(500).json({ error: 'Failed to record stock adjustment.' });
  }
});

// Manager Sales Reports (Daily / Weekly / Monthly + Best & Declining Products)
apiRouter.get('/manager/reports', async (req: AuthRequest, res: Response) => {
  try {
    const shopIdParam = req.query.shopId ? Number(req.query.shopId) : null;
    const startDate =
      typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
        ? req.query.startDate
        : null;
    const endDate =
      typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
        ? req.query.endDate
        : null;

    const conditions = [];
    if (shopIdParam) conditions.push(eq(dailySalesReports.shopId, shopIdParam));
    if (startDate) conditions.push(gte(dailySalesReports.businessDate, startDate));
    if (endDate) conditions.push(lte(dailySalesReports.businessDate, endDate));

    const reports = await db
      .select()
      .from(dailySalesReports)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(dailySalesReports.businessDate), desc(dailySalesReports.submittedAt))
      .limit(200);

    const reportIds = reports.map((r) => r.id);
    const lines =
      reportIds.length > 0
        ? await db.select().from(salesReportLines).where(inArray(salesReportLines.reportId, reportIds))
        : [];

    const linesByReport = new Map<string, typeof lines>();
    for (const l of lines) {
      const arr = linesByReport.get(l.reportId) ?? [];
      arr.push(l);
      linesByReport.set(l.reportId, arr);
    }

    // Aggregate product performance (first half vs second half of range for declining detection)
    const activeReports = reports.filter((r) => r.status === 'synced');
    const sortedDates = Array.from(new Set(activeReports.map((r) => r.businessDate))).sort();
    const midpointIdx = Math.floor(sortedDates.length / 2);
    const earlyDates = new Set(sortedDates.slice(0, midpointIdx));
    const recentDates = new Set(sortedDates.slice(midpointIdx));

    const prodStats = new Map<
      number,
      {
        productId: number;
        name: string;
        sku: string;
        quantity: number;
        revenue: number;
        cogs: number;
        grossProfit: number;
        earlyQty: number;
        recentQty: number;
      }
    >();

    const reportDateMap = new Map(activeReports.map((r) => [r.id, r.businessDate]));

    for (const l of lines) {
      const bDate = reportDateMap.get(l.reportId);
      if (!bDate) continue;
      const entry = prodStats.get(l.productId) ?? {
        productId: l.productId,
        name: l.productNameSnapshot,
        sku: l.skuSnapshot,
        quantity: 0,
        revenue: 0,
        cogs: 0,
        grossProfit: 0,
        earlyQty: 0,
        recentQty: 0,
      };
      entry.quantity += l.quantitySold;
      entry.revenue += l.lineRevenue;
      entry.cogs += l.lineCogs;
      entry.grossProfit += l.lineGrossProfit;
      if (earlyDates.has(bDate)) entry.earlyQty += l.quantitySold;
      if (recentDates.has(bDate)) entry.recentQty += l.quantitySold;
      prodStats.set(l.productId, entry);
    }

    const productPerformance = Array.from(prodStats.values()).sort((a, b) => b.revenue - a.revenue);
    const decliningProducts = productPerformance
      .filter((p) => p.earlyQty > 0 && p.recentQty < p.earlyQty)
      .map((p) => ({
        ...p,
        changePct: Number((((p.recentQty - p.earlyQty) / p.earlyQty) * 100).toFixed(1)),
      }))
      .sort((a, b) => a.changePct - b.changePct);

    const enrichedReports = reports.map((r) => ({
      ...r,
      lines: linesByReport.get(r.id) ?? [],
    }));

    return res.json({
      reports: enrichedReports,
      productPerformance,
      decliningProducts,
    });
  } catch (error) {
    console.error('Manager reports failed:', error);
    return res.status(500).json({ error: 'Failed to load sales reports.' });
  }
});

// Authorized Manager Report Correction (preserves original immutable report!)
apiRouter.post('/manager/reports/:id/correct', async (req: AuthRequest, res: Response) => {
  try {
    const originalId = req.params.id;
    const { lines, notes } = req.body ?? {};
    if (!Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'Corrected report lines are required.' });
    }

    const result = await db.transaction(async (tx) => {
      const origRows = await tx
        .select()
        .from(dailySalesReports)
        .where(eq(dailySalesReports.id, originalId))
        .limit(1);
      const original = origRows[0];
      if (!original) throw new Error('REPORT_NOT_FOUND');
      if (original.status === 'corrected') throw new Error('ALREADY_CORRECTED');

      const origLines = await tx
        .select()
        .from(salesReportLines)
        .where(eq(salesReportLines.reportId, originalId));

      const origQtyMap = new Map(origLines.map((l) => [l.productId, l.quantitySold]));
      const spRows = await tx.select().from(shopProducts).where(eq(shopProducts.shopId, original.shopId));
      const spMap = new Map(spRows.map((sp) => [sp.productId, sp]));
      const prodRows = await tx.select().from(products);
      const prodMap = new Map(prodRows.map((p) => [p.id, p]));

      const newReportId = uuidv4();
      let totalQuantity = 0;
      let totalRevenue = 0;
      let totalCogs = 0;

      const newLinesToInsert: Array<typeof salesReportLines.$inferInsert> = [];
      const allProductIds = new Set<number>([
        ...origLines.map((l) => l.productId),
        ...lines.map((l: any) => Number(l.productId)).filter((id: number) => Number.isInteger(id)),
      ]);

      const newQtyMap = new Map<number, number>();
      for (const l of lines) {
        const pid = Number(l.productId);
        const qty = Number(l.quantitySold);
        if (Number.isInteger(pid) && Number.isFinite(qty) && qty > 0) {
          newQtyMap.set(pid, qty);
        }
      }

      for (const pid of newQtyMap.keys()) {
        const qty = newQtyMap.get(pid)!;
        const origLine = origLines.find((ol) => ol.productId === pid);
        const sp = spMap.get(pid);
        const prod = prodMap.get(pid);
        if (!prod && !origLine) continue;

        const price = origLine ? origLine.sellingPriceSnapshot : (sp?.sellingPrice ?? prod?.defaultSellingPrice ?? 0);
        const cost = origLine ? origLine.costPriceSnapshot : (sp?.purchaseCost ?? prod?.defaultPurchaseCost ?? 0);

        const lineRevenue = Number((qty * price).toFixed(2));
        const lineCogs = Number((qty * cost).toFixed(2));
        const lineGrossProfit = Number((lineRevenue - lineCogs).toFixed(2));

        totalQuantity = Number((totalQuantity + qty).toFixed(3));
        totalRevenue = Number((totalRevenue + lineRevenue).toFixed(2));
        totalCogs = Number((totalCogs + lineCogs).toFixed(2));

        newLinesToInsert.push({
          reportId: newReportId,
          productId: pid,
          productNameSnapshot: origLine?.productNameSnapshot ?? prod!.name,
          skuSnapshot: origLine?.skuSnapshot ?? prod!.sku,
          unitSnapshot: origLine?.unitSnapshot ?? prod!.unitOfMeasure,
          quantitySold: qty,
          sellingPriceSnapshot: price,
          costPriceSnapshot: cost,
          lineRevenue,
          lineCogs,
          lineGrossProfit,
        });
      }

      const totalGrossProfit = Number((totalRevenue - totalCogs).toFixed(2));

      // Mark original as corrected (preserves original row & lines untouched)
      await tx
        .update(dailySalesReports)
        .set({ status: 'corrected' })
        .where(eq(dailySalesReports.id, originalId));

      const [correctionReport] = await tx
        .insert(dailySalesReports)
        .values({
          id: newReportId,
          shopId: original.shopId,
          sellerId: original.sellerId,
          sellerNameSnapshot: original.sellerNameSnapshot,
          shopNameSnapshot: original.shopNameSnapshot,
          businessDate: original.businessDate,
          status: 'synced',
          totalQuantity,
          totalRevenue,
          totalCogs,
          totalGrossProfit,
          hasStockDiscrepancy: false,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim() : `Authorized correction of report ${originalId.slice(0, 8)}`,
          correctionOfReportId: originalId,
          submittedAt: new Date(),
          syncedAt: new Date(),
        })
        .returning();

      if (newLinesToInsert.length > 0) {
        await tx.insert(salesReportLines).values(newLinesToInsert);
      }

      // Adjust inventory by delta: (oldQty - newQty)
      for (const pid of allProductIds) {
        const oldQty = origQtyMap.get(pid) ?? 0;
        const newQty = newQtyMap.get(pid) ?? 0;
        const stockDelta = Number((oldQty - newQty).toFixed(3));
        if (stockDelta === 0) continue;

        const sp = spMap.get(pid);
        if (!sp) continue;

        const prevStock = sp.currentStock;
        const updatedStock = Number((prevStock + stockDelta).toFixed(3));
        await tx.update(shopProducts).set({ currentStock: updatedStock }).where(eq(shopProducts.id, sp.id));

        await tx.insert(inventoryMovements).values({
          shopId: original.shopId,
          productId: pid,
          movementType: 'report_correction',
          quantityChange: stockDelta,
          previousStock: prevStock,
          newStock: updatedStock,
          reason: `Report correction (${original.businessDate})`,
          referenceType: 'daily_report',
          referenceId: newReportId,
          userId: req.authUser!.id,
          userNameSnapshot: req.authUser!.fullName,
        });
      }

      await tx.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: original.shopId,
        action: 'report_corrected',
        entityType: 'daily_sales_report',
        entityId: originalId,
        previousValue: `KSh ${original.totalRevenue} (Qty ${original.totalQuantity})`,
        newValue: `KSh ${totalRevenue} (Qty ${totalQuantity}) · Correction ID ${newReportId.slice(0, 8)}`,
      });

      return correctionReport;
    });

    return res.status(201).json({ report: result });
  } catch (error: any) {
    if (error?.message === 'REPORT_NOT_FOUND') return res.status(404).json({ error: 'Report not found.' });
    if (error?.message === 'ALREADY_CORRECTED') {
      return res.status(409).json({ error: 'This report has already been superseded by a correction.' });
    }
    console.error('Report correction failed:', error);
    return res.status(500).json({ error: 'Failed to apply report correction.' });
  }
});

// Employees / Sellers management
apiRouter.get('/manager/employees', async (_req, res) => {
  try {
    const userRows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(users.id);

    const usRows = await db.select().from(userShops);
    const shopIdsByUser = new Map<number, number[]>();
    for (const us of usRows) {
      const arr = shopIdsByUser.get(us.userId) ?? [];
      arr.push(us.shopId);
      shopIdsByUser.set(us.userId, arr);
    }

    return res.json({
      employees: userRows.map((u) => ({
        ...u,
        shopIds: shopIdsByUser.get(u.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('Get employees failed:', error);
    return res.status(500).json({ error: 'Failed to load employees.' });
  }
});

apiRouter.post('/manager/employees', async (req: AuthRequest, res: Response) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const email = typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim().toLowerCase() : null;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role === 'manager' ? 'manager' : 'seller';
    const shopIds = Array.isArray(req.body?.shopIds) ? req.body.shopIds.map(Number).filter(Number.isInteger) : [];

    if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
    if (!username && !email) {
      return res.status(400).json({ error: 'Provide either a username or a Google email for sign-in.' });
    }
    if (username && password.length < 4) {
      return res.status(400).json({ error: 'Seller password must be at least 4 characters.' });
    }
    if (role === 'seller' && shopIds.length === 0) {
      return res.status(400).json({ error: 'Assign at least one shop to the seller.' });
    }

    const created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          fullName,
          username: username || null,
          email,
          passwordHash: password ? hashPassword(password) : null,
          role,
          isActive: true,
        })
        .returning({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      for (const sid of shopIds) {
        await tx.insert(userShops).values({ userId: user.id, shopId: sid });
      }

      await tx.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: shopIds[0] ?? null,
        action: 'employee_created',
        entityType: 'user',
        entityId: String(user.id),
        previousValue: '',
        newValue: `${fullName} (${role}) · shops [${shopIds.join(', ')}]`,
      });

      return { ...user, shopIds };
    });

    return res.status(201).json({ employee: created });
  } catch (error) {
    console.error('Create employee failed:', error);
    return res.status(500).json({ error: 'Failed to create employee. Username or email may already be in use.' });
  }
});

apiRouter.patch('/manager/employees/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid employee ID.' });

    const existingRows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Employee not found.' });

    const fullName = typeof req.body?.fullName === 'string' && req.body.fullName.trim() ? req.body.fullName.trim() : existing.fullName;
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive;
    const role = req.body?.role === 'manager' || req.body?.role === 'seller' ? req.body.role : existing.role;
    const newPassword = typeof req.body?.password === 'string' && req.body.password.length >= 4 ? req.body.password : null;
    const shopIds = Array.isArray(req.body?.shopIds) ? req.body.shopIds.map(Number).filter(Number.isInteger) : null;

    // Prevent manager from deactivating themselves
    if (id === req.authUser!.id && !isActive) {
      return res.status(400).json({ error: 'You cannot deactivate your own active manager account.' });
    }

    const updated = await db.transaction(async (tx) => {
      const [user] = await tx
        .update(users)
        .set({
          fullName,
          isActive,
          role,
          ...(newPassword ? { passwordHash: hashPassword(newPassword) } : {}),
        })
        .where(eq(users.id, id))
        .returning({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      if (shopIds !== null) {
        await tx.delete(userShops).where(eq(userShops.userId, id));
        for (const sid of shopIds) {
          await tx.insert(userShops).values({ userId: id, shopId: sid });
        }
      }

      await tx.insert(auditLogs).values({
        userId: req.authUser!.id,
        userNameSnapshot: req.authUser!.fullName,
        shopId: null,
        action: 'employee_updated',
        entityType: 'user',
        entityId: String(id),
        previousValue: `${existing.fullName} · ${existing.role} · active=${existing.isActive}`,
        newValue: `${fullName} · ${role} · active=${isActive}${newPassword ? ' · password reset' : ''}`,
      });

      return user;
    });

    return res.json({ employee: updated });
  } catch (error) {
    console.error('Update employee failed:', error);
    return res.status(500).json({ error: 'Failed to update employee.' });
  }
});

// Notifications
apiRouter.get('/manager/notifications', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    return res.json({ notifications: rows });
  } catch (error) {
    console.error('Get notifications failed:', error);
    return res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiRouter.patch('/manager/notifications/:id/read', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid notification ID.' });
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
    return res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    return res.status(500).json({ error: 'Failed to update notification.' });
  }
});

apiRouter.post('/manager/notifications/read-all', async (_req, res) => {
  try {
    await db.update(notifications).set({ isRead: true });
    return res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read failed:', error);
    return res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

// Audit Logs
apiRouter.get('/manager/audit-logs', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(200);
    return res.json({ logs: rows });
  } catch (error) {
    console.error('Get audit logs failed:', error);
    return res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});
