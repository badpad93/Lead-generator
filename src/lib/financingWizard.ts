/** Pure step, validation and review logic for the SBA pre-qualification wizard. */
export const WIZARD_STEPS = ["About you", "Financial profile", "Background and declarations", "Review and submit"] as const;
export const REVIEW_STEP = 3;

export const QUESTIONS = {
  verifiableIncome: "Do you have verifiable income?",
  taxLiens: "Any outstanding tax liens?",
  bankruptcy: "Filed for bankruptcy in the last 7 years?",
  judgments: "Any outstanding judgments against you?",
  felony: "Have you been convicted of a felony?",
  legalActions: "Are you currently involved in any legal actions?",
  federalDebt: "Are you delinquent on any federal debt?",
  agreedDocs: "I agree to provide financial documentation (tax returns, bank statements, etc.) upon request to support my application.",
  agreedAccurate: "I attest that all information provided in this form is accurate and complete to the best of my knowledge. I understand that providing false information may result in denial of financing.",
} as const;

export interface WizardAnswers {
  fullName: string; email: string; phone: string; dob: string; citizenship: string;
  creditRange: string; netWorthRange: string; annualIncome: string;
  verifiableIncome: string; taxLiens: string; bankruptcy: string; judgments: string;
  felony: string; legalActions: string; federalDebt: string;
  agreedDocs: boolean; agreedAccurate: boolean;
}

/** Controls that can block progress, in the order they appear. */
const CHECKS = [
  { field: "fullName", step: 0, missing: "Enter your full name." },
  { field: "email", step: 0, missing: "Enter your email address." },
  { field: "phone", step: 0, missing: "Enter your phone number." },
  { field: "dob", step: 0, missing: null },
  { field: "agreedDocs", step: 2, missing: "Confirm this statement to continue." },
  { field: "agreedAccurate", step: 2, missing: "Confirm this statement to continue." },
] as const;

export type CheckedField = (typeof CHECKS)[number]["field"];
export interface StepIssue { field: CheckedField; step: number; message: string }
/** Browser validation messages for controls that fail their native constraints. */
export type NativeMessages = Partial<Record<CheckedField, string>>;

function isMissing(value: string | boolean): boolean {
  return typeof value === "string" ? !value.trim() : !value;
}

/** Problems in one step, or in every step when `step` is omitted. */
export function findIssues(answers: WizardAnswers, native: NativeMessages = {}, step?: number): StepIssue[] {
  const issues: StepIssue[] = [];
  for (const check of CHECKS) {
    if (step !== undefined && check.step !== step) continue;
    // A null `missing` marks an optional control: only native constraints apply.
    const message = check.missing && isMissing(answers[check.field]) ? check.missing : native[check.field];
    if (message) issues.push({ field: check.field, step: check.step, message });
  }
  return issues;
}

export type ReviewRow = [label: string, value: string];

function shown(value: string): string {
  return value.trim() || "Not answered";
}

function yesNo(value: string): string {
  if (value === "yes") return "Yes";
  return value === "no" ? "No" : "Not answered";
}

function confirmed(value: boolean): string {
  return value ? "Confirmed" : "Not confirmed";
}

/** Read-only rows for each step that precedes review. */
export function reviewSections(a: WizardAnswers): ReviewRow[][] {
  const asked = (key: Exclude<keyof typeof QUESTIONS, "agreedDocs" | "agreedAccurate">): ReviewRow => [QUESTIONS[key], yesNo(a[key])];
  return [
    [
      ["Full Name", shown(a.fullName)], ["Email", shown(a.email)], ["Phone", shown(a.phone)],
      ["Date of Birth", shown(a.dob)], ["Citizenship Status", shown(a.citizenship)],
    ],
    [
      ["Credit Score Range", shown(a.creditRange)], ["Net Worth Range", shown(a.netWorthRange)],
      ["Annual Income", shown(a.annualIncome)],
      asked("verifiableIncome"), asked("taxLiens"), asked("bankruptcy"), asked("judgments"),
    ],
    [
      asked("felony"), asked("legalActions"), asked("federalDebt"),
      [QUESTIONS.agreedDocs, confirmed(a.agreedDocs)], [QUESTIONS.agreedAccurate, confirmed(a.agreedAccurate)],
    ],
  ];
}
