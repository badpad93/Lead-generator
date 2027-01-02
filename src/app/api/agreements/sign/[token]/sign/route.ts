import { createResend } from "@/lib/monitoring/resend";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { handleFullySignedAgreement } from "@/lib/generateAgreementPdf";

import { getRequiredInitialKeys } from "@/lib/agreementInitials";
import { APEX_ADMIN_NOTIFY } from "@/lib/adminNotifyRecipients";
import { coffeeAcksSatisfied, unissuedCoffeeTermsNeedRefresh } from "@/lib/agreements/coffeeSupplyPackage";

const FROM_EMAIL = process.env.FROM_EMAIL || "receipts@bytebitevending.com";
const ALWAYS_CC = [...APEX_ADMIN_NOTIFY];

function getResend() {
  return createResend(process.env.RESEND_API_KEY);
}

/* ------------------------------------------------------------------ */
/*  POST — Submit operator signature (public, token-based auth)       */
/* ------------------------------------------------------------------ */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;

  // Look up agreement
  const { data: agreement, error: agErr } = await supabaseAdmin
    .from("purchase_agreements")
    .select("*")
    .eq("sign_token", token)
    .single();

  if (agErr || !agreement) {
    return NextResponse.json({ error: "Agreement not found" }, { status: 404 });
  }

  if (["cancelled", "expired", "signed"].includes(agreement.agreement_status)) {
    return NextResponse.json(
      { error: "This agreement cannot be signed" },
      { status: 400 },
    );
  }

  if (unissuedCoffeeTermsNeedRefresh(agreement)) {
    return NextResponse.json(
      { error: "This coffee agreement draft needs review. Please contact your representative for the current agreement." },
      { status: 409 },
    );
  }

  // Validate the required initials exist — derived from THIS
  // agreement's included sections (same shared derivation the sign
  // page renders from), never a fixed count. An agreement whose line
  // items only produce equipment sections requires exactly those.
  const requiredInitials = getRequiredInitialKeys(agreement);
  if (requiredInitials.length > 0) {
    const { count: initialsCount } = await supabaseAdmin
      .from("agreement_initials")
      .select("*", { count: "exact", head: true })
      .eq("agreement_id", agreement.id)
      .eq("signer_type", "operator")
      .in("section_key", requiredInitials);

    if ((initialsCount || 0) < requiredInitials.length) {
      return NextResponse.json(
        {
          error: `All ${requiredInitials.length} section${requiredInitials.length === 1 ? "" : "s"} must be initialed before signing. ${initialsCount || 0} of ${requiredInitials.length} completed.`,
        },
        { status: 400 },
      );
    }
  }

  const body = await req.json();
  const {
    signer_name,
    signer_company,
    signer_title,
    signature_data,
    signature_type,
    coffee_ack_exclusive_supply,
    coffee_ack_minimum_purchase,
    coffee_ack_shipping_service_return,
  } = body;

  // Validate required fields
  if (!signer_name || typeof signer_name !== "string" || signer_name.trim() === "") {
    return NextResponse.json({ error: "signer_name is required" }, { status: 400 });
  }
  if (!signature_data || typeof signature_data !== "string" || signature_data.trim() === "") {
    return NextResponse.json({ error: "signature_data is required" }, { status: 400 });
  }

  // Coffee acknowledgments (Phase 5C-a10.1). When this agreement requires
  // the Equipment Loan & Beverage Supply Agreement, the customer must have
  // checked all three acknowledgments. Enforced HERE — before any signature
  // is written — so a rejected attempt persists nothing (never a partial).
  // Server-side enforcement; the disabled-button UI is defense in depth only.
  const acks = {
    coffee_ack_exclusive_supply: coffee_ack_exclusive_supply === true,
    coffee_ack_minimum_purchase: coffee_ack_minimum_purchase === true,
    coffee_ack_shipping_service_return: coffee_ack_shipping_service_return === true,
  };
  const coffeeRequired = agreement.coffee_supply_required === true;
  if (!coffeeAcksSatisfied({ coffeeSupplyRequired: coffeeRequired, acks })) {
    return NextResponse.json(
      {
        error:
          "You must accept all three Equipment Loan & Beverage Supply Agreement acknowledgments before signing.",
        reason: "coffee_acknowledgments_required",
      },
      { status: 400 },
    );
  }

  // Get IP address
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    null;

  // Record the signature AND the agreement status/acknowledgment update in
  // ONE transaction (a plpgsql function body — atomic by Postgres
  // semantics). This replaces the previous two-write sequence: the
  // signature can no longer persist unless the status + coffee
  // acknowledgments persist with it. Coffee acks (validated all-true above)
  // are set inside the transaction only when coffee_supply_required.
  const { data: rpc, error: rpcErr } = await supabaseAdmin.rpc(
    "record_operator_signature",
    {
      p_agreement_id: agreement.id,
      p_signer_name: signer_name.trim(),
      p_signer_company: signer_company?.trim() || "",
      p_signer_title: signer_title?.trim() || "",
      p_signature_data: signature_data.trim(),
      p_signature_type: signature_type || "typed",
      p_ip_address: ip,
      p_ack_exclusive_supply: acks.coffee_ack_exclusive_supply,
      p_ack_minimum_purchase: acks.coffee_ack_minimum_purchase,
      p_ack_shipping_service_return: acks.coffee_ack_shipping_service_return,
    },
  );

  if (rpcErr || !rpc) {
    return NextResponse.json(
      { error: rpcErr?.message || "Failed to record signature" },
      { status: 500 },
    );
  }

  const result = rpc as {
    signature: Record<string, unknown>;
    agreement_status: string;
    fully_executed: boolean;
  };
  const signature = result.signature;
  const newStatus = result.agreement_status;
  const isFullySigned = result.fully_executed;

  // Sync status back to the sales order if linked
  if (agreement.order_id) {
    await supabaseAdmin
      .from("sales_orders")
      .update({
        agreement_status: newStatus === "signed" ? "signed" : "partially_signed",
      })
      .eq("id", agreement.order_id);
  }

  // Log activity
  await supabaseAdmin.from("agreement_activity_log").insert({
    agreement_id: agreement.id,
    activity_type: "operator_signed",
    description: `Operator signed by ${signer_name}${signer_title ? `, ${signer_title}` : ""}${isFullySigned ? " — Agreement fully executed" : ""}`,
  });

  // Send notification email to Apex representative and CC addresses
  if (process.env.RESEND_API_KEY) {
    try {
      const notifyTo: string[] = [];
      if (agreement.apex_representative_email) {
        notifyTo.push(agreement.apex_representative_email);
      }
      for (const addr of ALWAYS_CC) {
        if (!notifyTo.includes(addr)) notifyTo.push(addr);
      }

      if (notifyTo.length > 0) {
        // Canonical agreement editor — the order-scoped editor page
        // this used to link to was deleted in the rails consolidation.
        const crmUrl = `${process.env.NEXT_PUBLIC_SITE_URL || "https://vendingconnector.com"}/sales/agreements/${agreement.id}`;

        await getResend().emails.send({
          from: FROM_EMAIL,
          to: notifyTo,
          subject: `Agreement Signed — ${agreement.operator_company_name || "Operator"}`,
          html: `
<p><strong>${agreement.operator_legal_name || signer_name}</strong> (${agreement.operator_company_name}) has signed the Purchase Agreement.</p>
<ul>
  <li><strong>Signer:</strong> ${signer_name}</li>
  <li><strong>Company:</strong> ${signer_company || agreement.operator_company_name || "—"}</li>
  <li><strong>Title:</strong> ${signer_title || "—"}</li>
  ${Number(agreement.machine_quantity) > 0 ? `<li><strong>Machine${agreement.machine_quantity > 1 ? "s" : ""}:</strong> ${agreement.machine_quantity}x ${agreement.machine_model}</li>` : ""}
  <li><strong>Total:</strong> $${Number(agreement.total_due_prior_to_procurement || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</li>
  <li><strong>Status:</strong> ${isFullySigned ? "Fully Executed" : "Awaiting Apex Countersignature"}</li>
</ul>
<p><a href="${crmUrl}" style="display:inline-block;background:#16a34a;color:#ffffff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:600;">View Agreement in CRM</a></p>
<p style="font-size:13px;color:#6b7280;margin-top:24px;">Apex AI Vending &bull; vendingconnector.com</p>
          `.trim(),
        });
      }
    } catch {
      // Notification is best-effort — failure should not block signing
    }
  }

  // When fully signed: generate PDF, upload, email, save to account
  if (isFullySigned) {
    try {
      await handleFullySignedAgreement(agreement.id);
    } catch (e) {
      // Signing itself already succeeded, but record WHY the
      // post-execution side effects (PDF, invoice) failed so a
      // "payment didn't trigger" report has a trail to follow.
      await supabaseAdmin.from("agreement_activity_log").insert({
        agreement_id: agreement.id,
        activity_type: "post_sign_processing_failed",
        description: `handleFullySignedAgreement threw after operator signature: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    signature,
    agreement_status: newStatus,
    fully_executed: isFullySigned,
  });
}
