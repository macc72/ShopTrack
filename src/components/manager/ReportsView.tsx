import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileEdit,
  FileSpreadsheet,
  TrendingDown,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import { exportReportsToCSV, exportReportsToPDF, formatKSh } from '../../lib/exportUtils';
import { ServerReport } from '../../types';

interface ReportsResponse {
  reports: ServerReport[];
  productPerformance: Array<{
    productId: number;
    name: string;
    sku: string;
    quantity: number;
    revenue: number;
    cogs: number;
    grossProfit: number;
  }>;
  decliningProducts: Array<{
    productId: number;
    name: string;
    sku: string;
    earlyQty: number;
    recentQty: number;
    changePct: number;
  }>;
}

export const ReportsView: React.FC<{ selectedShopId: number | null; initialMode?: 'summary' | 'closings' }> = ({
  selectedShopId,
  initialMode = 'summary',
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [periodPreset, setPeriodPreset] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('weekly');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(todayStr);
  const [viewMode, setViewMode] = useState<'summary' | 'closings'>(initialMode);
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Manager Authorized Report Correction Modal
  const [correctingReport, setCorrectingReport] = useState<ServerReport | null>(null);
  const [correctionQtys, setCorrectionQtys] = useState<Record<number, string>>({});
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setViewMode(initialMode);
  }, [initialMode]);

  const applyPreset = (preset: 'daily' | 'weekly' | 'monthly') => {
    setPeriodPreset(preset);
    const end = new Date();
    const start = new Date();
    if (preset === 'daily') {
      setStartDate(end.toISOString().slice(0, 10));
      setEndDate(end.toISOString().slice(0, 10));
    } else if (preset === 'weekly') {
      start.setDate(end.getDate() - 6);
      setStartDate(start.toISOString().slice(0, 10));
      setEndDate(end.toISOString().slice(0, 10));
    } else {
      start.setDate(end.getDate() - 29);
      setStartDate(start.toISOString().slice(0, 10));
      setEndDate(end.toISOString().slice(0, 10));
    }
  };

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedShopId) params.set('shopId', String(selectedShopId));
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await apiRequest<ReportsResponse>(`/api/manager/reports?${params.toString()}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, [selectedShopId, startDate, endDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const activeReports = useMemo(
    () => (data?.reports ?? []).filter((r) => r.status === 'synced'),
    [data]
  );

  const totals = useMemo(() => {
    let revenue = 0;
    let cogs = 0;
    let grossProfit = 0;
    let quantity = 0;
    for (const r of activeReports) {
      revenue += r.totalRevenue;
      cogs += r.totalCogs ?? 0;
      grossProfit += r.totalGrossProfit ?? 0;
      quantity += r.totalQuantity;
    }
    const distinctDays = Math.max(1, new Set(activeReports.map((r) => r.businessDate)).size);
    return {
      revenue,
      cogs,
      grossProfit,
      quantity,
      avgDailyRevenue: revenue / distinctDays,
    };
  }, [activeReports]);

  const openCorrectionModal = (report: ServerReport) => {
    setCorrectingReport(report);
    const qtys: Record<number, string> = {};
    report.lines.forEach((l) => {
      qtys[l.productId] = String(l.quantitySold);
    });
    setCorrectionQtys(qtys);
    setCorrectionNotes('');
    setError(null);
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingReport) return;
    setSavingCorrection(true);
    setError(null);
    try {
      const lines = Object.entries(correctionQtys)
        .map(([pid, q]) => ({ productId: Number(pid), quantitySold: Number(q) }))
        .filter((l) => Number.isFinite(l.quantitySold) && l.quantitySold > 0);

      await apiRequest(`/api/manager/reports/${correctingReport.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({ lines, notes: correctionNotes.trim() }),
      });
      setCorrectingReport(null);
      await loadReports();
    } catch (err: any) {
      setError(err?.message || 'Failed to create report correction.');
    } finally {
      setSavingCorrection(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                  periodPreset === preset ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPeriodPreset('custom');
              setStartDate(e.target.value);
            }}
            className="h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPeriodPreset('custom');
              setEndDate(e.target.value);
            }}
            className="h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mr-2">
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'summary' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sales Analytics
            </button>
            <button
              type="button"
              onClick={() => setViewMode('closings')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'closings' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Daily Closing Reports ({data?.reports.length ?? 0})
            </button>
          </div>

          <button
            type="button"
            disabled={!data || activeReports.length === 0}
            onClick={() =>
              exportReportsToCSV(
                activeReports,
                `shoptrack-${startDate}-to-${endDate}.csv`
              )
            }
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            disabled={!data || activeReports.length === 0}
            onClick={() =>
              exportReportsToPDF(
                activeReports,
                {
                  title: `${periodPreset.toUpperCase()} Report`,
                  dateRange: `${startDate} to ${endDate}`,
                  totalRevenue: totals.revenue,
                  totalCogs: totals.cogs,
                  totalGrossProfit: totals.grossProfit,
                },
                `shoptrack-${startDate}-to-${endDate}.pdf`
              )
            }
            className="h-9 px-3 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Revenue</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatKSh(totals.revenue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Cost of Goods Sold (COGS)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-700">
            {formatKSh(totals.cogs)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Gross Profit</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatKSh(totals.grossProfit)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Avg Daily Revenue</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-teal-800">
            {formatKSh(totals.avgDailyRevenue)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">{error}</div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading reports...
        </div>
      ) : viewMode === 'summary' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Sales by Product</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-3 text-right">Qty Sold</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-3 text-right">COGS</th>
                    <th className="py-2.5 px-4 text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.productPerformance ?? []).map((p) => (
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
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatKSh(p.cogs)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatKSh(p.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden self-start">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Products with Declining Sales</h2>
              <TrendingDown className="w-4 h-4 text-amber-600" />
            </div>
            {(data?.decliningProducts ?? []).length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No declining products detected across this period.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data!.decliningProducts.map((p) => (
                  <div key={p.productId} className="px-5 py-3 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {p.earlyQty} → {p.recentQty} units
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-bold text-red-600">
                      {p.changePct}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Daily Closing Reports List */
        <div className="space-y-3">
          {(data?.reports ?? []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No daily closing reports found for this filter.
            </div>
          ) : (
            data!.reports.map((rep) => {
              const isExpanded = expandedId === rep.id;
              return (
                <div key={rep.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : rep.id)}
                      className="text-left flex-1 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900">{rep.businessDate}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-semibold text-sm text-teal-800">{rep.shopNameSnapshot}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-600">Seller: {rep.sellerNameSnapshot}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-xs text-slate-400">ID {rep.id.slice(0, 8)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                        {rep.status === 'corrected' ? (
                          <span className="text-slate-500 font-medium">Superseded by Manager Correction</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Synced
                          </span>
                        )}
                        {rep.hasStockDiscrepancy && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Stock Discrepancy Flagged
                          </span>
                        )}
                        {rep.correctionOfReportId && (
                          <span className="text-teal-700 font-medium">
                            Correction of {rep.correctionOfReportId.slice(0, 8)}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-5">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Revenue</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {formatKSh(rep.totalRevenue)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">COGS</div>
                        <div className="font-mono tabular-nums text-sm text-slate-700">
                          {formatKSh(rep.totalCogs ?? 0)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Gross Profit</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-emerald-700">
                          {formatKSh(rep.totalGrossProfit ?? 0)}
                        </div>
                      </div>

                      {rep.status === 'synced' && (
                        <button
                          type="button"
                          onClick={() => openCorrectionModal(rep)}
                          className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileEdit className="w-3.5 h-3.5" />
                          <span>Authorize Correction</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2">Product</th>
                            <th className="py-2 text-right">Qty</th>
                            <th className="py-2 text-right">Price</th>
                            <th className="py-2 text-right">Cost</th>
                            <th className="py-2 text-right">Revenue</th>
                            <th className="py-2 text-right">Gross Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {rep.lines.map((l) => (
                            <tr key={l.id}>
                              <td className="py-2 font-medium text-slate-800">
                                {l.productNameSnapshot} <span className="font-mono text-slate-400">({l.skuSnapshot})</span>
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums">
                                {l.quantitySold} {l.unitSnapshot}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums">
                                {formatKSh(l.sellingPriceSnapshot)}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-slate-600">
                                {formatKSh(l.costPriceSnapshot ?? 0)}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums font-semibold">
                                {formatKSh(l.lineRevenue)}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums font-semibold text-emerald-700">
                                {formatKSh(l.lineGrossProfit ?? 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {rep.notes && (
                        <p className="mt-3 text-xs text-slate-600">
                          <strong>Notes:</strong> {rep.notes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Manager Authorized Correction Modal */}
      {correctingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Authorize Report Correction</h3>
                <p className="text-xs text-slate-500">
                  Original report {correctingReport.id.slice(0, 8)} remains preserved in history. A linked correction report and inventory delta will be recorded.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCorrectingReport(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={submitCorrection} className="mt-4 space-y-3">
              {correctingReport.lines.map((line) => (
                <div key={line.id} className="flex items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{line.productNameSnapshot}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      Original: {line.quantitySold} {line.unitSnapshot} @ {formatKSh(line.sellingPriceSnapshot)}
                    </div>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={correctionQtys[line.productId] ?? ''}
                    onChange={(e) =>
                      setCorrectionQtys((prev) => ({ ...prev, [line.productId]: e.target.value }))
                    }
                    className="w-24 h-9 px-2.5 text-sm font-mono text-right border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              ))}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Correction Reason</label>
                <input
                  type="text"
                  required
                  value={correctionNotes}
                  onChange={(e) => setCorrectionNotes(e.target.value)}
                  placeholder="e.g. Seller miscounted 2kg bags"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectingReport(null)}
                  className="h-10 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCorrection}
                  className="h-10 px-4 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingCorrection ? 'Applying...' : 'Save Authorized Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
