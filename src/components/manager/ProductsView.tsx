import { Edit3, Plus, Power, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { formatKSh } from '../../lib/exportUtils';
import { AssignedShop, CategoryItem, ManagerProduct } from '../../types';

const UNITS = ['Piece', 'Kilogram', 'Gram', 'Litre', 'Packet', 'Bag', 'Box'];

export const ProductsView: React.FC<{ shops: AssignedShop[] }> = ({ shops }) => {
  const [products, setProducts] = useState<ManagerProduct[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');

  // Create/Edit Product Modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ManagerProduct | null>(null);
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formCatId, setFormCatId] = useState('');
  const [formUnit, setFormUnit] = useState('Piece');
  const [formCost, setFormCost] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formThreshold, setFormThreshold] = useState('5');
  const [formDesc, setFormDesc] = useState('');
  const [assignShopsMap, setAssignShopsMap] = useState<Record<number, { enabled: boolean; openingStock: string }>>({});

  // Shop-specific pricing/config modal
  const [configProduct, setConfigProduct] = useState<ManagerProduct | null>(null);
  const [shopEdits, setShopEdits] = useState<
    Record<
      number,
      { sellingPrice: string; purchaseCost: string; lowStockThreshold: string; openingStock: string; isAvailable: boolean }
    >
  >({});

  // New Category inline modal
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showCatInput, setShowCatInput] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        apiRequest<{ products: ManagerProduct[] }>('/api/manager/products'),
        apiRequest<{ categories: CategoryItem[] }>('/api/manager/categories'),
      ]);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
    } catch (err: any) {
      setError(err?.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormSku('');
    setFormCatId(categories[0]?.id ? String(categories[0].id) : '');
    setFormUnit('Piece');
    setFormCost('');
    setFormPrice('');
    setFormThreshold('5');
    setFormDesc('');
    const initialMap: Record<number, { enabled: boolean; openingStock: string }> = {};
    shops.forEach((s) => {
      initialMap[s.id] = { enabled: s.isActive, openingStock: '0' };
    });
    setAssignShopsMap(initialMap);
    setError(null);
    setShowProductModal(true);
  };

  const openEditModal = (p: ManagerProduct) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormSku(p.sku);
    setFormCatId(p.categoryId ? String(p.categoryId) : '');
    setFormUnit(p.unitOfMeasure);
    setFormCost(String(p.defaultPurchaseCost));
    setFormPrice(String(p.defaultSellingPrice));
    setFormThreshold(String(p.defaultLowStockThreshold));
    setFormDesc(p.description || '');
    setError(null);
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingProduct) {
        await apiRequest(`/api/manager/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName.trim(),
            categoryId: formCatId ? Number(formCatId) : null,
            unitOfMeasure: formUnit,
            description: formDesc.trim(),
            defaultPurchaseCost: Number(formCost) || 0,
            defaultSellingPrice: Number(formPrice) || 0,
            defaultLowStockThreshold: Number(formThreshold) || 5,
          }),
        });
      } else {
        const shopAssignments = shops.map((s) => ({
          shopId: s.id,
          enabled: assignShopsMap[s.id]?.enabled ?? false,
          sellingPrice: Number(formPrice) || 0,
          purchaseCost: Number(formCost) || 0,
          openingStock: Number(assignShopsMap[s.id]?.openingStock || '0') || 0,
          lowStockThreshold: Number(formThreshold) || 5,
        }));

        await apiRequest('/api/manager/products', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            sku: formSku.trim(),
            categoryId: formCatId ? Number(formCatId) : null,
            unitOfMeasure: formUnit,
            description: formDesc.trim(),
            defaultPurchaseCost: Number(formCost) || 0,
            defaultSellingPrice: Number(formPrice) || 0,
            defaultLowStockThreshold: Number(formThreshold) || 5,
            shopAssignments,
          }),
        });
      }
      setShowProductModal(false);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const toggleProductActive = async (p: ManagerProduct) => {
    await apiRequest(`/api/manager/products/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    await loadData();
  };

  const openShopConfigModal = (p: ManagerProduct) => {
    setConfigProduct(p);
    const edits: typeof shopEdits = {};
    for (const s of shops) {
      const existing = p.shopConfigs.find((c) => c.shopId === s.id);
      edits[s.id] = {
        sellingPrice: String(existing?.sellingPrice ?? p.defaultSellingPrice),
        purchaseCost: String(existing?.purchaseCost ?? p.defaultPurchaseCost),
        lowStockThreshold: String(existing?.lowStockThreshold ?? p.defaultLowStockThreshold),
        openingStock: '0',
        isAvailable: existing ? existing.isAvailable : false,
      };
    }
    setShopEdits(edits);
    setError(null);
  };

  const saveShopConfigForShop = async (shopId: number) => {
    if (!configProduct) return;
    const ed = shopEdits[shopId];
    if (!ed) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/api/manager/shop-products', {
        method: 'PUT',
        body: JSON.stringify({
          shopId,
          productId: configProduct.id,
          sellingPrice: Number(ed.sellingPrice),
          purchaseCost: Number(ed.purchaseCost),
          lowStockThreshold: Number(ed.lowStockThreshold),
          openingStock: Number(ed.openingStock || '0'),
          isAvailable: ed.isAvailable,
        }),
      });
      await loadData();
      // Refresh configProduct reference
      const prodRes = await apiRequest<{ products: ManagerProduct[] }>('/api/manager/products');
      const updated = prodRes.products.find((pr) => pr.id === configProduct.id) ?? null;
      setConfigProduct(updated);
    } catch (err: any) {
      setError(err?.message || 'Failed to save shop configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await apiRequest('/api/manager/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      setNewCategoryName('');
      setShowCatInput(false);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to add category.');
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'All' && p.categoryName !== catFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    });
  }, [products, search, catFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or SKU..."
              className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-teal-600 focus:outline-none"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCatInput(!showCatInput)}
            className="h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>New Category</span>
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="h-10 px-4 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {showCatInput && (
        <form onSubmit={handleAddCategory} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Category name (e.g. Animal Feeds)"
            className="flex-1 max-w-xs h-9 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none"
            required
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Add Category
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading product catalog...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Category · Unit</th>
                  <th className="py-3 px-3 text-right">Default Cost</th>
                  <th className="py-3 px-3 text-right">Default Price</th>
                  <th className="py-3 px-3">Shop Assignments</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className={!p.isActive ? 'opacity-55 bg-slate-50/50' : 'hover:bg-slate-50/70'}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {p.sku} {!p.isActive && '· Inactive'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {p.categoryName} · {p.unitOfMeasure}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatKSh(p.defaultPurchaseCost)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatKSh(p.defaultSellingPrice)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {p.shopConfigs.filter((c) => c.isAvailable).length} of {shops.length} shops
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openShopConfigModal(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-xs font-medium text-teal-800 hover:bg-teal-100 cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Shop Prices</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleProductActive(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        title={p.isActive ? 'Deactivate product' : 'Reactivate product'}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{p.isActive ? 'Deactivate' : 'Enable'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit Product' : 'Create New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Dog Food 10kg"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU / Code</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingProduct}
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="e.g. DF-10KG"
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={formCatId}
                    onChange={(e) => setFormCatId(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit of Measure</label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Purchase Cost</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Low-Stock Min</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {!editingProduct && (
                <div className="pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Assign to Shops &amp; Set Opening Stock
                  </div>
                  <div className="space-y-2">
                    {shops.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                      >
                        <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={assignShopsMap[s.id]?.enabled ?? false}
                            onChange={(e) =>
                              setAssignShopsMap((prev) => ({
                                ...prev,
                                [s.id]: { ...prev[s.id], enabled: e.target.checked },
                              }))
                            }
                            className="rounded border-slate-300 text-teal-700"
                          />
                          <span>{s.name}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500">Opening Qty:</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            disabled={!assignShopsMap[s.id]?.enabled}
                            value={assignShopsMap[s.id]?.openingStock ?? '0'}
                            onChange={(e) =>
                              setAssignShopsMap((prev) => ({
                                ...prev,
                                [s.id]: { ...prev[s.id], openingStock: e.target.value },
                              }))
                            }
                            className="w-20 h-8 px-2 text-xs font-mono text-right border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shop-Specific Price / Cost / Availability Modal */}
      {configProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{configProduct.name} — Shop Pricing</h3>
                <p className="text-xs text-slate-500">
                  Changes apply to future sales only and are recorded in the audit log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigProduct(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                {error}
              </div>
            )}

            <div className="mt-4 space-y-3">
              {shops.map((s) => {
                const ed = shopEdits[s.id];
                const existing = configProduct.shopConfigs.find((c) => c.shopId === s.id);
                if (!ed) return null;
                return (
                  <div key={s.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-sm text-slate-900">{s.name}</span>
                        {existing && (
                          <span className="ml-2 text-xs font-mono text-slate-500">
                            · Stock: {existing.currentStock} {configProduct.unitOfMeasure}
                          </span>
                        )}
                      </div>
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ed.isAvailable}
                          onChange={(e) =>
                            setShopEdits((prev) => ({
                              ...prev,
                              [s.id]: { ...prev[s.id], isAvailable: e.target.checked },
                            }))
                          }
                        />
                        <span>Available for Sale</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Selling Price (KSh)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={ed.sellingPrice}
                          onChange={(e) =>
                            setShopEdits((prev) => ({
                              ...prev,
                              [s.id]: { ...prev[s.id], sellingPrice: e.target.value },
                            }))
                          }
                          className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Purchase Cost (KSh)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={ed.purchaseCost}
                          onChange={(e) =>
                            setShopEdits((prev) => ({
                              ...prev,
                              [s.id]: { ...prev[s.id], purchaseCost: e.target.value },
                            }))
                          }
                          className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Low-Stock Min</label>
                        <input
                          type="number"
                          step="0.1"
                          value={ed.lowStockThreshold}
                          onChange={(e) =>
                            setShopEdits((prev) => ({
                              ...prev,
                              [s.id]: { ...prev[s.id], lowStockThreshold: e.target.value },
                            }))
                          }
                          className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      {!existing && (
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Opening Stock</label>
                          <input
                            type="number"
                            step="any"
                            value={ed.openingStock}
                            onChange={(e) =>
                              setShopEdits((prev) => ({
                                ...prev,
                                [s.id]: { ...prev[s.id], openingStock: e.target.value },
                              }))
                            }
                            className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                      <div className="flex items-end">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => saveShopConfigForShop(s.id)}
                          className="w-full h-9 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          Save {s.name.split(' ')[0]}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
