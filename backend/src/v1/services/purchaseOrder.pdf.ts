import { PdfDoc, PAGE_W, PAGE_H, wrapText } from './miniPdf';
import { formatInr } from './purchaseOrder.utils';

export interface PoPdfData {
  poNumber: string;
  status: string;
  orderType: string;
  title?: string | null;
  issueDate?: Date | null;
  deliveryDate?: Date | null;
  paymentTerms?: string | null;
  notes?: string | null;
  subtotal: number;
  gstTotal: number;
  total: number;
  items: { description: string; unit?: string | null; quantity: number; unitPrice: number; gstPercent: number; gstAmount: number; total: number; subtotal: number }[];
  tender: { id: string; title: string };
  company: { name?: string | null; email?: string | null };
  vendor: { name?: string | null; email?: string | null };
}

const NAVY: [number, number, number] = [15, 23, 42];
const BLUE: [number, number, number] = [37, 99, 235];
const GREY: [number, number, number] = [100, 116, 139];
const LIGHT: [number, number, number] = [241, 245, 249];
const M = 40; // page margin
const W = PAGE_W - 2 * M;

const fmtDate = (d?: Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-';
const label = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const buildPurchaseOrderPdf = (po: PoPdfData): Buffer => {
  const doc = new PdfDoc();

  const header = () => {
    doc.rect(0, 0, PAGE_W, 78, { fill: NAVY });
    doc.text(M, 38, 'TenderVault', { size: 18, bold: true, color: [255, 255, 255] });
    doc.text(M, 56, 'Purchase Order', { size: 10, color: [191, 219, 254] });
    doc.text(M, 34, po.poNumber, { size: 16, bold: true, color: [255, 255, 255], align: 'right', width: W });
    doc.text(M, 52, label(po.status), { size: 10, bold: true, color: [191, 219, 254], align: 'right', width: W });
  };
  const watermark = () => {
    if (po.status === 'draft' || po.status === 'cancelled') {
      doc.text(120, 560, po.status === 'draft' ? 'DRAFT' : 'CANCELLED', { size: 96, bold: true, color: [232, 236, 241], angle: 40 });
    }
  };
  header();
  watermark();

  let y = 100;
  if (po.title) { doc.text(M, y, po.title, { size: 12, bold: true }); y += 20; }

  // Buyer / Vendor boxes
  const boxW = (W - 14) / 2;
  const party = (x: number, head: string, p: { name?: string | null; email?: string | null }) => {
    doc.rect(x, y, boxW, 62, { fill: LIGHT });
    doc.text(x + 10, y + 16, head, { size: 8, bold: true, color: GREY });
    wrapText(p.name || '-', boxW - 20, 11, true).slice(0, 2).forEach((l, i) => doc.text(x + 10, y + 32 + i * 13, l, { size: 11, bold: true }));
    if (p.email) doc.text(x + 10, y + 56, p.email, { size: 9, color: GREY });
  };
  party(M, 'BUYER (ORDERED BY)', po.company);
  party(M + boxW + 14, 'VENDOR (SUPPLIER)', po.vendor);
  y += 76;

  // Meta grid
  const meta: [string, string][] = [
    ['Issue date', fmtDate(po.issueDate)],
    ['Delivery date', fmtDate(po.deliveryDate)],
    ['Order type', label(po.orderType)],
    ['Tender', po.tender.title],
  ];
  const cw = W / 4;
  meta.forEach(([k, v], i) => {
    const x = M + i * cw;
    doc.text(x, y + 8, k.toUpperCase(), { size: 7.5, bold: true, color: GREY });
    wrapText(v, cw - 10, 9.5).slice(0, 2).forEach((l, j) => doc.text(x, y + 22 + j * 11, l, { size: 9.5 }));
  });
  y += 52;
  doc.line(M, y - 6, M + W, y - 6);

  // Items table
  const cols = [
    { h: '#', w: 22, a: 'left' as const },
    { h: 'Description', w: 190, a: 'left' as const },
    { h: 'Unit', w: 40, a: 'left' as const },
    { h: 'Qty', w: 45, a: 'right' as const },
    { h: 'Unit price', w: 72, a: 'right' as const },
    { h: 'GST %', w: 38, a: 'right' as const },
    { h: 'Amount (Rs.)', w: W - 22 - 190 - 40 - 45 - 72 - 38, a: 'right' as const },
  ];
  const tableHead = () => {
    doc.rect(M, y, W, 20, { fill: NAVY });
    let x = M;
    cols.forEach((c) => {
      doc.text(x + 5, y + 13.5, c.h, { size: 8.5, bold: true, color: [255, 255, 255], align: c.a, width: c.w - 10 });
      x += c.w;
    });
    y += 20;
  };
  tableHead();

  const FOOT = PAGE_H - 60;
  const newPage = () => { doc.addPage(); header(); watermark(); y = 100; tableHead(); };

  po.items.forEach((it, idx) => {
    const lines = wrapText(it.description, cols[1].w - 10, 9);
    const h = Math.max(22, lines.length * 11.5 + 10);
    if (y + h > FOOT) newPage();
    if (idx % 2 === 1) doc.rect(M, y, W, h, { fill: [248, 250, 252] });
    const cells = [
      String(idx + 1), '', it.unit || '-', String(it.quantity), formatInr(it.unitPrice), String(it.gstPercent), formatInr(it.total),
    ];
    let x = M;
    cols.forEach((c, i) => {
      if (i !== 1) doc.text(x + 5, y + 14, cells[i], { size: 9, align: c.a, width: c.w - 10 });
      x += c.w;
    });
    lines.forEach((l, i) => doc.text(M + cols[0].w + 5, y + 14 + i * 11.5, l, { size: 9 }));
    y += h;
    doc.line(M, y, M + W, y, [226, 232, 240], 0.5);
  });

  // Totals
  if (y + 90 > FOOT) newPage();
  y += 14;
  const tx = M + W - 220;
  const row = (k: string, v: string, bold = false) => {
    doc.text(tx, y, k, { size: bold ? 11 : 9.5, bold, color: bold ? NAVY : GREY });
    doc.text(tx, y, v, { size: bold ? 11 : 9.5, bold, align: 'right', width: 220 });
    y += bold ? 18 : 15;
  };
  row('Subtotal', `Rs. ${formatInr(po.subtotal)}`);
  row('Total GST', `Rs. ${formatInr(po.gstTotal)}`);
  doc.line(tx, y - 8, tx + 220, y - 8, BLUE, 1);
  y += 4;
  row('Grand total', `Rs. ${formatInr(po.total)}`, true);

  // Terms & notes
  const block = (head: string, text?: string | null) => {
    if (!text) return;
    const lines = wrapText(text, W, 9);
    if (y + 30 > FOOT) newPage();
    y += 10;
    doc.text(M, y, head.toUpperCase(), { size: 8, bold: true, color: GREY });
    y += 13;
    lines.forEach((l) => {
      if (y > FOOT) { newPage(); }
      doc.text(M, y, l, { size: 9 });
      y += 11.5;
    });
  };
  block('Payment terms', po.paymentTerms);
  block('Notes', po.notes);

  // Signatures
  if (y + 70 > FOOT) newPage();
  y = Math.max(y + 40, Math.min(FOOT - 30, y + 40));
  doc.line(M, y, M + 180, y, GREY);
  doc.line(M + W - 180, y, M + W, y, GREY);
  doc.text(M, y + 12, 'Authorised signatory (Buyer)', { size: 8.5, color: GREY });
  doc.text(M + W - 180, y + 12, 'Accepted by (Vendor)', { size: 8.5, color: GREY });

  const total = doc.pageCount;
  for (let i = 0; i < total; i++) {
    doc.onPage(i, () => {
      doc.line(M, PAGE_H - 40, M + W, PAGE_H - 40);
      doc.text(M, PAGE_H - 28, `${po.poNumber}  |  Generated by TenderVault`, { size: 8, color: GREY });
      doc.text(M, PAGE_H - 28, `Page ${i + 1} of ${total}`, { size: 8, color: GREY, align: 'right', width: W });
    });
  }
  return doc.toBuffer({ title: `Purchase Order ${po.poNumber}`, author: po.company.name ?? 'TenderVault' });
};
