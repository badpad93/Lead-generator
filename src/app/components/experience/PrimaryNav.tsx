"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Menu } from "lucide-react";
import VendingConnectorWordmark from "@/app/components/VendingConnectorWordmark";
import { ModeSwitch } from "@/app/components/ModeSwitch";
import { useVinnieEnabled } from "@/app/components/useVinnieEnabled";
import { guestNavigation } from "@/lib/experience/guestNav";
import type { NavGroup } from "@/lib/capabilities/navigation";
import DesktopGroups from "./nav/DesktopGroups";
import AccountMenu from "./nav/AccountMenu";
import MobileDrawer from "./nav/MobileDrawer";
import { useNavState, type NavState } from "./nav/useNavState";

/**
 * Sprint 2 personalized navigation. Signed-out visitors see the service
 * journeys with Sign in and Create Account; signed-in accounts see the
 * groups the server resolved from their capabilities (never more than
 * seven), with settings and support in the account menu.
 */

/** The full wordmark at every width (a bare initial on phones wouldn't say
 * whose site this is), a size smaller on phones so it fits beside the mode
 * switch and the menu button on a 320px screen. Below 360px the header also
 * tightens its padding and gaps (and the switch's) to make that room. */
function Brand({ home }: { home: string }) {
  return (
    <Link href={home} className="flex shrink-0 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" aria-label="Vending Connector home" data-testid="navbar-logo">
      <VendingConnectorWordmark className="text-[13px] min-[520px]:text-[16px]" />
    </Link>
  );
}

/** On the sign-in and sign-up pages the header doesn't repeat the page's own action. */
function GuestActions({ pathname }: { pathname: string }) {
  return (
    <div className="hidden items-center gap-2 xl:flex">
      {!pathname.startsWith("/login") && (
        <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-navy-50">
          Sign in
        </Link>
      )}
      {!pathname.startsWith("/signup") && (
        <Link href="/signup" className="rounded-lg bg-green-primary px-4 py-2 text-sm font-semibold text-navy hover:bg-green-hover">
          Create Free Account
        </Link>
      )}
    </div>
  );
}

/**
 * While loading show nothing; if the experience call failed, a signed-in
 * person still gets Home (never the guest links).
 */
function fallbackGroups(state: NavState): NavGroup[] {
  if (state.status === "guest") return guestNavigation();
  return state.status === "signed-in" ? [{ label: "Home", href: "/dashboard" }] : [];
}

function view(state: NavState) {
  if (state.status === "signed-in" && state.data) {
    const { navigation, name, email } = state.data;
    return { home: navigation.home, groups: navigation.groups, secondary: navigation.secondary, name, email, signedIn: true };
  }
  const signedIn = state.status === "signed-in";
  return { home: signedIn ? "/dashboard" : "/", groups: fallbackGroups(state), secondary: [], name: "", email: "", signedIn };
}

export default function PrimaryNav() {
  const state = useNavState();
  const vinnieEnabled = useVinnieEnabled();
  const pathname = usePathname() ?? "/";
  // The drawer belongs to the page it was opened on: navigating closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawer = drawerPath === pathname;
  const v = view(state);
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-gray-100 bg-white/95 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 max-[360px]:gap-1 max-[360px]:px-2.5 sm:px-6 lg:px-8" aria-label="Main">
          <div className="flex min-w-0 items-center gap-2 max-[360px]:gap-0.5 min-[520px]:gap-3">
            <Brand home={v.home} />
            {v.signedIn && <ModeSwitch authenticated vinnieEnabled={vinnieEnabled} className="max-[360px]:gap-0" />}
          </div>
          <DesktopGroups groups={v.groups} />
          <div className="flex items-center gap-2">
            {state.status === "guest" && <GuestActions pathname={pathname} />}
            {v.signedIn && <div className="hidden xl:block"><AccountMenu name={v.name || "Account"} email={v.email} items={v.secondary} /></div>}
            <button type="button" onClick={() => setDrawerPath(pathname)} className="-mr-1.5 inline-flex h-11 w-11 items-center justify-center rounded-lg text-navy hover:bg-gray-100 xl:hidden" aria-label="Open menu">
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </nav>
      </header>
      <MobileDrawer open={drawer} onClose={() => setDrawerPath(null)} groups={v.groups} secondary={v.secondary} signedIn={v.signedIn} name={v.name} />
    </>
  );
}
