import { Sparkles, Package, Banknote, MapPin, Store, Coffee, Building2, Handshake, Factory, CupSoda, TrendingUp, Route, Globe, ListChecks, ArrowLeftRight, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "ai-vending": Sparkles,
  equipment: Package,
  financing: Banknote,
  "location-services": MapPin,
  "location-marketplace": Store,
  coffee: Coffee,
  "workplace-coffee": CupSoda,
  "business-vending": Building2,
  locators: Handshake,
  suppliers: Factory,
  "vending-trader": ArrowLeftRight,
  // How It Works use cases without a service page.
  "ten-ten-ten": TrendingUp,
  routes: Route,
  website: Globe,
  "lead-generator": ListChecks,
};

export default function ServiceIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = ICONS[slug] ?? Sparkles;
  return <Icon className={className} aria-hidden="true" />;
}
