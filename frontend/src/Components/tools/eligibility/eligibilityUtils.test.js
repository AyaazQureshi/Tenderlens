// Run with:  node --test src/Components/tools/eligibility/eligibilityUtils.test.js   (from /frontend)
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyForm, formFromProfile, profileFromForm, validateForm, sortItems, sourceLabel, formatLakhText } from "./eligibilityUtils.js";

test("empty form -> payload keeps unanswered answers as null (never defaults to yes/no/0)", () => {
  const p = profileFromForm(emptyForm("Acme"));
  assert.equal(p.companyName, "Acme");
  assert.equal(p.gstRegistered, null);
  assert.equal(p.msmeRegistered, null);
  assert.equal(p.yearsExperience, null);
  assert.equal(p.annualTurnoverLakh, null);
  assert.equal(p.registrationType, null);
  assert.deepEqual(p.certifications, []);
});

test("explicit zero and 'no' are kept (they are answers)", () => {
  const f = { ...emptyForm("A"), yearsExperience: "0", annualTurnoverLakh: "0", gstRegistered: "no", msmeRegistered: "yes" };
  const p = profileFromForm(f);
  assert.equal(p.yearsExperience, 0);
  assert.equal(p.annualTurnoverLakh, 0);
  assert.equal(p.gstRegistered, false);
  assert.equal(p.msmeRegistered, true);
});

test("profile <-> form round trip", () => {
  const profile = {
    companyName: "Acme", registrationType: "llp", registrationNumber: "AAB-1234", registrationDate: "2015-04-01", registeredState: "Gujarat",
    yearsExperience: 8, annualTurnoverLakh: 250.5, gstRegistered: true, gstNumber: "27ABCDE1234F1Z5", panNumber: "ABCDE1234F",
    msmeRegistered: false, udyamNumber: null,
    certifications: [{ name: "ISO 9001", number: null, validTill: "2027-01-01" }],
    projects: [{ name: "Road A", client: "PWD", valueLakh: 120, year: 2023, similar: true }],
    documentsHeld: ["pan_card"],
  };
  assert.deepEqual(profileFromForm(formFromProfile(profile)), profile);
});

test("validateForm: required name, formats, ranges", () => {
  assert.equal(validateForm(emptyForm("")).errors.companyName, "Company name is required");
  assert.equal(validateForm(emptyForm("A")).valid, true);
  const bad = (o) => validateForm({ ...emptyForm("A"), ...o }).valid;
  assert.equal(bad({ panNumber: "123" }), false);
  assert.equal(bad({ gstNumber: "abc" }), false);
  assert.equal(bad({ udyamNumber: "UDYAM-1" }), false);
  assert.equal(bad({ yearsExperience: "-2" }), false);
  assert.equal(bad({ annualTurnoverLakh: "abc" }), false);
  assert.equal(bad({ panNumber: "abcde1234f" }), true); // case-insensitive, upper-cased on save
  assert.equal(bad({ certifications: [{ name: "", number: "", validTill: "" }] }), false);
  assert.equal(bad({ projects: [{ name: "P", client: "", valueLakh: "", year: "1800", similar: false }] }), false);
});

test("sortItems puts failures first; sourceLabel never invents references", () => {
  const items = [
    { status: "eligible", strength: "mandatory", pageStart: 1 },
    { status: "needs_verification", strength: "mandatory", pageStart: 2 },
    { status: "not_eligible", strength: "optional", pageStart: 3 },
  ];
  assert.deepEqual(sortItems(items).map((i) => i.status), ["not_eligible", "needs_verification", "eligible"]);
  assert.equal(sourceLabel({}), "Page not available · Clause not stated");
  assert.equal(sourceLabel({ pageLabel: "Page 4", clause: "clause 4.2" }), "Page 4 · Clause 4.2");
  assert.equal(formatLakhText(500), "₹5 crore");
  assert.equal(formatLakhText(25), "₹25 lakh");
});
