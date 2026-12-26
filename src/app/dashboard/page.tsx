"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  ChevronRight,
  Loader2,
  LogIn,
  UserPlus,
  ArrowRight,
  MapPin,
  Building2,
  User,
  LogOut,
  Star,
  BadgeCheck,
  Monitor,
  Users,
  Clock,
  HandCoins,
  Settings,
  Route,
  ShoppingBag,
  Crown,
  Briefcase,
  Zap,
  Globe,
  Workflow,
  Coffee,
} from "lucide-react";
import type {
  Profile,
  VendingRequest,
  OperatorListing,
  MachineType,
} from "@/lib/types";
import { MACHINE_TYPES } from "@/lib/types";
import { createBrowserClient } from "@/lib/supabase";
import ProductJourney, { DASHBOARD_FEATURES } from "@/app/components/homepage/ProductJourney";
import LocationTypeIcon from "@/app/components/LocationTypeIcon";
import MachineTypeBadge from "@/app/components/MachineTypeBadge";
import UrgencyBadge from "@/app/components/UrgencyBadge";
import { TOOLTIP_COPY } from "@/lib/tooltipCopy";
import OperatorOnboarding from "./OperatorOnboarding";
import LocatorOnboarding from "@/app/components/LocatorOnboarding";
import ListingPipeline from "@/app/components/ListingPipeline";
import MarketingGondola from "@/app/components/marketing/MarketingGondola";
import AnimatedHeroBanner from "@/app/components/AnimatedHeroBanner";
import { leadGeneratorLockedText, locatorApprovalNotice, locatorStatusNotice, type LocatorNotice } from "@/lib/locatorApproval";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function daysAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function machineLabel(type: string): string {
  return MACHINE_TYPES.find((mt) => mt.value === type)?.label ?? type;
}

/* ------------------------------------------------------------------ */
/*  Skeleton Loaders                                                   */
/* ------------------------------------------------------------------ */

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="skeleton mb-3 h-5 w-3/4" />
      <div className="skeleton mb-2 h-4 w-1/2" />
      <div className="flex gap-2 mt-3">
        <div className="skeleton h-5 w-16 rounded-full" />
        <div className="skeleton h-5 w-16 rounded-full" />
      </div>
      <div className="skeleton mt-4 h-4 w-1/3" />
    </div>
  );
}


function FeaturedOperatorWidget({ token }: { token: string }) {
  const [featuredData, setFeaturedData] = useState<{
    featured: boolean;
    slots_available: number;
    state: string | null;
    has_subscription: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    fetch("/api/featured-subscription", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then(setFeaturedData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubscribe() {
    setSubscribing(true);
    try {
      const res = await fetch("/api/featured-subscription", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Something went wrong");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setSubscribing(false);
    }
  }

  async function handleCancel() {
    if (!confirm("Cancel your featured subscription? It will remain active until the end of your billing period.")) return;
    setCancelling(true);
    try {
      const res = await fetch("/api/featured-subscription", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.ok) {
        alert("Your subscription will cancel at the end of the billing period.");
        setFeaturedData((prev) => prev ? { ...prev, has_subscription: false } : prev);
      } else {
        alert(data.error || "Something went wrong");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setCancelling(false);
    }
  }

  if (loading || !featuredData) return null;

  if (featuredData.featured) {
    return (
      <div className="rounded-2xl border border-green-200 bg-gradient-to-r from-green-50 to-emerald-50 p-5">
        <div className="flex items-center gap-2 mb-2">
          <Crown className="h-5 w-5 text-amber-500" />
          <h3 className="font-bold text-black-primary">Featured Operator</h3>
        </div>
        <p className="text-sm text-gray-600">
          Your full profile is visible to all visitors. Your name, company, contact info, and bio are displayed on your listing.
        </p>
        {featuredData.has_subscription && (
          <button
            onClick={handleCancel}
            disabled={cancelling}
            className="mt-3 text-xs text-gray-400 hover:text-red-500 transition-colors cursor-pointer"
          >
            {cancelling ? "Cancelling..." : "Cancel subscription"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-yellow-50 p-5">
      <div className="flex items-center gap-2 mb-2">
        <Crown className="h-5 w-5 text-amber-500" />
        <h3 className="font-bold text-black-primary">Become a Featured Operator</h3>
      </div>
      <p className="text-sm text-gray-600 mb-1">
        Show your full profile — name, company, contact info, and bio — to all visitors.
        Get priority placement in search results.
      </p>
      <p className="text-xs text-gray-500 mb-3">
        $29.99/month {featuredData.state && `• ${featuredData.slots_available} spot${featuredData.slots_available !== 1 ? "s" : ""} left in ${featuredData.state}`}
        {!featuredData.state && "• Set your state in your profile first"}
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={handleSubscribe}
          disabled={subscribing || featuredData.slots_available === 0 || !featuredData.state}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
        >
          {subscribing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Redirecting...
            </>
          ) : featuredData.slots_available === 0 ? (
            "No spots available"
          ) : (
            <>
              <Crown className="h-4 w-4" />
              Subscribe — $29.99/mo
            </>
          )}
        </button>
        <Link
          href="/become-featured"
          className="text-sm font-medium text-amber-600 hover:text-amber-700 transition-colors"
        >
          Learn more →
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Operator with profile                                              */
/* ------------------------------------------------------------------ */

interface OperatorWithProfile extends OperatorListing {
  profiles?: Profile;
}

/* ------------------------------------------------------------------ */
/*  Main Component                                                     */
/* ------------------------------------------------------------------ */

/** B4: guidance for locators who are pending or were not approved. */
const LOCATOR_BANNER_TONE: Record<LocatorNotice["kind"], { box: string; icon: string }> = {
  incomplete: { box: "border-amber-200 bg-gradient-to-r from-amber-50 to-yellow-50", icon: "text-amber-500" },
  pending: { box: "border-amber-200 bg-gradient-to-r from-amber-50 to-yellow-50", icon: "text-amber-500" },
  changes_requested: { box: "border-orange-200 bg-orange-50", icon: "text-orange-500" },
  approved: { box: "border-green-200 bg-green-50", icon: "text-green-600" },
  rejected: { box: "border-gray-200 bg-gray-50", icon: "text-gray-500" },
};

/* ONB-01: every locator sees exactly one of five statuses and its next step. */
function LocatorApprovalBanner({ notice }: { notice: LocatorNotice | null }) {
  if (!notice) return null;
  const tone = LOCATOR_BANNER_TONE[notice.kind];
  return (
    <div className={`rounded-2xl border p-5 ${tone.box}`} data-testid="locator-status" data-state={notice.kind}>
      <div className="flex items-center gap-2 mb-2">
        <Clock className={`h-5 w-5 ${tone.icon}`} />
        <h3 className="font-bold text-black-primary">{notice.title}</h3>
        <span className="ml-auto rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-black-primary/70 ring-1 ring-black/5">
          {notice.label}
        </span>
      </div>
      <p className="text-sm text-gray-600">{notice.body}</p>
      {notice.actions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {notice.actions.map((a) => (
            <Link key={a.href} href={a.href} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-green-700 ring-1 ring-green-200 hover:bg-green-100">
              {a.label} →
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/*
  Lead Generator card — visible on the customer-facing dashboard for every
  logged-in account. Access is gated server-side by getLeadGeneratorAccess.
  B4: locators who are not approved see an inactive card that explains why,
  instead of a link that would only send them back here.
*/
function LeadGeneratorCard({ role, locatorStatus }: { role: string; locatorStatus?: string | null }) {
  const notice = locatorApprovalNotice(role, locatorStatus);
  if (notice) {
    return (
      <div className="flex items-center gap-4 rounded-2xl border-2 border-gray-200 bg-gray-50 p-5" aria-disabled="true">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-gray-400 shadow-sm">
          <Zap className="h-6 w-6" />
        </div>
        <div>
          <p className="font-semibold text-black-primary">Lead Generator</p>
          <p className="text-sm text-black-primary/50">{leadGeneratorLockedText(notice)}</p>
        </div>
      </div>
    );
  }
  const isPaidRole = ["operator", "location_manager", "requestor"].includes(role);
  return (
    <Link
      href="/tools/lead-generator"
      className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-green-primary shadow-sm transition-colors group-hover:bg-green-primary group-hover:text-white">
        <Zap className="h-6 w-6" />
      </div>
      <div>
        <p className="font-semibold text-black-primary">
          Lead Generator
        </p>
        <p className="text-sm text-black-primary/50">
          {isPaidRole
            ? "Auto-build call lists from Google Places — $9.99/mo"
            : "Auto-build call lists from Google Places by city + industry"}
        </p>
      </div>
      <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
    </Link>
  );
}

export default function DashboardPage() {
  /* ---- Auth ---- */
  const [profile, setProfile] = useState<Profile | null>(null);
  const [token, setToken] = useState<string>("");
  const [authLoading, setAuthLoading] = useState(true);
  const [notLoggedIn, setNotLoggedIn] = useState(false);
  const [storefrontNav, setStorefrontNav] = useState<{
    owner_tenant: { slug: string; display_name: string; status: string } | null;
    can_own_storefront?: boolean;
    enrolled_tenant: { slug: string; display_name: string } | null;
  } | null>(null);

  /* ---- Data ---- */
  const [requests, setRequests] = useState<VendingRequest[]>([]);
  const [operators, setOperators] = useState<OperatorWithProfile[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [loadingOperators, setLoadingOperators] = useState(false);
  const [locatorListings, setLocatorListings] = useState<{ status: string }[]>([]);

  /* ---- Quick Actions row filler ----
     The Quick Actions tiles are heavily conditional (role,
     storefront state, coffee agreement), so the last lg:grid-cols-4
     row often ends ragged. Rather than replicate every visibility
     condition in a count expression (guaranteed to drift), measure
     the rendered grid after paint and pad the remainder with
     generic locations/machines tiles. Fillers carry data-filler so
     the re-measure never counts them. */
  const quickActionsRef = useRef<HTMLDivElement | null>(null);
  const [fillerCount, setFillerCount] = useState(0);
  useEffect(() => {
    const grid = quickActionsRef.current;
    if (!grid) return;
    const realTiles = grid.querySelectorAll(":scope > *:not([data-filler])").length;
    setFillerCount(realTiles > 0 ? (4 - (realTiles % 4)) % 4 : 0);
  }, [profile, storefrontNav]);

  /* ============================================================== */
  /*  Auth                                                           */
  /* ============================================================== */

  useEffect(() => {
    const supabase = createBrowserClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED"
      ) {
        if (!session) {
          setNotLoggedIn(true);
          setAuthLoading(false);
          return;
        }

        try {
          const res = await fetch("/api/auth/me", {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          if (!res.ok) {
            setNotLoggedIn(true);
            setAuthLoading(false);
            return;
          }
          const data = await res.json();
          // Storefront customers skip the completeness gate — their
          // shipping info is collected at checkout, and this gate
          // used to fire BEFORE the enrolled auto-route below, so an
          // invited customer with any blank profile field got parked
          // on /complete-profile instead of reaching their shop.
          const isStorefrontCustomer =
            data.role === "customer" || !!data.storefront_tenant_id;
          if (
            !isStorefrontCustomer &&
            (!data.phone || !data.address || !data.city || !data.state || !data.zip)
          ) {
            window.location.href = "/complete-profile";
            return;
          }
          // Enrolled-customer auto-route. If this account is a
          // permanent-linked customer of an approved storefront
          // tenant, take them straight to that storefront —
          // ordering is the only reason their account exists in
          // the parent app. We do this ONCE per session (a query
          // param sentinel) so an enrolled customer can still
          // navigate back to /dashboard on purpose.
          let navCtx: {
            owner_tenant: { slug: string; display_name: string; status: string } | null;
            can_own_storefront?: boolean;
            enrolled_tenant: { slug: string; display_name: string } | null;
          } | null = null;
          try {
            const nRes = await fetch("/api/coffee/nav-context", {
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
            if (nRes.ok) navCtx = await nRes.json();
          } catch {}
          if (
            navCtx?.enrolled_tenant &&
            !navCtx.owner_tenant &&
            !window.location.search.includes("nostorefront=1")
          ) {
            window.location.href = `/coffee/o/${navCtx.enrolled_tenant.slug}`;
            return;
          }
          setProfile(data);
          setToken(session.access_token);
          setStorefrontNav(navCtx);
        } catch {
          setNotLoggedIn(true);
        } finally {
          setAuthLoading(false);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  /* ============================================================== */
  /*  Fetch preview data                                             */
  /* ============================================================== */

  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const res = await fetch("/api/requests?limit=4&status=open");
      const data = await res.json();
      setRequests(data.requests || []);
    } catch {
      /* noop */
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  const fetchOperators = useCallback(async () => {
    setLoadingOperators(true);
    try {
      const qs = new URLSearchParams({ limit: "4", featured: "true" });
      if (profile?.state) qs.set("user_state", profile.state);
      const res = await fetch(`/api/operators?${qs.toString()}`);
      const data = await res.json();
      setOperators(data.listings || []);
    } catch {
      /* noop */
    } finally {
      setLoadingOperators(false);
    }
  }, [profile?.state]);

  const fetchLocatorListings = useCallback(async () => {
    if (!token || (profile?.role !== "locator" && profile?.role !== "location_manager")) return;
    try {
      const listingsRes = await fetch("/api/user-listings?seller_id=me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (listingsRes.ok) {
        const listingsData = await listingsRes.json();
        setLocatorListings(listingsData.listings || []);
      }
    } catch {
      /* noop */
    }
  }, [token, profile?.role]);

  useEffect(() => {
    if (!profile) return;
    fetchRequests();
    fetchOperators();
    fetchLocatorListings();
  }, [profile, fetchRequests, fetchOperators, fetchLocatorListings]);

  /* ============================================================== */
  /*  Sign Out                                                       */
  /* ============================================================== */

  async function handleSignOut() {
    const supabase = createBrowserClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  /* ============================================================== */
  /*  Loading state                                                  */
  /* ============================================================== */

  if (authLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 space-y-3">
          <div className="skeleton h-8 w-48" />
          <div className="skeleton h-5 w-64" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    );
  }

  /* ============================================================== */
  /*  Not logged in                                                  */
  /* ============================================================== */

  if (notLoggedIn || !profile) {
    return (
      <div className="flex min-h-[calc(100vh-160px)] items-center justify-center px-4">
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-green-50">
            <LogIn className="h-8 w-8 text-green-primary" />
          </div>
          <h1 className="mb-2 text-2xl font-bold text-black-primary">
            Sign in to your Dashboard
          </h1>
          <p className="mb-8 text-black-primary/50">
            Please log in or create an account to access your Vending Connector dashboard.
          </p>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <a
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-hover sm:w-auto"
            >
              <LogIn className="h-4 w-4" />
              Log In
            </a>
            <a
              href="/signup"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-gray-200 bg-white px-6 py-3 text-sm font-semibold text-black-primary transition-colors hover:border-green-200 hover:bg-green-50 sm:w-auto"
            >
              <UserPlus className="h-4 w-4" />
              Create Account
            </a>
          </div>
        </div>
      </div>
    );
  }

  /* ============================================================== */
  /*  Authenticated Dashboard                                        */
  /* ============================================================== */

  const firstName = profile.full_name?.split(" ")[0] || "there";
  const isOperator = profile.role === "operator";

  // Operators must provide a public service address before using the
  // dashboard. When that gate is active we still want the storefront
  // CTA visible — a brand-new operator with no address should be
  // able to find /coffee/storefront without first completing the
  // address form.
  if (
    isOperator &&
    (!profile.address || !profile.city || !profile.state || !profile.zip)
  ) {
    return (
      <>
        <div className="mx-auto max-w-3xl px-4 pt-6">
          <Link
            href="/coffee/storefront"
            className="group flex items-center gap-3 rounded-2xl border-2 border-dashed border-amber-500 bg-amber-50/60 p-4 shadow-sm transition-all hover:bg-amber-100"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition-colors group-hover:bg-amber-700 group-hover:text-white">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-black-primary">
                Set up my coffee storefront
              </p>
              <p className="text-xs text-black-primary/50">
                Also available while you finish your address below
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-black-primary/30 transition-colors group-hover:text-amber-700" />
          </Link>
        </div>
        <OperatorOnboarding
          token={token}
          initial={{
            address: profile.address || "",
            city: profile.city || "",
            state: profile.state || "",
            zip: profile.zip || "",
          }}
          onComplete={async () => {
            const res = await fetch("/api/auth/me", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) setProfile(await res.json());
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-[calc(100vh-160px)] bg-light">
      {/* ------- MARKETING GONDOLA -------
          Rotating promo carousel — same component the public homepage
          renders, so a logged-in user sees the same "what we do"
          showcase directly under the top nav. Everything below
          (welcome header, quick actions, requests, operators) is
          unchanged. */}
      <MarketingGondola />

      {/* ------- WELCOME HEADER (animated hero, matches /smart-coolers) ------- */}
      <AnimatedHeroBanner>
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-white sm:text-4xl">
                Welcome,{" "}
                <span className="bg-gradient-to-r from-green-400 to-emerald-300 bg-clip-text text-transparent">
                  {firstName}
                </span>
              </h1>
              <p className="mt-2 text-lg text-white/60">
                Explore available listings and open requests on the platform.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isOperator ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                  <Building2 className="h-3.5 w-3.5 text-green-400" /> Operator
                </span>
              ) : profile.role === "locator" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                  <MapPin className="h-3.5 w-3.5 text-green-400" /> Locator
                </span>
              ) : profile.role === "location_manager" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                  <Building2 className="h-3.5 w-3.5 text-green-400" /> Location Manager
                </span>
              ) : (
                <Link
                  href="/locators"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-sm transition-colors hover:border-green-400/50 hover:bg-white/10 hover:text-white"
                >
                  <User className="h-3.5 w-3.5 text-green-400" /> Location Requests
                </Link>
              )}
              <Link
                href="/dashboard/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-sm transition-colors hover:border-green-400/50 hover:bg-white/10 hover:text-white"
              >
                <Settings className="h-3.5 w-3.5" />
                Edit Profile
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-sm transition-colors hover:border-red-400/50 hover:bg-red-500/10 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </AnimatedHeroBanner>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
        {/* ------- FEATURED OPERATOR ------- */}
        {isOperator && (
          <FeaturedOperatorWidget token={token} />
        )}

        {/* ------- LOCATOR NOT YET APPROVED (B4) ------- */}
        <LocatorApprovalBanner notice={locatorStatusNotice(profile.role, profile.locator_status, profile, profile.locator_review_note)} />

        {/* ------- LOCATOR ONBOARDING ------- */}
        {profile.role === "locator" && profile.locator_status === "approved" && (
          <>
            <LocatorOnboarding profile={profile} listings={locatorListings} />
            <ListingPipeline listings={locatorListings} />
          </>
        )}

        {/* ------- QUICK ACTIONS ------- */}
        <div
          ref={quickActionsRef}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4"
        >
          {isOperator ? (
            <>
              <Link
                href="/browse-requests"
                className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
                title={TOOLTIP_COPY["Locations for Sale"]}
                aria-label={TOOLTIP_COPY["Locations for Sale"]}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-green-primary shadow-sm transition-colors group-hover:bg-green-primary group-hover:text-white">
                  <Search className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-black-primary">
                    Locations for Sale
                  </p>
                  <p className="text-sm text-black-primary/50">
                    Find locations looking for vending machines
                  </p>
                </div>
                <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/post-request"
                className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
                title={TOOLTIP_COPY["Post a Request"]}
                aria-label={TOOLTIP_COPY["Post a Request"]}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-green-primary shadow-sm transition-colors group-hover:bg-green-primary group-hover:text-white">
                  <Plus className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-black-primary">
                    Post a Request
                  </p>
                  <p className="text-sm text-black-primary/50">
                    Let operators know you need a vending machine
                  </p>
                </div>
                <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
              </Link>
              <Link
                href="/browse-operators"
                className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
                title={TOOLTIP_COPY["Browse Operators"]}
                aria-label={TOOLTIP_COPY["Browse Operators"]}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                  <Search className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-black-primary">
                    Browse Operators
                  </p>
                  <p className="text-sm text-black-primary/50">
                    Find vending operators in your area
                  </p>
                </div>
                <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-blue-600" />
              </Link>
            </>
          )}
          <Link
            href="/post-route"
            className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
            title={TOOLTIP_COPY["Sell a Route"]}
            aria-label={TOOLTIP_COPY["Sell a Route"]}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 transition-colors group-hover:bg-amber-600 group-hover:text-white">
              <Route className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-black-primary">
                Sell a Route
              </p>
              <p className="text-sm text-black-primary/50">
                List your vending route or business for sale
              </p>
            </div>
            <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-amber-600" />
          </Link>
          <Link
            href="/your-leads"
            className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
            title={TOOLTIP_COPY["Your Leads"]}
            aria-label={TOOLTIP_COPY["Your Leads"]}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 transition-colors group-hover:bg-purple-600 group-hover:text-white">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-black-primary">
                Your Leads
              </p>
              <p className="text-sm text-black-primary/50">
                View leads you&apos;ve purchased
              </p>
            </div>
            <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-purple-600" />
          </Link>
          {/*
            My Order Status card — surfaces the customer's own workflow
            list (AI machines, location services, financing, coffee,
            website builds). Everyone sees this — if they have no
            workflows the page shows an empty state, no penalty.
          */}
          <Link
            href="/account/workflows"
            className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
              <Workflow className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-black-primary">
                My Order Status
              </p>
              <p className="text-sm text-black-primary/50">
                Track fulfillment on every product and service you&apos;ve purchased
              </p>
            </div>
            <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-blue-600" />
          </Link>
          {(profile.role === "operator" || profile.role === "locator" || profile.role === "location_manager") && (
            <Link
              href="/my-listings"
              className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-600 group-hover:text-white">
                <HandCoins className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  My Listings
                </p>
                <p className="text-sm text-black-primary/50">
                  Sell leads, locations, or routes on the marketplace
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-emerald-600" />
            </Link>
          )}
          {profile.role === "operator" && (
            <Link
              href="/operator/contracts"
              className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-green-primary shadow-sm transition-colors group-hover:bg-green-primary group-hover:text-white">
                <Briefcase className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  Your Placement Contracts
                </p>
                <p className="text-sm text-black-primary/50">
                  Contract-by-contract view of the locations our placement partners are finding for you — approve, invoice, and track payment
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
            </Link>
          )}

          {/*
            Lead Generator card — visible on the customer-facing dashboard
            for every logged-in account. Access is gated server-side by
            getLeadGeneratorAccess; free-role users go straight to the tool,
            paid-role users (operator/location_manager/requestor) hit the
            $9.99/mo gate on click. Placement Providers also get this link
            from their /placement dashboard.
          */}
          <LeadGeneratorCard role={profile.role} locatorStatus={profile.locator_status} />

          {/*
            Get Your Own Vending Website — customer-facing intake for a
            managed website build. Available to every logged-in account.
            No CRM permission is granted through this route; the wizard's
            own guards keep customer data isolated to their own account.
          */}
          <Link
            href="/website-builder"
            className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-green-primary shadow-sm transition-colors group-hover:bg-green-primary group-hover:text-white">
              <Globe className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-black-primary">
                Get Your Own Vending Website
              </p>
              <p className="text-sm text-black-primary/50">
                Guided intake — our team builds a website tailored to your vending business
              </p>
            </div>
            <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
          </Link>

          {/*
            Get Your Free Coffee Brewer — routes to the coffee supply
            application. Admin approves, then the customer signs the
            Equipment Loan & Beverage Supply Agreement; brewer is
            provided at no charge in exchange for the supply agreement.
          */}
          {/*
            Storefront-owner CTA. Rendering conditions in order of
            preference:
              (a) nav-context loaded AND owner_tenant present → rich
                  "Manage" tile with the tenant name + status badge.
              (b) profile.role qualifies (operator or admin) AND
                  no owner_tenant → dashed "Set up my storefront"
                  tile.
            Case (b) does NOT gate on storefrontNav being loaded —
            the previous version required storefrontNav.can_own_storefront
            to be truthy, which meant a silently-failed /api/coffee/nav-context
            fetch (my try/catch swallowed all errors) hid the CTA
            entirely. profile is guaranteed to be loaded by the time
            this renders (auth block sets it before render), so
            profile-based fallback works even when nav-context is
            broken, cached-stale, or in flight.
          */}
          {storefrontNav?.owner_tenant ? (
            <Link
              href="/coffee/storefront"
              className="group flex items-center gap-4 rounded-2xl border-2 border-amber-600 bg-amber-50 p-5 shadow-md transition-all hover:-translate-y-0.5 hover:bg-amber-100"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 transition-colors group-hover:bg-amber-800 group-hover:text-white">
                <Coffee className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  My Coffee Storefront
                  {storefrontNav.owner_tenant.status !== "approved" ? (
                    <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-800">
                      {storefrontNav.owner_tenant.status}
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-black-primary/50">
                  Manage {storefrontNav.owner_tenant.display_name} — pricing, customers, invitations, payouts
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-amber-800" />
            </Link>
          ) : storefrontNav?.enrolled_tenant ? (
            // Enrolled customer — they buy through a parent tenant,
            // they shouldn't be offered a "set up your own"
            // secondary path. The "Order from …" tile below is
            // their entry point.
            null
          ) : storefrontNav?.can_own_storefront ||
            profile?.role === "operator" ||
            profile?.role === "admin" ? (
            // Fall-through CTA — always render for a signed-in user
            // when we don't have a positive owner_tenant hit. Prefers
            // the server-side nav-context signal (which knows about
            // ADMIN_EMAILS allowlisting) but doesn't hide the entry
            // point on nav-context failure or a role-mismatch case
            // like "admin via email allowlist but DB role='requestor'".
            // The /coffee/storefront page + createTenant helper are
            // the actual gates; this is discoverability only.
            <Link
              href="/coffee/storefront"
              className="group flex items-center gap-4 rounded-2xl border-2 border-dashed border-amber-500 bg-amber-50/60 p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-amber-100"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition-colors group-hover:bg-amber-700 group-hover:text-white">
                <Coffee className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  Set up my coffee storefront
                </p>
                <p className="text-sm text-black-primary/50">
                  Launch a branded page at /coffee/o/&#123;slug&#125; and start reselling coffee to your customers
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-amber-700" />
            </Link>
          ) : null}

          {storefrontNav?.enrolled_tenant ? (
            <Link
              href={`/coffee/o/${storefrontNav.enrolled_tenant.slug}`}
              className="group flex items-center gap-4 rounded-2xl border-2 border-green-600 bg-green-50 p-5 shadow-md transition-all hover:-translate-y-0.5 hover:bg-green-100"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-green-100 text-green-800 transition-colors group-hover:bg-green-800 group-hover:text-white">
                <Coffee className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  Order from {storefrontNav.enrolled_tenant.display_name}
                </p>
                <p className="text-sm text-black-primary/50">
                  Coffee, cups, and supplies at your enrolled prices
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-800" />
            </Link>
          ) : null}

          {/* Hidden once the operator has signed the coffee
              agreement — at that point they're already in the
              program and the application CTA is noise. */}
          {profile?.coffee_agreement_signed !== true && (
            <Link
              href="/coffee/apply"
              className="group flex items-center gap-4 rounded-2xl border-2 border-green-primary bg-green-50 p-5 shadow-md shadow-green-primary/10 transition-all hover:-translate-y-0.5 hover:bg-green-100 hover:shadow-lg hover:shadow-green-primary/20"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 transition-colors group-hover:bg-amber-700 group-hover:text-white">
                <Coffee className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-black-primary">
                  Get Your Free Coffee Brewer
                </p>
                <p className="text-sm text-black-primary/50">
                  Apply for our coffee program — free brewer with the supply agreement
                </p>
              </div>
              <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-amber-700" />
            </Link>
          )}

          {/* Row fillers — generic locations/machines tiles that
              pad the final lg:grid-cols-4 row to a full 4 so the
              section never ends ragged. Count comes from the
              measure effect above; data-filler keeps re-measures
              honest. Pool order matters: most broadly useful first. */}
          {[
            {
              href: "/machines-for-sale",
              title: "Machines for Sale",
              copy: "Browse vending machines listed by operators",
              Icon: Monitor,
            },
            {
              href: "/locators",
              title: "Request Location Services",
              copy: "Let our team source placement locations for you",
              Icon: MapPin,
            },
            {
              href: "/routes-for-sale",
              title: "Routes for Sale",
              copy: "Browse established vending routes for sale",
              Icon: Route,
            },
          ]
            .slice(0, fillerCount)
            .map(({ href, title, copy, Icon }) => (
              <Link
                key={href}
                href={href}
                data-filler
                className="group flex items-center gap-4 rounded-2xl border-2 border-gray-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-green-primary hover:bg-green-50"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500 transition-colors group-hover:bg-green-primary group-hover:text-white">
                  <Icon className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-black-primary">{title}</p>
                  <p className="text-sm text-black-primary/50">{copy}</p>
                </div>
                <ChevronRight className="ml-auto h-5 w-5 text-black-primary/20 transition-colors group-hover:text-green-primary" />
              </Link>
            ))}
        </div>

        {/* ------- RECENT REQUESTS ------- */}
        <section>
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-black-primary">
                Open Requests
              </h2>
              <p className="mt-1 text-sm text-black-primary/50">
                Locations looking for vending machines
              </p>
            </div>
            <Link
              href="/browse-requests"
              className="inline-flex items-center gap-1 text-sm font-medium text-green-primary hover:text-green-hover transition-colors"
            >
              View All
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loadingRequests ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white/50 px-6 py-12 text-center">
              <MapPin className="mx-auto mb-3 h-8 w-8 text-black-primary/20" />
              <p className="text-sm font-medium text-black-primary/50">
                No open requests right now
              </p>
              <p className="mt-1 text-xs text-black-primary/30">
                Check back soon for new locations
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {requests.slice(0, 4).map((req) => (
                <Link
                  key={req.id}
                  href={`/requests/${req.id}`}
                  className="group rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-green-100 hover:shadow-md"
                >
                  {/* Header */}
                  <div className="flex items-start gap-3 mb-3">
                    <LocationTypeIcon type={req.location_type} size="md" />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-black-primary text-sm leading-snug line-clamp-2 group-hover:text-green-primary transition-colors">
                        {req.title}
                      </h3>
                      {req.city && req.state &&
                        req.city.toLowerCase() !== "unknown" &&
                        req.state.toLowerCase() !== "unknown" && (
                        <div className="flex items-center gap-1 mt-1 text-xs text-gray-500">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {req.city}, {req.state}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Machine types */}
                  <div className="flex flex-wrap gap-1 mb-3">
                    {req.machine_types_wanted.slice(0, 2).map((mt) => (
                      <MachineTypeBadge key={mt} type={mt} size="sm" />
                    ))}
                    {req.machine_types_wanted.length > 2 && (
                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                        +{req.machine_types_wanted.length - 2}
                      </span>
                    )}
                  </div>

                  {/* Details */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 mb-3">
                    {req.estimated_daily_traffic !== null && (
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {req.estimated_daily_traffic.toLocaleString()}/day
                      </span>
                    )}
                    {req.commission_offered && (
                      <span className="flex items-center gap-1 text-green-600">
                        <HandCoins className="w-3 h-3" />
                        Commission
                      </span>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="flex items-center justify-between pt-3 border-t border-gray-50">
                    <UrgencyBadge urgency={req.urgency} />
                    <span className="flex items-center gap-1 text-xs text-gray-400">
                      <Clock className="w-3 h-3" />
                      {daysAgo(req.created_at)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* ------- FEATURED OPERATORS ------- */}
        <section>
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-black-primary">
                Featured Operators
              </h2>
              <p className="mt-1 text-sm text-black-primary/50">
                Vending operators ready to serve your location
              </p>
            </div>
            <Link
              href="/browse-operators"
              className="inline-flex items-center gap-1 text-sm font-medium text-green-primary hover:text-green-hover transition-colors"
            >
              View All
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loadingOperators ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : operators.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white/50 px-6 py-12 text-center">
              <Building2 className="mx-auto mb-3 h-8 w-8 text-black-primary/20" />
              <p className="text-sm font-medium text-black-primary/50">
                No operator listings yet
              </p>
              <p className="mt-1 text-xs text-black-primary/30">
                Check back soon for new operators
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {operators.slice(0, 4).map((op) => {
                const opProfile = op.profiles;
                const initials = opProfile?.full_name
                  ?.split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase() || "?";

                return (
                  <Link
                    key={op.id}
                    href={`/operators/${op.operator_id}`}
                    className="group rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-green-100 hover:shadow-md"
                  >
                    {/* Operator header */}
                    <div className="flex items-center gap-3 mb-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-primary text-sm font-bold text-white">
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-black-primary truncate group-hover:text-green-primary transition-colors">
                          {op.title}
                        </p>
                        {opProfile?.company_name && (
                          <p className="text-xs text-gray-500 truncate">
                            {opProfile.company_name}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Machine types */}
                    <div className="flex flex-wrap gap-1 mb-3">
                      {(op.machine_types as string[]).slice(0, 2).map((mt) => (
                        <MachineTypeBadge key={mt} type={mt} size="sm" />
                      ))}
                      {op.machine_types.length > 2 && (
                        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                          +{op.machine_types.length - 2}
                        </span>
                      )}
                    </div>

                    {/* Details */}
                    <div className="space-y-1.5 text-xs text-gray-500 mb-3">
                      <div className="flex items-center gap-1.5">
                        <Monitor className="w-3 h-3 shrink-0" />
                        <span>
                          {op.machine_count_available} machine
                          {op.machine_count_available !== 1 ? "s" : ""}{" "}
                          available
                        </span>
                      </div>
                      {op.states_served.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {op.states_served.slice(0, 3).join(", ")}
                            {op.states_served.length > 3 &&
                              ` +${op.states_served.length - 3}`}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-3 border-t border-gray-50">
                      {opProfile?.rating && opProfile.rating > 0 ? (
                        <div className="flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span className="text-xs font-medium text-black-primary">
                            {opProfile.rating.toFixed(1)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">New</span>
                      )}
                      {op.accepts_commission && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700 ring-1 ring-inset ring-green-200">
                          Commission OK
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* ------- PRODUCT JOURNEY (scroll depth) -------
            Same scroll-through tour as the public homepage, in its
            signed-in variant. Deliberate redundancy with the Quick
            Actions tiles above: tiles are the fast path for users
            who know what they want; the journey gives scrollers the
            full story on each offering with a CTA per panel. */}
        <section className="-mx-4 sm:-mx-6 lg:-mx-8">
          <div className="px-4 pt-4 text-center sm:px-6 lg:px-8">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-green-primary">
              Explore the Platform
            </p>
            <h2 className="text-xl font-bold text-black-primary sm:text-2xl">
              Everything You Can Do on Vending Connector
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-gray-500">
              Keep scrolling — every product and service, and the button that takes you there.
            </p>
          </div>
          <ProductJourney features={DASHBOARD_FEATURES} />
        </section>
      </div>
    </div>
  );
}
