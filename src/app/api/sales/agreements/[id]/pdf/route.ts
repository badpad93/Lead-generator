import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { generatePurchaseAgreementPdf } from "@/lib/generateAgreementPdf";
import { generateLocationPlacementPdf } from "@/lib/generateLocationPlacementPdf";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";
import { signStoredDocument } from "@/lib/storage/privateDocuments";

/* ------------------------------------------------------------------ */
/*  GET — Generate and return the purchase agreement as PDF           */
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

  const { data: ag, error } = await supabaseAdmin
    .from("purchase_agreements")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !ag)
    return NextResponse.json({ error: "Agreement not found" }, { status: 404 });

  // Signed-text immutability: once an agreement is fully signed, the
  // executed PDF is frozen as a stored file (signed_pdf_url, written by
  // handleFullySignedAgreement). Serve that stored artifact instead of
  // regenerating from current clause code, so a later deploy of new
  // agreement language can never change what an already-signed customer
  // downloads. Drafts/sent (no signed_pdf_url yet) still render live.
  if (typeof ag.signed_pdf_url === "string" && ag.signed_pdf_url) {
    // SEC-15: private bucket — redirect to a short-lived signed URL.
    const url = await signStoredDocument(ag.signed_pdf_url);
    if (!url) return NextResponse.json({ error: "Signed copy unavailable" }, { status: 502 });
    return NextResponse.redirect(url);
  }

  // Fetch signatures and initials
  const [{ data: signatures }, { data: initials }] = await Promise.all([
    supabaseAdmin
      .from("agreement_signatures")
      .select("*")
      .eq("agreement_id", id)
      .order("signed_at", { ascending: false }),
    supabaseAdmin
      .from("agreement_initials")
      .select("*")
      .eq("agreement_id", id)
      .order("initialed_at", { ascending: true }),
  ]);

  try {
    const isLocationPlacement = ag.agreement_type === "location_placement";
    const pdfBytes = isLocationPlacement
      ? await generateLocationPlacementPdf(ag, signatures || [], initials || [])
      : await generatePurchaseAgreementPdf(ag, signatures || [], initials || []);
    const namePart = isLocationPlacement
      ? (ag.location_business_name || "draft")
      : (ag.operator_company_name || "draft");
    const docKind = isLocationPlacement ? "Location-Placement-Agreement" : "Purchase-Agreement";
    const fileName = `${docKind}-${namePart.replace(/[^a-zA-Z0-9]/g, "_")}-${id.slice(0, 8)}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${fileName}"`,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `PDF generation failed: ${msg}` }, { status: 500 });
  }
}
