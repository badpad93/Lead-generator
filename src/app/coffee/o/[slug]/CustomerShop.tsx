"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@/lib/supabase";
import CoffeeDeliveryNotice from "@/app/components/CoffeeDeliveryNotice";

/**
 * Tenant storefront shop — mounted on the branded storefront page
 * for BOTH audiences:
 *   enrolled=true  → signed-in customer whose
 *     profiles.storefront_tenant_id equals this tenant's id. Live
 *     tenant pricing (server-quoted), cart, checkout.
 *   enrolled=false → anonymous / not-yet-enrolled visitor. The
 *     identical catalog layout, with "Sign in to see your price"
 *     in place of prices + qty controls.
 *
 * Layout intentionally mirrors the main coffee marketplace
 * (src/app/coffee/page.tsx): category pill bar (fed by the same
 * coffee_categories + m2m memberships), search box, 4-column
 * product grid with stock badges, and a product-detail modal — so
 * customers sort through categories the same way in both places.
 *
 * Every price shown to an enrolled customer comes from a
 * server-side /api/storefront/quote roundtrip — a thin wrapper over
 * the SAME unified resolver /api/coffee/checkout charges through, so
 * the preview can never drift from the bill. Checkout itself submits
 * to /api/coffee/checkout (the proven marketplace pipeline). Nothing
 * about price ever originates in the browser.
 */

interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  price: number;
  image_url: string | null;
  active: boolean;
  stock_status: string | null;
  unit: string | null;
  min_order_qty: number | null;
  category_ids: string[];
}

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface QuoteLine {
  product_id: string;
  product_name: string;
  product_sku: string;
  quantity: number;
  tenant_price_per_unit: number;
  tenant_price_amount: number;
}
interface Quote {
  lines: QuoteLine[];
  totals: {
    tenant_price_total: number;
    order_total: number;
  };
}

/**
 * Map pricing-resolution error codes (from /api/storefront/quote and
 * /api/coffee/checkout — both return { error, code } for storefront
 * pricing problems) to messages a shopper can act on. A raw
 * resolver message ("Product X has no base tier price…") reads like
 * a broken page; a misconfigured storefront needs to say whose move
 * it is. Anything unmapped falls through to the server's message.
 */
function friendlyPricingError(code: string | undefined, fallback: string): string {
  if (code === "NO_BASE_PRICE") {
    return "This storefront's pricing isn't set up yet, so checkout is unavailable. Please contact the storefront owner.";
  }
  if (code === "TENANT_NOT_APPROVED" || code === "TENANT_NOT_FOUND") {
    return "This storefront isn't active yet. Please contact the storefront owner.";
  }
  if (code === "PRODUCT_INACTIVE" || code === "PRODUCT_NOT_FOUND") {
    return "An item in your cart is no longer available — remove it and try again.";
  }
  return fallback;
}

function StockBadge({ status }: { status: string | null }) {
  switch (status) {
    case "low_stock":
      return (
        <span className="inline-block rounded-full bg-yellow-100 px-2.5 py-0.5 text-xs font-medium text-yellow-700">
          Low Stock
        </span>
      );
    case "out_of_stock":
      return (
        <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
          Out of Stock
        </span>
      );
    case "in_stock":
      return (
        <span className="inline-block rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
          In Stock
        </span>
      );
    default:
      return null;
  }
}

export default function CustomerShop({
  tenantId,
  tenantSlug,
  products,
  categories,
  enrolled,
  primary,
  accent,
}: {
  tenantId: string;
  tenantSlug: string;
  products: Product[];
  categories: Category[];
  enrolled: boolean;
  primary: string;
  accent: string;
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  // Full price list, fetched once on load so EVERY card shows its
  // price immediately — previously prices only came from the cart
  // quote, so the whole catalog read "—" until an item was added.
  const [priceMap, setPriceMap] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [search, setSearch] = useState("");
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, q]) => q > 0)
        .map(([product_id, quantity]) => ({ product_id, quantity })),
    [cart],
  );
  const cartCount = cartLines.reduce((a, l) => a + l.quantity, 0);

  // Categories that actually have products — an empty pill teaches
  // customers nothing, so hide it.
  const visibleCategories = useMemo(
    () =>
      categories.filter((c) => products.some((p) => p.category_ids.includes(c.id))),
    [categories, products],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory && !p.category_ids.includes(selectedCategory)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, search]);

  const refreshQuote = useCallback(async () => {
    if (!enrolled || cartLines.length === 0) {
      setQuote(null);
      setQuoteErr(null);
      return;
    }
    setQuoting(true);
    setQuoteErr(null);
    try {
      const supabase = createBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch("/api/storefront/quote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ tenant_id: tenantId, cart: cartLines }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        quote?: Quote;
      };
      if (!res.ok || !body.quote) {
        setQuote(null);
        setQuoteErr(
          friendlyPricingError(
            body.code,
            body.error ?? "We couldn't price your cart. Please try again.",
          ),
        );
        return;
      }
      setQuote(body.quote);
    } catch (e) {
      setQuoteErr(e instanceof Error ? e.message : "We couldn't price your cart. Please try again.");
      setQuote(null);
    } finally {
      setQuoting(false);
    }
  }, [cartLines, tenantId, enrolled]);

  useEffect(() => {
    void refreshQuote();
  }, [refreshQuote]);

  // Price every visible product up front. Same resolver as the quote
  // and the checkout, so what the shopper browses is what they pay.
  useEffect(() => {
    if (!enrolled || products.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const supabase = createBrowserClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const res = await fetch("/api/storefront/prices", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token ?? ""}`,
          },
          body: JSON.stringify({
            tenant_id: tenantId,
            product_ids: products.map((p) => p.id),
          }),
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => ({}))) as {
          prices?: Record<string, number>;
        };
        if (!cancelled && body.prices) setPriceMap(body.prices);
      } catch {
        // Card price falls back to "—"; the quote still prices the cart.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enrolled, tenantId, products]);

  function setQty(productId: string, quantity: number) {
    setCart((c) => {
      const next = { ...c };
      if (quantity <= 0) delete next[productId];
      else next[productId] = quantity;
      return next;
    });
  }

  function renderCardControls(p: Product) {
    if (!enrolled) {
      return <div className="mt-3 text-sm text-gray-500">Sign in to see your price</div>;
    }
    const qty = cart[p.id] ?? 0;
    const line = quote?.lines.find((l) => l.product_id === p.id);
    // Quote price (authoritative once carted) with the always-present
    // price-list value behind it, so the price never waits for a cart.
    const unit = line?.tenant_price_per_unit ?? priceMap[p.id];
    const outOfStock = p.stock_status === "out_of_stock";
    const minQty = Math.max(1, Number(p.min_order_qty) || 1);
    return (
      <div className="mt-3 flex items-center justify-between">
        <div className="text-sm font-medium">
          {unit != null ? `$${unit.toFixed(2)}` : "—"}
          <span className="text-xs text-gray-500 ml-1">/{p.unit || "ea"}</span>
        </div>
        {outOfStock ? (
          <span className="text-xs text-gray-400">Unavailable</span>
        ) : (
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setQty(p.id, qty <= minQty ? 0 : qty - 1)}
              className="w-7 h-7 border rounded text-sm cursor-pointer"
              aria-label="Decrease"
            >
              −
            </button>
            <input
              type="number"
              min={0}
              className="w-14 border rounded px-2 py-1 text-sm text-center"
              value={qty}
              onChange={(e) => {
                const v = Math.max(0, Number(e.target.value));
                setQty(p.id, v > 0 && v < minQty ? minQty : v);
              }}
            />
            <button
              onClick={() => setQty(p.id, qty === 0 ? minQty : qty + 1)}
              className="w-7 h-7 border rounded text-sm cursor-pointer"
              style={{ background: accent, color: primary, borderColor: accent }}
              aria-label="Increase"
            >
              +
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Search — same server-agnostic client filter the shopper
          expects from the marketplace search box. */}
      <div className="mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products…"
          className="w-full max-w-md rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm"
        />
      </div>

      {/* Category pill bar — mirrors the marketplace's. Active pill
          takes the tenant's brand colors. */}
      {visibleCategories.length > 0 && (
        <div className="mb-6 flex gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            className="flex-shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors cursor-pointer"
            style={
              !selectedCategory
                ? { background: primary, color: accent }
                : { background: "#e7e3da", color: "#444" }
            }
          >
            All
          </button>
          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className="flex-shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors cursor-pointer"
              style={
                selectedCategory === cat.id
                  ? { background: primary, color: accent }
                  : { background: "#e7e3da", color: "#444" }
              }
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {filteredProducts.length === 0 && products.length > 0 ? (
        <div className="text-center text-gray-500 py-16">
          <p className="text-lg font-medium">No products found</p>
          <p className="text-sm mt-1">Try adjusting your search or category filter</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((p) => (
            <div
              key={p.id}
              className="rounded-lg overflow-hidden border border-gray-200 bg-white flex flex-col cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => setDetailProduct(p)}
            >
              {p.image_url ? (
                <div className="w-full aspect-square bg-white flex items-center justify-center p-3">
                  <img
                    src={p.image_url}
                    alt={p.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-full aspect-square flex items-center justify-center bg-gray-100 text-gray-400 text-sm">
                  No image
                </div>
              )}
              <div className="p-4 flex-1 flex flex-col">
                <div className="mb-1">
                  <StockBadge status={p.stock_status} />
                </div>
                <div className="text-xs text-gray-500 uppercase tracking-wide">{p.sku}</div>
                <div className="font-semibold text-gray-900">{p.name}</div>
                {p.description ? (
                  <div className="mt-1 text-sm text-gray-600 flex-1 line-clamp-2">
                    {p.description}
                  </div>
                ) : (
                  <div className="flex-1" />
                )}
                {renderCardControls(p)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product detail modal — same interaction as the marketplace
          card click-through. */}
      {detailProduct ? (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setDetailProduct(null)}
        >
          <div
            className="bg-white rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-gray-500 uppercase tracking-wide">
                  {detailProduct.sku}
                </div>
                <div className="text-lg font-semibold text-gray-900">{detailProduct.name}</div>
                <div className="mt-1">
                  <StockBadge status={detailProduct.stock_status} />
                </div>
              </div>
              <button
                onClick={() => setDetailProduct(null)}
                className="text-gray-500 hover:text-gray-800 text-sm cursor-pointer"
              >
                Close
              </button>
            </div>
            {detailProduct.image_url ? (
              <div className="mt-4 w-full aspect-square bg-white flex items-center justify-center p-3 border border-gray-100 rounded">
                <img
                  src={detailProduct.image_url}
                  alt={detailProduct.name}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : null}
            {detailProduct.description ? (
              <p className="mt-4 text-sm text-gray-700 whitespace-pre-line">
                {detailProduct.description}
              </p>
            ) : null}
            {Number(detailProduct.min_order_qty) > 1 ? (
              <p className="mt-2 text-xs text-gray-500">
                Minimum order: {detailProduct.min_order_qty} {detailProduct.unit || "ea"}
              </p>
            ) : null}
            <div className="mt-4">{renderCardControls(detailProduct)}</div>
          </div>
        </div>
      ) : null}

      {enrolled && cartCount > 0 ? (
        // Bottom-LEFT so we never collide with the site-wide
        // "Get Financing" floating button, which lives at
        // bottom-right and would otherwise cover the Checkout
        // button in this panel.
        <div className="fixed bottom-4 left-4 bg-white shadow-lg rounded-lg border border-gray-200 p-4 w-80 z-40">
          <div className="flex items-center justify-between">
            <div className="font-medium">
              Cart ({cartCount} item{cartCount === 1 ? "" : "s"})
            </div>
            {quoting ? <div className="text-xs text-gray-500">Pricing…</div> : null}
          </div>
          {quoteErr ? (
            <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">
              {quoteErr}
            </div>
          ) : null}
          {/* A failed quote must never leave the panel looking dead —
              keep a (disabled) button in place of Checkout so the
              shopper sees the flow exists and the message explains
              why it's blocked. */}
          {!quote && !quoting && quoteErr ? (
            <button
              disabled
              className="mt-3 w-full rounded-md bg-gray-200 text-gray-500 text-sm py-2 font-medium cursor-not-allowed"
            >
              Checkout unavailable
            </button>
          ) : null}
          {quote ? (
            <>
              <div className="mt-2 text-sm space-y-1 max-h-40 overflow-y-auto">
                {quote.lines.map((l) => (
                  <div key={l.product_id} className="flex justify-between">
                    <span className="truncate mr-2">
                      {l.product_name} × {l.quantity}
                    </span>
                    <span>${l.tenant_price_amount.toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 border-t pt-2 flex justify-between font-semibold">
                <span>Total</span>
                <span>${quote.totals.order_total.toFixed(2)}</span>
              </div>
              <button
                onClick={() => setCheckoutOpen(true)}
                className="mt-3 w-full rounded-md text-white text-sm py-2 font-medium cursor-pointer"
                style={{ background: primary, color: accent }}
              >
                Checkout
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {checkoutOpen ? (
        <CheckoutModal
          tenantSlug={tenantSlug}
          cart={cartLines}
          onClose={() => setCheckoutOpen(false)}
          onSuccess={({ url }) => {
            setCart({});
            setCheckoutOpen(false);
            // Payment is part of checkout. The base pipeline returns
            // the one URL to follow: QBO's hosted pay page when the
            // link resolved, else the order page (invoice emailed /
            // pending), so the order flips out of awaiting_payment
            // via the QB webhook once payment clears.
            window.location.href = url;
          }}
        />
      ) : null}
    </div>
  );
}

function CheckoutModal({
  tenantSlug,
  cart,
  onClose,
  onSuccess,
}: {
  tenantSlug: string;
  cart: Array<{ product_id: string; quantity: number }>;
  onClose: () => void;
  onSuccess: (result: { url: string }) => void;
}) {
  const [form, setForm] = useState({
    billing_business_name: "",
    billing_contact_name: "",
    billing_email: "",
    billing_phone: "",
    billing_address: "",
    billing_city: "",
    billing_state: "",
    billing_zip: "",
    shipping_business_name: "",
    shipping_name: "",
    shipping_address: "",
    shipping_city: "",
    shipping_state: "",
    shipping_zip: "",
    shipping_phone: "",
    notes: "",
  });
  const [copyBilling, setCopyBilling] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const supabase = createBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const authHeaders = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token ?? ""}`,
      };
      // Storefront checkout runs through the SAME pipeline as the
      // operator marketplace (/api/coffee/checkout), which charges
      // the server-side cart — so first mirror the on-page cart to
      // coffee_cart_items, then submit.
      const clearRes = await fetch("/api/coffee/cart", {
        method: "DELETE",
        headers: authHeaders,
        body: JSON.stringify({ clear: true }),
      });
      if (!clearRes.ok) throw new Error("Couldn't prepare your cart — please try again.");
      for (const line of cart) {
        const addRes = await fetch("/api/coffee/cart", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(line),
        });
        if (!addRes.ok) throw new Error("Couldn't prepare your cart — please try again.");
      }

      const ship = copyBilling
        ? {
            shipping_business_name: form.billing_business_name,
            shipping_name: form.billing_contact_name,
            shipping_address: form.billing_address,
            shipping_city: form.billing_city,
            shipping_state: form.billing_state,
            shipping_zip: form.billing_zip,
            shipping_phone: form.billing_phone,
          }
        : {
            shipping_business_name: form.shipping_business_name,
            shipping_name: form.shipping_name,
            shipping_address: form.shipping_address,
            shipping_city: form.shipping_city,
            shipping_state: form.shipping_state,
            shipping_zip: form.shipping_zip,
            shipping_phone: form.shipping_phone,
          };
      const res = await fetch("/api/coffee/checkout", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          billing_business_name: form.billing_business_name,
          billing_contact_name: form.billing_contact_name,
          billing_email: form.billing_email,
          billing_phone: form.billing_phone,
          billing_address: form.billing_address,
          billing_city: form.billing_city,
          billing_state: form.billing_state,
          billing_zip: form.billing_zip,
          ...ship,
          notes: form.notes || null,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
        throw new Error(
          friendlyPricingError(body.code, body.error ?? "Checkout failed — please try again."),
        );
      }
      const body = (await res.json()) as { url?: string | null };
      onSuccess({ url: body.url || "/coffee/orders" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass = "w-full border rounded px-3 py-2 text-sm";
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="bg-white rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6"
      >
        <div className="flex items-center justify-between">
          <div className="font-semibold text-lg">Checkout — {tenantSlug}</div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-sm"
          >
            Close
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="col-span-2 font-medium mt-2">Billing</div>
          <input required placeholder="Business name" className={fieldClass}
            value={form.billing_business_name} onChange={(e) => set("billing_business_name", e.target.value)} />
          <input required placeholder="Contact name" className={fieldClass}
            value={form.billing_contact_name} onChange={(e) => set("billing_contact_name", e.target.value)} />
          <input required type="email" placeholder="Email" className={fieldClass}
            value={form.billing_email} onChange={(e) => set("billing_email", e.target.value)} />
          <input required placeholder="Phone" className={fieldClass}
            value={form.billing_phone} onChange={(e) => set("billing_phone", e.target.value)} />
          <input required placeholder="Street address" className={"col-span-2 " + fieldClass}
            value={form.billing_address} onChange={(e) => set("billing_address", e.target.value)} />
          <input required placeholder="City" className={fieldClass}
            value={form.billing_city} onChange={(e) => set("billing_city", e.target.value)} />
          <input required placeholder="State" maxLength={2} className={fieldClass}
            value={form.billing_state} onChange={(e) => set("billing_state", e.target.value.toUpperCase())} />
          <input required placeholder="ZIP" className={fieldClass}
            value={form.billing_zip} onChange={(e) => set("billing_zip", e.target.value)} />

          <label className="col-span-2 mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={copyBilling} onChange={(e) => setCopyBilling(e.target.checked)} />
            Ship to billing address
          </label>

          {!copyBilling ? (
            <>
              <div className="col-span-2 font-medium">Shipping</div>
              <input required placeholder="Business name" className={fieldClass}
                value={form.shipping_business_name} onChange={(e) => set("shipping_business_name", e.target.value)} />
              <input required placeholder="Contact name" className={fieldClass}
                value={form.shipping_name} onChange={(e) => set("shipping_name", e.target.value)} />
              <input required placeholder="Street address" className={"col-span-2 " + fieldClass}
                value={form.shipping_address} onChange={(e) => set("shipping_address", e.target.value)} />
              <input required placeholder="City" className={fieldClass}
                value={form.shipping_city} onChange={(e) => set("shipping_city", e.target.value)} />
              <input required placeholder="State" maxLength={2} className={fieldClass}
                value={form.shipping_state} onChange={(e) => set("shipping_state", e.target.value.toUpperCase())} />
              <input required placeholder="ZIP" className={fieldClass}
                value={form.shipping_zip} onChange={(e) => set("shipping_zip", e.target.value)} />
              <input required placeholder="Phone" className={"col-span-2 " + fieldClass}
                value={form.shipping_phone} onChange={(e) => set("shipping_phone", e.target.value)} />
            </>
          ) : null}

          <textarea
            placeholder="Order notes (optional)"
            className={"col-span-2 " + fieldClass}
            rows={2}
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </div>

        <CoffeeDeliveryNotice className="mt-4 text-xs" />

        {error ? <div className="mt-3 text-red-700 text-sm">{error}</div> : null}
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-black text-white px-5 py-2 text-sm disabled:opacity-60"
          >
            {submitting ? "Preparing payment…" : "Continue to payment"}
          </button>
        </div>
        <div className="mt-2 text-xs text-gray-500">
          You&apos;ll be taken to the secure payment page to pay now. Your order
          starts processing as soon as payment clears; the invoice is also
          emailed for your records.
        </div>
      </form>
    </div>
  );
}
