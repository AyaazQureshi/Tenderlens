// Run with:  node --test src/Components/purchaseOrders/poUtils.test.js   (from /frontend)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeTotals, formatInr, emptyForm, validateForm, payloadFromForm, formFromPo, toDateInput, validateDelivery, formatPercent,
} from "./poUtils.js";

test("totals: GST per line, grand total, blanks count as zero", () => {
  const t = computeTotals([
    { quantity: "2", unitPrice: "50000", gstPercent: "18" },
    { quantity: "1", unitPrice: "1000.5", gstPercent: "5" },
    { quantity: "", unitPrice: "", gstPercent: "" },
  ]);
  assert.equal(t.subtotal, 101000.5);
  assert.equal(t.gstTotal, 18050.03);
  assert.equal(t.total, 119050.53);
  assert.equal(t.lines[2].total, 0);
});

test("formatInr uses Indian grouping", () => {
  assert.equal(formatInr(1234567.5), "12,34,567.50");
  assert.equal(formatInr(0), "0.00");
  assert.equal(formatInr(NaN), "0.00");
});

test("validateForm flags missing/invalid fields", () => {
  const f = emptyForm();
  const r = validateForm(f);
  assert.equal(r.valid, false);
  assert.ok(r.top.tenderId);
  assert.ok(r.items[0].description);
  assert.ok(r.items[0].unitPrice);
  const ok = { ...f, tenderId: "a".repeat(24), items: [{ description: "X", unit: "", quantity: "2", unitPrice: "10", gstPercent: "18" }] };
  assert.equal(validateForm(ok).valid, true);
  assert.ok(validateForm({ ...ok, issueDate: "2026-12-01", deliveryDate: "2026-11-01" }).top.deliveryDate);
  assert.ok(validateForm({ ...ok, items: [{ ...ok.items[0], gstPercent: "101" }] }).items[0].gstPercent);
});

test("payloadFromForm converts strings to numbers and blanks to null", () => {
  const p = payloadFromForm({
    tenderId: "t", orderType: "service", title: " ", issueDate: "", deliveryDate: "2026-12-01", paymentTerms: "", notes: "n",
    items: [{ description: " Work ", unit: "", quantity: "3", unitPrice: "10.5", gstPercent: "0" }],
  });
  assert.deepEqual(p.items[0], { description: "Work", unit: null, quantity: 3, unitPrice: 10.5, gstPercent: 0 });
  assert.equal(p.title, null);
  assert.equal(p.issueDate, null);
  assert.equal(payloadFromForm({ ...emptyForm("x") }, { includeTender: false }).tenderId, undefined);
});

test("formFromPo round-trips and date input is UTC-safe", () => {
  assert.equal(toDateInput("2026-11-01T00:00:00.000Z"), "2026-11-01");
  const f = formFromPo({ tenderId: "t", orderType: "product", items: [{ description: "A", quantity: 2, unitPrice: 5, gstPercent: 12 }] });
  assert.equal(f.items[0].quantity, "2");
  assert.equal(f.title, "");
});

test("validateDelivery: needs a date and at least one quantity within what remains", () => {
  const items = [{ remainingQty: 5 }, { remainingQty: 0.3 }];
  assert.equal(validateDelivery({ deliveredAt: "2026-10-01", notes: "", qty: {} }, items).errors.lines.length > 0, true);
  const ok = validateDelivery({ deliveredAt: "2026-10-01", notes: "", qty: { 0: "5", 1: "" } }, items);
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.lines, [{ itemIndex: 0, quantity: 5 }]);
  assert.ok(validateDelivery({ deliveredAt: "2026-10-01", notes: "", qty: { 0: "5.5" } }, items).errors.qty[0]);
  assert.ok(validateDelivery({ deliveredAt: "2026-10-01", notes: "", qty: { 0: "0" } }, items).errors.qty[0]);
  assert.ok(validateDelivery({ deliveredAt: "", notes: "", qty: { 0: "1" } }, items).errors.deliveredAt);
  assert.ok(validateDelivery({ deliveredAt: "2099-01-01", notes: "", qty: { 0: "1" } }, items).errors.deliveredAt);
  assert.equal(formatPercent(76.04), "76%");
});
