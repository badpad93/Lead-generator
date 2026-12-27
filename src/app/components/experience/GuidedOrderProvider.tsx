"use client";

import { createContext, useContext, useEffect, useInsertionEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createDraft, createGuidedOrderStore, ENTRY_DEFAULTS, identityOf, type Action, type Draft, type EntrySource, type Inputs } from "@/lib/guidedOrder";

interface GuidedOrder { draft: Draft; suggested: (typeof ENTRY_DEFAULTS)[EntrySource]; dispatch: (action: Action) => void; complete: () => void; retention: "tab" | "memory" }
const Context = createContext<GuidedOrder | null>(null);

export function useGuidedOrder(): GuidedOrder {
  const value = useContext(Context);
  if (!value) throw new Error("useGuidedOrder requires a GuidedOrderProvider");
  return value;
}

/** Journey-only mount. The caller supplies scope, auth, catalog, and profile; this fetches nothing. */
export function GuidedOrderProvider(props: Inputs & { entry: EntrySource; children: ReactNode }) {
  const { entry, scope, auth, catalog, profile, children } = props;
  const [store] = useState(() => createGuidedOrderStore(() => window.sessionStorage));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  // Insertion effects run before any child effect, so retained callbacks see the new identity first.
  useInsertionEffect(() => store.announce({ scope, auth, catalog, profile }), [store, scope, auth, catalog, profile]);
  useInsertionEffect(() => () => store.retire(), [store]);
  useEffect(() => store.sync({ scope, auth, catalog, profile }), [store, scope, auth, catalog, profile]);
  // Hide the previous identity's draft during the render before the effect clears it.
  const current = scope === "active" && state.owner !== null && state.owner === identityOf(auth);
  const value: GuidedOrder = {
    draft: current ? state.draft : createDraft(),
    suggested: ENTRY_DEFAULTS[entry],
    ...store.scoped(current ? state.session : -1),
    retention: auth.status === "guest" ? "tab" : "memory",
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
