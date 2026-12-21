import { MapPin, Plus, Store } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { AssignedShop } from '../../types';

export const ShopsView: React.FC<{ onShopsUpdated: () => void }> = ({ onShopsUpdated }) => {
  const [shops, setShops] = useState<AssignedShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadShops = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ shops: AssignedShop[] }>('/api/manager/shops');
      setShops(res.shops);
    } catch (err: any) {
      setError(err?.message || 'Failed to load shops.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  const handleCreateOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await apiRequest(`/api/manager/shops/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: name.trim(), location: location.trim() }),
        });
      } else {
        await apiRequest('/api/manager/shops', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), location: location.trim() }),
        });
      }
      setName('');
      setLocation('');
      setEditingId(null);
      await loadShops();
      onShopsUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to save shop.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (shop: AssignedShop) => {
    try {
      await apiRequest(`/api/manager/shops/${shop.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !shop.isActive }),
      });
      await loadShops();
      onShopsUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to update shop status.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 self-start">
        <h2 className="text-base font-bold text-slate-900">
          {editingId ? 'Edit Shop' : 'Add New Shop'}
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Configure retail shop locations tracked in ShopTrack.
        </p>

        {error && (
          <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
            {error}
          </div>
        )}

        <form onSubmit={handleCreateOrUpdate} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Shop Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Embakasi Pet Supply"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Location / Address</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Outering Road Stall 12"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Save Changes' : 'Create Shop'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setLocation('');
                }}
                className="h-10 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Retail Shops ({shops.length})</h2>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading shops...</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {shops.map((shop) => (
              <div key={shop.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{shop.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{shop.location || 'No location specified'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={shop.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                        {shop.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(shop.id);
                      setName(shop.name);
                      setLocation(shop.location);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(shop)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      shop.isActive
                        ? 'border-red-200 text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    {shop.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
