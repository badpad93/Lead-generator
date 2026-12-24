import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import {
  agreementTotals,
  round2,
  type SnapshotLine,
} from "@/lib/pricing/lineItems";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";
import { signStoredDocument } from "@/lib/storage/privateDocuments";

/* ------------------------------------------------------------------ */
/*  GET — Single agreement with all related data                      */
/* ------------------------------------------------------------------ */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "agreement", id);
  if (denied) return denied;

  const { data: agreement, error } = await supabaseAdmin
    .from("purchase_agreements")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !agreement)
    return NextResponse.json({ error: "Agreement not found" }, { status: 404 });

  // Fetch related data in parallel
  const [
    { data: signatures },
    { data: initials },
    { data: activity },
  ] = await Promise.all([
    supabaseAdmin
      .from("agreement_signatures")
      .select("*")
      .eq("agreement_id", id)
      .order("signed_at", { ascending: false }),
    supabaseAdmin
      .from("agreement_initials")
      .select("*")
      .eq("agreement_id", id)
      .order("initialed_at", { ascending: false }),
    supabaseAdmin
      .from("agreement_activity_log")
      .select("*")
      .eq("agreement_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return NextResponse.json({
    ...agreement,
    // SEC-15: the executed PDF is private — short-lived link.
    signed_pdf_url: await signStoredDocument(agreement.signed_pdf_url),
    signatures: signatures || [],
    initials: initials || [],
    activity: activity || [],
  });
}

/* ------------------------------------------------------------------ */
/*  PATCH — Update agreement fields                                   */
/* ------------------------------------------------------------------ */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "agreement", id);
  if (denied) return denied;
  const body = await req.json();

  // Block sales-role users from editing legal_overrides
  if (user.role === "sales" && "legal_overrides" in body) {
    return NextResponse.json(
      { error: "Only admins or directors can modify legal overrides" },
      { status: 403 },
    );
  }

  const allowedFields = [
    // Operator info
    "operator_company_name",
    "operator_legal_name",
    "operator_email",
    "operator_phone",
    "operator_billing_address",
    "operator_delivery_address",
    "operator_title",
    // Apex info
    "apex_representative_name",
    "apex_representative_title",
    "apex_representative_email",
    // Equipment
    "machine_model",
    "machine_quantity",
    "machine_unit_price",
    "machine_notes",
    // Location services
    "locations_purchased",
    "location_fee_per_secured",
    "location_rejection_allowance",
    "location_service_timeline_days",
    "location_payment_terms",
    "location_services_deposit_only",
    "location_services_deposit_amount",
    // Shipping / freight
    "standard_freight_rate",
    "discounted_freight_rate",
    "freight_per_machine",
    "shipping_notes",
    "storage_fee_per_machine_month",
    "free_storage_months",
    // Payment
    "payment_due_date",
    "payment_method_notes",
    // Dates / settings
    "effective_date",
    "governing_state",
    "venue_state",
    "contract_expiration_date",
    "internal_notes",
    "customer_notes",
    // Section toggles & auto-invoice
    "include_operator",
    "include_equipment",
    "include_location_services",
    "include_shipping_storage",
    "auto_send_invoice_on_signing",
    "send_to_marketplace",
    // Line-item snapshot — the full order_items snapshot at
    // agreement-creation time. Editable so a change to the source
    // order or a manual line addition is reflected without needing
    // to regenerate the whole agreement.
    "line_items_snapshot",
    // Coffee-supply gate — required flag + immutable template
    // snapshot. `required` is normally set at creation and stays;
    // if an operator needs to override (rare) it's here.
    "coffee_supply_required",
    "coffee_supply_snapshot",
    // Location Placement Agreement — location contact
    "location_business_name",
    "location_contact_name",
    "location_contact_email",
    "location_contact_phone",
    "location_contact_title",
    "location_address",
    "location_city",
    "location_state",
    "location_zip",
    // Location Placement Agreement — terms
    "placement_machine_count",
    "placement_machine_type",
    "placement_installation_date",
    "placement_term_months",
    "placement_exclusivity",
    "placement_notes",
    // Location Placement Agreement — compensation
    "commission_type",
    "commission_pct",
    "commission_monthly_fee",
    "commission_payout_schedule",
    "commission_notes",
    // Location Placement Agreement — operator (the vending company)
    "placement_operator_company",
    "placement_operator_contact",
    "placement_operator_email",
    "placement_operator_phone",
    // Location Placement Agreement — section toggles
    "include_placement_terms",
    "include_compensation",
    "include_duration_termination",
    "include_responsibilities",
    // Apex billing (operator-only)
    "apex_placement_fee",
    "apex_placement_fee_notes",
    // Sales rep tracking
    "rep_name",
    "rep_email",
    // Legal (admin/director only — already guarded above)
    "legal_overrides",
  ];

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  for (const key of allowedFields) {
    if (key in body) updates[key] = body[key];
  }

  // Recalculate derived fields from the SAME source the creation path
  // uses: the line-item snapshot. This block used to run its own
  // formula — equipment_subtotal = qty x unit_price (discarding the
  // discounts the creation path had preserved) and a total that
  // included location services where creation excluded them. The
  // result was that editing any field, even internal_notes, silently
  // repriced the contract.
  const { data: current } = await supabaseAdmin
    .from("purchase_agreements")
    .select(
      "agreement_status, agreement_type, line_items_snapshot, machine_quantity, machine_unit_price, freight_per_machine, locations_purchased, location_fee_per_secured, include_equipment, include_location_services, include_shipping_storage, location_services_deposit_only, location_services_deposit_amount",
    )
    .eq("id", id)
    .single();

  // Freeze guard (Phase 5C-a4). Only draft/generated agreements may have
  // their commercial basis edited or repriced. Once an agreement is sent,
  // viewed, partially/fully signed, cancelled or expired, its frozen
  // commercial terms are what the customer saw — a stray PATCH (even one
  // touching only internal_notes) must never re-snapshot it or recompute
  // its total. Strip every commercial-basis field from the update and skip
  // the recalc so the frozen totals/snapshot are preserved exactly. This
  // mirrors the freeze behavior in src/lib/agreements/sync.ts + refresh.ts.
  const EDITABLE_STATUSES = new Set(["draft", "generated"]);
  const isFrozen = !EDITABLE_STATUSES.has(String(current?.agreement_status ?? ""));
  const COMMERCIAL_FIELDS = [
    "line_items_snapshot",
    "machine_quantity",
    "machine_unit_price",
    "freight_per_machine",
    "locations_purchased",
    "location_fee_per_secured",
    "standard_freight_rate",
    "discounted_freight_rate",
    "include_equipment",
    "include_location_services",
    "include_shipping_storage",
    "location_services_deposit_only",
    "location_services_deposit_amount",
    "coffee_supply_snapshot",
  ];

  if (isFrozen) {
    for (const field of COMMERCIAL_FIELDS) delete updates[field];
  } else if (current?.agreement_type !== "location_placement") {
    // Location placement agreements have no machine/freight/location
    // totals — skip the purchase-agreement recalc entirely for that type.
    const snapshot = (updates.line_items_snapshot ??
      current?.line_items_snapshot) as SnapshotLine[] | null | undefined;

    if (Array.isArray(snapshot) && snapshot.length > 0) {
      const totals = agreementTotals(snapshot);
      updates.equipment_subtotal = totals.equipmentSubtotal;
      updates.machine_quantity = totals.machineQuantity;
      updates.machine_unit_price = totals.machineUnitPrice;
      updates.max_location_service_value = totals.maxLocationServiceValue;
      updates.locations_purchased = totals.locationsPurchased;
      updates.location_fee_per_secured = totals.locationFeePerSecured;
      updates.freight_total = totals.freightTotal;
      updates.freight_per_machine = totals.freightPerMachine;
      updates.total_due_prior_to_procurement = totals.totalDuePriorToProcurement;
    } else {
      // Pre-migration-176 agreements have no snapshot. Fall back to the
      // scalar columns, but total the SAME way the snapshot path does —
      // additively, location services included.
      const qty = Number(updates.machine_quantity ?? current?.machine_quantity) || 0;
      const unitPrice = Number(updates.machine_unit_price ?? current?.machine_unit_price) || 0;
      const freightPerMachine = Number(updates.freight_per_machine ?? current?.freight_per_machine) || 0;
      const locationsPurchased = Number(updates.locations_purchased ?? current?.locations_purchased) || 0;
      const locationFee = Number(updates.location_fee_per_secured ?? current?.location_fee_per_secured) || 0;

      const includeEquipment = (updates.include_equipment ?? current?.include_equipment) !== false;
      const includeLocationServices = (updates.include_location_services ?? current?.include_location_services) !== false;
      const includeShippingStorage = (updates.include_shipping_storage ?? current?.include_shipping_storage) !== false;

      const depositOnly = (updates.location_services_deposit_only ?? current?.location_services_deposit_only) === true;
      const depositAmount = Number(updates.location_services_deposit_amount ?? current?.location_services_deposit_amount) || 0;

      updates.equipment_subtotal = includeEquipment ? round2(qty * unitPrice) : 0;
      updates.freight_total = includeShippingStorage ? round2(qty * freightPerMachine) : 0;
      updates.max_location_service_value = includeLocationServices
        ? round2(locationsPurchased * locationFee)
        : 0;

      const locationUpfront = includeLocationServices
        ? (depositOnly
            ? Math.min(depositAmount, Number(updates.max_location_service_value))
            : Number(updates.max_location_service_value))
        : 0;

      updates.total_due_prior_to_procurement = round2(
        Number(updates.equipment_subtotal) +
          Number(updates.freight_total) +
          locationUpfront,
      );
    }
  }

  const { data, error } = await supabaseAdmin
    .from("purchase_agreements")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });

  // Log activity
  const changedKeys = Object.keys(updates).filter((k) => k !== "updated_at");
  await supabaseAdmin.from("agreement_activity_log").insert({
    agreement_id: id,
    user_id: user.id,
    activity_type: "updated",
    description: `Agreement updated: ${changedKeys.join(", ")}`,
  });

  return NextResponse.json(data);
}

/* ------------------------------------------------------------------ */
/*  DELETE — Delete draft/generated agreement (admin only)            */
/* ------------------------------------------------------------------ */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (user.role !== "admin") {
    return NextResponse.json(
      { error: "Only admins can delete agreements" },
      { status: 403 },
    );
  }

  const { id } = await params;

  const denied = await assertCanAccess(user, "agreement", id);

  if (denied) return denied;

  // Verify agreement exists and is in deletable status
  const { data: agreement, error: fetchErr } = await supabaseAdmin
    .from("purchase_agreements")
    .select("id, agreement_status")
    .eq("id", id)
    .single();

  if (fetchErr || !agreement)
    return NextResponse.json({ error: "Agreement not found" }, { status: 404 });

  if (!["draft", "generated"].includes(agreement.agreement_status)) {
    return NextResponse.json(
      {
        error: `Cannot delete agreement with status "${agreement.agreement_status}". Only draft or generated agreements can be deleted.`,
      },
      { status: 400 },
    );
  }

  // Delete — cascades to signatures, initials, activity via FK ON DELETE CASCADE
  const { error: delErr } = await supabaseAdmin
    .from("purchase_agreements")
    .delete()
    .eq("id", id);

  if (delErr)
    return NextResponse.json({ error: delErr.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
