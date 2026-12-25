import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { getResendClient } from "@/lib/resendClient";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";

const FROM = process.env.MARKETING_FROM_EMAIL || "sales@vendingconnector.com";

const TEMPLATES: Record<string, { subject: string; body: string }> = {
  initial_followup: {
    subject: "Following Up — {{business_name}}",
    body: `Hi {{contact_name}},

I wanted to follow up regarding our conversation about vending services for {{business_name}}. We'd love to help you find the right solution for your location.

Do you have a few minutes this week to chat? I'm happy to answer any questions or walk you through our options.

Best regards,
{{sender_name}}
{{sender_title}}
{{sender_email}}
Vending Connector`,
  },
  check_in: {
    subject: "Checking In — {{business_name}}",
    body: `Hi {{contact_name}},

Just checking in to see if you've had a chance to consider vending services for {{business_name}}. We have operators ready to serve your area and can get started quickly.

Let me know if you'd like to reconnect — happy to help however I can.

Best,
{{sender_name}}
{{sender_title}}
{{sender_email}}
Vending Connector`,
  },
  special_offer: {
    subject: "Limited Time Opportunity — {{business_name}}",
    body: `Hi {{contact_name}},

I wanted to reach out because we have operators actively looking for locations like {{business_name}} in your area. This is a great time to get set up — no cost to you, and machines can be placed within weeks.

Would you like to learn more? I'm available for a quick call at your convenience.

Best regards,
{{sender_name}}
{{sender_title}}
{{sender_email}}
Vending Connector`,
  },
  missing_info: {
    subject: "Oops — We're Missing Your Info!",
    body: `Hi {{contact_name}},

We recently connected but it looks like we didn't get all of your information — that's on us! We want to make sure we can serve you properly.

Could you reply to this email or send the following details to james@apexaivending.com?

- Full Name
- Business Name
- Address
- Email
- Phone Number
- Business Operational Area (cities/regions you serve or operate in)

Once we have your info, we'll get you set up right away. We appreciate your time and look forward to working with you!

Best regards,
{{sender_name}}
{{sender_title}}
{{sender_email}}
Vending Connector`,
  },
  non_circumvention: {
    subject: "Non-Circumvention Agreement — Please Sign to Receive Location Details",
    body: `Hi {{contact_name}},

We completely understand your apprehension — and we want to make sure you feel comfortable before we share any confidential location details.

Please sign our Site Walkthrough Non-Circumvention & Confidentiality Agreement so we can share the location details with you. Once it's signed, we'll send over everything you need right away.

This agreement simply protects both parties and ensures a fair process for everyone involved.

Please reply to this email or contact james@apexaivending.com if you have any questions.

Best regards,
{{sender_name}}
{{sender_title}}
{{sender_email}}
Vending Connector`,
  },
  custom: {
    subject: "",
    body: "",
  },
};

function resolveMergeFields(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || "");
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id: leadId } = await params;
  const denied = await assertCanAccess(user, "lead", leadId);
  if (denied) return denied;

  const { data, error } = await supabaseAdmin
    .from("lead_emails")
    .select("*")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id: leadId } = await params;
  const denied = await assertCanAccess(user, "lead", leadId);
  if (denied) return denied;
  const body = await req.json();
  const { template, subject, email_body, to_email, cc_emails, attachments } = body;

  if (!to_email) return NextResponse.json({ error: "Recipient email required" }, { status: 400 });
  if (!subject) return NextResponse.json({ error: "Subject required" }, { status: 400 });
  if (!email_body) return NextResponse.json({ error: "Email body required" }, { status: 400 });

  const { data: lead } = await supabaseAdmin
    .from("sales_leads")
    .select("*")
    .eq("id", leadId)
    .single();

  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("full_name, email, role")
    .eq("id", user.id)
    .single();

  const ROLE_TITLES: Record<string, string> = {
    admin: "Director of Sales",
    director_of_sales: "Director of Sales",
    market_leader: "Market Leader",
    sales: "Business Development Partner",
  };

  const mergeVars: Record<string, string> = {
    business_name: lead.business_name || "",
    contact_name: lead.contact_name || lead.business_name || "there",
    email: lead.email || "",
    phone: lead.phone || "",
    sender_name: profile?.full_name || "Your Vending Connector Rep",
    sender_email: profile?.email || "",
    sender_title: ROLE_TITLES[profile?.role || "sales"] || "Business Development Partner",
  };

  const resolvedSubject = resolveMergeFields(subject, mergeVars);
  const resolvedBody = resolveMergeFields(email_body || "", mergeVars);

  if (!resolvedBody.trim()) {
    return NextResponse.json({ error: "Email body resolved to empty" }, { status: 400 });
  }

  const htmlBody = resolvedBody
    .split("\n")
    .map((line: string) => {
      if (line.trim() === "") return "<br/>";
      const escaped = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `<p style="margin:0 0 8px;color:#374151;font-size:14px;line-height:1.6;">${escaped}</p>`;
    })
    .join("");

  const toList: string[] = Array.isArray(to_email) ? to_email : [to_email];
  const ccList: string[] = cc_emails
    ? (Array.isArray(cc_emails) ? cc_emails : cc_emails.split(",").map((e: string) => e.trim())).filter(Boolean)
    : [];

  const resendAttachments = (attachments || []).map((a: { filename: string; content: string }) => ({
    filename: a.filename,
    content: Buffer.from(a.content, "base64"),
  }));

  const { error: sendError } = await getResendClient().emails.send({
    from: FROM,
    to: toList,
    ...(ccList.length > 0 ? { cc: ccList } : {}),
    subject: resolvedSubject,
    text: resolvedBody,
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;">
        <div style="margin-bottom:24px;">
          <span style="font-size:20px;font-weight:700;color:#16a34a;">Vending Connector</span>
        </div>
        ${htmlBody}
      </div>
    `,
    ...(resendAttachments.length > 0 ? { attachments: resendAttachments } : {}),
  });

  if (sendError) {
    return NextResponse.json({ error: `Failed to send: ${sendError.message}` }, { status: 500 });
  }

  const allRecipients = [...toList, ...ccList].join(", ");

  const { error: dbError } = await supabaseAdmin.from("lead_emails").insert({
    lead_id: leadId,
    sent_by: user.id,
    to_email: allRecipients,
    subject: resolvedSubject,
    body: resolvedBody,
    template_name: template || "custom",
    status: "sent",
  });

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
