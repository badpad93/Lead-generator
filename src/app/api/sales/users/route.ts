import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { withCreationGrant } from "@/lib/registration/creationGrant";
import { getSalesUser, isElevatedRole } from "@/lib/salesAuth";

/** GET sales/admin users for assignment dropdowns */
export async function GET(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Try the deleted_at filter first; retry without it if migration
  // 163 hasn't run yet so the assignment dropdowns keep working.
  let { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, email, role")
    .in("role", ["admin", "sales", "director_of_sales", "market_leader", "sales_manager"])
    .is("deleted_at", null)
    .order("full_name");
  if (error && /deleted_at/i.test(error.message)) {
    ({ data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, email, role")
      .in("role", ["admin", "sales", "director_of_sales", "market_leader", "sales_manager"])
      .order("full_name"));
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

const VALID_ROLES = ["sales", "admin", "director_of_sales", "market_leader"];

/** POST — admin creates a new team member account */
export async function POST(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user || !isElevatedRole(user.role)) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json();
  const { email, full_name, role, password } = body;

  if (!email || typeof email !== "string") {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }
  if (!full_name || typeof full_name !== "string" || full_name.trim().length < 2) {
    return NextResponse.json({ error: "Full name is required" }, { status: 400 });
  }
  if (!role || !VALID_ROLES.includes(role)) {
    return NextResponse.json({ error: `Role must be one of: ${VALID_ROLES.join(", ")}` }, { status: 400 });
  }
  // SEC-10: directors and market leaders may add sales reps, but only an
  // admin may create admin / director_of_sales / market_leader accounts.
  if (role !== "sales" && user.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can create this role" }, { status: 403 });
  }
  if (!password || typeof password !== "string" || password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  }

  // S4-01E: staff accounts are created inside a single-use creation grant.
  const { data: authUser, error: authError } = await withCreationGrant(email, "staff", null, () => supabaseAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { full_name: full_name.trim(), role },
  }));

  if (authError) {
    return NextResponse.json({ error: authError.message }, { status: 400 });
  }

  const { error: profileError } = await supabaseAdmin
    .from("profiles")
    .upsert({
      id: authUser.user.id,
      email: email.trim().toLowerCase(),
      full_name: full_name.trim(),
      role,
      country: "US",
      verified: false,
      rating: 0,
      review_count: 0,
    }, { onConflict: "id" });

  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }

  return NextResponse.json({
    id: authUser.user.id,
    email: authUser.user.email,
    full_name: full_name.trim(),
    role,
  }, { status: 201 });
}

/** PATCH — admin updates a team member's role */
export async function PATCH(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json();
  const { id, role } = body;

  if (!id) return NextResponse.json({ error: "User id required" }, { status: 400 });
  if (!role || !VALID_ROLES.includes(role)) {
    return NextResponse.json({ error: `Role must be one of: ${VALID_ROLES.join(", ")}` }, { status: 400 });
  }

  if (id === user.id) {
    return NextResponse.json({ error: "Cannot change your own role" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .update({ role })
    .eq("id", id)
    .select("id, full_name, email, role")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
