import { AlertTriangle, ArrowDownUp, History, PackageCheck, PackagePlus, PackageX, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { formatKSh } from '../../lib/exportUtils';
import { AssignedShop, InventoryItem, InventoryMovementItem } from '../../types';

export const InventoryView: React.FC<{ shops: AssignedShop[]; selectedShopId: number | null; initialSubTab?: 'stock' | 'adjust' | 'history' }> = ({
  shops,
  selectedShopId,
  initialSubTab = 'stock',
}) => {
  const [subTab, setSubTab] = useState<'stock' | 'adjust' | 'history'>(initialSubTab);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  // Stock Receiving & Adjustment Form
  const [adjShopId, setAdjShopId] = useState<number>(() => selectedShopId ?? shops[0]?.id ?? 0);
  const [adjProductId, setAdjProductId] = useState<string>('');
  const [adjType, setAdjType] = useState<string>('stock_received');
  const [adjDirection, setAdjDirection] = useState<'in' | 'out'>('in');
  const [adjQuantity, setAdjQuantity] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (selectedShopId) setAdjShopId(selectedShopId);
  }, [selectedShopId]);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedShopId) params.set('shopId', String(selectedShopId));
      const res = await apiRequest<{ inventory: InventoryItem[]; movements: InventoryMovementItem[] }>(
        `/api/manager/inventory?${params.toString()}`
      );
      setInventory(res.inventory);
      setMovements(res.movements);
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to load inventory.' });
    } finally {
      setLoading(false);
    }
  }, [selectedShopId]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const productsForSelectedAdjShop = useMemo(() => {
    return inventory.filter((i) => i.shopId === adjShopId && i.productIsActive);
  }, [inventory, adjShopId]);

  useEffect(() => {
    if (productsForSelectedAdjShop.length > 0 && !productsForSelectedAdjShop.some((p) => String(p.productId) === adjProductId)) {
      setAdjProductId(String(productsForSelectedAdjShop[0].productId));
    }
  }, [productsForSelectedAdjShop, adjProductId]);

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (statusFilter !== 'all' && item.stockStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        item.productName.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.shopName.toLowerCase().includes(q)
      );
    });
  }, [inventory, search, statusFilter]);

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(adjQuantity);
    if (!adjShopId || !adjProductId || !Number.isFinite(qty) || qty <= 0) return;

    setSaving(true);
    setMessage(null);
    try {
      await apiRequest('/api/manager/stock-adjustments', {
        method: 'POST',
        body: JSON.stringify({
          shopId: adjShopId,
          productId: Number(adjProductId),
          quantity: qty,
          adjustmentType: adjType,
          direction: adjDirection,
          reason: adjReason.trim(),
        }),
      });
      setAdjQuantity('');
      setAdjReason('');
      setMessage({ type: 'success', text: 'Stock balance and movement ledger updated.' });
      await loadInventory();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to record stock adjustment.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'stock' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock Balances ({inventory.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('adjust')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'adjust' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PackagePlus className="w-3.5 h-3.5" />
            <span>Receive &amp; Adjust Stock</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Movement History ({movements.length})</span>
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {subTab === 'stock' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product, SKU, or shop..."
                className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { key: 'all', label: 'All' },
                { key: 'in_stock', label: 'In Stock' },
                { key: 'low_stock', label: 'Low Stock' },
                { key: 'out_of_stock', label: 'Out of Stock' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStatusFilter(opt.key as typeof statusFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                    statusFilter === opt.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading inventory...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">Shop</th>
                      <th className="py-3 px-3 text-right">Current Stock</th>
                      <th className="py-3 px-3 text-right">Min Threshold</th>
                      <th className="py-3 px-3 text-right">Cost Value</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInventory.map((item) => (
                      <tr key={item.shopProductId} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.productName}</div>
                          <div className="text-xs font-mono text-slate-500">
                            {item.sku} · {item.unitOfMeasure}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-slate-700">{item.shopName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {item.currentStock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                          {item.lowStockThreshold}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatKSh(Math.max(0, item.currentStock) * item.purchaseCost)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          {item.stockStatus === 'out_of_stock' ? (
                            <span className="inline-flex items-center gap-1 text-red-600">
                              <PackageX className="w-3.5 h-3.5" />
                              Out of Stock
                            </span>
                          ) : item.stockStatus === 'low_stock' ? (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Low Stock
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <PackageCheck className="w-3.5 h-3.5" />
                              In Stock
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'adjust' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <ArrowDownUp className="w-5 h-5 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">Receive Stock or Record Adjustment</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Every stock update creates an immutable movement entry and audit trail.
          </p>

          <form onSubmit={handleAdjustmentSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Shop</label>
                <select
                  value={adjShopId}
                  onChange={(e) => setAdjShopId(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
                <select
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                >
                  {productsForSelectedAdjShop.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.productName} (Current: {p.currentStock} {p.unitOfMeasure})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Movement Reason</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="stock_received">New Stock Received (+)</option>
                  <option value="damaged">Damaged Goods (-)</option>
                  <option value="expired">Expired Goods (-)</option>
                  <option value="lost">Lost / Shrinkage (-)</option>
                  <option value="stock_correction">Stock Correction (+/-)</option>
                  <option value="opening_inventory">Opening Inventory (+)</option>
                </select>
              </div>

              {adjType === 'stock_correction' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Direction</label>
                  <select
                    value={adjDirection}
                    onChange={(e) => setAdjDirection(e.target.value as 'in' | 'out')}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="in">Increase (+)</option>
                    <option value="out">Decrease (-)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  required
                  value={adjQuantity}
                  onChange={(e) => setAdjQuantity(e.target.value)}
                  placeholder="0"
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes / Delivery Reference</label>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="e.g. Supplier invoice #408, or physical stock count"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Recording...' : 'Record Stock Movement'}
            </button>
          </form>
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-3">Shop</th>
                  <th className="py-3 px-3">Product</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3 text-right">Change</th>
                  <th className="py-3 px-3 text-right">Prev → New</th>
                  <th className="py-3 px-3">By</th>
                  <th className="py-3 px-4">Reference / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{m.shopName}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-slate-900">{m.productName}</span>
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-700">{m.movementType.replace(/_/g, ' ')}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                        m.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {m.previousStock} → {m.newStock}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{m.userNameSnapshot}</td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-xs truncate">
                      {m.reason} ({m.referenceId.slice(0, 8)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
