import { Truck } from "lucide-react";
import { DELIVERY_ORDERING_GUIDANCE } from "@/lib/coffeeDelivery";

/**
 * Lead-time notice for coffee ordering surfaces. `tone` matches the
 * page it sits on: the marketplace and guest checkout are dark, the
 * cart drawer, checkout and storefront modal are light.
 */
export default function CoffeeDeliveryNotice({
  tone = "light",
  className = "",
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const styles =
    tone === "dark"
      ? "border-amber-500/40 bg-amber-900/30 text-amber-100"
      : "border-amber-200 bg-amber-50 text-amber-900";
  const iconColor = tone === "dark" ? "text-amber-400" : "text-amber-600";
  return (
    <div
      role="note"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${styles} ${className}`}
    >
      <Truck className={`mt-0.5 h-4 w-4 flex-shrink-0 ${iconColor}`} />
      <p>
        <span className="font-semibold">Order ahead: </span>
        {DELIVERY_ORDERING_GUIDANCE}
      </p>
    </div>
  );
}
