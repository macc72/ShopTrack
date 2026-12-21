import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  DollarSign,
  Filter,
  PackageCheck,
  PackageX,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { formatKSh } from '../../lib/exportUtils';

interface DashboardProps {
  selectedShopId: number | null;
  pendingLocalSyncCount: number;
  onNavigate: (tab: string) => void;
}

interface DashboardPayload {
  kpis: {
    revenueToday: number;
    revenuePeriod: number;
    cogsPeriod: number;
    grossProfitToday: number;
    grossProfitPeriod: number;
    totalInventoryValue: number;
    totalInventoryRetailValue: number;
    inStockCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    unreadAlertsCount: number;
  };
  shopComparison: Array<{
    shopId: number;
    shopName: string;
    location: string;
    isActive: boolean;
    revenueToday: number;
    grossProfitToday: number;
    revenuePeriod: number;
    grossProfitPeriod: number;
    lowStockItems: number;
    reportsCount: number;
  }>;
  dailySeries: Array<{ date: string; revenue: number; grossProfit: number }>;
  bestSellingProducts: Array<{
    productId: number;
    name: string;
    sku: string;
    quantity: number;
    revenue: number;
    grossProfit: number;
  }>;
  lowStockWatchlist: Array<{
    shopId: number;
    shopName: string;
    productId: number;
    productName: string;
    sku: string;
    currentStock: number;
    lowStockThreshold: number;
    unitOfMeasure: string;
    status: 'out_of_stock' | 'low_stock';
  }>;
  filters: {
    shops: Array<{ id: number; name: string }>;
    categories: Array<{ id: number; name: string }>;
    products: Array<{ id: number; name: string }>;
    sellers: Array<{ id: number; fullName: string }>;
  };
}

export const DashboardView: React.FC<DashboardProps> = ({
  selectedShopId,
  pendingLocalSyncCount,
  onNavigate,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 6);
  const defaultStart = weekAgo.toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(todayStr);
  const [categoryId, setCategoryId] = useState<string>('');
  const [productId, setProductId] = useState<string>('');
  const [sellerId, setSellerId] = useState<string>('');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedShopId) params.set('shopId', String(selectedShopId));
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (categoryId) params.set('categoryId', categoryId);
      if (productId) params.set('productId', productId);
      if (sellerId) params.set('sellerId', sellerId);

      const res = await apiRequest<DashboardPayload>(`/api/manager/dashboard?${params.toString()}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedShopId, startDate, endDate, categoryId, productId, sellerId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const maxChartVal = Math.max(
    1,
    ...data.dailySeries.map((d) => Math.max(d.revenue, d.grossProfit))
  );

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mr-1 pb-2.5">
          <Filter className="w-4 h-4" />
          <span>Filters</span>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 min-w-[130px]"
          >
            <option value="">All Categories</option>
            {data.filters.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Product</label>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 min-w-[150px]"
          >
            <option value="">All Products</option>
            {data.filters.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Seller</label>
          <select
            value={sellerId}
            onChange={(e) => setSellerId(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 min-w-[140px]"
          >
            <option value="">All Sellers</option>
            {data.filters.sellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </div>

        {(categoryId || productId || sellerId) && (
          <button
            type="button"
            onClick={() => {
              setCategoryId('');
              setProductId('');
              setSellerId('');
            }}
            className="h-9 px-3 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-lg cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Revenue Today</span>
            <DollarSign className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatKSh(data.kpis.revenueToday)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Period: {formatKSh(data.kpis.revenuePeriod)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Gross Profit Today</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatKSh(data.kpis.grossProfitToday)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Period: {formatKSh(data.kpis.grossProfitPeriod)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Inventory Value</span>
            <Boxes className="w-4 h-4 text-slate-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatKSh(data.kpis.totalInventoryValue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Retail value: {formatKSh(data.kpis.totalInventoryRetailValue)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Stock &amp; Sync Status</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-4">
            <div>
              <span className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                {data.kpis.lowStockCount}
              </span>
              <span className="ml-1 text-xs text-slate-500">low</span>
            </div>
            <div>
              <span className="text-2xl font-bold font-mono tabular-nums text-red-600">
                {data.kpis.outOfStockCount}
              </span>
              <span className="ml-1 text-xs text-slate-500">out</span>
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{data.kpis.inStockCount} in stock</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{pendingLocalSyncCount} awaiting sync</span>
          </div>
        </div>
      </div>

      {/* Shop Comparison + Daily Revenue & Gross Profit Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Shop Comparison</h2>
              <p className="text-xs text-slate-500">Live figures calculated from synced reports and stock balances</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Full Reports</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Shop</th>
                  <th className="py-2.5 px-3 text-right">Revenue Today</th>
                  <th className="py-2.5 px-3 text-right">Period Revenue</th>
                  <th className="py-2.5 px-3 text-right">Period Gross Profit</th>
                  <th className="py-2.5 px-4 text-right">Low/Out Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.shopComparison.map((shop) => (
                  <tr key={shop.shopId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{shop.shopName}</div>
                      <div className="text-xs text-slate-500">{shop.location || 'Retail Branch'}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-800">
                      {formatKSh(shop.revenueToday)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatKSh(shop.revenuePeriod)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatKSh(shop.grossProfitPeriod)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <span
                        className={
                          shop.lowStockItems > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                        }
                      >
                        {shop.lowStockItems}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Revenue &amp; Gross Profit Trend</h2>
            <p className="text-xs text-slate-500">Daily comparison across selected date range</p>
          </div>

          {data.dailySeries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No sales reports submitted in this date range.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-800 inline-block" />
                  Revenue
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                  Gross Profit
                </span>
              </div>

              <div className="space-y-2.5 pt-1">
                {data.dailySeries.slice(-7).map((day) => {
                  const revPct = Math.round((day.revenue / maxChartVal) * 100);
                  const profPct = Math.round((Math.max(0, day.grossProfit) / maxChartVal) * 100);
                  return (
                    <div key={day.date} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono text-slate-600">{day.date}</span>
                        <span className="font-mono tabular-nums text-slate-800">
                          {formatKSh(day.revenue)}{' '}
                          <span className="text-emerald-700">({formatKSh(day.grossProfit)})</span>
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-slate-800 rounded-full" style={{ width: `${revPct}%` }} />
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-teal-600 rounded-full" style={{ width: `${profPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Best Selling Products & Low-Stock Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Best-Selling Products</h2>
            <span className="text-xs text-slate-500">By revenue</span>
          </div>
          {data.bestSellingProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No product sales recorded in range.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-4 text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.bestSellingProducts.map((p) => (
                    <tr key={p.productId}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs font-mono text-slate-400">{p.sku}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {p.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatKSh(p.revenue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatKSh(p.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Low &amp; Out-of-Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
            >
              Adjust Stock
            </button>
          </div>
          {data.lowStockWatchlist.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <PackageCheck className="w-6 h-6 text-emerald-600" />
              <span>All tracked products are above their low-stock thresholds.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.lowStockWatchlist.map((item) => (
                <div
                  key={`${item.shopId}-${item.productId}`}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 truncate">{item.productName}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>{item.shopName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.sku}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                      {item.currentStock} {item.unitOfMeasure}
                    </div>
                    <div className="text-xs font-medium inline-flex items-center gap-1">
                      {item.status === 'out_of_stock' ? (
                        <span className="text-red-600 inline-flex items-center gap-1">
                          <PackageX className="w-3.5 h-3.5" />
                          Out of Stock
                        </span>
                      ) : (
                        <span className="text-amber-700 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Low (min {item.lowStockThreshold})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
