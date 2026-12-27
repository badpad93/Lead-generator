import { describe, expect, it } from "vitest";
import { findIssues, QUESTIONS, reviewSections, WIZARD_STEPS, type WizardAnswers } from "./financingWizard";

const blank: WizardAnswers = {
  fullName: "", email: "", phone: "", dob: "", citizenship: "", creditRange: "", netWorthRange: "",
  annualIncome: "", verifiableIncome: "", taxLiens: "", bankruptcy: "", judgments: "", felony: "",
  legalActions: "", federalDebt: "", agreedDocs: false, agreedAccurate: false,
};
const valid: WizardAnswers = {
  ...blank, fullName: "Synthetic Applicant", email: "e2e+wizard@example.test", phone: "512-555-0142",
  agreedDocs: true, agreedAccurate: true,
};
const fields = (...args: Parameters<typeof findIssues>) => findIssues(...args).map((i) => i.field);

describe("financing wizard steps", () => {
  it("has four steps in order", () => {
    expect(WIZARD_STEPS).toEqual(["About you", "Financial profile", "Background and declarations", "Review and submit"]);
  });

  it("requires trimmed contact fields on the first step only", () => {
    const spaces = { ...blank, fullName: "  ", email: " ", phone: "\t" };
    expect(fields(spaces, {}, 0)).toEqual(["fullName", "email", "phone"]);
    expect(fields(blank, {}, 1)).toEqual([]);
  });

  it("requires both attestations on the background step", () => {
    expect(fields(blank, {}, 2)).toEqual(["agreedDocs", "agreedAccurate"]);
    expect(fields({ ...blank, agreedDocs: true }, {}, 2)).toEqual(["agreedAccurate"]);
  });

  it("accepts valid answers with every optional answer blank", () => {
    expect(findIssues(valid)).toEqual([]);
  });

  it("reports native constraint failures, including on an optional control", () => {
    const native = { email: "Bad email.", dob: "Bad date." };
    expect(findIssues(valid, native, 0)).toEqual([
      { field: "email", step: 0, message: "Bad email." },
      { field: "dob", step: 0, message: "Bad date." },
    ]);
    expect(fields(valid, native, 2)).toEqual([]);
  });

  it("checks every step when none is given", () => {
    expect(findIssues(blank).map((i) => i.step)).toEqual([0, 0, 0, 2, 2]);
  });
});

describe("financing wizard review", () => {
  const value = (a: WizardAnswers, step: number, label: string) => new Map(reviewSections(a)[step]).get(label);

  it("distinguishes unanswered choices from explicit answers", () => {
    expect(value(blank, 1, QUESTIONS.taxLiens)).toBe("Not answered");
    expect(value({ ...blank, taxLiens: "no" }, 1, QUESTIONS.taxLiens)).toBe("No");
    expect(value({ ...blank, felony: "yes" }, 2, QUESTIONS.felony)).toBe("Yes");
  });

  it("shows text answers and attestation states", () => {
    expect(value(valid, 0, "Full Name")).toBe("Synthetic Applicant");
    expect(value({ ...blank, annualIncome: "  " }, 1, "Annual Income")).toBe("Not answered");
    expect(value(blank, 2, QUESTIONS.agreedDocs)).toBe("Not confirmed");
    expect(value(valid, 2, QUESTIONS.agreedAccurate)).toBe("Confirmed");
  });
});
