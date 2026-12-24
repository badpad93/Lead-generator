import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { assertCanAccessAll } from "@/lib/sales/assertCanAccess";

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

const MAX_SIZE = 10 * 1024 * 1024; // 10MB

/** file_type becomes part of the storage path — keep it to a safe token. */
const SAFE_FILE_TYPE = /^[a-z0-9_]{1,32}$/;

/**
 * POST /api/intake/upload — attach a document to a CRM account / order.
 *
 * SEC-16: staff only. The only caller is the signed-in /location-intake form
 * (a same-origin fetch, so the session cookie is sent). There is no public
 * anonymous upload flow, so no intake token is issued: an anonymous or
 * non-sales caller gets 401, and a sales user may only attach to an
 * account/order they can access (SEC-12 rules).
 */
export async function POST(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const accountId = formData.get("account_id") as string | null;
  const dealId = formData.get("deal_id") as string | null;
  const fileType = formData.get("file_type") as string || "document";

  if (!SAFE_FILE_TYPE.test(fileType)) {
    return NextResponse.json({ error: "Invalid file_type" }, { status: 400 });
  }

  // deal_id is stored in sales_documents.order_id (FK → sales_orders).
  const denied = await assertCanAccessAll(user, [["account", accountId], ["order", dealId]]);
  if (denied) return denied;

  if (!file) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    return NextResponse.json({ error: "File type not allowed" }, { status: 400 });
  }

  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "File too large (max 10MB)" }, { status: 400 });
  }

  // Build storage path
  const folder = accountId ? `rep-docs/${accountId}` : "rep-docs/unlinked";
  const ext = file.name.split(".").pop() || "bin";
  const filename = `${fileType}_${Date.now()}.${ext}`;
  const storagePath = `${folder}/${filename}`;

  // Upload to Supabase Storage
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await supabaseAdmin.storage
    .from("sales-documents")
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  // Generate signed URL (24h)
  const { data: signedData } = await supabaseAdmin.storage
    .from("sales-documents")
    .createSignedUrl(storagePath, 60 * 60 * 24);

  const signedUrl = signedData?.signedUrl || "";

  // Save to documents table
  const { data: doc, error: docError } = await supabaseAdmin
    .from("sales_documents")
    .insert({
      account_id: accountId || null,
      order_id: dealId || null,
      file_url: storagePath,
      type: fileType as "contract" | "receipt" | "order_pdf",
      file_name: file.name,
    })
    .select("id")
    .single();

  if (docError) {
    return NextResponse.json({ error: "File uploaded but failed to save record" }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    document_id: doc?.id,
    file_url: storagePath,
    signed_url: signedUrl,
    file_name: file.name,
  });
}
