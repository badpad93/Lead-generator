"use client";

import { useState, useEffect, useRef, useId } from "react";
import Link from "next/link";
import {
  Loader2,
  ArrowLeft,
  User,
  ClipboardList,
  DollarSign,
  Shield,
  CheckCircle2,
  Percent,
  Handshake,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { resumeSignInHref, saveDraft, takeDraft, type FinancingDraft } from "@/lib/financingDraft";
import {
  findIssues, reviewSections, QUESTIONS, REVIEW_STEP, WIZARD_STEPS,
  type NativeMessages, type StepIssue, type WizardAnswers,
} from "@/lib/financingWizard";
import FinancingStepProgress from "./FinancingStepProgress";
import { useAccountProfile } from "@/app/components/onboarding/useAccountProfile";

function HearthWidget() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (document.getElementById("hearth-script")) return;

    const script = document.createElement("script");
    script.id = "hearth-script";
    script.src = "https://widget.gethearth.com/script.js";
    script.setAttribute("data-orgid", "63488");
    script.setAttribute("data-partner", "bytebite-vending-llc");
    script.async = true;
    containerRef.current.appendChild(script);
  }, []);

  return (
    <div ref={containerRef}>
      <iframe
        id="hearth-widget_calculator_v1"
        title="Hearth Financing Calculator"
        className="w-full border-0"
        style={{ minHeight: "400px" }}
      />
    </div>
  );
}

const CREDIT_RANGES = ["Below 600", "600–649", "650–699", "700–749", "750+"];
const NET_WORTH_RANGES = [
  "Below $50,000",
  "$50,000–$100,000",
  "$100,000–$250,000",
  "$250,000–$500,000",
  "$500,000+",
];
const CITIZENSHIP_OPTIONS = [
  "US Citizen",
  "Permanent Resident",
  "Non-Citizen National",
  "Other",
];

function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder = "Select",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 bg-white"
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

function YesNoField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm text-gray-700">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-24 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 bg-white"
      >
        <option value="">Select</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </div>
  );
}

const stepHeadingId = (step: number) => `financing-step-${step}`;
const HEADING_CLASS = "text-sm font-semibold text-gray-900";
const SECONDARY_BUTTON = "rounded-xl border border-gray-300 bg-white px-6 py-4 text-base font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer";
const PRIMARY_BUTTON = "flex-1 rounded-xl bg-green-600 px-6 py-4 text-base font-semibold text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2";

function FieldError({ field, issues }: { field: string; issues: StepIssue[] }) {
  const issue = issues.find((i) => i.field === field);
  return issue ? <span id={`${field}-error`} className="mt-1 block text-xs text-red-700">{issue.message}</span> : null;
}

/** Id and error association for a control that can block progress. */
function checkedProps(field: string, issues: StepIssue[]) {
  const invalid = issues.some((i) => i.field === field);
  return { id: field, "aria-invalid": invalid, "aria-describedby": invalid ? `${field}-error` : undefined };
}

function ReviewStep({ answers, disabled, onEdit }: { answers: WizardAnswers; disabled: boolean; onEdit: (step: number) => void }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden mb-4">
      <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-green-600" />
          <h2 id={stepHeadingId(REVIEW_STEP)} tabIndex={-1} className={HEADING_CLASS}>{WIZARD_STEPS[REVIEW_STEP]}</h2>
        </div>
      </div>
      <div className="px-6 py-5 space-y-5">
        {reviewSections(answers).map((rows, step) => (
          <section key={WIZARD_STEPS[step]} aria-label={WIZARD_STEPS[step]}>
            <div className="flex items-center justify-between gap-4 mb-2">
              <h3 className={HEADING_CLASS}>{WIZARD_STEPS[step]}</h3>
              <button type="button" disabled={disabled} onClick={() => onEdit(step)} className="text-sm font-semibold text-green-700 underline disabled:opacity-50 cursor-pointer">
                Edit<span className="sr-only"> {WIZARD_STEPS[step]}</span>
              </button>
            </div>
            <dl className="space-y-1">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 text-sm">
                  <dt className="text-gray-500">{label}</dt>
                  <dd className="text-right text-gray-900 break-all">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

export default function FinancingPage() {
  const [submitting, setSubmitting] = useState(false);
  // Opaque Vinnie quote reference from /financing?quote=... — forwarded
  // untouched to the API, which verifies it and re-checks ownership.
  // Read once on the client; it is never rendered.
  const [quoteRef] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("quote")));
  // Same treatment for the signed Vinnie business-plan reference (/financing?plan=...).
  const [planRef] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("plan")));
  // Machine this application is for, when started from a machine card (/financing?machine=<id>).
  const [machineRef] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("machine")));
  const [submitted, setSubmitted] = useState(false);
  const [qualified, setQualified] = useState(false);
  const [applicationId, setApplicationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"sba" | "hearth">("sba");
  // ONB-06: existing-account applicants sign in and come back to their answers.
  const [signInHref, setSignInHref] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  // Applicant
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [citizenship, setCitizenship] = useState("");

  // Financial
  const [creditRange, setCreditRange] = useState("");
  const [netWorthRange, setNetWorthRange] = useState("");
  const [annualIncome, setAnnualIncome] = useState("");
  const [verifiableIncome, setVerifiableIncome] = useState("");
  const [taxLiens, setTaxLiens] = useState("");
  const [bankruptcy, setBankruptcy] = useState("");
  const [judgments, setJudgments] = useState("");

  // Background
  const [felony, setFelony] = useState("");
  const [legalActions, setLegalActions] = useState("");
  const [federalDebt, setFederalDebt] = useState("");

  // Agreements
  const [agreedDocs, setAgreedDocs] = useState(false);
  const [agreedAccurate, setAgreedAccurate] = useState(false);

  // Wizard position. Every step stays mounted so native constraints can be read.
  const [step, setStep] = useState(0);
  const [fromReview, setFromReview] = useState(false);
  const [issues, setIssues] = useState<StepIssue[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const focusId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const answers: WizardAnswers = {
    fullName, email, phone, dob, citizenship, creditRange, netWorthRange, annualIncome,
    verifiableIncome, taxLiens, bankruptcy, judgments, felony, legalActions, federalDebt,
    agreedDocs, agreedAccurate,
  };

  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  });

  function collectIssues(only?: number) {
    const native: NativeMessages = {};
    formRef.current?.querySelectorAll<HTMLInputElement>("input[id]").forEach((el) => {
      if (!el.validity.valid) native[el.id as keyof NativeMessages] = el.validationMessage;
    });
    return findIssues(answers, native, only);
  }

  function goTo(next: number) {
    setIssues([]);
    if (next === REVIEW_STEP) setFromReview(false);
    focusId.current = stepHeadingId(next);
    setStep(next);
  }

  function showIssues(found: StepIssue[]) {
    setIssues(found);
    focusId.current = found[0].field;
    setStep(found[0].step);
  }

  function handleContinue() {
    const found = collectIssues(step);
    if (found.length) showIssues(found);
    else goTo(fromReview ? REVIEW_STEP : step + 1);
  }

  function editStep(target: number) {
    setFromReview(true);
    goTo(target);
  }

  // S4-01B: applicants have an account; its saved details fill blank fields.
  useAccountProfile((p) => {
    setFullName((v) => v || p.full_name || "");
    setEmail((v) => v || p.email || "");
    setPhone((v) => v || p.phone || "");
  });

  useEffect(() => {
    async function prefill() {
      try {
        const supabase = createBrowserClient();
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user ?? null;
        if (user) {
          setEmail(user.email || "");
          const meta = user.user_metadata || {};
          setFullName(meta.full_name || meta.name || "");
          setPhone(meta.phone || "");
          const draft = takeDraft();
          const setters: Record<keyof FinancingDraft, (v: string) => void> = {
            fullName: setFullName, email: setEmail, phone: setPhone, citizenship: setCitizenship,
            creditRange: setCreditRange, netWorthRange: setNetWorthRange, annualIncome: setAnnualIncome,
            verifiableIncome: setVerifiableIncome, taxLiens: setTaxLiens, bankruptcy: setBankruptcy,
            judgments: setJudgments, felony: setFelony, legalActions: setLegalActions, federalDebt: setFederalDebt,
          };
          Object.entries(draft ?? {}).forEach(([k, v]) => v && setters[k as keyof FinancingDraft]?.(v));
          setRestored(!!draft);
        }
      } catch {
        // ignore
      }
    }
    prefill();
  }, []);

  function keepDraftForSignIn() {
    saveDraft({
      fullName, email, phone, citizenship, creditRange, netWorthRange, annualIncome,
      verifiableIncome, taxLiens, bankruptcy, judgments, felony, legalActions, federalDebt,
    });
    setSignInHref(resumeSignInHref(window.location.search));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (step !== REVIEW_STEP || inFlight.current) return;
    const found = collectIssues();
    if (found.length) {
      setFromReview(true);
      showIssues(found);
      return;
    }
    setError(null);

    inFlight.current = true;
    setSubmitting(true);
    try {
      const supabase = createBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch("/api/financing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          date_of_birth: dob || null,
          citizenship_status: citizenship || null,
          credit_score_range: creditRange || null,
          net_worth_range: netWorthRange || null,
          annual_income: annualIncome.trim() || null,
          has_verifiable_income: verifiableIncome === "yes",
          has_tax_liens: taxLiens === "yes",
          has_bankruptcy: bankruptcy === "yes",
          has_judgments: judgments === "yes",
          has_felony: felony === "yes",
          has_legal_actions: legalActions === "yes",
          has_federal_debt: federalDebt === "yes",
          agreed_provide_docs: agreedDocs,
          agreed_accurate_info: agreedAccurate,
          ...(quoteRef ? { quote_ref: quoteRef } : {}),
          ...(planRef ? { plan_ref: planRef } : {}),
          ...(machineRef ? { machine_listing_id: machineRef } : {}),
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setQualified(!!data.qualified);
        setApplicationId(data.applicationId || null);
        setSubmitted(true);
      } else {
        const data = await res.json().catch(() => ({}));
        if (data.requires_sign_in) {
          keepDraftForSignIn();
          setError("Please sign in again to submit. Your answers will be waiting for you.");
        } else {
          setError(data.error || "Failed to submit. Please try again.");
        }
      }
    } catch {
      setError("Network error. Please try again.");
    }
    inFlight.current = false;
    setSubmitting(false);
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-lg text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
            <CheckCircle2 className="h-8 w-8 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            {qualified ? "You're pre-qualified!" : "Application Submitted"}
          </h1>
          {qualified ? (
            <div className="text-sm text-gray-600 mb-6 space-y-3">
              <p>
                Based on your responses, you meet our lender&apos;s baseline criteria for SBA financing.
              </p>
              <p className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-left">
                We just emailed you the <strong>United Midwest Savings Bank SBA Financing Application</strong> — or you can complete it right now using the button below.
              </p>
              <p className="text-xs text-gray-500">
                Didn&apos;t get the email? Check your spam folder or contact james@apexaivending.com.
              </p>
            </div>
          ) : (
            <p className="text-sm text-gray-600 mb-6">
              Thank you for submitting your SBA financing pre-qualification form. Our team will review your information and reach out to you shortly with next steps.
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            {qualified && (
              <Link
                href={
                  applicationId
                    ? `/financing/complete-application?ref=${encodeURIComponent(applicationId)}`
                    : "/financing/complete-application"
                }
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-green-700 transition-colors"
              >
                Complete Your Application →
              </Link>
            )}
            <Link
              href="/dashboard"
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold transition-colors ${
                qualified
                  ? "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                  : "bg-green-600 text-white hover:bg-green-700"
              }`}
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="mx-auto max-w-7xl">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-green-600 transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Financing Options</h1>
          <p className="text-sm text-gray-500 mt-1">
            Pick the path that fits your situation — SBA pre-qualification for larger equipment loans, or Hearth for a fast decision.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="mb-6 border-b border-gray-200">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("sba")}
              className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px ${
                activeTab === "sba"
                  ? "border-green-600 text-green-700"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              SBA Pre-Qualification
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("hearth")}
              className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px ${
                activeTab === "hearth"
                  ? "border-green-600 text-green-700"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              Hearth Financing
            </button>
          </div>
        </div>

        {activeTab === "hearth" && (
          <div>
            <div className="grid grid-cols-1 gap-3 mb-6 sm:grid-cols-3">
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                <Clock className="mx-auto mb-2 h-5 w-5 text-green-600" />
                <p className="text-xs font-semibold text-green-700">Fast Decision</p>
                <p className="text-[10px] text-green-600 mt-0.5">See real rates in minutes</p>
              </div>
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                <Percent className="mx-auto mb-2 h-5 w-5 text-green-600" />
                <p className="text-xs font-semibold text-green-700">No Impact on Credit</p>
                <p className="text-[10px] text-green-600 mt-0.5">Pre-qual is a soft pull</p>
              </div>
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                <Handshake className="mx-auto mb-2 h-5 w-5 text-green-600" />
                <p className="text-xs font-semibold text-green-700">Multiple Lenders</p>
                <p className="text-[10px] text-green-600 mt-0.5">Compare offers in one place</p>
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-green-600" />
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">Hearth Financing</h2>
                    <p className="text-[11px] text-gray-400">Powered by Hearth — check rates without affecting your credit</p>
                  </div>
                </div>
              </div>
              <div className="p-4">
                <HearthWidget />
              </div>
            </div>
          </div>
        )}

        {activeTab === "sba" && (
        <>
        {/* Benefits */}
        <div className="grid grid-cols-1 gap-3 mb-6 sm:grid-cols-3">
          <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
            <Percent className="mx-auto mb-2 h-5 w-5 text-green-600" />
            <p className="text-xs font-semibold text-green-700">Low Interest Rates</p>
            <p className="text-[10px] text-green-600 mt-0.5">SBA loans offer competitive rates for qualified applicants</p>
          </div>
          <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
            <Handshake className="mx-auto mb-2 h-5 w-5 text-green-600" />
            <p className="text-xs font-semibold text-green-700">Trusted Process</p>
            <p className="text-[10px] text-green-600 mt-0.5">We connect you with vetted SBA-approved lenders</p>
          </div>
          <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
            <Clock className="mx-auto mb-2 h-5 w-5 text-green-600" />
            <p className="text-xs font-semibold text-green-700">Auto Application</p>
            <p className="text-[10px] text-green-600 mt-0.5">Qualifying applicants receive the lender&apos;s PDF by email</p>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="flex items-start gap-3 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 mb-6">
          <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-700">
            <strong>Important:</strong> This is a preliminary screening form only. Completing this form does not guarantee loan approval. Final approval is subject to lender review and verification of all provided information.
          </p>
        </div>

        {/* Two-column layout: form left, calculator right */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left column: Form */}
          <div>
            <form
              ref={formRef}
              noValidate
              onSubmit={handleSubmit}
              onChange={(e) => {
                const { id } = e.target as Element;
                setIssues((current) => current.filter((i) => i.field !== id));
              }}
            >
              <p className="text-xs text-gray-500 mb-4">
                Initial pre-qualification does not require a credit check. Final approval is subject to lender review.
              </p>
              {restored && !error && (
                <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 mb-4" data-testid="financing-restored">
                  <p className="text-sm text-green-800">Welcome back. We kept your answers; add your date of birth, review, and submit.</p>
                </div>
              )}
              <FinancingStepProgress current={step} />

              {/* Section 1: Applicant Information */}
              <div hidden={step !== 0} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden mb-4">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-green-600" />
                    <div>
                      <h2 id={stepHeadingId(0)} tabIndex={-1} className={HEADING_CLASS}>{WIZARD_STEPS[0]}</h2>
                      <p className="text-[11px] text-gray-400">Basic identifiers for your application</p>
                    </div>
                  </div>
                </div>
                <div className="px-6 py-5 space-y-4">
                  <div>
                    <label htmlFor="fullName" className="block text-xs font-medium text-gray-500 mb-1">Full Name *</label>
                    <input
                      {...checkedProps("fullName", issues)}
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                    />
                    <FieldError field="fullName" issues={issues} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="email" className="block text-xs font-medium text-gray-500 mb-1">Email *</label>
                      <input
                        {...checkedProps("email", issues)}
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                      />
                      <FieldError field="email" issues={issues} />
                    </div>
                    <div>
                      <label htmlFor="phone" className="block text-xs font-medium text-gray-500 mb-1">Phone *</label>
                      <input
                        {...checkedProps("phone", issues)}
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                      />
                      <FieldError field="phone" issues={issues} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="dob" className="block text-xs font-medium text-gray-500 mb-1">Date of Birth</label>
                      <input
                        {...checkedProps("dob", issues)}
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                      />
                      <FieldError field="dob" issues={issues} />
                    </div>
                    <SelectField
                      label="Citizenship Status"
                      value={citizenship}
                      onChange={setCitizenship}
                      options={CITIZENSHIP_OPTIONS}
                      placeholder="Select citizenship status"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Financial and Credit Information */}
              <div hidden={step !== 1} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden mb-4">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-green-600" />
                    <div>
                      <h2 id={stepHeadingId(1)} tabIndex={-1} className={HEADING_CLASS}>{WIZARD_STEPS[1]}</h2>
                      <p className="text-[11px] text-gray-400">To assess repayment ability</p>
                    </div>
                  </div>
                </div>
                <div className="px-6 py-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <SelectField
                      label="Credit Score Range"
                      value={creditRange}
                      onChange={setCreditRange}
                      options={CREDIT_RANGES}
                      placeholder="Select credit score range"
                    />
                    <SelectField
                      label="Net Worth Range"
                      value={netWorthRange}
                      onChange={setNetWorthRange}
                      options={NET_WORTH_RANGES}
                      placeholder="Select net worth range"
                    />
                  </div>
                  <div>
                    <label htmlFor="annualIncome" className="block text-xs font-medium text-gray-500 mb-1">Annual Income</label>
                    <input
                      id="annualIncome"
                      type="text"
                      value={annualIncome}
                      onChange={(e) => setAnnualIncome(e.target.value)}
                      placeholder="e.g., $75,000"
                      className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm placeholder:text-gray-300 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                    />
                  </div>
                  <div className="space-y-3 pt-2 border-t border-gray-100">
                    <YesNoField label={QUESTIONS.verifiableIncome} value={verifiableIncome} onChange={setVerifiableIncome} />
                    <YesNoField label={QUESTIONS.taxLiens} value={taxLiens} onChange={setTaxLiens} />
                    <YesNoField label={QUESTIONS.bankruptcy} value={bankruptcy} onChange={setBankruptcy} />
                    <YesNoField label={QUESTIONS.judgments} value={judgments} onChange={setJudgments} />
                  </div>
                </div>
              </div>

              {/* Section 3: Background and Declarations */}
              <div hidden={step !== 2} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden mb-4">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-green-600" />
                    <div>
                      <h2 id={stepHeadingId(2)} tabIndex={-1} className={HEADING_CLASS}>{WIZARD_STEPS[2]}</h2>
                      <p className="text-[11px] text-gray-400">Character and compliance screening</p>
                    </div>
                  </div>
                </div>
                <div className="px-6 py-5 space-y-3">
                  <YesNoField label={QUESTIONS.felony} value={felony} onChange={setFelony} />
                  <YesNoField label={QUESTIONS.legalActions} value={legalActions} onChange={setLegalActions} />
                  <YesNoField label={QUESTIONS.federalDebt} value={federalDebt} onChange={setFederalDebt} />
                </div>
              </div>

              {/* Agreements */}
              <div hidden={step !== 2} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden mb-4">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <h2 className="text-sm font-semibold text-gray-900">Agreements &amp; Attestation</h2>
                  </div>
                </div>
                <div className="px-6 py-5 space-y-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      {...checkedProps("agreedDocs", issues)}
                      aria-required
                      type="checkbox"
                      checked={agreedDocs}
                      onChange={(e) => setAgreedDocs(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                    />
                    <span className="text-sm text-gray-700">
                      {QUESTIONS.agreedDocs}
                    </span>
                  </label>
                  <FieldError field="agreedDocs" issues={issues} />
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      {...checkedProps("agreedAccurate", issues)}
                      aria-required
                      type="checkbox"
                      checked={agreedAccurate}
                      onChange={(e) => setAgreedAccurate(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                    />
                    <span className="text-sm text-gray-700">
                      {QUESTIONS.agreedAccurate}
                    </span>
                  </label>
                  <FieldError field="agreedAccurate" issues={issues} />
                </div>
              </div>

              {step === REVIEW_STEP && <ReviewStep answers={answers} disabled={submitting} onEdit={editStep} />}

              {/* Error */}
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 mb-4">
                  <p className="text-sm text-red-700">{error}</p>
                  {signInHref && (
                    <a href={signInHref} className="mt-2 inline-block text-sm font-semibold text-green-700 underline">
                      Sign in to finish your application →
                    </a>
                  )}
                </div>
              )}
              {/* Navigation and submit. Distinct keys stop a Continue click from becoming a submit. */}
              <div className="flex gap-3">
                {step > 0 && (
                  <button key="back" type="button" disabled={submitting} onClick={() => goTo(step - 1)} className={SECONDARY_BUTTON}>
                    Back
                  </button>
                )}
                {step < REVIEW_STEP ? (
                  <button key="continue" type="button" onClick={handleContinue} className={PRIMARY_BUTTON}>
                    {fromReview ? "Return to review" : "Continue"}
                  </button>
                ) : (
                  <button key="submit" type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
                    {submitting ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      "Submit Pre-Qualification Application"
                    )}
                  </button>
                )}
              </div>

              <p className="text-xs text-gray-400 text-center mt-3">
                Your information is securely transmitted and will only be shared with SBA-approved lenders.
              </p>
            </form>
          </div>

          {/* Right column: Hearth Financing Calculator — still shown
              alongside the SBA form for quick payment estimates while
              the applicant is filling things out. Their own Hearth tab
              above handles the full application flow. */}
          <div className="lg:sticky lg:top-8 lg:self-start">
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-green-600" />
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">Financing Calculator</h2>
                    <p className="text-[11px] text-gray-400">Estimate your monthly payments</p>
                  </div>
                </div>
              </div>
              <div className="p-4">
                <HearthWidget />
              </div>
            </div>
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
