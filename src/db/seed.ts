import { count } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from './index.ts';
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
} from './schema.ts';

function formatDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export async function ensureInitialBusinessData(managerId: number, managerName: string): Promise<void> {
  try {
    const existingShops = await db.select({ total: count() }).from(shops);
    if ((existingShops[0]?.total ?? 0) > 0) {
      return;
    }

    await db.transaction(async (tx) => {
      const checkAgain = await tx.select({ total: count() }).from(shops);
      if ((checkAgain[0]?.total ?? 0) > 0) {
        return;
      }

      const insertedShops = await tx
        .insert(shops)
        .values([
          { name: 'Dog Food Shop', location: 'Westlands Market Stall 4', isActive: true },
          { name: 'Grains & Groceries', location: 'Kasarani Main Road', isActive: true },
          { name: 'Kiosk', location: 'Stage Corner Booth 2', isActive: true },
        ])
        .returning();

      const dogShop = insertedShops[0];
      const grainsShop = insertedShops[1];
      const kioskShop = insertedShops[2];

      const insertedCats = await tx
        .insert(categories)
        .values([
          { name: 'Dog Food', description: 'Dry kibble, puppy nutrition, and pet care supplies' },
          { name: 'Grains', description: 'Maize flour, wheat flour, rice, and dry cereals' },
          { name: 'Groceries', description: 'Cooking oil, sugar, tea, salt, and pantry staples' },
          { name: 'Household Products', description: 'Soaps, detergents, and daily home essentials' },
          { name: 'Kiosk Items', description: 'Beverages, bread, snacks, and fast-moving goods' },
        ])
        .returning();

      const catMap = new Map(insertedCats.map((c) => [c.name, c.id]));

      const productSeeds = [
        {
          name: 'Dog Food 2kg',
          sku: 'DF-2KG',
          category: 'Dog Food',
          unit: 'Bag',
          cost: 370,
          price: 500,
          threshold: 10,
          shops: [
            { shop: dogShop, price: 500, cost: 370, stock: 40, threshold: 10 },
            { shop: grainsShop, price: 520, cost: 375, stock: 12, threshold: 5 },
          ],
        },
        {
          name: 'Dog Food 5kg',
          sku: 'DF-5KG',
          category: 'Dog Food',
          unit: 'Bag',
          cost: 880,
          price: 1180,
          threshold: 6,
          shops: [{ shop: dogShop, price: 1180, cost: 880, stock: 5, threshold: 6 }],
        },
        {
          name: 'Puppy Chow 1kg',
          sku: 'DF-PUP1',
          category: 'Dog Food',
          unit: 'Packet',
          cost: 210,
          price: 300,
          threshold: 8,
          shops: [{ shop: dogShop, price: 300, cost: 210, stock: 0, threshold: 8 }],
        },
        {
          name: 'Pet Collar Nylon',
          sku: 'DF-COL',
          category: 'Dog Food',
          unit: 'Piece',
          cost: 160,
          price: 280,
          threshold: 5,
          shops: [{ shop: dogShop, price: 280, cost: 160, stock: 18, threshold: 5 }],
        },
        {
          name: 'Maize Flour 2kg',
          sku: 'GR-MZ2',
          category: 'Grains',
          unit: 'Packet',
          cost: 140,
          price: 180,
          threshold: 15,
          shops: [
            { shop: grainsShop, price: 180, cost: 140, stock: 64, threshold: 15 },
            { shop: kioskShop, price: 190, cost: 142, stock: 14, threshold: 8 },
          ],
        },
        {
          name: 'Wheat Flour 2kg',
          sku: 'GR-WH2',
          category: 'Grains',
          unit: 'Packet',
          cost: 155,
          price: 200,
          threshold: 12,
          shops: [{ shop: grainsShop, price: 200, cost: 155, stock: 10, threshold: 12 }],
        },
        {
          name: 'Basmati Rice 1kg',
          sku: 'GR-RC1',
          category: 'Grains',
          unit: 'Kilogram',
          cost: 165,
          price: 220,
          threshold: 15,
          shops: [
            { shop: grainsShop, price: 220, cost: 165, stock: 45, threshold: 15 },
            { shop: kioskShop, price: 230, cost: 165, stock: 16, threshold: 6 },
          ],
        },
        {
          name: 'Sugar 1kg',
          sku: 'GC-SG1',
          category: 'Groceries',
          unit: 'Kilogram',
          cost: 128,
          price: 160,
          threshold: 20,
          shops: [
            { shop: grainsShop, price: 160, cost: 128, stock: 52, threshold: 20 },
            { shop: kioskShop, price: 165, cost: 128, stock: 24, threshold: 10 },
          ],
        },
        {
          name: 'Cooking Oil 1L',
          sku: 'GC-OIL1',
          category: 'Groceries',
          unit: 'Litre',
          cost: 245,
          price: 310,
          threshold: 12,
          shops: [
            { shop: grainsShop, price: 310, cost: 245, stock: 8, threshold: 12 },
            { shop: kioskShop, price: 320, cost: 245, stock: 11, threshold: 6 },
          ],
        },
        {
          name: 'Tea Leaves 250g',
          sku: 'GC-TEA250',
          category: 'Groceries',
          unit: 'Packet',
          cost: 105,
          price: 140,
          threshold: 10,
          shops: [
            { shop: grainsShop, price: 140, cost: 105, stock: 30, threshold: 10 },
            { shop: kioskShop, price: 145, cost: 105, stock: 4, threshold: 6 },
          ],
        },
        {
          name: 'Laundry Bar Soap 800g',
          sku: 'HH-SOAP8',
          category: 'Household Products',
          unit: 'Piece',
          cost: 135,
          price: 175,
          threshold: 10,
          shops: [
            { shop: grainsShop, price: 175, cost: 135, stock: 28, threshold: 10 },
            { shop: kioskShop, price: 180, cost: 135, stock: 15, threshold: 6 },
          ],
        },
        {
          name: 'Dishwashing Liquid 500ml',
          sku: 'HH-DISH5',
          category: 'Household Products',
          unit: 'Piece',
          cost: 95,
          price: 135,
          threshold: 8,
          shops: [{ shop: grainsShop, price: 135, cost: 95, stock: 0, threshold: 8 }],
        },
        {
          name: 'Bottled Water 500ml',
          sku: 'KK-WAT5',
          category: 'Kiosk Items',
          unit: 'Piece',
          cost: 22,
          price: 40,
          threshold: 24,
          shops: [{ shop: kioskShop, price: 40, cost: 22, stock: 72, threshold: 24 }],
        },
        {
          name: 'Soda 300ml',
          sku: 'KK-SOD3',
          category: 'Kiosk Items',
          unit: 'Piece',
          cost: 34,
          price: 50,
          threshold: 24,
          shops: [{ shop: kioskShop, price: 50, cost: 34, stock: 48, threshold: 24 }],
        },
        {
          name: 'White Bread 400g',
          sku: 'KK-BRD4',
          category: 'Kiosk Items',
          unit: 'Piece',
          cost: 52,
          price: 65,
          threshold: 10,
          shops: [
            { shop: kioskShop, price: 65, cost: 52, stock: 6, threshold: 10 },
            { shop: grainsShop, price: 65, cost: 52, stock: 14, threshold: 8 },
          ],
        },
      ];

      const insertedProductsMap = new Map<string, number>();

      for (const seed of productSeeds) {
        const [prod] = await tx
          .insert(products)
          .values({
            name: seed.name,
            sku: seed.sku,
            categoryId: catMap.get(seed.category) ?? null,
            unitOfMeasure: seed.unit,
            defaultPurchaseCost: seed.cost,
            defaultSellingPrice: seed.price,
            defaultLowStockThreshold: seed.threshold,
            isActive: true,
          })
          .returning();

        insertedProductsMap.set(seed.sku, prod.id);

        for (const sp of seed.shops) {
          await tx.insert(shopProducts).values({
            shopId: sp.shop.id,
            productId: prod.id,
            sellingPrice: sp.price,
            purchaseCost: sp.cost,
            openingStock: sp.stock,
            currentStock: sp.stock,
            lowStockThreshold: sp.threshold,
            isAvailable: true,
          });

          await tx.insert(inventoryMovements).values({
            shopId: sp.shop.id,
            productId: prod.id,
            movementType: 'opening_stock',
            quantityChange: sp.stock,
            previousStock: 0,
            newStock: sp.stock,
            reason: 'Initial shop inventory setup',
            referenceType: 'initial',
            referenceId: `init-${sp.shop.id}-${prod.id}`,
            userId: managerId,
            userNameSnapshot: managerName,
          });

          if (sp.stock <= 0) {
            await tx.insert(notifications).values({
              shopId: sp.shop.id,
              productId: prod.id,
              type: 'out_of_stock',
              title: `Out of Stock: ${seed.name}`,
              message: `${seed.name} (${seed.sku}) at ${sp.shop.name} has 0 ${seed.unit}s remaining.`,
              isRead: false,
            });
          } else if (sp.stock <= sp.threshold) {
            await tx.insert(notifications).values({
              shopId: sp.shop.id,
              productId: prod.id,
              type: 'low_stock',
              title: `Low Stock: ${seed.name}`,
              message: `${seed.name} at ${sp.shop.name} is at ${sp.stock} ${seed.unit}s (threshold ${sp.threshold}).`,
              isRead: false,
            });
          }
        }
      }

      // Seed 3 past days of realistic submitted reports so daily/weekly reports have rich real data
      const historicalReports = [
        {
          daysAgo: 2,
          shop: dogShop,
          lines: [
            { sku: 'DF-2KG', name: 'Dog Food 2kg', unit: 'Bag', qty: 14, price: 500, cost: 370 },
            { sku: 'DF-5KG', name: 'Dog Food 5kg', unit: 'Bag', qty: 4, price: 1180, cost: 880 },
            { sku: 'DF-COL', name: 'Pet Collar Nylon', unit: 'Piece', qty: 5, price: 280, cost: 160 },
          ],
        },
        {
          daysAgo: 2,
          shop: grainsShop,
          lines: [
            { sku: 'GR-MZ2', name: 'Maize Flour 2kg', unit: 'Packet', qty: 28, price: 180, cost: 140 },
            { sku: 'GC-SG1', name: 'Sugar 1kg', unit: 'Kilogram', qty: 22, price: 160, cost: 128 },
            { sku: 'GC-OIL1', name: 'Cooking Oil 1L', unit: 'Litre', qty: 12, price: 310, cost: 245 },
            { sku: 'GR-RC1', name: 'Basmati Rice 1kg', unit: 'Kilogram', qty: 15, price: 220, cost: 165 },
          ],
        },
        {
          daysAgo: 2,
          shop: kioskShop,
          lines: [
            { sku: 'KK-WAT5', name: 'Bottled Water 500ml', unit: 'Piece', qty: 35, price: 40, cost: 22 },
            { sku: 'KK-SOD3', name: 'Soda 300ml', unit: 'Piece', qty: 24, price: 50, cost: 34 },
            { sku: 'KK-BRD4', name: 'White Bread 400g', unit: 'Piece', qty: 20, price: 65, cost: 52 },
          ],
        },
        {
          daysAgo: 1,
          shop: dogShop,
          lines: [
            { sku: 'DF-2KG', name: 'Dog Food 2kg', unit: 'Bag', qty: 18, price: 500, cost: 370 },
            { sku: 'DF-5KG', name: 'Dog Food 5kg', unit: 'Bag', qty: 3, price: 1180, cost: 880 },
          ],
        },
        {
          daysAgo: 1,
          shop: grainsShop,
          lines: [
            { sku: 'GR-MZ2', name: 'Maize Flour 2kg', unit: 'Packet', qty: 32, price: 180, cost: 140 },
            { sku: 'GC-SG1', name: 'Sugar 1kg', unit: 'Kilogram', qty: 26, price: 160, cost: 128 },
            { sku: 'GR-WH2', name: 'Wheat Flour 2kg', unit: 'Packet', qty: 18, price: 200, cost: 155 },
            { sku: 'HH-SOAP8', name: 'Laundry Bar Soap 800g', unit: 'Piece', qty: 14, price: 175, cost: 135 },
          ],
        },
        {
          daysAgo: 1,
          shop: kioskShop,
          lines: [
            { sku: 'KK-WAT5', name: 'Bottled Water 500ml', unit: 'Piece', qty: 42, price: 40, cost: 22 },
            { sku: 'KK-SOD3', name: 'Soda 300ml', unit: 'Piece', qty: 28, price: 50, cost: 34 },
            { sku: 'KK-BRD4', name: 'White Bread 400g', unit: 'Piece', qty: 24, price: 65, cost: 52 },
            { sku: 'GC-TEA250', name: 'Tea Leaves 250g', unit: 'Packet', qty: 9, price: 145, cost: 105 },
          ],
        },
      ];

      for (const rep of historicalReports) {
        const reportId = uuidv4();
        const bDate = formatDateDaysAgo(rep.daysAgo);
        const submittedDate = new Date();
        submittedDate.setDate(submittedDate.getDate() - rep.daysAgo);
        submittedDate.setHours(19, 30, 0, 0);

        let totalQuantity = 0;
        let totalRevenue = 0;
        let totalCogs = 0;
        for (const l of rep.lines) {
          totalQuantity += l.qty;
          totalRevenue += l.qty * l.price;
          totalCogs += l.qty * l.cost;
        }
        const totalGrossProfit = totalRevenue - totalCogs;

        await tx.insert(dailySalesReports).values({
          id: reportId,
          shopId: rep.shop.id,
          sellerId: managerId,
          sellerNameSnapshot: managerName,
          shopNameSnapshot: rep.shop.name,
          businessDate: bDate,
          status: 'synced',
          totalQuantity,
          totalRevenue,
          totalCogs,
          totalGrossProfit,
          hasStockDiscrepancy: false,
          notes: 'End-of-day closing report',
          submittedAt: submittedDate,
          syncedAt: submittedDate,
        });

        for (const l of rep.lines) {
          const prodId = insertedProductsMap.get(l.sku)!;
          const lineRevenue = l.qty * l.price;
          const lineCogs = l.qty * l.cost;
          await tx.insert(salesReportLines).values({
            reportId,
            productId: prodId,
            productNameSnapshot: l.name,
            skuSnapshot: l.sku,
            unitSnapshot: l.unit,
            quantitySold: l.qty,
            sellingPriceSnapshot: l.price,
            costPriceSnapshot: l.cost,
            lineRevenue,
            lineCogs,
            lineGrossProfit: lineRevenue - lineCogs,
          });
        }
      }

      await tx.insert(auditLogs).values({
        userId: managerId,
        userNameSnapshot: managerName,
        shopId: null,
        action: 'workspace_initialized',
        entityType: 'system',
        entityId: 'shoptrack',
        previousValue: '',
        newValue: 'Initialized 3 shops, 5 categories, and 15 retail products',
      });
    });
  } catch (error) {
    console.error('Failed to ensure initial business data:', error);
    throw new Error('Failed to initialize workspace data.', { cause: error });
  }
}
