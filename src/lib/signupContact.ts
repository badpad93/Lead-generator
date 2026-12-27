export type SignupContact = Record<"phone" | "address" | "city" | "state" | "zip", string>;

export const emptyContact: SignupContact = { phone: "", address: "", city: "", state: "", zip: "" };

export function contactProblem(input: Partial<SignupContact> | null | undefined): string | null {
  const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const phone = clean(input?.phone);
  if (!/^\+?[\d ().-]+$/.test(phone) || !/^1?\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return "Enter a 10-digit phone number, optionally starting with +1.";
  }
  if (!clean(input?.address)) return "Enter your street address.";
  if (!clean(input?.city)) return "Enter your city.";
  if (!clean(input?.state)) return "Enter your state.";
  if (!/^\d{5}(-\d{4})?$/.test(clean(input?.zip))) return "Enter a ZIP code like 01234 or 01234-5678.";
  return null;
}
