import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ServerReport } from '../types';

export function formatKSh(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return `KSh ${num.toLocaleString('en-KE', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function exportReportsToCSV(reports: ServerReport[], filename = 'shoptrack-sales-reports.csv'): void {
  const headers = [
    'Report ID',
    'Business Date',
    'Shop',
    'Seller',
    'Status',
    'Total Quantity',
    'Total Revenue (KSh)',
    'Total COGS (KSh)',
    'Gross Profit (KSh)',
    'Stock Discrepancy',
    'Submitted At',
    'Synced At',
  ];

  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = reports.map((r) => [
    r.id,
    r.businessDate,
    r.shopNameSnapshot,
    r.sellerNameSnapshot,
    r.status,
    r.totalQuantity,
    r.totalRevenue,
    r.totalCogs ?? 0,
    r.totalGrossProfit ?? 0,
    r.hasStockDiscrepancy ? 'Yes' : 'No',
    new Date(r.submittedAt).toISOString(),
    new Date(r.syncedAt).toISOString(),
  ]);

  const csvContent = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportReportsToPDF(
  reports: ServerReport[],
  summary: { title: string; dateRange: string; totalRevenue: number; totalCogs: number; totalGrossProfit: number },
  filename = 'shoptrack-sales-report.pdf'
): void {
  const doc = new jsPDF({ orientation: 'landscape' });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('ShopTrack — Sales & Gross Profit Report', 14, 16);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`${summary.title} · Period: ${summary.dateRange}`, 14, 23);

  doc.setFontSize(10);
  doc.setTextColor(15, 118, 110);
  doc.text(
    `Total Revenue: ${formatKSh(summary.totalRevenue)}   |   Total COGS: ${formatKSh(summary.totalCogs)}   |   Gross Profit: ${formatKSh(summary.totalGrossProfit)}`,
    14,
    30
  );

  autoTable(doc, {
    startY: 36,
    head: [['Date', 'Shop', 'Seller', 'Status', 'Qty Sold', 'Revenue', 'COGS', 'Gross Profit', 'Report ID']],
    body: reports.map((r) => [
      r.businessDate,
      r.shopNameSnapshot,
      r.sellerNameSnapshot,
      r.status,
      String(r.totalQuantity),
      formatKSh(r.totalRevenue),
      formatKSh(r.totalCogs ?? 0),
      formatKSh(r.totalGrossProfit ?? 0),
      r.id.slice(0, 8),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
  });

  doc.save(filename);
}
