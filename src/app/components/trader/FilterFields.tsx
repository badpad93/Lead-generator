import type { ReactNode } from "react";
import { US_STATES } from "@/lib/types";
import { TRADER_CATEGORIES } from "@/lib/vendingTrader/categories";
import { PRE_OWNED_CONDITIONS } from "@/lib/vendingTrader/classification";
import { CONDITION_COPY } from "@/lib/vendingTrader/conditions";
import { stateName, type TraderFilters } from "@/lib/vendingTrader/filters";
import { FIELD, FIELD_LABEL } from "./styles";

/** Labelled form fields shared by the landing search, the sidebar and the phone drawer. */

interface FieldProps {
  /** Keeps ids unique when the same field is on the page twice. */
  scope: string;
  filters: TraderFilters;
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={FIELD_LABEL}>{label}</label>
      {children}
    </div>
  );
}

interface SelectProps {
  scope: string;
  name: string;
  label: string;
  any: string;
  value: string | null;
  options: ReadonlyArray<readonly [string, string]>;
}

function Select({ scope, name, label, any, value, options }: SelectProps) {
  const id = `${scope}-${name}`;
  return (
    <Field id={id} label={label}>
      <select id={id} name={name} defaultValue={value ?? ""} className={FIELD}>
        <option value="">{any}</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </Field>
  );
}

const CATEGORY_OPTIONS = TRADER_CATEGORIES.map((c) => [c.id, c.title] as const);
const CONDITION_OPTIONS = PRE_OWNED_CONDITIONS.map((c) => [c, CONDITION_COPY[c].label] as const);
const STATE_OPTIONS = [...US_STATES.map((s) => [s as string, stateName(s)] as const), ["US", stateName("US")] as const];

export function CategoryField({ scope, filters }: FieldProps) {
  return <Select scope={scope} name="category" label="Category" any="All Equipment" value={filters.category} options={CATEGORY_OPTIONS} />;
}

export function StateField({ scope, filters }: FieldProps) {
  return <Select scope={scope} name="state" label="State" any="All states" value={filters.state} options={STATE_OPTIONS} />;
}

function PriceField({ scope, name, label, value }: { scope: string; name: "min" | "max"; label: string; value: number | null }) {
  const id = `${scope}-${name}`;
  return (
    <Field id={id} label={label}>
      <input id={id} name={name} type="number" inputMode="numeric" min={0} step={1} placeholder="$" defaultValue={value ?? ""} className={FIELD} />
    </Field>
  );
}

function Check({ scope, name, label, checked }: { scope: string; name: string; label: string; checked: boolean }) {
  const id = `${scope}-${name}`;
  return (
    <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-sm text-gray-800">
      <input id={id} name={name} type="checkbox" value="1" defaultChecked={checked} className="h-5 w-5 shrink-0 accent-green-dark" />
      {label}
    </label>
  );
}

/** Keeps the parts of the search that this form does not show. */
export function Carried({ values }: { values: Record<string, string | number | null> }) {
  return Object.entries(values).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null));
}

/** Every filter the listings have real data for. */
export function AllFilters({ scope, filters, makes }: FieldProps & { makes: string[] }) {
  const known = filters.make && !makes.some((m) => m.toLowerCase() === filters.make.toLowerCase()) ? [filters.make, ...makes] : makes;
  const make = known.find((m) => m.toLowerCase() === filters.make.toLowerCase()) ?? "";
  return (
    <div className="space-y-4">
      <CategoryField scope={scope} filters={filters} />
      <Select scope={scope} name="make" label="Brand or manufacturer" any="All brands" value={make} options={known.map((m) => [m, m] as const)} />
      <Select scope={scope} name="condition" label="Condition (seller-reported)" any="Any condition" value={filters.condition} options={CONDITION_OPTIONS} />
      <div className="grid grid-cols-2 gap-3">
        <PriceField scope={scope} name="min" label="Min price" value={filters.min} />
        <PriceField scope={scope} name="max" label="Max price" value={filters.max} />
      </div>
      <StateField scope={scope} filters={filters} />
      <fieldset className="border-t border-gray-100 pt-2">
        <legend className="sr-only">Included by the seller</legend>
        <Check scope={scope} name="delivery" label="Seller offers delivery" checked={filters.delivery} />
        <Check scope={scope} name="reader" label="Card reader included" checked={filters.reader} />
      </fieldset>
    </div>
  );
}
