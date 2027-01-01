"use client";

import { useState, useEffect, useCallback, Fragment } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Shield,
  Loader2,
  Package,
  ShoppingCart,
  FileText,
  BookOpen,
  Tag,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
  ChevronDown,
  ChevronUp,
  Eye,
  ArrowLeft,
  Database,
  Play,
  RefreshCw,
  DollarSign,
  FileSignature,
  Settings as SettingsIcon,
} from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";

type Tab = "products" | "orders" | "applications" | "guides" | "categories" | "settings";

interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  sort_order?: number;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  price: number;
  shipping_cost: number;
  image_url: string | null;
  stock_status: string;
  unit: string;
  min_order_qty: number;
  active: boolean;
  sort_order: number;
  category_id: string | null;
  coffee_categories: Category | null;
  categories?: Category[];
  category_ids?: string[];
}

interface OrderProfile {
  id: string;
  full_name: string;
  email: string;
}

interface Order {
  id: string;
  order_number: string;
  operator_id: string;
  status: string;
  subtotal: number;
  shipping_estimate: number;
  total: number;
  notes: string | null;
  created_at: string;
  profiles: OrderProfile | null;
  coffee_order_items?: { id: string; product_name: string; quantity: number; unit_price: number; line_total: number }[];
  qb_invoice_id?: string | null;
  invoice_retry_attempts?: number | null;
  invoice_last_attempt_at?: string | null;
  invoice_retry_failed_reason?: string | null;
}

interface Application {
  id: string;
  operator_id: string;
  business_name: string | null;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  created_at: string;
  profiles: { id: string; full_name: string; email: string } | null;
}

interface Guide {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  content: string;
  image_url: string | null;
  category_id: string | null;
  sort_order: number;
  active: boolean;
  created_at: string;
  coffee_categories: Category | null;
}

function Toast({ message, type }: { message: string; type: "success" | "error" }) {
  return (
    <div
      className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium shadow-lg ${
        type === "success" ? "bg-green-600 text-white" : "bg-red-600 text-white"
      }`}
    >
      {type === "success" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
      {message}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  awaiting_payment: "bg-orange-100 text-orange-700",
  pending: "bg-yellow-100 text-yellow-700",
  processing: "bg-blue-100 text-blue-700",
  shipped: "bg-purple-100 text-purple-700",
  delivered: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
};

const ORDER_STATUSES = ["awaiting_payment", "pending", "processing", "shipped", "delivered", "cancelled"];

const inputClass = "w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500";

export default function AdminCoffeePage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("products");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);

  // CRM mirror backfill controls (Orders tab)
  const [mirrorBackfillNeeded, setMirrorBackfillNeeded] = useState<number | null>(null);
  const [mirrorCheckLoading, setMirrorCheckLoading] = useState(false);
  const [mirrorBackfillRunning, setMirrorBackfillRunning] = useState(false);
  const [mirrorBackfillLimit, setMirrorBackfillLimit] = useState(500);
  const [mirrorBackfillSinceDays, setMirrorBackfillSinceDays] = useState(365);
  const [mirrorBackfillResult, setMirrorBackfillResult] = useState<{
    scanned: number;
    created: number;
    already: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const [guides, setGuides] = useState<Guide[]>([]);

  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState({
    name: "",
    sku: "",
    description: "",
    price: "",
    shipping_cost: "0",
    image_url: "",
    stock_status: "in_stock",
    unit: "each",
    min_order_qty: "1",
    active: true,
    sort_order: "0",
    category_id: "",
    category_ids: [] as string[],
  });
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [updatingOrder, setUpdatingOrder] = useState<string | null>(null);
  const [processingApp, setProcessingApp] = useState<string | null>(null);

  const [showGuideForm, setShowGuideForm] = useState(false);
  const [editingGuide, setEditingGuide] = useState<Guide | null>(null);
  const [guideForm, setGuideForm] = useState({
    title: "",
    summary: "",
    content: "",
    image_url: "",
    category_id: "",
    sort_order: "0",
    active: true,
  });
  const [savingGuide, setSavingGuide] = useState(false);
  const [deletingGuide, setDeletingGuide] = useState<string | null>(null);
  const [uploadingGuideImage, setUploadingGuideImage] = useState(false);

  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", description: "", sort_order: "0" });
  const [savingCategory, setSavingCategory] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);

  function showToast(message: string, type: "success" | "error") {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }

  useEffect(() => {
    const supabase = createBrowserClient();
    async function init() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.push("/login");
        return;
      }
      setToken(session.access_token);

      try {
        const adminRes = await fetch("/api/admin/check", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!adminRes.ok) {
          router.push("/");
          return;
        }
        const adminData = await adminRes.json();
        if (!adminData.isAdmin) {
          router.push("/");
          return;
        }
      } catch {
        router.push("/");
        return;
      }
      setLoading(false);
    }
    init();
  }, [router]);

  const fetchProducts = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/admin/coffee/products", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products || []);
      }
    } catch {}
  }, [token]);

  /**
   * Move a product up (delta = -1) or down (delta = +1) in the
   * catalog. Local state is optimistically swapped so the row jumps
   * immediately; the bulk-reorder endpoint is fired in the
   * background. On error we refetch so the UI reconverges with the
   * server. Called from the up/down arrows on each product row.
   */
  const [reorderingProduct, setReorderingProduct] = useState<string | null>(null);
  const reorderProduct = useCallback(
    async (productId: string, delta: -1 | 1) => {
      if (!token) return;
      // Compute the desired local order without touching state yet.
      const idx = products.findIndex((p) => p.id === productId);
      if (idx < 0) return;
      const target = idx + delta;
      if (target < 0 || target >= products.length) return;
      const next = products.slice();
      [next[idx], next[target]] = [next[target], next[idx]];
      setProducts(next);
      setReorderingProduct(productId);
      try {
        const res = await fetch("/api/admin/coffee/products/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ordered_ids: next.map((p) => p.id) }),
        });
        if (!res.ok) {
          showToast("Failed to save new order — reverting.", "error");
          await fetchProducts();
        }
      } catch {
        showToast("Network error saving product order.", "error");
        await fetchProducts();
      } finally {
        setReorderingProduct(null);
      }
    },
    [token, products, fetchProducts],
  );

  const fetchCategories = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/admin/coffee/categories", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
      }
    } catch {}
  }, [token]);

  const fetchOrders = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/admin/coffee/orders", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } catch {}
  }, [token]);

  const checkMirrorBackfill = useCallback(async () => {
    if (!token) return;
    setMirrorCheckLoading(true);
    try {
      const res = await fetch("/api/admin/coffee/mirror-backfill", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMirrorBackfillNeeded(Number(data.needs_backfill) || 0);
      }
    } catch {} finally {
      setMirrorCheckLoading(false);
    }
  }, [token]);

  async function runMirrorBackfill() {
    if (!token) return;
    setMirrorBackfillRunning(true);
    setMirrorBackfillResult(null);
    try {
      const res = await fetch("/api/admin/coffee/mirror-backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ limit: mirrorBackfillLimit, since_days: mirrorBackfillSinceDays }),
      });
      const body = await res.json();
      if (!res.ok) {
        setToast({ message: body.error || "Backfill failed", type: "error" });
      } else {
        setMirrorBackfillResult(body);
        setToast({
          message: `Mirrored ${body.created} coffee order${body.created === 1 ? "" : "s"} into CRM (${body.already} already, ${body.skipped} skipped)`,
          type: "success",
        });
        // Refresh count after run
        await checkMirrorBackfill();
        // Also refresh the orders table in case it draws linkage data
        await fetchOrders();
      }
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : "Backfill failed", type: "error" });
    } finally {
      setMirrorBackfillRunning(false);
      setTimeout(() => setToast(null), 4000);
    }
  }

  const fetchApplications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/admin/coffee/applications", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setApplications(data.applications || []);
      }
    } catch {}
  }, [token]);

  const fetchGuides = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/admin/coffee/guides", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setGuides(data.guides || []);
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    if (!token) return;
    fetchProducts();
    fetchCategories();
    fetchOrders();
    fetchApplications();
    fetchGuides();
  }, [token, fetchProducts, fetchCategories, fetchOrders, fetchApplications, fetchGuides]);

  useEffect(() => {
    if (!token || activeTab !== "orders") return;
    checkMirrorBackfill();
  }, [token, activeTab, checkMirrorBackfill]);

  function resetProductForm() {
    setProductForm({
      name: "",
      sku: "",
      description: "",
      price: "",
      shipping_cost: "0",
      image_url: "",
      stock_status: "in_stock",
      unit: "each",
      min_order_qty: "1",
      active: true,
      sort_order: "0",
      category_id: "",
      category_ids: [],
    });
    setEditingProduct(null);
    setShowProductForm(false);
  }

  function startEditProduct(product: Product) {
    // Prefer the new many-to-many list; fall back to the legacy single
    // category_id so a product row that was created before migration 160
    // still edits cleanly.
    const categoryIds: string[] = Array.isArray(product.category_ids) && product.category_ids.length > 0
      ? product.category_ids
      : product.category_id
        ? [product.category_id]
        : [];
    setProductForm({
      name: product.name,
      sku: product.sku,
      description: product.description || "",
      price: String(product.price),
      shipping_cost: String(product.shipping_cost || 0),
      image_url: product.image_url || "",
      stock_status: product.stock_status,
      unit: product.unit,
      min_order_qty: String(product.min_order_qty),
      active: product.active,
      sort_order: String(product.sort_order),
      category_id: product.category_id || categoryIds[0] || "",
      category_ids: categoryIds,
    });
    setEditingProduct(product);
    setShowProductForm(true);
  }

  async function handleImageUpload(file: File) {
    if (!token) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please select an image file", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Image must be under 5MB", "error");
      return;
    }
    setUploadingImage(true);
    try {
      const supabase = createBrowserClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `coffee-products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("documents")
        .upload(path, file, { upsert: false, contentType: file.type });
      if (uploadErr) {
        showToast(`Upload failed: ${uploadErr.message}`, "error");
        return;
      }
      const { data: urlData } = supabase.storage.from("documents").getPublicUrl(path);
      setProductForm((p) => ({ ...p, image_url: urlData.publicUrl }));
      showToast("Image uploaded", "success");
    } catch {
      showToast("Upload failed", "error");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    try {
      // Send both category_id (primary, kept on coffee_products for
      // backwards compat) and category_ids (full many-to-many list).
      // If the admin picked exactly one category, primary auto-defaults
      // to it; otherwise the first selected is the primary badge.
      const selectedIds = (productForm.category_ids || []).filter(Boolean);
      const primaryCategoryId = productForm.category_id || selectedIds[0] || null;
      const body: Record<string, unknown> = {
        name: productForm.name,
        sku: productForm.sku,
        description: productForm.description || null,
        price: parseFloat(productForm.price),
        shipping_cost: parseFloat(productForm.shipping_cost) || 0,
        image_url: productForm.image_url || null,
        stock_status: productForm.stock_status,
        unit: productForm.unit,
        min_order_qty: parseInt(productForm.min_order_qty) || 1,
        active: productForm.active,
        sort_order: parseInt(productForm.sort_order) || 0,
        category_id: primaryCategoryId,
        category_ids: selectedIds,
      };

      if (editingProduct) {
        body.id = editingProduct.id;
      }

      const res = await fetch("/api/admin/coffee/products", {
        method: editingProduct ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        const payload = await res.json().catch(() => ({}));
        // If the API returned a warning (e.g. multi-category link
        // table isn't reachable because migration 160 hasn't run),
        // surface it as an ERROR toast — the product was saved but
        // the extra categories were silently dropped, and the admin
        // needs to know.
        if (payload.warning) {
          showToast(payload.warning, "error");
        } else {
          showToast(editingProduct ? "Product updated" : "Product created", "success");
        }
        resetProductForm();
        fetchProducts();
      } else {
        const data = await res.json();
        showToast(data.error || "Failed to save product", "error");
      }
    } catch {
      showToast("Failed to save product", "error");
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(id: string) {
    if (!confirm("Are you sure you want to delete this product?")) return;
    setDeletingProduct(id);
    try {
      const res = await fetch("/api/admin/coffee/products", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        showToast("Product deleted", "success");
        fetchProducts();
      } else {
        showToast("Failed to delete product", "error");
      }
    } catch {
      showToast("Failed to delete product", "error");
    } finally {
      setDeletingProduct(null);
    }
  }

  async function handleToggleActive(product: Product) {
    try {
      const res = await fetch("/api/admin/coffee/products", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: product.id, active: !product.active }),
      });
      if (res.ok) {
        fetchProducts();
      }
    } catch {}
  }

  async function handleStockStatusChange(product: Product, next: string) {
    if (next === product.stock_status) return;
    // Grab the current session so we send a freshly-refreshed token
    // rather than the one we cached on page mount. Long-lived admin
    // tabs are common here; a stale token returns 403 "Forbidden"
    // and the flip silently fails.
    const supabase = createBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();
    const authToken = session?.access_token ?? token;
    try {
      const res = await fetch("/api/admin/coffee/products", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ id: product.id, stock_status: next }),
      });
      if (res.ok) {
        fetchProducts();
        setToast({ type: "success", message: `Stock marked "${next.replace("_", " ")}"` });
      } else if (res.status === 401 || res.status === 403) {
        setToast({
          type: "error",
          message: "Your admin session expired — please refresh the page and sign in again.",
        });
      } else {
        const err = await res.json().catch(() => ({}));
        setToast({ type: "error", message: err.error || "Failed to update stock" });
      }
    } catch (e) {
      setToast({ type: "error", message: e instanceof Error ? e.message : "Failed to update stock" });
    }
  }

  async function handleUpdateOrderStatus(orderId: string, status: string) {
    setUpdatingOrder(orderId);
    try {
      const res = await fetch("/api/admin/coffee/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: orderId, status }),
      });
      if (res.ok) {
        showToast("Order status updated", "success");
        fetchOrders();
      } else {
        showToast("Failed to update order", "error");
      }
    } catch {
      showToast("Failed to update order", "error");
    } finally {
      setUpdatingOrder(null);
    }
  }

  async function handleRetryInvoice(orderId: string) {
    setUpdatingOrder(orderId);
    try {
      const res = await fetch(`/api/admin/coffee/orders/${orderId}/retry-invoice`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json().catch(() => ({}))) as {
        result?: { outcome: string; qbInvoiceId?: string; reason?: string };
        error?: string;
      };
      if (!res.ok) {
        showToast(body.error || "Retry failed", "error");
      } else if (body.result?.outcome === "adopted") {
        showToast(
          `Adopted existing QBO invoice (no double-bill). Id: ${body.result.qbInvoiceId ?? "?"}`,
          "success",
        );
        fetchOrders();
      } else if (body.result?.outcome === "created") {
        showToast(
          `Invoice created and emailed. Id: ${body.result.qbInvoiceId ?? "?"}`,
          "success",
        );
        fetchOrders();
      } else {
        showToast(
          `Retry ${body.result?.outcome ?? "failed"}: ${body.result?.reason ?? "no reason"}`,
          "error",
        );
        fetchOrders();
      }
    } catch {
      showToast("Retry failed", "error");
    } finally {
      setUpdatingOrder(null);
    }
  }

  async function handleApplicationAction(appId: string, status: "approved" | "rejected") {
    setProcessingApp(appId);
    try {
      const res = await fetch("/api/admin/coffee/applications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: appId, status }),
      });
      if (res.ok) {
        showToast(`Application ${status}`, "success");
        fetchApplications();
      } else {
        showToast(`Failed to ${status === "approved" ? "approve" : "reject"} application`, "error");
      }
    } catch {
      showToast("Action failed", "error");
    } finally {
      setProcessingApp(null);
    }
  }

  function resetGuideForm() {
    setGuideForm({
      title: "",
      summary: "",
      content: "",
      image_url: "",
      category_id: "",
      sort_order: "0",
      active: true,
    });
    setEditingGuide(null);
    setShowGuideForm(false);
  }

  function startEditGuide(guide: Guide) {
    setGuideForm({
      title: guide.title,
      summary: guide.summary || "",
      content: guide.content,
      image_url: guide.image_url || "",
      category_id: guide.category_id || "",
      sort_order: String(guide.sort_order),
      active: guide.active,
    });
    setEditingGuide(guide);
    setShowGuideForm(true);
  }

  async function handleGuideImageUpload(file: File) {
    if (!token) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please select an image file", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Image must be under 5MB", "error");
      return;
    }
    setUploadingGuideImage(true);
    try {
      const supabase = createBrowserClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `coffee-guides/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("documents")
        .upload(path, file, { upsert: false, contentType: file.type });
      if (uploadErr) {
        showToast(`Upload failed: ${uploadErr.message}`, "error");
        return;
      }
      const { data: urlData } = supabase.storage.from("documents").getPublicUrl(path);
      setGuideForm((g) => ({ ...g, image_url: urlData.publicUrl }));
      showToast("Image uploaded", "success");
    } catch {
      showToast("Upload failed", "error");
    } finally {
      setUploadingGuideImage(false);
    }
  }

  async function handleSaveGuide(e: React.FormEvent) {
    e.preventDefault();
    setSavingGuide(true);
    try {
      const body: Record<string, unknown> = {
        title: guideForm.title,
        summary: guideForm.summary || null,
        content: guideForm.content,
        image_url: guideForm.image_url || null,
        category_id: guideForm.category_id || null,
        sort_order: parseInt(guideForm.sort_order) || 0,
        active: guideForm.active,
      };

      if (editingGuide) {
        body.id = editingGuide.id;
      }

      const res = await fetch("/api/admin/coffee/guides", {
        method: editingGuide ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        showToast(editingGuide ? "Guide updated" : "Guide created", "success");
        resetGuideForm();
        fetchGuides();
      } else {
        const data = await res.json();
        showToast(data.error || "Failed to save guide", "error");
      }
    } catch {
      showToast("Failed to save guide", "error");
    } finally {
      setSavingGuide(false);
    }
  }

  async function handleDeleteGuide(id: string) {
    if (!confirm("Are you sure you want to delete this guide?")) return;
    setDeletingGuide(id);
    try {
      const res = await fetch("/api/admin/coffee/guides", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        showToast("Guide deleted", "success");
        fetchGuides();
      } else {
        showToast("Failed to delete guide", "error");
      }
    } catch {
      showToast("Failed to delete guide", "error");
    } finally {
      setDeletingGuide(null);
    }
  }

  async function handleToggleGuideActive(guide: Guide) {
    try {
      const res = await fetch("/api/admin/coffee/guides", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: guide.id, active: !guide.active }),
      });
      if (res.ok) {
        fetchGuides();
      }
    } catch {}
  }

  function resetCategoryForm() {
    setCategoryForm({ name: "", description: "", sort_order: "0" });
    setEditingCategory(null);
    setShowCategoryForm(false);
  }

  function startEditCategory(cat: Category) {
    setCategoryForm({
      name: cat.name,
      description: cat.description || "",
      sort_order: String(cat.sort_order ?? 0),
    });
    setEditingCategory(cat);
    setShowCategoryForm(true);
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    setSavingCategory(true);
    try {
      const body: Record<string, unknown> = {
        name: categoryForm.name,
        description: categoryForm.description || null,
        sort_order: parseInt(categoryForm.sort_order) || 0,
      };

      if (editingCategory) {
        body.id = editingCategory.id;
      }

      const res = await fetch("/api/admin/coffee/categories", {
        method: editingCategory ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        showToast(editingCategory ? "Category updated" : "Category created", "success");
        resetCategoryForm();
        fetchCategories();
      } else {
        const data = await res.json();
        showToast(data.error || "Failed to save category", "error");
      }
    } catch {
      showToast("Failed to save category", "error");
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleDeleteCategory(id: string) {
    if (!confirm("Delete this category? Products and guides in this category will be uncategorized.")) return;
    setDeletingCategory(id);
    try {
      const res = await fetch("/api/admin/coffee/categories", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        showToast("Category deleted", "success");
        fetchCategories();
      } else {
        showToast("Failed to delete category", "error");
      }
    } catch {
      showToast("Failed to delete category", "error");
    } finally {
      setDeletingCategory(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-green-600" />
      </div>
    );
  }

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count: number }[] = [
    { key: "products", label: "Products", icon: <Package className="h-4 w-4" />, count: products.length },
    { key: "orders", label: "Orders", icon: <ShoppingCart className="h-4 w-4" />, count: orders.length },
    { key: "applications", label: "Applications", icon: <FileText className="h-4 w-4" />, count: applications.filter((a) => a.status === "pending").length },
    { key: "guides", label: "How-to Guides", icon: <BookOpen className="h-4 w-4" />, count: guides.length },
    { key: "categories", label: "Categories", icon: <Tag className="h-4 w-4" />, count: categories.length },
    { key: "settings", label: "Settings", icon: <SettingsIcon className="h-4 w-4" />, count: 0 },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <Link
          href="/admin"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 transition-colors hover:text-green-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Admin Panel
        </Link>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <Shield className="h-6 w-6 text-green-600" />
            <h1 className="text-2xl font-bold text-gray-900">Coffee Management</h1>
          </div>
          {/*
            Tier-pricing lives on its own dedicated route because the
            editor is a wide product×tier grid — pulling it into a
            tab in this monolithic file would blow the layout out.
            The header link keeps it one click away from every tab.
          */}
          <Link
            href="/admin/coffee/tier-prices"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors"
            title="Edit per-tier prices for coffee products (Tier 1 / Tier 2 / Tier 3)"
          >
            <DollarSign className="h-4 w-4" />
            Manage Tier Pricing
          </Link>
          <Link
            href="/admin/coffee/agreements"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
            title="Countersign coffee supply agreements that operators have signed"
          >
            <FileSignature className="h-4 w-4" />
            Supply Agreements
          </Link>
        </div>
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto border-b border-gray-200 pb-px">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.key
                ? "border-green-600 text-green-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.icon}
            {tab.label}
            {tab.count > 0 && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${
                activeTab === tab.key ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === "products" && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-gray-500">{products.length} product(s)</p>
            <button
              type="button"
              onClick={() => { resetProductForm(); setShowProductForm(true); }}
              className="flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>

          {showProductForm && (
            <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">{editingProduct ? "Edit Product" : "New Product"}</h2>
                <button type="button" onClick={resetProductForm} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleSaveProduct} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Name</label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">SKU</label>
                  <input
                    type="text"
                    required
                    value={productForm.sku}
                    onChange={(e) => setProductForm((p) => ({ ...p, sku: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Categories <span className="text-xs font-normal text-gray-500">— pick every section the product should appear in</span>
                  </label>
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-gray-200 p-2">
                    {categories.length === 0 ? (
                      <p className="p-2 text-xs text-gray-500">No categories yet. Create one in the Categories tab.</p>
                    ) : (
                      categories.map((cat) => {
                        const checked = productForm.category_ids?.includes(cat.id) ?? false;
                        const isPrimary = productForm.category_id === cat.id;
                        return (
                          <label
                            key={cat.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setProductForm((p) => {
                                    const set = new Set(p.category_ids || []);
                                    if (e.target.checked) set.add(cat.id);
                                    else set.delete(cat.id);
                                    const next = Array.from(set);
                                    // Keep the primary in sync: if we just
                                    // unchecked the primary, promote the
                                    // first remaining; if nothing is
                                    // primary yet and we're checking the
                                    // first item, make it primary.
                                    let primary = p.category_id;
                                    if (!e.target.checked && p.category_id === cat.id) {
                                      primary = next[0] ?? "";
                                    } else if (!primary && next.length > 0) {
                                      primary = next[0];
                                    }
                                    return { ...p, category_ids: next, category_id: primary };
                                  });
                                }}
                                className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                              />
                              <span>{cat.name}</span>
                            </span>
                            {checked && (
                              <button
                                type="button"
                                onClick={() => setProductForm((p) => ({ ...p, category_id: cat.id }))}
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                  isPrimary
                                    ? "bg-green-600 text-white"
                                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                }`}
                                title="Mark as the primary category (shows as the product's badge)"
                              >
                                {isPrimary ? "Primary" : "Make primary"}
                              </button>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Price</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={productForm.price}
                    onChange={(e) => setProductForm((p) => ({ ...p, price: e.target.value }))}
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-gray-500">
                    Sets Tier 1 (standard operator) pricing — what most shoppers see. Manage Tier 2 / Tier 3 pricing separately from the <span className="font-medium">Tier Prices</span> button above.
                  </p>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Shipping Cost</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={productForm.shipping_cost}
                    onChange={(e) => setProductForm((p) => ({ ...p, shipping_cost: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Stock Status</label>
                  <select
                    value={productForm.stock_status}
                    onChange={(e) => setProductForm((p) => ({ ...p, stock_status: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="in_stock">In Stock</option>
                    <option value="low_stock">Low Stock</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Unit</label>
                  <select
                    value={productForm.unit}
                    onChange={(e) => setProductForm((p) => ({ ...p, unit: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="each">Each</option>
                    <option value="bag">Bag</option>
                    <option value="box">Box</option>
                    <option value="case">Case</option>
                    <option value="packet">Packet</option>
                    <option value="bottle">Bottle</option>
                    <option value="container">Container</option>
                    <option value="pack">Pack</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Min Order Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={productForm.min_order_qty}
                    onChange={(e) => setProductForm((p) => ({ ...p, min_order_qty: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Sort Order</label>
                  <input
                    type="number"
                    value={productForm.sort_order}
                    onChange={(e) => setProductForm((p) => ({ ...p, sort_order: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Product Image</label>
                  <div className="flex items-start gap-4">
                    {productForm.image_url && (
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                        <img src={productForm.image_url} alt="Preview" className="h-full w-full object-contain" />
                        <button
                          type="button"
                          onClick={() => setProductForm((p) => ({ ...p, image_url: "" }))}
                          className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white shadow-sm hover:bg-red-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    <div className="flex-1">
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 px-4 py-4 text-sm text-gray-500 transition-colors hover:border-green-400 hover:text-green-600">
                        {uploadingImage ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" />
                            {productForm.image_url ? "Replace Image" : "Upload Image"}
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingImage}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleImageUpload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <p className="mt-1.5 text-xs text-gray-400">JPG, PNG, WebP — max 5MB</p>
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Description</label>
                  <textarea
                    rows={2}
                    value={productForm.description}
                    onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
                    className={inputClass + " resize-none"}
                  />
                </div>
                <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.active}
                      onChange={(e) => setProductForm((p) => ({ ...p, active: e.target.checked }))}
                      className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                    />
                    <span className="text-sm font-medium text-gray-700">Active</span>
                  </label>
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={resetProductForm}
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingProduct}
                      className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingProduct && <Loader2 className="h-4 w-4 animate-spin" />}
                      {editingProduct ? "Update" : "Create"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-3 py-3 text-center font-semibold text-gray-600 w-24" title="Storefront display order — use the arrows to reorder">Order</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Name</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">SKU</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Category</th>
                    <th className="px-5 py-3 text-right font-semibold text-gray-600">Price</th>
                    <th className="px-5 py-3 text-right font-semibold text-gray-600">Shipping</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Stock</th>
                    <th className="px-5 py-3 text-center font-semibold text-gray-600">Active</th>
                    <th className="px-5 py-3 text-right font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-12 text-center text-gray-500">No products yet</td>
                    </tr>
                  ) : (
                    products.map((product, i) => (
                      <tr key={product.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                        <td className="px-3 py-3 text-center">
                          {/* Order controls — position number + up/down.
                              Swap-with-neighbor pattern; the API
                              renumbers everyone to i*10 in bulk so
                              ties collapse and future single-row
                              nudges have room. */}
                          <div className="inline-flex items-center gap-1">
                            <span className="min-w-[22px] text-xs font-mono text-gray-500">{i + 1}</span>
                            <div className="inline-flex flex-col">
                              <button
                                type="button"
                                onClick={() => reorderProduct(product.id, -1)}
                                disabled={i === 0 || reorderingProduct !== null}
                                className="rounded p-0.5 text-gray-400 hover:bg-green-50 hover:text-green-600 disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                                title="Move up in the storefront"
                                aria-label={`Move ${product.name} up`}
                              >
                                <ChevronUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => reorderProduct(product.id, 1)}
                                disabled={i === products.length - 1 || reorderingProduct !== null}
                                className="rounded p-0.5 text-gray-400 hover:bg-green-50 hover:text-green-600 disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                                title="Move down in the storefront"
                                aria-label={`Move ${product.name} down`}
                              >
                                <ChevronDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 font-medium text-gray-900">{product.name}</td>
                        <td className="px-5 py-3 text-gray-600">{product.sku}</td>
                        <td className="px-5 py-3 text-gray-600">
                          {product.categories && product.categories.length > 0 ? (
                            <span className="flex flex-wrap gap-1">
                              {product.categories.map((cat) => (
                                <span
                                  key={cat.id}
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                    cat.id === product.category_id
                                      ? "bg-green-100 text-green-700 ring-1 ring-green-200"
                                      : "bg-gray-100 text-gray-700 ring-1 ring-gray-200"
                                  }`}
                                >
                                  {cat.name}
                                </span>
                              ))}
                            </span>
                          ) : (
                            product.coffee_categories?.name || "—"
                          )}
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-gray-900">${Number(product.price).toFixed(2)}</td>
                        <td className="px-5 py-3 text-right text-gray-600">{Number(product.shipping_cost) > 0 ? `$${Number(product.shipping_cost).toFixed(2)}` : "Free"}</td>
                        <td className="px-5 py-3">
                          {/* Inline stock-status select — a one-click way for
                              admins to block ordering of a specific SKU. The
                              coffee checkout API already rejects lines whose
                              product.stock_status === "out_of_stock", so
                              flipping this dropdown is the whole enforcement. */}
                          <select
                            value={product.stock_status}
                            onChange={(e) => handleStockStatusChange(product, e.target.value)}
                            className={`cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium border-0 focus:outline-none focus:ring-1 focus:ring-green-500 ${
                              product.stock_status === "in_stock" ? "bg-green-100 text-green-700" :
                              product.stock_status === "low_stock" ? "bg-yellow-100 text-yellow-700" :
                              "bg-red-100 text-red-700"
                            }`}
                          >
                            <option value="in_stock">In Stock</option>
                            <option value="low_stock">Low Stock</option>
                            <option value="out_of_stock">Out of Stock</option>
                          </select>
                        </td>
                        <td className="px-5 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(product)}
                            className={`h-5 w-9 rounded-full transition-colors cursor-pointer ${product.active ? "bg-green-600" : "bg-gray-300"}`}
                          >
                            <div className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${product.active ? "translate-x-4" : "translate-x-0.5"}`} />
                          </button>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEditProduct(product)}
                              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(product.id)}
                              disabled={deletingProduct === product.id}
                              className="rounded-lg p-1.5 text-red-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingProduct === product.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-green-50 p-2">
                  <Database className="h-5 w-5 text-green-primary" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Backfill CRM Mirror</h3>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Copies paid coffee orders into the CRM Sales Orders table so admins can generate receipts. Idempotent — safe to re-run.
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    {mirrorCheckLoading ? (
                      <span className="inline-flex items-center gap-1 text-gray-500">
                        <Loader2 className="h-3 w-3 animate-spin" /> Checking…
                      </span>
                    ) : mirrorBackfillNeeded === null ? (
                      <span className="text-gray-400">Count not loaded</span>
                    ) : mirrorBackfillNeeded === 0 ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> All coffee orders mirrored
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {mirrorBackfillNeeded} coffee order{mirrorBackfillNeeded === 1 ? "" : "s"} need mirroring
                      </span>
                    )}
                    <button
                      onClick={checkMirrorBackfill}
                      disabled={mirrorCheckLoading}
                      className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${mirrorCheckLoading ? "animate-spin" : ""}`} /> Recheck
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">Limit</label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={mirrorBackfillLimit}
                    onChange={(e) => setMirrorBackfillLimit(Math.max(1, Number(e.target.value) || 500))}
                    className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-xs focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">Since (days)</label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={mirrorBackfillSinceDays}
                    onChange={(e) => setMirrorBackfillSinceDays(Math.max(1, Number(e.target.value) || 365))}
                    className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-xs focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                  />
                </div>
                <button
                  onClick={runMirrorBackfill}
                  disabled={mirrorBackfillRunning}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-primary hover:bg-green-hover px-3 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {mirrorBackfillRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Run Backfill
                </button>
              </div>
            </div>
            {mirrorBackfillResult && (
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-500">Scanned</p>
                  <p className="text-sm font-semibold text-gray-900">{mirrorBackfillResult.scanned}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-500">Created</p>
                  <p className="text-sm font-semibold text-emerald-700">{mirrorBackfillResult.created}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-500">Already mirrored</p>
                  <p className="text-sm font-semibold text-gray-700">{mirrorBackfillResult.already}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-500">Skipped</p>
                  <p className="text-sm font-semibold text-gray-700">{mirrorBackfillResult.skipped}</p>
                </div>
                {mirrorBackfillResult.errors && mirrorBackfillResult.errors.length > 0 && (
                  <div className="col-span-2 sm:col-span-4">
                    <p className="text-[10px] uppercase tracking-wide text-red-600">Errors ({mirrorBackfillResult.errors.length})</p>
                    <ul className="mt-1 max-h-24 overflow-auto text-[11px] text-red-700">
                      {mirrorBackfillResult.errors.slice(0, 10).map((err, i) => (
                        <li key={i} className="font-mono">• {err}</li>
                      ))}
                      {mirrorBackfillResult.errors.length > 10 && (
                        <li className="italic">…and {mirrorBackfillResult.errors.length - 10} more</li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Order #</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Operator</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Date</th>
                  <th className="px-5 py-3 text-right font-semibold text-gray-600">Total</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Status</th>
                  <th className="px-5 py-3 text-right font-semibold text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-gray-500">No orders yet</td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <Fragment key={order.id}>
                      <tr className="border-b border-gray-50 hover:bg-gray-50/50">
                        <td className="px-5 py-3 font-medium text-gray-900">{order.order_number}</td>
                        <td className="px-5 py-3">
                          <p className="text-gray-900">{order.profiles?.full_name || "Unknown"}</p>
                          <p className="text-xs text-gray-500">{order.profiles?.email}</p>
                        </td>
                        <td className="px-5 py-3 text-gray-600">{new Date(order.created_at).toLocaleDateString()}</td>
                        <td className="px-5 py-3 text-right font-medium text-gray-900">${Number(order.total).toFixed(2)}</td>
                        <td className="px-5 py-3">
                          <div className="relative inline-block">
                            <select
                              value={order.status}
                              onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                              disabled={updatingOrder === order.id}
                              className={`appearance-none rounded-full px-3 py-1 pr-7 text-xs font-medium cursor-pointer ${STATUS_STYLES[order.status] || "bg-gray-100 text-gray-600"}`}
                            >
                              {ORDER_STATUSES.map((s) => (
                                <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                              ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2" />
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center gap-2 justify-end">
                            {order.status === "awaiting_payment" && !order.qb_invoice_id ? (
                              <button
                                type="button"
                                onClick={() => handleRetryInvoice(order.id)}
                                disabled={updatingOrder === order.id}
                                title={
                                  order.invoice_retry_failed_reason
                                    ? `Last failure: ${order.invoice_retry_failed_reason}`
                                    : `Attempts so far: ${order.invoice_retry_attempts ?? 0}`
                                }
                                className="rounded-lg px-3 py-1.5 text-xs font-medium bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50"
                              >
                                Retry invoice
                                {order.invoice_retry_attempts
                                  ? ` (${order.invoice_retry_attempts})`
                                  : ""}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setExpandedOrder(expandedOrder === order.id ? null : order.id)}
                              className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {expandedOrder === order.id ? "Hide" : "View"}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expandedOrder === order.id && order.coffee_order_items && (
                        <tr key={`${order.id}-items`}>
                          <td colSpan={6} className="bg-gray-50 px-8 py-4">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="text-gray-500">
                                  <th className="pb-2 text-left font-medium">Product</th>
                                  <th className="pb-2 text-center font-medium">Qty</th>
                                  <th className="pb-2 text-right font-medium">Price</th>
                                  <th className="pb-2 text-right font-medium">Total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {order.coffee_order_items.map((item) => (
                                  <tr key={item.id}>
                                    <td className="py-1 text-gray-900">{item.product_name}</td>
                                    <td className="py-1 text-center text-gray-600">{item.quantity}</td>
                                    <td className="py-1 text-right text-gray-600">${Number(item.unit_price).toFixed(2)}</td>
                                    <td className="py-1 text-right font-medium text-gray-900">${Number(item.line_total).toFixed(2)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {activeTab === "applications" && (
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Business</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Contact</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Email</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Date</th>
                  <th className="px-5 py-3 text-left font-semibold text-gray-600">Status</th>
                  <th className="px-5 py-3 text-right font-semibold text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {applications.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-gray-500">No applications yet</td>
                  </tr>
                ) : (
                  applications.map((app) => (
                    <tr key={app.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                      <td className="px-5 py-3 font-medium text-gray-900">{app.business_name || "—"}</td>
                      <td className="px-5 py-3 text-gray-600">{app.contact_name || app.profiles?.full_name || "—"}</td>
                      <td className="px-5 py-3 text-gray-600">{app.email || app.profiles?.email || "—"}</td>
                      <td className="px-5 py-3 text-gray-600">{new Date(app.created_at).toLocaleDateString()}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[app.status] || "bg-gray-100 text-gray-600"}`}>
                          {app.status}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {app.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApplicationAction(app.id, "approved")}
                                disabled={processingApp === app.id}
                                className="rounded-lg bg-green-50 px-3 py-1.5 text-xs font-medium text-green-600 transition-colors hover:bg-green-100 disabled:opacity-50 cursor-pointer"
                              >
                                {processingApp === app.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Approve"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplicationAction(app.id, "rejected")}
                                disabled={processingApp === app.id}
                                className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "guides" && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-gray-500">{guides.length} guide(s)</p>
            <button
              type="button"
              onClick={() => { resetGuideForm(); setShowGuideForm(true); }}
              className="flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Guide
            </button>
          </div>

          {showGuideForm && (
            <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">{editingGuide ? "Edit Guide" : "New Guide"}</h2>
                <button type="button" onClick={resetGuideForm} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleSaveGuide} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Title</label>
                  <input
                    type="text"
                    required
                    value={guideForm.title}
                    onChange={(e) => setGuideForm((g) => ({ ...g, title: e.target.value }))}
                    className={inputClass}
                    placeholder="e.g. How to Clean Your Coffee Machine"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Category</label>
                  <select
                    value={guideForm.category_id}
                    onChange={(e) => setGuideForm((g) => ({ ...g, category_id: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Summary</label>
                  <input
                    type="text"
                    value={guideForm.summary}
                    onChange={(e) => setGuideForm((g) => ({ ...g, summary: e.target.value }))}
                    className={inputClass}
                    placeholder="Brief description shown on guide cards"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Cover Image</label>
                  <div className="flex items-start gap-4">
                    {guideForm.image_url && (
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                        <img src={guideForm.image_url} alt="Preview" className="h-full w-full object-contain" />
                        <button
                          type="button"
                          onClick={() => setGuideForm((g) => ({ ...g, image_url: "" }))}
                          className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white shadow-sm hover:bg-red-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    <div className="flex-1">
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 px-4 py-4 text-sm text-gray-500 transition-colors hover:border-green-400 hover:text-green-600">
                        {uploadingGuideImage ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" />
                            {guideForm.image_url ? "Replace Image" : "Upload Image"}
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingGuideImage}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleGuideImageUpload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <p className="mt-1.5 text-xs text-gray-400">JPG, PNG, WebP — max 5MB</p>
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Content</label>
                  <textarea
                    rows={8}
                    required
                    value={guideForm.content}
                    onChange={(e) => setGuideForm((g) => ({ ...g, content: e.target.value }))}
                    className={inputClass + " resize-none"}
                    placeholder="Write your guide content here. You can use line breaks for formatting."
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Sort Order</label>
                  <input
                    type="number"
                    value={guideForm.sort_order}
                    onChange={(e) => setGuideForm((g) => ({ ...g, sort_order: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={guideForm.active}
                      onChange={(e) => setGuideForm((g) => ({ ...g, active: e.target.checked }))}
                      className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                    />
                    <span className="text-sm font-medium text-gray-700">Active</span>
                  </label>
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={resetGuideForm}
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingGuide}
                      className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingGuide && <Loader2 className="h-4 w-4 animate-spin" />}
                      {editingGuide ? "Update" : "Create"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Title</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Category</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Summary</th>
                    <th className="px-5 py-3 text-center font-semibold text-gray-600">Active</th>
                    <th className="px-5 py-3 text-right font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {guides.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-12 text-center text-gray-500">No guides yet</td>
                    </tr>
                  ) : (
                    guides.map((guide) => (
                      <tr key={guide.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            {guide.image_url && (
                              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                                <img src={guide.image_url} alt="" className="h-full w-full object-cover" />
                              </div>
                            )}
                            <span className="font-medium text-gray-900">{guide.title}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-gray-600">{guide.coffee_categories?.name || "—"}</td>
                        <td className="px-5 py-3 text-gray-600 max-w-xs truncate">{guide.summary || "—"}</td>
                        <td className="px-5 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleGuideActive(guide)}
                            className={`h-5 w-9 rounded-full transition-colors cursor-pointer ${guide.active ? "bg-green-600" : "bg-gray-300"}`}
                          >
                            <div className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${guide.active ? "translate-x-4" : "translate-x-0.5"}`} />
                          </button>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEditGuide(guide)}
                              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGuide(guide.id)}
                              disabled={deletingGuide === guide.id}
                              className="rounded-lg p-1.5 text-red-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingGuide === guide.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "categories" && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-gray-500">{categories.length} category(ies)</p>
            <button
              type="button"
              onClick={() => { resetCategoryForm(); setShowCategoryForm(true); }}
              className="flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Category
            </button>
          </div>

          {showCategoryForm && (
            <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">{editingCategory ? "Edit Category" : "New Category"}</h2>
                <button type="button" onClick={resetCategoryForm} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleSaveCategory} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Name</label>
                  <input
                    type="text"
                    required
                    value={categoryForm.name}
                    onChange={(e) => setCategoryForm((c) => ({ ...c, name: e.target.value }))}
                    className={inputClass}
                    placeholder="e.g. Coffee Beans"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Sort Order</label>
                  <input
                    type="number"
                    value={categoryForm.sort_order}
                    onChange={(e) => setCategoryForm((c) => ({ ...c, sort_order: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Description</label>
                  <input
                    type="text"
                    value={categoryForm.description}
                    onChange={(e) => setCategoryForm((c) => ({ ...c, description: e.target.value }))}
                    className={inputClass}
                    placeholder="Optional description"
                  />
                </div>
                <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={resetCategoryForm}
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingCategory}
                      className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingCategory && <Loader2 className="h-4 w-4 animate-spin" />}
                      {editingCategory ? "Update" : "Create"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Name</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Slug</th>
                    <th className="px-5 py-3 text-left font-semibold text-gray-600">Description</th>
                    <th className="px-5 py-3 text-center font-semibold text-gray-600">Sort Order</th>
                    <th className="px-5 py-3 text-right font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-12 text-center text-gray-500">No categories yet</td>
                    </tr>
                  ) : (
                    categories.map((cat) => (
                      <tr key={cat.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                        <td className="px-5 py-3 font-medium text-gray-900">{cat.name}</td>
                        <td className="px-5 py-3 text-gray-600">{cat.slug}</td>
                        <td className="px-5 py-3 text-gray-600 max-w-xs truncate">{cat.description || "—"}</td>
                        <td className="px-5 py-3 text-center text-gray-600">{cat.sort_order ?? 0}</td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEditCategory(cat)}
                              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat.id)}
                              disabled={deletingCategory === cat.id}
                              className="rounded-lg p-1.5 text-red-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingCategory === cat.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "settings" && (
        <SettingsPanel token={token} showToast={(t, m) => setToast({ type: t, message: m })} />
      )}

      {toast && <Toast message={toast.message} type={toast.type} />}
    </div>
  );
}

function SettingsPanel({
  token,
  showToast,
}: {
  token: string;
  showToast: (type: "success" | "error", message: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [minDollars, setMinDollars] = useState("500");
  const [enforced, setEnforced] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/coffee/settings", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setMinDollars(((data.minimum_order_cents || 0) / 100).toString());
          setEnforced(!!data.minimum_order_enforced);
          setUpdatedAt(data.updated_at ?? null);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  async function save() {
    const n = Number(minDollars);
    if (!Number.isFinite(n) || n < 0) {
      showToast("error", "Minimum must be a non-negative number");
      return;
    }
    setSaving(true);
    try {
      // Fresh session token — long-lived admin tabs otherwise hit 403.
      const supabase = createBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();
      const authToken = session?.access_token ?? token;
      const res = await fetch("/api/admin/coffee/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          minimum_order_cents: Math.round(n * 100),
          minimum_order_enforced: enforced,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setMinDollars(((data.minimum_order_cents || 0) / 100).toString());
        setEnforced(!!data.minimum_order_enforced);
        setUpdatedAt(data.updated_at ?? null);
        showToast("success", "Settings saved");
      } else if (res.status === 401 || res.status === 403) {
        showToast("error", "Your admin session expired — please refresh the page and sign in again.");
      } else {
        const err = await res.json().catch(() => ({}));
        showToast("error", err.error || "Save failed");
      }
    } catch (e) {
      showToast("error", e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-green-600" />
      </div>
    );
  }

  return (
    <div className="max-w-xl">
      <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900 mb-1">Order Policies</h2>
        <p className="text-sm text-gray-500 mb-6">
          Applies to every coffee order — authenticated operators and guest checkouts alike.
        </p>

        <div className="space-y-6">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">
              Minimum order (subtotal, USD)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
              <input
                type="number"
                min="0"
                step="1"
                value={minDollars}
                onChange={(e) => setMinDollars(e.target.value)}
                className={`${inputClass} pl-7`}
                placeholder="500"
              />
            </div>
            <p className="mt-1.5 text-xs text-gray-500">
              Checkout blocks any order whose subtotal (line items, not counting shipping) is below this amount.
              The buyer sees the exact shortfall in the error message.
            </p>
          </div>

          <div>
            <label className="flex items-start gap-3 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={enforced}
                onChange={(e) => setEnforced(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
              />
              <span>
                <span className="font-medium">Enforce minimum at checkout</span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  Uncheck to temporarily let smaller orders through (e.g. a one-off exception) without deploying a code change.
                  The minimum stays configured; only enforcement pauses.
                </span>
              </span>
            </label>
          </div>

          {updatedAt && (
            <p className="text-xs text-gray-400">
              Last updated {new Date(updatedAt).toLocaleString()}
            </p>
          )}

          <div className="flex gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
