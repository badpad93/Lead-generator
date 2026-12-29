"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase";
import { Plus, Loader2, Search, X, UserPlus, ArrowRight, Trash2, PhoneOff, Phone, Upload, FileSpreadsheet, AlertCircle, CheckCircle2, AlertTriangle, CheckSquare, Pencil, Building2, Mail, Send, Clock, ShieldCheck, Paperclip, FileSignature, Globe } from "lucide-react";
import { ENTITY_TYPES, IMMEDIATE_NEEDS, type SalesLead, type EntityType, type ImmediateNeed } from "@/lib/salesTypes";
import { exportRowsToCsv } from "@/lib/spreadsheetExport";
import LeadActivitySection from "./LeadActivitySection";
import LeadGoalsSection from "./LeadGoalsSection";
import FollowUpQueue from "./FollowUpQueue";
import FollowUpControl from "./FollowUpControl";

const LEAD_FIELDS: { key: LeadFieldKey; label: string; required?: boolean }[] = [
  { key: "business_name", label: "Business Name", required: true },
  { key: "contact_name", label: "Contact Name" },
  { key: "phone", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "address", label: "Address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "source", label: "Source" },
  { key: "notes", label: "Notes" },
  { key: "entity_type", label: "Entity Type" },
  { key: "immediate_need", label: "Immediate Need" },
];

type LeadFieldKey = "business_name" | "contact_name" | "phone" | "email" | "address" | "city" | "state" | "source" | "notes" | "entity_type" | "immediate_need";

const HEADER_ALIASES: Record<string, LeadFieldKey> = {
  "business name": "business_name",
  "business": "business_name",
  "company": "business_name",
  "company name": "business_name",
  "name": "business_name",
  "contact name": "contact_name",
  "contact": "contact_name",
  "contact person": "contact_name",
  "first name": "contact_name",
  "phone": "phone",
  "phone number": "phone",
  "telephone": "phone",
  "cell": "phone",
  "mobile": "phone",
  "email": "email",
  "email address": "email",
  "e-mail": "email",
  "address": "address",
  "street": "address",
  "street address": "address",
  "city": "city",
  "town": "city",
  "state": "state",
  "st": "state",
  "province": "state",
  "source": "source",
  "lead source": "source",
  "notes": "notes",
  "note": "notes",
  "comments": "notes",
  "entity type": "entity_type",
  "type": "entity_type",
  "immediate need": "immediate_need",
  "need": "immediate_need",
};

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let current = "";
  let inQuotes = false;
  let row: string[] = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(current.trim());
        current = "";
      } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
        row.push(current.trim());
        current = "";
        if (row.some((c) => c)) rows.push(row);
        row = [];
        if (ch === "\r") i++;
      } else {
        current += ch;
      }
    }
  }
  row.push(current.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}

const ENTITY_COLORS: Record<string, { border: string; badge: string; badgeText: string; dot: string }> = {
  location: { border: "border-green-400", badge: "bg-green-100 ring-green-300", badgeText: "text-green-800", dot: "bg-green-500" },
  operator: { border: "border-blue-400", badge: "bg-blue-100 ring-blue-300", badgeText: "text-blue-800", dot: "bg-blue-500" },
};

function getEntityColor(type: string | null | undefined) {
  return ENTITY_COLORS[type || ""] || null;
}

function autoMapColumns(headers: string[]): Record<number, LeadFieldKey | ""> {
  const mapping: Record<number, LeadFieldKey | ""> = {};
  const used = new Set<LeadFieldKey>();

  headers.forEach((h, i) => {
    const normalized = h.toLowerCase().replace(/[_\-]/g, " ").trim();
    const match = HEADER_ALIASES[normalized];
    if (match && !used.has(match)) {
      mapping[i] = match;
      used.add(match);
    } else {
      mapping[i] = "";
    }
  });

  return mapping;
}

export default function LeadsPage() {
  const router = useRouter();
  const [leads, setLeads] = useState<SalesLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [userId, setUserId] = useState("");
  const [userRole, setUserRole] = useState<"admin" | "sales">("sales");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [salesUsers, setSalesUsers] = useState<{ id: string; full_name: string }[]>([]);
  const [stateFilter, setStateFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "urgent" | "type">("newest");
  const [hideDnc, setHideDnc] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [repFilter, setRepFilter] = useState("");
  const [addForm, setAddForm] = useState({
    business_name: "", contact_name: "", phone: "", email: "", address: "", city: "", state: "", source: "", notes: "", do_not_call: false, entity_type: "location" as EntityType, immediate_need: "" as ImmediateNeed | "",
    location_name: "", industry: "", zip: "", employee_count: "", traffic_count: "", decision_maker_name: "", decision_maker_email: "", machine_type: "", machines_requested: "1", business_hours: "8",
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [editingLead, setEditingLead] = useState<SalesLead | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Convert-to-deal state
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertSaving, setConvertSaving] = useState(false);
  // New "Convert to Order" flow — skip the pipeline picker, ask for
  // the two inputs the pricing engine actually needs on day one.
  const [convertNumLocations, setConvertNumLocations] = useState<string>("1");
  const [convertTenTenTen, setConvertTenTenTen] = useState(false);
  // Buyer selection for LOCATION leads — the location is the
  // commodity being sold, so the order must bill an operator. The
  // rep either picks an existing sales account or types the
  // operator's info.
  const [convertBuyerMode, setConvertBuyerMode] = useState<"account" | "manual">("account");
  const [convertAccounts, setConvertAccounts] = useState<
    { id: string; business_name: string | null; contact_name: string | null; email: string | null }[]
  >([]);
  const [convertAccountSearch, setConvertAccountSearch] = useState("");
  const [convertAccountId, setConvertAccountId] = useState("");
  const [convertOperator, setConvertOperator] = useState({
    business_name: "",
    contact_name: "",
    email: "",
    phone: "",
  });
  const convertingLead = convertingLeadId
    ? leads.find((l) => l.id === convertingLeadId) ?? null
    : null;
  const convertingIsLocation = convertingLead?.entity_type === "location";
  const [salesPipelines, setSalesPipelines] = useState<{ id: string; name: string }[]>([]);

  // Lead → Placement Agreement + Publish state
  const [placementCreating, setPlacementCreating] = useState<string | null>(null);
  const [publishLead, setPublishLead] = useState<SalesLead | null>(null);
  const [publishForm, setPublishForm] = useState({
    title: "",
    description: "",
    price: "250",
    city: "",
    state: "",
    zip: "",
    entity_type: "",
    foot_traffic: "",
    square_footage: "",
    business_type: "",
  });
  const [publishSaving, setPublishSaving] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  // CSV Import state
  const [showImport, setShowImport] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<number, LeadFieldKey | "">>({});
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);

  const [deduping, setDeduping] = useState(false);

  // Email follow-up state
  const [emailLead, setEmailLead] = useState<SalesLead | null>(null);
  const [emailTemplate, setEmailTemplate] = useState("initial_followup");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailHistory, setEmailHistory] = useState<{ id: string; subject: string; to_email: string; created_at: string; template_name: string }[]>([]);
  const [showEmailHistory, setShowEmailHistory] = useState(false);
  const [emailCc, setEmailCc] = useState("");
  const [emailAttachments, setEmailAttachments] = useState<{ filename: string; content: string }[]>([]);
  const [ncaSending, setNcaSending] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserClient();
    async function init() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      setToken(session.access_token);
      setUserId(session.user.id);

      const [usersRes, pipRes] = await Promise.all([
        fetch("/api/sales/users", { headers: { Authorization: `Bearer ${session.access_token}` } }),
        fetch("/api/pipelines?type=sales", { headers: { Authorization: `Bearer ${session.access_token}` } }),
      ]);
      if (usersRes.ok) {
        const users = await usersRes.json();
        setSalesUsers(users);
        const me = users.find((u: { id: string }) => u.id === session.user.id);
        if (me?.role === "admin" || me?.role === "director_of_sales" || me?.role === "market_leader") setUserRole("admin");
      }
      if (pipRes.ok) setSalesPipelines(await pipRes.json());
    }
    init();
  }, []);

  const fetchLeads = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const res = await fetch("/api/sales/leads", { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
      setLeads(await res.json());
    } else {
      console.error("Failed to fetch leads:", res.status, await res.text().catch(() => ""));
    }
    setLoading(false);
  }, [token]);

  useEffect(() => { fetchLeads(); }, [fetchLeads]);

  async function handleAdd() {
    // For location leads, mirror the Location Details fields into the
    // top-level sales_leads columns so the underlying row is valid
    // without the admin having to type the same info twice. The pricing
    // engine reads employee_count/traffic_count/business_hours/machines_
    // requested from Location Details; those aren't mirrored — they
    // travel through the API as-is.
    const isLocation = addForm.entity_type === "location";
    const payload = isLocation
      ? {
          ...addForm,
          business_name: addForm.location_name || addForm.business_name,
          contact_name: addForm.decision_maker_name || addForm.contact_name,
          email: addForm.decision_maker_email || addForm.email,
        }
      : addForm;

    if (isLocation) {
      const missing: string[] = [];
      if (!addForm.location_name) missing.push("Location Name");
      if (!addForm.industry) missing.push("Industry");
      if (!addForm.city?.trim()) missing.push("City");
      if (!addForm.zip) missing.push("ZIP Code");
      if (!addForm.employee_count) missing.push("Employee Count");
      if (!addForm.traffic_count) missing.push("Foot Traffic");
      if (!addForm.decision_maker_name) missing.push("Decision Maker Name");
      if (!addForm.decision_maker_email) missing.push("Decision Maker Email");
      if (!addForm.phone) missing.push("Phone");
      if (!addForm.machine_type) missing.push("Machine Type");
      if (missing.length > 0) {
        alert(`Required location fields missing: ${missing.join(", ")}`);
        return;
      }
    } else {
      if (!addForm.business_name) return;
      if (!addForm.city.trim()) { alert("City is required"); return; }
    }
    const res = await fetch("/api/sales/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to add lead");
      return;
    }
    setAddForm({ business_name: "", contact_name: "", phone: "", email: "", address: "", city: "", state: "", source: "", notes: "", do_not_call: false, entity_type: "location", immediate_need: "", location_name: "", industry: "", zip: "", employee_count: "", traffic_count: "", decision_maker_name: "", decision_maker_email: "", machine_type: "", machines_requested: "1", business_hours: "8" });
    setShowAdd(false);
    fetchLeads();
  }

  async function handleClaim(id: string) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "claim" }),
    });
    fetchLeads();
  }

  async function handleAssign(id: string, assignTo: string) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ assigned_to: assignTo }),
    });
    fetchLeads();
  }

  function openConvertDialog(id: string) {
    setConvertingLeadId(id);
    setConvertError(null);
    setConvertNumLocations("1");
    setConvertTenTenTen(false);
    setConvertBuyerMode("account");
    setConvertAccountId("");
    setConvertAccountSearch("");
    setConvertOperator({ business_name: "", contact_name: "", email: "", phone: "" });
    // Lazy-load accounts for the buyer picker when converting a
    // location lead. One fetch per page visit is plenty.
    const lead = leads.find((l) => l.id === id);
    if (lead?.entity_type === "location" && convertAccounts.length === 0) {
      fetch("/api/sales/accounts", {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.json())
        .then((d) => {
          const rows = (d?.accounts ?? d ?? []) as typeof convertAccounts;
          if (Array.isArray(rows)) setConvertAccounts(rows);
        })
        .catch(() => {});
    }
  }

  async function handleConvert() {
    if (!convertingLeadId) return;
    if (convertingIsLocation) {
      if (convertBuyerMode === "account" && !convertAccountId) {
        setConvertError("Select the operator account buying this location.");
        return;
      }
      if (
        convertBuyerMode === "manual" &&
        !convertOperator.business_name.trim() &&
        !convertOperator.email.trim()
      ) {
        setConvertError("Enter the operator's business name or email.");
        return;
      }
    }
    setConvertSaving(true);
    setConvertError(null);
    const res = await fetch(`/api/sales/leads/${convertingLeadId}/convert-to-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        is_ten_ten_ten: convertTenTenTen,
        num_locations: Math.max(1, Number(convertNumLocations) || 1),
        ...(convertingIsLocation
          ? convertBuyerMode === "account"
            ? { operator_account_id: convertAccountId }
            : {
                operator: {
                  business_name: convertOperator.business_name.trim() || undefined,
                  contact_name: convertOperator.contact_name.trim() || undefined,
                  email: convertOperator.email.trim() || undefined,
                  phone: convertOperator.phone.trim() || undefined,
                },
              }
          : {}),
      }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      setConvertingLeadId(null);
      if (json.order_id) {
        // Land the rep straight on the new order so they can price
        // it, send it, and move on — no pipeline stop.
        router.push(`/sales/orders/${json.order_id}`);
      } else {
        fetchLeads();
      }
    } else {
      const err = await res.json().catch(() => ({}));
      setConvertError(err.error || `Conversion failed (${res.status})`);
    }
    setConvertSaving(false);
  }

  async function handleDedup() {
    if (!confirm("Merge duplicate leads? For each business name this keeps the best lead and merges the others into it (their emails, orders and history move to the kept lead; a snapshot of each merged lead is saved).")) return;
    setDeduping(true);
    const res = await fetch("/api/admin/dedup-leads", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      alert(`Removed ${data.deleted} duplicate lead${data.deleted !== 1 ? "s" : ""} across ${data.groups_deduped} business name${data.groups_deduped !== 1 ? "s" : ""}.`);
      fetchLeads();
    } else {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to remove duplicates");
    }
    setDeduping(false);
  }

  async function handleCreatePlacementAgreement(lead: SalesLead) {
    if (lead.location_placement_agreement_id) {
      router.push(`/sales/agreements/${lead.location_placement_agreement_id}`);
      return;
    }
    setPlacementCreating(lead.id);
    try {
      const res = await fetch("/api/sales/agreements", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ agreement_type: "location_placement", from_lead_id: lead.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok && body.agreement_id) {
        router.push(`/sales/agreements/${body.agreement_id}`);
        return;
      }
      if (!res.ok) {
        alert(body.error || "Failed to create agreement");
        return;
      }
      router.push(`/sales/agreements/${body.id}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to create agreement");
    } finally {
      setPlacementCreating(null);
    }
  }

  function openPublishModal(lead: SalesLead) {
    setPublishLead(lead);
    setPublishError(null);
    // Best-effort parse of the lead's existing address for prefill.
    const raw = lead.address || "";
    const m = raw.match(/^(.*?),\s*([^,]+),\s*([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)\s*$/);
    const m2 = raw.match(/^(.*?),\s*([^,]+),\s*([A-Za-z]{2})\s*$/);
    let parsedCity = lead.city || "";
    let parsedState = lead.state || "";
    let parsedZip = "";
    if (m) { parsedCity = parsedCity || m[2]; parsedState = parsedState || m[3].toUpperCase(); parsedZip = m[4]; }
    else if (m2) { parsedCity = parsedCity || m2[2]; parsedState = parsedState || m2[3].toUpperCase(); }
    setPublishForm({
      title: lead.business_name || "",
      description: "",
      price: "250",
      city: parsedCity,
      state: parsedState,
      zip: parsedZip,
      entity_type: (lead.entity_type as string) || "",
      foot_traffic: "",
      square_footage: "",
      business_type: "",
    });
  }

  async function handlePublish() {
    if (!publishLead) return;
    setPublishSaving(true);
    setPublishError(null);
    try {
      const res = await fetch(`/api/sales/leads/${publishLead.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: publishForm.title.trim() || undefined,
          description: publishForm.description.trim(),
          price: Number(publishForm.price),
          city: publishForm.city.trim() || undefined,
          state: publishForm.state.trim() || undefined,
          zip: publishForm.zip.trim() || undefined,
          entity_type: publishForm.entity_type || undefined,
          foot_traffic: publishForm.foot_traffic || undefined,
          square_footage: publishForm.square_footage || undefined,
          business_type: publishForm.business_type || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPublishError(body.error || "Failed to publish listing");
        setPublishSaving(false);
        return;
      }
      setPublishLead(null);
      await fetchLeads();
      alert("Listing created. A verification email was sent to the location owner — the listing goes live once they confirm.");
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : "Failed to publish listing");
    } finally {
      setPublishSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this lead? This cannot be undone.")) return;
    const res = await fetch(`/api/sales/leads/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to delete");
      return;
    }
    fetchLeads();
  }

  async function handleCreateAccount(lead: SalesLead) {
    if (lead.account_id) {
      alert("This lead already has an account linked.");
      return;
    }
    if (!confirm(`Create an account from "${lead.business_name}" and link it to this lead?`)) return;
    const res = await fetch("/api/sales/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        business_name: lead.business_name,
        contact_name: lead.contact_name || null,
        phone: lead.phone || null,
        email: lead.email || null,
        address: [lead.address, lead.city, lead.state].filter(Boolean).join(", ") || null,
        entity_type: lead.entity_type || null,
        notes: lead.notes || null,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to create account");
      return;
    }
    const account = await res.json();
    await fetch(`/api/sales/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ account_id: account.id }),
    });
    fetchLeads();
  }

  async function handleImmediateNeed(id: string, immediate_need: string) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ immediate_need: immediate_need || null }),
    });
    fetchLeads();
  }

  async function handleEntityType(id: string, entity_type: string) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ entity_type: entity_type || null }),
    });
    fetchLeads();
  }

  async function handleToggleUrgent(id: string, current: boolean) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ urgent: !current }),
    });
    fetchLeads();
  }

  async function handleToggleDnc(id: string, current: boolean) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ do_not_call: !current }),
    });
    fetchLeads();
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const parsed = parseCSV(text);
      if (parsed.length < 2) {
        alert("File must have a header row and at least one data row.");
        return;
      }
      const headers = parsed[0];
      const data = parsed.slice(1);
      setCsvHeaders(headers);
      setCsvRows(data);
      setColumnMapping(autoMapColumns(headers));
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  async function handleImport() {
    const businessNameCol = Object.entries(columnMapping).find(([, v]) => v === "business_name");
    if (!businessNameCol) {
      alert("You must map at least the Business Name column.");
      return;
    }

    setImporting(true);
    const leads = csvRows.map((row) => {
      const lead: Record<string, string | boolean> = {};
      Object.entries(columnMapping).forEach(([colIdx, field]) => {
        if (field && row[Number(colIdx)]) {
          lead[field] = row[Number(colIdx)];
        }
      });
      return lead;
    }).filter((l) => l.business_name);

    const res = await fetch("/api/sales/leads/import", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ leads }),
    });

    if (res.ok) {
      const result = await res.json();
      setImportResult(result);
      if (result.imported > 0) fetchLeads();
    } else {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Import failed");
    }
    setImporting(false);
  }

  function resetImport() {
    setCsvHeaders([]);
    setCsvRows([]);
    setColumnMapping({});
    setImportResult(null);
    setShowImport(false);
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((l) => l.id)));
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} selected lead${selected.size > 1 ? "s" : ""}? This cannot be undone.`)) return;
    setBulkDeleting(true);
    const ids = Array.from(selected);
    const res = await fetch("/api/sales/leads/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Bulk delete failed");
    }
    setSelected(new Set());
    setBulkDeleting(false);
    fetchLeads();
  }

  function openBulkEmail() {
    const selectedLeads = leads.filter((l) => selected.has(l.id) && l.email);
    if (selectedLeads.length === 0) {
      alert("None of the selected leads have an email address.");
      return;
    }
    setEmailLead(selectedLeads[0]);
    setEmailTemplate("initial_followup");
    const tpl = EMAIL_TEMPLATES["initial_followup"];
    setEmailSubject(tpl.subject);
    setEmailBody(tpl.body);
    setEmailCc("");
    setEmailAttachments([]);
    setShowEmailHistory(false);
    setEmailHistory([]);
  }

  async function handleBulkSendEmail() {
    const selectedLeads = leads.filter((l) => selected.has(l.id) && l.email);
    if (selectedLeads.length === 0) return;
    if (!emailSubject.trim() || !emailBody.trim()) { alert("Subject and body required."); return; }
    setEmailSending(true);
    let sent = 0;
    let failed = 0;
    for (const lead of selectedLeads) {
      const payload: Record<string, unknown> = {
        template: emailTemplate,
        subject: emailSubject,
        email_body: emailBody,
        to_email: lead.email,
      };
      if (emailCc.trim()) payload.cc_emails = emailCc.trim();
      if (emailAttachments.length > 0) payload.attachments = emailAttachments;
      const res = await fetch(`/api/sales/leads/${lead.id}/emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) sent++;
      else failed++;
    }
    setEmailSending(false);
    setEmailLead(null);
    setSelected(new Set());
    alert(`Sent ${sent} email${sent !== 1 ? "s" : ""}${failed > 0 ? `. ${failed} failed.` : "."}`);
  }

  async function handleStatusChange(id: string, status: string) {
    await fetch(`/api/sales/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    fetchLeads();

    if (status === "won") {
      const lead = leads.find((l) => l.id === id);
      const createOrder = confirm("Lead marked as Won! Create an Order from this lead?");
      if (createOrder) {
        const params = new URLSearchParams();
        params.set("lead_id", id);
        if (lead?.account_id) params.set("account_id", lead.account_id);
        router.push(`/sales/orders/new?${params}`);
      }
    }
  }

  function openEdit(lead: SalesLead) {
    setEditForm({
      business_name: lead.business_name || "",
      contact_name: lead.contact_name || "",
      phone: lead.phone || "",
      email: lead.email || "",
      address: lead.address || "",
      city: lead.city || "",
      state: lead.state || "",
      source: lead.source || "",
      notes: lead.notes || "",
    });
    setEditingLead(lead);
  }

  async function handleSaveEdit() {
    if (!editingLead) return;
    setSaving(true);
    const res = await fetch(`/api/sales/leads/${editingLead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(editForm),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to save changes");
    } else {
      setEditingLead(null);
      fetchLeads();
    }
    setSaving(false);
  }

  const EMAIL_TEMPLATES: Record<string, { label: string; subject: string; body: string }> = {
    initial_followup: {
      label: "Initial Follow-up",
      subject: "Following Up — {{business_name}}",
      body: "Hi {{contact_name}},\n\nI wanted to follow up regarding our conversation about vending services for {{business_name}}. We'd love to help you find the right solution for your location.\n\nDo you have a few minutes this week to chat? I'm happy to answer any questions or walk you through our options.\n\nBest regards,\n{{sender_name}}\n{{sender_title}}\n{{sender_email}}\nVending Connector",
    },
    check_in: {
      label: "Check-in",
      subject: "Checking In — {{business_name}}",
      body: "Hi {{contact_name}},\n\nJust checking in to see if you've had a chance to consider vending services for {{business_name}}. We have operators ready to serve your area and can get started quickly.\n\nLet me know if you'd like to reconnect — happy to help however I can.\n\nBest,\n{{sender_name}}\n{{sender_title}}\n{{sender_email}}\nVending Connector",
    },
    special_offer: {
      label: "Special Offer",
      subject: "Limited Time Opportunity — {{business_name}}",
      body: "Hi {{contact_name}},\n\nI wanted to reach out because we have operators actively looking for locations like {{business_name}} in your area. This is a great time to get set up — no cost to you, and machines can be placed within weeks.\n\nWould you like to learn more? I'm available for a quick call at your convenience.\n\nBest regards,\n{{sender_name}}\n{{sender_title}}\n{{sender_email}}\nVending Connector",
    },
    missing_info: {
      label: "Missing Info",
      subject: "Oops — We're Missing Your Info!",
      body: "Hi {{contact_name}},\n\nWe recently connected but it looks like we didn't get all of your information — that's on us! We want to make sure we can serve you properly.\n\nCould you reply to this email or send the following details to james@apexaivending.com?\n\n- Full Name\n- Business Name\n- Address\n- Email\n- Phone Number\n- Business Operational Area (cities/regions you serve or operate in)\n\nOnce we have your info, we'll get you set up right away. We appreciate your time and look forward to working with you!\n\nBest regards,\n{{sender_name}}\n{{sender_title}}\n{{sender_email}}\nVending Connector",
    },
    non_circumvention: {
      label: "Non-Circumvention Agreement",
      subject: "Non-Circumvention Agreement — Please Sign to Receive Location Details",
      body: "Hi {{contact_name}},\n\nWe completely understand your apprehension — and we want to make sure you feel comfortable before we share any confidential location details.\n\nPlease sign our Site Walkthrough Non-Circumvention & Confidentiality Agreement so we can share the location details with you. Once it's signed, we'll send over everything you need right away.\n\nThis agreement simply protects both parties and ensures a fair process for everyone involved.\n\nPlease reply to this email or contact james@apexaivending.com if you have any questions.\n\nBest regards,\n{{sender_name}}\n{{sender_title}}\n{{sender_email}}\nVending Connector",
    },
    custom: {
      label: "Custom Email",
      subject: "",
      body: "",
    },
  };

  function openEmailModal(lead: SalesLead) {
    setEmailLead(lead);
    setEmailTemplate("initial_followup");
    const tpl = EMAIL_TEMPLATES["initial_followup"];
    setEmailSubject(tpl.subject);
    setEmailBody(tpl.body);
    setEmailCc("");
    setEmailAttachments([]);
    setShowEmailHistory(false);
    loadEmailHistory(lead.id);
  }

  function handleTemplateChange(templateKey: string) {
    setEmailTemplate(templateKey);
    const tpl = EMAIL_TEMPLATES[templateKey];
    if (tpl) {
      setEmailSubject(tpl.subject);
      setEmailBody(tpl.body);
    }
  }

  async function loadEmailHistory(leadId: string) {
    const res = await fetch(`/api/sales/leads/${leadId}/emails`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) setEmailHistory(await res.json());
  }

  async function handleSendEmail() {
    if (!emailLead) return;
    if (!emailLead.email) { alert("This lead has no email address."); return; }
    if (!emailSubject.trim()) { alert("Subject is required."); return; }
    if (!emailBody.trim()) { alert("Email body is required."); return; }
    setEmailSending(true);
    const payload: Record<string, unknown> = {
      template: emailTemplate,
      subject: emailSubject,
      email_body: emailBody,
      to_email: emailLead.email,
    };
    if (emailCc.trim()) payload.cc_emails = emailCc.trim();
    if (emailAttachments.length > 0) payload.attachments = emailAttachments;
    const res = await fetch(`/api/sales/leads/${emailLead.id}/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      loadEmailHistory(emailLead.id);
      setShowEmailHistory(true);
    } else {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "Failed to send email");
    }
    setEmailSending(false);
  }

  async function handleSendNCA(lead: SalesLead) {
    if (!lead.email) { alert("This lead has no email address."); return; }
    setNcaSending(lead.id);
    try {
      const res = await fetch(`/api/sales/leads/${lead.id}/non-circumvention`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        alert(`Non-Circumvention Agreement sent to ${lead.email}`);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Failed to send agreement");
      }
    } catch {
      alert("Network error — please try again");
    } finally {
      setNcaSending(null);
    }
  }

  const availableStates = Array.from(
    new Set(leads.map((l) => (l.state || "").trim().toUpperCase()).filter(Boolean))
  ).sort();

  const filtered = leads.filter((l) => {
    if (hideDnc && l.do_not_call) return false;
    if (statusFilter && l.status !== statusFilter) return false;
    if (stateFilter && (l.state || "").toUpperCase() !== stateFilter) return false;
    if (typeFilter && (l.entity_type || "") !== typeFilter) return false;
    if (repFilter === "__unassigned__" && l.assigned_to) return false;
    if (repFilter && repFilter !== "__unassigned__" && l.assigned_to !== repFilter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      l.business_name.toLowerCase().includes(q) ||
      (l.contact_name || "").toLowerCase().includes(q) ||
      (l.state || "").toLowerCase().includes(q) ||
      (l.city || "").toLowerCase().includes(q)
    );
  }).sort((a, b) => {
    if (sortBy === "urgent") {
      if (a.urgent && !b.urgent) return -1;
      if (!a.urgent && b.urgent) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortBy === "type") {
      const aType = a.entity_type || "";
      const bType = b.entity_type || "";
      if (aType !== bType) return aType.localeCompare(bType);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortBy === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const statusColor: Record<string, string> = {
    new: "bg-blue-50 text-blue-700 ring-blue-200",
    initiated: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    // Call 1 / Call 2 sit between initiated and contacted — two
    // deepening shades of purple so a scanner instantly sees which
    // attempt this lead is on without reading the label.
    call_1: "bg-purple-50 text-purple-700 ring-purple-200",
    call_2: "bg-purple-100 text-purple-800 ring-purple-300",
    contacted: "bg-yellow-50 text-yellow-700 ring-yellow-200",
    qualified: "bg-green-50 text-green-700 ring-green-200",
    won: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    unqualified: "bg-gray-100 text-gray-600 ring-gray-200",
    lost: "bg-red-50 text-red-700 ring-red-200",
  };

  return (
    <div className="p-6">
      {/*
        Header row: flex-wrap so the button group drops to a new line
        instead of overflowing / pushing Export Report off-screen on
        narrower widths. The button row itself wraps too so all four
        actions stay reachable at every viewport width.
      */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Leads</h1>
        <div className="flex flex-wrap gap-2">
          {userRole === "admin" && (
            <button
              onClick={handleDedup}
              disabled={deduping}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {deduping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Remove Duplicates
            </button>
          )}
          <button
            onClick={() => {
              // Read-only export of the currently-filtered leads to CSV. No
              // API round-trip, no data mutation — the CSV comes from what's
              // already loaded on the page (so any filters/sort apply).
              exportRowsToCsv({
                filename: "leads_report",
                rows: filtered,
                columns: [
                  { header: "Business", value: (r) => r.business_name },
                  { header: "Contact", value: (r) => r.contact_name },
                  { header: "Phone", value: (r) => r.phone },
                  { header: "Email", value: (r) => r.email },
                  { header: "Address", value: (r) => r.address },
                  { header: "City", value: (r) => r.city },
                  { header: "State", value: (r) => r.state },
                  { header: "Entity Type", value: (r) => r.entity_type },
                  { header: "Immediate Need", value: (r) => r.immediate_need },
                  { header: "Status", value: (r) => r.status },
                  { header: "Assigned To", value: (r) => salesUsers.find((u) => u.id === r.assigned_to)?.full_name || "" },
                  { header: "Notes", value: (r) => r.notes },
                  { header: "Created", value: (r) => r.created_at ? new Date(r.created_at) : null },
                ],
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            title="Download the currently-filtered leads as a CSV file. Opens in Excel and Google Sheets."
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Report
          </button>
          <button
            onClick={() => { setShowImport(!showImport); setShowAdd(false); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Import CSV
          </button>
          <button
            onClick={() => { setShowAdd(!showAdd); setShowImport(false); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Lead
          </button>
        </div>
      </div>

      {/* S4-01: follow-ups due today and new leads nobody has contacted yet. */}
      {token && <FollowUpQueue token={token} refreshKey={leads} onOpenLead={openEdit} onChanged={fetchLeads} />}

      {/* Add form */}
      {showAdd && (
        <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">New Lead</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* Common controls — always visible. */}
            <select value={addForm.entity_type} onChange={(e) => setAddForm((f) => ({ ...f, entity_type: e.target.value as EntityType }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer">
              {ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <select value={addForm.immediate_need} onChange={(e) => setAddForm((f) => ({ ...f, immediate_need: e.target.value as ImmediateNeed | "" }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer">
              <option value="">Immediate Need —</option>
              {IMMEDIATE_NEEDS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <input placeholder="Source (referral, web, cold call...)" value={addForm.source} onChange={(e) => setAddForm((f) => ({ ...f, source: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />

            {/* Non-location entities keep the full top form. For
                location leads, all name/contact/address fields live
                in the Location Details section below to avoid
                duplication. */}
            {addForm.entity_type !== "location" && (
              <>
                <input placeholder="Business Name *" value={addForm.business_name} onChange={(e) => setAddForm((f) => ({ ...f, business_name: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Contact Name" value={addForm.contact_name} onChange={(e) => setAddForm((f) => ({ ...f, contact_name: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Phone" value={addForm.phone} onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Email" value={addForm.email} onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Address" value={addForm.address} onChange={(e) => setAddForm((f) => ({ ...f, address: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="City *" value={addForm.city} onChange={(e) => setAddForm((f) => ({ ...f, city: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="State (e.g. TX)" maxLength={2} value={addForm.state} onChange={(e) => setAddForm((f) => ({ ...f, state: e.target.value.toUpperCase() }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none uppercase" />
              </>
            )}
          </div>

          {/* Location Details — shown when entity_type is "location".
              Holds every field the pricing engine needs plus the
              contact/address info that used to live in the top form.
              Grouped into three subsections so the operator can see
              which inputs feed the tier calculation. */}
          {addForm.entity_type === "location" && (
            <div className="mt-4 rounded-lg border border-green-200 bg-green-50/50 p-4">
              <h4 className="text-xs font-semibold text-green-800 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" /> Location Details
              </h4>

              {/* Identity + address (feeds the sales_leads row + the
                  location record). No duplicate top-form fields
                  anymore — this is the single source of truth. */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-3">
                <input placeholder="Location Name *" value={addForm.location_name} onChange={(e) => setAddForm((f) => ({ ...f, location_name: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Industry *" value={addForm.industry} onChange={(e) => setAddForm((f) => ({ ...f, industry: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Street Address" value={addForm.address} onChange={(e) => setAddForm((f) => ({ ...f, address: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="City *" value={addForm.city} onChange={(e) => setAddForm((f) => ({ ...f, city: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="State (e.g. TX)" maxLength={2} value={addForm.state} onChange={(e) => setAddForm((f) => ({ ...f, state: e.target.value.toUpperCase() }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none uppercase" />
                <input placeholder="ZIP Code *" value={addForm.zip} onChange={(e) => setAddForm((f) => ({ ...f, zip: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
              </div>

              {/* Decision maker (contact). Mirrored into
                  contact_name/email on submit. */}
              <p className="text-[10px] font-semibold uppercase tracking-wider text-green-700 mb-1.5">Decision maker</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-3">
                <input placeholder="Decision Maker Name *" value={addForm.decision_maker_name} onChange={(e) => setAddForm((f) => ({ ...f, decision_maker_name: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Decision Maker Email *" type="email" value={addForm.decision_maker_email} onChange={(e) => setAddForm((f) => ({ ...f, decision_maker_email: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Phone *" value={addForm.phone || ""} onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
              </div>

              {/* Pricing engine inputs. Every field here directly
                  feeds calculateLocationPrice() — required so the
                  tier + $ price on the sales order is meaningful. */}
              <p className="text-[10px] font-semibold uppercase tracking-wider text-green-700 mb-1.5">Pricing engine inputs</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <input placeholder="Employee Count *" type="number" min="0" value={addForm.employee_count} onChange={(e) => setAddForm((f) => ({ ...f, employee_count: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <input placeholder="Foot Traffic (daily count) *" type="number" min="0" value={addForm.traffic_count} onChange={(e) => setAddForm((f) => ({ ...f, traffic_count: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                <select value={addForm.machine_type} onChange={(e) => setAddForm((f) => ({ ...f, machine_type: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer">
                  <option value="">Machine Type *</option>
                  <option value="ai">AI Machine</option>
                  <option value="snack">Snack</option>
                  <option value="beverage">Beverage</option>
                  <option value="combo">Combo</option>
                  <option value="coffee">Coffee</option>
                  <option value="frozen">Frozen</option>
                  <option value="healthy">Healthy / Fresh</option>
                  <option value="micro_market">Micro Market</option>
                  <option value="other">Other</option>
                </select>
                <select value={addForm.machines_requested} onChange={(e) => setAddForm((f) => ({ ...f, machines_requested: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer">
                  <option value="1">1 Machine</option>
                  <option value="2">2 Machines</option>
                  <option value="3">3 Machines</option>
                  <option value="4">4 Machines</option>
                </select>
                <select value={addForm.business_hours} onChange={(e) => setAddForm((f) => ({ ...f, business_hours: e.target.value }))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer">
                  <option value="8">Under 12 hours / day</option>
                  <option value="12">12–16 hours / day</option>
                  <option value="16">16–24 hours / day</option>
                  <option value="24">24/7</option>
                </select>
              </div>
            </div>
          )}

          <textarea placeholder="Notes" value={addForm.notes} onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))} className="mt-3 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" rows={2} />
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={addForm.do_not_call}
              onChange={(e) => setAddForm((f) => ({ ...f, do_not_call: e.target.checked }))}
              className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500"
            />
            <PhoneOff className="h-4 w-4 text-red-600" />
            Do Not Call
          </label>
          <div className="mt-3 flex gap-2">
            <button onClick={handleAdd} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 cursor-pointer">Save</button>
            <button onClick={() => setShowAdd(false)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
          </div>
        </div>
      )}

      {/* CSV Import */}
      {showImport && (
        <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-green-600" />
              <h3 className="text-sm font-semibold text-gray-900">Import Leads from CSV</h3>
            </div>
            <button onClick={resetImport} className="text-gray-400 hover:text-gray-600 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>

          {csvHeaders.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="rounded-xl border-2 border-dashed border-gray-200 p-8 text-center w-full">
                <Upload className="mx-auto h-8 w-8 text-gray-300 mb-3" />
                <p className="text-sm text-gray-600 mb-1">Drop your CSV file here or click to browse</p>
                <p className="text-xs text-gray-400">Supports .csv files with a header row</p>
                <label className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 cursor-pointer">
                  <Upload className="h-4 w-4" />
                  Choose File
                  <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
            </div>
          ) : importResult ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
                <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-green-800">
                    Import complete: {importResult.imported} lead{importResult.imported !== 1 ? "s" : ""} imported
                  </p>
                  {importResult.skipped > 0 && (
                    <p className="text-xs text-green-700 mt-1">{importResult.skipped} row{importResult.skipped !== 1 ? "s" : ""} skipped</p>
                  )}
                </div>
              </div>
              {importResult.errors.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <p className="text-xs font-medium text-amber-800">Issues</p>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-700 max-h-32 overflow-y-auto">
                    {importResult.errors.slice(0, 20).map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                    {importResult.errors.length > 20 && (
                      <li>...and {importResult.errors.length - 20} more</li>
                    )}
                  </ul>
                </div>
              )}
              <button onClick={resetImport} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 cursor-pointer">
                Done
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Column mapping */}
              <div>
                <p className="text-xs font-medium text-gray-700 mb-2">
                  Map your spreadsheet columns to lead fields. We auto-detected what we could.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {csvHeaders.map((header, i) => (
                    <div key={i} className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                      <p className="text-xs font-medium text-gray-900 truncate mb-1" title={header}>{header}</p>
                      <select
                        value={columnMapping[i] || ""}
                        onChange={(e) => setColumnMapping((m) => ({ ...m, [i]: e.target.value as LeadFieldKey | "" }))}
                        className={`w-full rounded border px-2 py-1 text-xs cursor-pointer ${
                          columnMapping[i] ? "border-green-300 bg-green-50 text-green-800" : "border-gray-200 text-gray-500"
                        }`}
                      >
                        <option value="">— Skip —</option>
                        {LEAD_FIELDS.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}{f.required ? " *" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preview */}
              <div>
                <p className="text-xs font-medium text-gray-700 mb-2">
                  Preview ({csvRows.length} row{csvRows.length !== 1 ? "s" : ""} — showing first {Math.min(5, csvRows.length)})
                </p>
                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium text-gray-400">#</th>
                        {csvHeaders.map((h, i) => (
                          <th key={i} className="px-3 py-2 text-left font-medium text-gray-500 whitespace-nowrap">
                            <div>{h}</div>
                            {columnMapping[i] && (
                              <div className="text-[10px] font-normal text-green-600 mt-0.5">
                                → {LEAD_FIELDS.find((f) => f.key === columnMapping[i])?.label}
                              </div>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {csvRows.slice(0, 5).map((row, ri) => (
                        <tr key={ri} className="hover:bg-gray-50/50">
                          <td className="px-3 py-2 text-gray-400">{ri + 1}</td>
                          {csvHeaders.map((_, ci) => (
                            <td key={ci} className={`px-3 py-2 max-w-[200px] truncate ${columnMapping[ci] ? "text-gray-900" : "text-gray-300"}`}>
                              {row[ci] || "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {!Object.values(columnMapping).includes("business_name") && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                  <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                  <p className="text-xs text-amber-700">Map at least the <strong>Business Name</strong> column to import leads.</p>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={handleImport}
                  disabled={importing || !Object.values(columnMapping).includes("business_name")}
                  className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 cursor-pointer"
                >
                  {importing ? <><Loader2 className="h-4 w-4 animate-spin" /> Importing...</> : <><Upload className="h-4 w-4" /> Import {csvRows.length} Lead{csvRows.length !== 1 ? "s" : ""}</>}
                </button>
                <button
                  onClick={() => { setCsvHeaders([]); setCsvRows([]); setColumnMapping({}); }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Choose Different File
                </button>
                <button onClick={resetImport} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search + state filter */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 min-w-0 sm:min-w-[260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by business, contact, city, or state..."
            className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-10 pr-9 text-sm placeholder:text-gray-400 focus:border-green-500 focus:outline-none"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="shrink-0 w-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer"
        >
          <option value="">All Statuses</option>
          <option value="new">New</option>
          <option value="initiated">Initiated</option>
          <option value="call_1">Call 1</option>
          <option value="call_2">Call 2</option>
          <option value="contacted">Contacted</option>
          <option value="qualified">Qualified</option>
          <option value="won">Won</option>
          <option value="unqualified">Unqualified</option>
          <option value="lost">Lost</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="shrink-0 w-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer"
        >
          <option value="">All Types</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="shrink-0 w-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer"
        >
          <option value="">All States</option>
          {availableStates.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {userRole === "admin" && (
          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="shrink-0 w-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer"
          >
            <option value="">All Reps</option>
            <option value="__unassigned__">Unassigned</option>
            {salesUsers.map((u) => (
              <option key={u.id} value={u.id}>{u.full_name}</option>
            ))}
          </select>
        )}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "newest" | "oldest" | "urgent" | "type")}
          className="shrink-0 w-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none cursor-pointer"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="urgent">Urgent First</option>
          <option value="type">Sort by Type</option>
        </select>
        <label className="shrink-0 inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={hideDnc}
            onChange={(e) => setHideDnc(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500"
          />
          Hide Do Not Call
        </label>
      </div>

      <div className="mb-4 flex items-center gap-2">
        {[
          { value: "", label: "All", style: "border-gray-300 text-gray-700 bg-white hover:bg-gray-50" },
          { value: "location", label: "Locations", style: "border-green-400 text-green-800 bg-green-50 hover:bg-green-100" },
          { value: "operator", label: "Operators", style: "border-blue-400 text-blue-800 bg-blue-50 hover:bg-blue-100" },
        ].map((cat) => (
          <button
            key={cat.value}
            onClick={() => setTypeFilter(cat.value)}
            className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide cursor-pointer transition-all ${cat.style} ${
              typeFilter === cat.value ? "ring-2 ring-offset-1 ring-gray-400 shadow-sm" : ""
            }`}
          >
            {cat.value && <span className={`inline-block h-2.5 w-2.5 rounded-full ${cat.value === "location" ? "bg-green-500" : "bg-blue-500"}`} />}
            {cat.label}
          </button>
        ))}
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 sm:gap-3 sm:px-4">
          <CheckSquare className="h-4 w-4 text-gray-600 shrink-0" />
          <span className="text-sm font-medium text-gray-800">{selected.size} lead{selected.size > 1 ? "s" : ""} selected</span>
          <button
            onClick={openBulkEmail}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-700 cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5" />
            Email Selected
          </button>
          <button
            onClick={handleBulkDelete}
            disabled={bulkDeleting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
          >
            {bulkDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Delete Selected
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-green-600" /></div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-400">No leads found</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-gray-100 bg-gray-50/50">
              <tr>
                {userRole === "admin" && (
                  <th className="px-3 py-3 w-10">
                    <input
                      type="checkbox"
                      checked={filtered.length > 0 && selected.size === filtered.length}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-medium text-gray-500">Business</th>
                <th className="px-4 py-3 font-medium text-gray-500">Type</th>
                <th className="px-4 py-3 font-medium text-gray-500">Immediate Need</th>
                <th className="px-4 py-3 font-medium text-gray-500">Contact</th>
                <th className="px-4 py-3 font-medium text-gray-500">Phone</th>
                <th className="px-4 py-3 font-medium text-gray-500">City</th>
                <th className="px-4 py-3 font-medium text-gray-500">State</th>
                <th className="px-4 py-3 font-medium text-gray-500">Added</th>
                <th className="px-4 py-3 font-medium text-gray-500">Status</th>
                <th className="px-4 py-3 font-medium text-gray-500">Assigned</th>
                <th className="px-4 py-3 font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.map((lead) => {
                const ec = getEntityColor(lead.entity_type);
                return (
                <tr key={lead.id} className={`${ec ? `border-2 ${ec.border}` : ""} ${lead.urgent ? "bg-orange-50/50 hover:bg-orange-50" : "hover:bg-gray-50/50"}`}>
                  {userRole === "admin" && (
                    <td className="px-3 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={selected.has(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                        className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      {ec && <span className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${ec.dot}`} />}
                      {lead.urgent && <AlertTriangle className="h-4 w-4 text-orange-500 shrink-0" />}
                      <button onClick={() => openEdit(lead)} className="text-left hover:text-green-700 hover:underline cursor-pointer">
                        {lead.business_name}
                      </button>
                      {ec && (
                        <span className={`ml-1 inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset shrink-0 ${ec.badge} ${ec.badgeText}`}>
                          {lead.entity_type}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={lead.entity_type || ""}
                      onChange={(e) => handleEntityType(lead.id, e.target.value)}
                      className="rounded border border-gray-200 px-2 py-1 text-xs cursor-pointer"
                    >
                      <option value="">—</option>
                      {ENTITY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={lead.immediate_need || ""}
                      onChange={(e) => handleImmediateNeed(lead.id, e.target.value)}
                      className="rounded border border-gray-200 px-2 py-1 text-xs cursor-pointer"
                    >
                      <option value="">—</option>
                      {IMMEDIATE_NEEDS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{lead.contact_name || "—"}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {lead.do_not_call ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200" title="Do Not Call">
                        <PhoneOff className="h-3 w-3" />
                        DNC
                      </span>
                    ) : (
                      lead.phone || "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{lead.city || "—"}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {lead.state ? (
                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                        {lead.state}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td
                    className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap"
                    title={lead.created_at ? new Date(lead.created_at).toLocaleString() : ""}
                  >
                    {lead.created_at ? new Date(lead.created_at).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={lead.status}
                      onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset cursor-pointer ${statusColor[lead.status] || ""}`}
                    >
                      <option value="new">New</option>
                      <option value="initiated">Initiated</option>
                      <option value="call_1">Call 1</option>
                      <option value="call_2">Call 2</option>
                      <option value="contacted">Contacted</option>
                      <option value="qualified">Qualified</option>
                      <option value="won">Won</option>
                      <option value="unqualified">Unqualified</option>
                      <option value="lost">Lost</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {userRole === "admin" ? (
                      <select
                        value={lead.assigned_to || ""}
                        onChange={(e) => handleAssign(lead.id, e.target.value)}
                        className="rounded border border-gray-200 px-2 py-1 text-xs cursor-pointer"
                      >
                        <option value="">Unassigned</option>
                        {salesUsers.map((u) => (
                          <option key={u.id} value={u.id}>{u.full_name}</option>
                        ))}
                      </select>
                    ) : (
                      lead.assigned_profile?.full_name || "Unassigned"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEdit(lead)}
                        title="Edit"
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {lead.email && (
                        <button
                          onClick={() => openEmailModal(lead)}
                          title="Send Follow-up Email"
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-purple-50 hover:text-purple-600 cursor-pointer"
                        >
                          <Mail className="h-4 w-4" />
                        </button>
                      )}
                      {lead.email && (
                        <button
                          onClick={() => handleSendNCA(lead)}
                          disabled={ncaSending === lead.id}
                          title="Send Non-Circumvention Agreement"
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-emerald-50 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                        >
                          {ncaSending === lead.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        </button>
                      )}
                      {!lead.assigned_to && (
                        <button
                          onClick={() => handleClaim(lead.id)}
                          title="Claim"
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                        >
                          <UserPlus className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => handleToggleUrgent(lead.id, !!lead.urgent)}
                        title={lead.urgent ? "Remove Urgent" : "Mark Urgent"}
                        className={`rounded-lg p-1.5 cursor-pointer ${lead.urgent ? "bg-orange-50 text-orange-600 hover:bg-orange-100" : "text-gray-400 hover:bg-orange-50 hover:text-orange-600"}`}
                      >
                        <AlertTriangle className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleToggleDnc(lead.id, !!lead.do_not_call)}
                        title={lead.do_not_call ? "Remove Do Not Call" : "Mark Do Not Call"}
                        className={`rounded-lg p-1.5 cursor-pointer ${lead.do_not_call ? "bg-red-50 text-red-600 hover:bg-red-100" : "text-gray-400 hover:bg-red-50 hover:text-red-600"}`}
                      >
                        {lead.do_not_call ? <Phone className="h-4 w-4" /> : <PhoneOff className="h-4 w-4" />}
                      </button>
                      {!lead.account_id && (
                        <button
                          onClick={() => handleCreateAccount(lead)}
                          title="Create Account"
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                        >
                          <Building2 className="h-4 w-4" />
                        </button>
                      )}
                      {lead.status === "qualified" ? (
                        <span title="Converted to Order" className="rounded-lg p-1.5 text-green-600">
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                      ) : (
                        <button
                          onClick={() => openConvertDialog(lead.id)}
                          title="Convert to Order"
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-green-50 hover:text-green-600 cursor-pointer"
                        >
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => handleCreatePlacementAgreement(lead)}
                        disabled={placementCreating === lead.id}
                        title={lead.location_placement_agreement_id ? "Open Placement Agreement" : "Send to Placement Agreement"}
                        className={`rounded-lg p-1.5 cursor-pointer disabled:opacity-50 ${lead.location_placement_agreement_id ? "text-emerald-600 hover:bg-emerald-50" : "text-gray-400 hover:bg-purple-50 hover:text-purple-600"}`}
                      >
                        {placementCreating === lead.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
                      </button>
                      <button
                        onClick={() => openPublishModal(lead)}
                        title={lead.public_listing_id ? "Already listed publicly" : "List Publicly"}
                        disabled={!!lead.public_listing_id}
                        className={`rounded-lg p-1.5 cursor-pointer disabled:opacity-50 ${lead.public_listing_id ? "text-emerald-600" : "text-gray-400 hover:bg-blue-50 hover:text-blue-600"}`}
                      >
                        <Globe className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(lead.id)}
                        title="Delete"
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Lead Modal */}
      {editingLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-gray-900">Edit Lead</h2>
              <button onClick={() => setEditingLead(null)} className="rounded-lg p-1 text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { key: "business_name", label: "Business Name" },
                { key: "contact_name", label: "Contact Name" },
                { key: "phone", label: "Phone" },
                { key: "email", label: "Email" },
                { key: "address", label: "Address" },
                { key: "city", label: "City" },
                { key: "state", label: "State" },
                { key: "source", label: "Source" },
              ].map(({ key, label }) => (
                <label key={key} className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
                  <input
                    value={editForm[key] || ""}
                    onChange={(e) => setEditForm((f) => ({ ...f, [key]: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </label>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Notes</span>
              <textarea
                value={editForm.notes || ""}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                rows={3}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
              />
            </label>
            {editingLead.account_id && (
              <p className="mt-3 text-xs text-gray-400">
                Changes to business name, contact, phone, email, address, and entity type will also update the linked account.
              </p>
            )}
            {token && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                <FollowUpControl key={editingLead.id} leadId={editingLead.id} token={token} followUpAt={editingLead.next_followup_at} onSaved={fetchLeads} />
              </div>
            )}
            {token && <LeadGoalsSection leadId={editingLead.id} token={token} />}
            {token && <LeadActivitySection leadId={editingLead.id} token={token} />}
            <div className="mt-5 flex gap-2 justify-end">
              <button onClick={() => setEditingLead(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Convert to Order Modal — skips the old pipeline stage entirely.
          Creates a sales_orders row with a seeded location_services
          line item and drops the rep on the order detail page so they
          can finalize pricing and send it. */}
      {convertingLeadId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl mx-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900">Convert to Order</h2>
              <button onClick={() => setConvertingLeadId(null)} className="rounded-lg p-1 text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              {convertingIsLocation
                ? `${convertingLead?.business_name ?? "This location"} is the commodity being sold — the order bills the OPERATOR buying the placement. Pricing per location: Basic $500, Premium $800, Elite $1,200, or flat $400 on the 10/10/10 prepaid deal.`
                : "Creates a new order for this lead and takes you to the order page. Pricing is set by our tier engine — Basic $500, Premium $800, Elite $1,200 — or a flat $400 if the customer took the 10/10/10 prepaid deal."}
            </p>

            {convertingIsLocation && (
              <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-indigo-700">
                    Sold to (operator)
                  </span>
                  <div className="flex gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setConvertBuyerMode("account")}
                      className={`rounded px-2 py-1 cursor-pointer ${convertBuyerMode === "account" ? "bg-white ring-1 ring-indigo-300 text-indigo-700 font-medium" : "text-gray-500"}`}
                    >
                      Existing account
                    </button>
                    <button
                      type="button"
                      onClick={() => setConvertBuyerMode("manual")}
                      className={`rounded px-2 py-1 cursor-pointer ${convertBuyerMode === "manual" ? "bg-white ring-1 ring-indigo-300 text-indigo-700 font-medium" : "text-gray-500"}`}
                    >
                      Enter info
                    </button>
                  </div>
                </div>
                {convertBuyerMode === "account" ? (
                  <div className="space-y-2">
                    <input
                      type="search"
                      value={convertAccountSearch}
                      onChange={(e) => setConvertAccountSearch(e.target.value)}
                      placeholder="Search accounts by name or email…"
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <select
                      size={5}
                      value={convertAccountId}
                      onChange={(e) => setConvertAccountId(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 text-sm"
                    >
                      {convertAccounts
                        .filter((a) => {
                          const q = convertAccountSearch.trim().toLowerCase();
                          if (!q) return true;
                          return `${a.business_name ?? ""} ${a.contact_name ?? ""} ${a.email ?? ""}`
                            .toLowerCase()
                            .includes(q);
                        })
                        .slice(0, 50)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {(a.business_name || a.contact_name || a.email || a.id) +
                              (a.email ? ` — ${a.email}` : "")}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={convertOperator.business_name}
                      onChange={(e) => setConvertOperator({ ...convertOperator, business_name: e.target.value })}
                      placeholder="Operator business *"
                      className="col-span-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                    <input
                      value={convertOperator.contact_name}
                      onChange={(e) => setConvertOperator({ ...convertOperator, contact_name: e.target.value })}
                      placeholder="Contact name"
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                    <input
                      value={convertOperator.phone}
                      onChange={(e) => setConvertOperator({ ...convertOperator, phone: e.target.value })}
                      placeholder="Phone"
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                    <input
                      type="email"
                      value={convertOperator.email}
                      onChange={(e) => setConvertOperator({ ...convertOperator, email: e.target.value })}
                      placeholder="Operator email"
                      className="col-span-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="mb-4">
              <label className="block text-xs font-medium uppercase tracking-wide text-gray-500 mb-1">Number of locations</label>
              <input
                type="number"
                min={1}
                value={convertNumLocations}
                onChange={(e) => setConvertNumLocations(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
              />
            </div>
            <label className="mb-4 flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={convertTenTenTen}
                onChange={(e) => setConvertTenTenTen(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium text-gray-900">10/10/10 prepaid deal</span>
                <span className="mt-0.5 block text-xs text-gray-500">
                  Flat $400/location — customer pays everything up front, no deposit invoice.
                </span>
              </span>
            </label>
            {convertError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{convertError}</div>
            )}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConvertingLeadId(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button
                onClick={handleConvert}
                disabled={convertSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 cursor-pointer"
              >
                {convertSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Create order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Lead to Public Marketplace Modal */}
      {publishLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Globe className="h-5 w-5 text-blue-600" />
                List Location Publicly
              </h2>
              <button onClick={() => setPublishLead(null)} className="rounded-lg p-1 text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800">
              <strong>Private info stays private.</strong> The location owner&apos;s name, phone, and email are NOT shown on the public listing. They only receive a verification email — the listing goes live once they confirm.
            </div>

            {publishError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{publishError}</div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Listing Title</label>
                <input
                  type="text"
                  value={publishForm.title}
                  onChange={(e) => setPublishForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder={publishLead.business_name || "Business name"}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Description <span className="text-red-500">*</span> <span className="text-gray-400">(min 40 chars)</span></label>
                <textarea
                  value={publishForm.description}
                  onChange={(e) => setPublishForm((f) => ({ ...f, description: e.target.value }))}
                  rows={4}
                  placeholder="Describe the location: type of business, foot traffic, employees, ideal machine placement, etc. This is what buyers see."
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none resize-none"
                />
                <p className="text-[10px] text-gray-400 mt-1">{publishForm.description.length}/40</p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">City</label>
                  <input type="text" value={publishForm.city} onChange={(e) => setPublishForm((f) => ({ ...f, city: e.target.value }))} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">State <span className="text-red-500">*</span></label>
                  <input type="text" value={publishForm.state} onChange={(e) => setPublishForm((f) => ({ ...f, state: e.target.value.toUpperCase().slice(0, 2) }))} maxLength={2} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none font-mono uppercase" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">ZIP</label>
                  <input type="text" value={publishForm.zip} onChange={(e) => setPublishForm((f) => ({ ...f, zip: e.target.value }))} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Price ($) <span className="text-red-500">*</span></label>
                  <input type="number" min={100} max={10000} step={25} value={publishForm.price} onChange={(e) => setPublishForm((f) => ({ ...f, price: e.target.value }))} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Entity Type</label>
                  <input type="text" value={publishForm.entity_type} onChange={(e) => setPublishForm((f) => ({ ...f, entity_type: e.target.value }))} placeholder="Office, gym, warehouse…" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Foot Traffic</label>
                  <input type="text" value={publishForm.foot_traffic} onChange={(e) => setPublishForm((f) => ({ ...f, foot_traffic: e.target.value }))} placeholder="e.g. 200/day" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Square Footage</label>
                  <input type="text" value={publishForm.square_footage} onChange={(e) => setPublishForm((f) => ({ ...f, square_footage: e.target.value }))} placeholder="e.g. 5000" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Business Type</label>
                <input type="text" value={publishForm.business_type} onChange={(e) => setPublishForm((f) => ({ ...f, business_type: e.target.value }))} placeholder="e.g. Manufacturing, Healthcare, Retail" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
              </div>
            </div>

            <div className="flex gap-2 justify-end mt-5">
              <button onClick={() => setPublishLead(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button
                onClick={handlePublish}
                disabled={publishSaving || publishForm.description.trim().length < 40 || !publishForm.state.trim() || !publishForm.price}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {publishSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Follow-up Email Modal */}
      {emailLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Mail className="h-5 w-5 text-purple-600" />
                Send Follow-up Email
              </h2>
              <button onClick={() => setEmailLead(null)} className="rounded-lg p-1 text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 mb-4">
              <p className="text-sm text-gray-700">
                <span className="font-medium">{emailLead.business_name}</span>
                {emailLead.contact_name && <span className="text-gray-500"> — {emailLead.contact_name}</span>}
              </p>
              <p className="text-xs text-gray-500">{emailLead.email}</p>
            </div>

            {!showEmailHistory ? (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">Template</label>
                  <select
                    value={emailTemplate}
                    onChange={(e) => handleTemplateChange(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none cursor-pointer"
                  >
                    {Object.entries(EMAIL_TEMPLATES).map(([key, tpl]) => (
                      <option key={key} value={key}>{tpl.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">Subject</label>
                  <input
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none"
                    placeholder="Email subject..."
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">Body</label>
                  <textarea
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    rows={10}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none resize-y"
                    placeholder="Email body..."
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    Merge fields: {"{{contact_name}}"}, {"{{business_name}}"}, {"{{sender_name}}"}, {"{{sender_title}}"}, {"{{sender_email}}"}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">CC (comma-separated)</label>
                  <input
                    value={emailCc}
                    onChange={(e) => setEmailCc(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none"
                    placeholder="cc1@example.com, cc2@example.com"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">Attachments</label>
                  <label className="inline-flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-500 hover:border-purple-400 hover:text-purple-600 cursor-pointer">
                    <Paperclip className="h-4 w-4" />
                    Add files
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = e.target.files;
                        if (!files) return;
                        Array.from(files).forEach((file) => {
                          const reader = new FileReader();
                          reader.onload = () => {
                            const base64 = (reader.result as string).split(",")[1];
                            setEmailAttachments((prev) => [...prev, { filename: file.name, content: base64 }]);
                          };
                          reader.readAsDataURL(file);
                        });
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {emailAttachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {emailAttachments.map((att, i) => (
                        <div key={i} className="flex items-center justify-between rounded-md bg-gray-50 border border-gray-200 px-2 py-1 text-xs text-gray-600">
                          <span className="truncate">{att.filename}</span>
                          <button
                            onClick={() => setEmailAttachments((prev) => prev.filter((_, j) => j !== i))}
                            className="ml-2 text-gray-400 hover:text-red-500 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  {selected.size > 0 ? (
                    <span className="text-xs text-purple-600 font-medium">
                      Sending to {leads.filter((l) => selected.has(l.id) && l.email).length} leads
                    </span>
                  ) : (
                    <button
                      onClick={() => setShowEmailHistory(true)}
                      className="text-xs text-purple-600 hover:text-purple-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      View History ({emailHistory.length})
                    </button>
                  )}
                  <div className="flex gap-2">
                    <button onClick={() => { setEmailLead(null); }} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
                    <button
                      onClick={selected.size > 0 ? handleBulkSendEmail : handleSendEmail}
                      disabled={emailSending || !emailSubject.trim() || !emailBody.trim()}
                      className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-5 py-2 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 cursor-pointer"
                    >
                      {emailSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {emailSending ? "Sending..." : selected.size > 0 ? `Send to ${leads.filter((l) => selected.has(l.id) && l.email).length}` : "Send Email"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-700">Email History</h3>
                  <button
                    onClick={() => setShowEmailHistory(false)}
                    className="text-xs text-purple-600 hover:text-purple-700 cursor-pointer"
                  >
                    Back to compose
                  </button>
                </div>
                {emailHistory.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-4">No emails sent yet</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {emailHistory.map((em) => (
                      <div key={em.id} className="rounded-lg border border-gray-200 px-3 py-2">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium text-gray-800 truncate">{em.subject}</p>
                          <span className="text-xs text-gray-400 flex-shrink-0 ml-2">
                            {new Date(em.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          To: {em.to_email} · Template: {em.template_name}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-end pt-2">
                  <button onClick={() => setEmailLead(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
