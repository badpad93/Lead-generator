/**
 * What a signed-in buyer may see of a resale listing. Built field by field
 * from an explicit column list: never seller contact details, identity,
 * wholesale prices or admin notes. Pure module.
 */
import { safeImageUrl } from "@/lib/discovery/previewShapes";
import { categoryForType } from "./categories";
import { conditionCopy, type ConditionCopy } from "./conditions";

type Row = Record<string, unknown>;

export const CARD_COLUMNS =
  "id, title, machine_make, machine_model, machine_type, condition, asking_price, city, state, includes_delivery, image_thumb_url, image_medium_url, photos, created_at";

export const DETAIL_COLUMNS = `${CARD_COLUMNS}, image_main_url, description, machine_year, quantity, includes_card_reader, includes_install, delivery_fee_cents, dimensions_text, weight_lbs, electrical_requirements, temperature_zone, payment_system_compatibility, software_compatibility`;

export interface TraderCard {
  id: string;
  title: string;
  makeModel: string | null;
  category: string;
  condition: ConditionCopy | null;
  price: number | null;
  place: string;
  delivery: boolean;
  imageUrl: string | null;
  listedAt: string | null;
}

export interface SpecItem {
  label: string;
  value: string;
}

export interface TraderDetail extends TraderCard {
  machineType: string | null;
  make: string | null;
  description: string | null;
  images: string[];
  documents: string[];
  specs: SpecItem[];
  quantity: number;
  cardReader: boolean;
  install: boolean;
  /** What the seller says delivery costs, in dollars. */
  deliveryFee: number | null;
}

function text(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  return t || null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function positive(v: unknown): number | null {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
}

function placeOf(row: Row): string {
  const state = text(row.state);
  if (state === "US") return "Nationwide";
  return [text(row.city), state].filter(Boolean).join(", ");
}

const isPdf = (url: string) => /\.pdf($|\?)/i.test(url);

function hosted(v: unknown): string[] {
  const list: unknown[] = Array.isArray(v) ? v : [];
  return [...new Set(list.map(safeImageUrl).filter((u): u is string => u !== null))];
}

const firstHosted = (...urls: unknown[]): string | null => hosted(urls)[0] ?? null;

export function toCard(row: Row): TraderCard {
  const makeModel = [text(row.machine_make), text(row.machine_model)].filter(Boolean).join(" ") || null;
  const category = categoryForType(row.machine_type);
  const photos = hosted(row.photos).filter((u) => !isPdf(u));
  return {
    id: String(row.id),
    title: text(row.title) ?? makeModel ?? category.label,
    makeModel,
    category: category.label,
    condition: conditionCopy(row.condition),
    price: positive(row.asking_price),
    place: placeOf(row),
    delivery: row.includes_delivery === true,
    imageUrl: firstHosted(row.image_medium_url, row.image_thumb_url, ...photos),
    listedAt: text(row.created_at),
  };
}

/** The optimized main image first (it is a copy of the first photo), then the rest. */
function gallery(row: Row): string[] {
  const photos = hosted(row.photos).filter((u) => !isPdf(u));
  const main = firstHosted(row.image_main_url, photos[0], row.image_medium_url, row.image_thumb_url);
  return main ? [...new Set([main, ...photos.slice(1)])] : [];
}

const TEMPERATURE: Record<string, string> = { ambient: "Ambient (not refrigerated)", refrigerated: "Refrigerated", frozen: "Frozen", combo: "Mixed temperature zones" };

function weight(v: unknown): string | null {
  const n = positive(v);
  return n === null ? null : `${n.toLocaleString("en-US")} lb`;
}

/** Only the specifications the listing actually has. */
function specs(row: Row): SpecItem[] {
  const all: Array<[string, string | null]> = [
    ["Equipment type", categoryForType(row.machine_type).label],
    ["Manufacturer", text(row.machine_make)],
    ["Model", text(row.machine_model)],
    ["Year", positive(row.machine_year)?.toString() ?? null],
    ["Quantity available", (positive(row.quantity) ?? 1).toString()],
    ["Dimensions", text(row.dimensions_text)],
    ["Weight", weight(row.weight_lbs)],
    ["Electrical", text(row.electrical_requirements)],
    ["Temperature", TEMPERATURE[String(row.temperature_zone)] ?? null],
    ["Payment hardware", text(row.payment_system_compatibility)],
    ["Software", text(row.software_compatibility)],
  ];
  return all.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function sellerFee(row: Row): number | null {
  const cents = positive(row.delivery_fee_cents);
  return row.includes_delivery === true && cents !== null ? cents / 100 : null;
}

export function toDetail(row: Row): TraderDetail {
  return {
    ...toCard(row),
    machineType: text(row.machine_type),
    make: text(row.machine_make),
    description: text(row.description),
    images: gallery(row),
    documents: hosted(row.photos).filter(isPdf),
    specs: specs(row),
    quantity: positive(row.quantity) ?? 1,
    cardReader: row.includes_card_reader === true,
    install: row.includes_install === true,
    deliveryFee: sellerFee(row),
  };
}

export function formatPrice(n: number | null): string {
  return n === null ? "Ask for price" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function listedAgo(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days)) return null;
  if (days < 1) return "Listed today";
  if (days < 30) return `Listed ${days} day${days === 1 ? "" : "s"} ago`;
  return `Listed ${new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`;
}
