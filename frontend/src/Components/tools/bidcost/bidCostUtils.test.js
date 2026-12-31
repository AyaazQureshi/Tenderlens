// Run with:  node --test src/Components/tools/bidcost/bidCostUtils.test.js   (from /frontend)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseField, parseForm, validateName, calculate, reservePriceOf, compareWithReserve,
  formatLakh, formatRupees, formFromInputs, payloadFromForm, isDirty, emptyForm,
} from "./bidCostUtils.js";

const vals = (o = {}) => ({
  materialCost: null, labourCost: null, transportCost: null, equipmentCost: null, otherExpenses: null,
  overheadPercent: null, profitPercent: null, gstPercent: null, ...o,
});

test("calculate: worked example matches hand calculation", () => {
  const r = calculate(vals({
    materialCost: 40, labourCost: 20, transportCost: 5, equipmentCost: 10, otherExpenses: 5,
    overheadPercent: 10, profitPercent: 15, gstPercent: 18,
  }));
  assert.equal(r.directCost, 80);
  assert.equal(r.overheadAmount, 8);
  assert.equal(r.totalCost, 88);
  assert.equal(r.profitAmount, 13.2);
  assert.equal(r.bidBeforeGst, 101.2);
  assert.equal(r.gstAmount, 18.216);
  assert.equal(r.finalBid, 119.416);
  assert.equal(r.markupOnCostPercent, 15);
  assert.equal(r.marginOnPricePercent, 13.043478);
});

test("calculate: blank optional percentages are not defaulted (no invented GST/overhead/profit)", () => {
  const r = calculate(vals({ materialCost: 100 }));
  assert.equal(r.directCost, 100);
  assert.equal(r.overheadAmount, 0);
  assert.equal(r.profitAmount, 0);
  assert.equal(r.gstAmount, 0);
  assert.equal(r.finalBid, 100);
  assert.equal(r.gstEntered, false);
  assert.equal(r.overheadEntered, false);
  assert.equal(r.profitEntered, false);
  assert.equal(r.markupOnCostPercent, null);
});

test("calculate: an explicit 0% GST is 'entered', a blank one is not", () => {
  assert.equal(calculate(vals({ materialCost: 10, gstPercent: 0 })).gstEntered, true);
  assert.equal(calculate(vals({ materialCost: 10 })).gstEntered, false);
});

test("calculate: all blank gives zeros and no margin", () => {
  const r = calculate(vals());
  assert.equal(r.finalBid, 0);
  assert.equal(r.marginOnPricePercent, null);
  assert.equal(r.hasCosts, false);
  assert.equal(r.missingCosts.length, 5);
});

test("calculate: no floating-point drift on 0.1 + 0.2 style inputs", () => {
  const r = calculate(vals({ materialCost: 0.1, labourCost: 0.2 }));
  assert.equal(r.directCost, 0.3);
});

test("parseField: blank is not entered; commas and ₹ tolerated", () => {
  assert.deepEqual(parseField("materialCost", ""), { value: null, error: null });
  assert.deepEqual(parseField("materialCost", "   "), { value: null, error: null });
  assert.equal(parseField("materialCost", "₹ 1,250.5").value, 1250.5);
  assert.equal(parseField("materialCost", ".5").value, 0.5);
});

test("parseField: rejects negatives, junk, NaN/Infinity, and absurd sizes", () => {
  assert.match(parseField("labourCost", "-1").error, /cannot be negative/);
  assert.match(parseField("labourCost", "abc").error, /must be a number/);
  assert.match(parseField("labourCost", "NaN").error, /must be a number/);
  assert.match(parseField("labourCost", "Infinity").error, /must be a number/);
  assert.match(parseField("labourCost", "1e999").error, /valid number/);
  assert.match(parseField("labourCost", "1.2.3").error, /must be a number/);
  assert.match(parseField("labourCost", "99999999").error, /too large/);
});

test("parseField: percentage bounds are 0–100", () => {
  assert.equal(parseField("gstPercent", "0").value, 0);
  assert.equal(parseField("gstPercent", "100").value, 100);
  assert.match(parseField("gstPercent", "100.01").error, /more than 100%/);
  assert.match(parseField("overheadPercent", "-5").error, /cannot be negative/);
  assert.match(parseField("profitPercent", "150").error, /more than 100%/);
});

test("parseForm collects every error and leaves failed fields null", () => {
  const f = { ...emptyForm(), materialCost: "-3", gstPercent: "abc", labourCost: "5" };
  const { values, errors } = parseForm(f);
  assert.deepEqual(Object.keys(errors).sort(), ["gstPercent", "materialCost"]);
  assert.equal(values.materialCost, null);
  assert.equal(values.labourCost, 5);
});

test("validateName", () => {
  assert.ok(validateName("  "));
  assert.ok(validateName("x".repeat(81)));
  assert.equal(validateName("Aggressive"), null);
});

test("reservePriceOf only reads the tender's own cost", () => {
  assert.equal(reservePriceOf({ cost: 250 }), 250);
  assert.equal(reservePriceOf({ cost: "250" }), 250);
  assert.equal(reservePriceOf({ cost: 0 }), null);
  assert.equal(reservePriceOf({ cost: null }), null);
  assert.equal(reservePriceOf({}), null);
  assert.equal(reservePriceOf(null), null);
  assert.equal(reservePriceOf({ cost: -4 }), null);
  assert.equal(reservePriceOf({ cost: "abc" }), null);
});

test("compareWithReserve: exceeds / within / equal / unavailable", () => {
  assert.equal(compareWithReserve(120, 100).status, "exceeds");
  assert.equal(compareWithReserve(120, 100).difference, 20);
  assert.equal(compareWithReserve(120, 100).differencePercent, 20);
  assert.equal(compareWithReserve(80, 100).status, "within");
  assert.equal(compareWithReserve(80, 100).difference, -20);
  assert.equal(compareWithReserve(100, 100).status, "equal");
  assert.equal(compareWithReserve(100, null).status, "no-reserve");
  assert.equal(compareWithReserve(100, 0).status, "no-reserve");
  assert.equal(compareWithReserve(0, 100).status, "no-input");
});

test("formatting", () => {
  assert.equal(formatLakh(12.5), "₹ 12.50 L");
  assert.equal(formatLakh(NaN), "—");
  assert.equal(formatRupees(12.5), "₹ 12,50,000");
  assert.equal(formatRupees(0.000001), "₹ 0");
});

test("form <-> scenario round trip keeps blanks as null, never 0", () => {
  const inputs = vals({ materialCost: 12.5, gstPercent: 0 });
  const form = formFromInputs(inputs);
  assert.equal(form.materialCost, "12.5");
  assert.equal(form.gstPercent, "0");
  assert.equal(form.labourCost, "");
  const payload = payloadFromForm(form, "  Base case ", "n");
  assert.equal(payload.name, "Base case");
  assert.equal(payload.labourCost, null);
  assert.equal(payload.gstPercent, 0);
});

test("isDirty", () => {
  const scenario = { name: "A", notes: "", inputs: vals({ materialCost: 10 }) };
  assert.equal(isDirty(emptyForm(), "", "", null), false);
  assert.equal(isDirty({ ...emptyForm(), materialCost: "1" }, "", "", null), true);
  assert.equal(isDirty(formFromInputs(scenario.inputs), "A", "", scenario), false);
  assert.equal(isDirty({ ...formFromInputs(scenario.inputs), materialCost: "10.0" }, "A", "", scenario), false);
  assert.equal(isDirty({ ...formFromInputs(scenario.inputs), materialCost: "11" }, "A", "", scenario), true);
  assert.equal(isDirty(formFromInputs(scenario.inputs), "B", "", scenario), true);
});
