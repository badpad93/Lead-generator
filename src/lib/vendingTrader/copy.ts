/**
 * Vending Trader page copy. It describes only what works today: listing,
 * review, browsing and inquiries. Payments, payouts, freight and
 * protection for used machines are not offered, so nothing here says so.
 */
export const TRADER = {
  name: "Vending Trader",
  tagline: "Buy & Sell Used Vending Machines",
  headline: "Buy. Sell. Keep Vending.",
  lead: "Explore pre-owned vending machines, discover equipment opportunities and list your machines for sale through Vending Connector.",
} as const;

export interface Step {
  title: string;
  body: string;
}

export const BUYER_STEPS: readonly Step[] = [
  { title: "Explore available equipment", body: "Browse pre-owned machines by category, price and state." },
  { title: "Review the machine details", body: "See photos, the asking price and the condition the seller reports." },
  { title: "Submit an inquiry", body: "Tell us what you'd like to know. Our team follows up with you." },
];

export const SELLER_STEPS: readonly Step[] = [
  { title: "Create your free account", body: "One Vending Connector account covers buying and selling." },
  { title: "Submit your machine's information", body: "Add photos, condition, location and your asking price." },
  { title: "Receive approval and manage buyer interest", body: "We review your listing, publish it once it's approved and contact you when a buyer is interested." },
];

/** The seller page's process, in the words of the current workflow. */
export const LISTING_STEPS: readonly Step[] = [
  { title: "Add your machine's details", body: "Make, model, type, condition and where it is." },
  { title: "Upload photos and set your price", body: "Up to 10 photos or PDFs, and the price you're asking." },
  { title: "We review your listing", body: "Our team checks every listing before buyers can see it." },
  { title: "Your machine is published", body: "Once approved, it appears on Vending Trader. We contact you when a buyer asks about it." },
];

export const CHECKLIST: readonly string[] = [
  "Manufacturer and model (usually on the plate inside the door)",
  "Year, if you know it",
  "Condition, and anything that needs repair",
  "Clear photos: front, inside, controls and any wear",
  "Your asking price",
  "City and state where the machine is",
  "Whether you can deliver or install it",
  "What's included, such as a card reader",
];

export interface Faq {
  q: string;
  a: string;
}

export const FAQS: readonly Faq[] = [
  {
    q: "What types of machines can I buy or sell?",
    a: "Pre-owned snack, beverage, combination, frozen, coffee and specialty machines, AI smart coolers, micro markets and other vending equipment.",
  },
  {
    q: "Do I need an account?",
    a: "Anyone can look at this page. A free Vending Connector account is needed to search the full inventory, see a machine's details, ask about it or list one for sale.",
  },
  {
    q: "How do I submit a machine?",
    a: "Choose Sell Your Machine, create your free account or sign in, then add your machine's details, photos and asking price.",
  },
  {
    q: "Are listings reviewed?",
    a: "Yes. Our team reviews every listing before it's published. The condition and details come from the seller. We don't inspect the machines.",
  },
  {
    q: "How do I ask about equipment?",
    a: "Open the machine and send an inquiry. It goes to the Vending Connector team with the listing attached, and we follow up with you. An inquiry is not an order.",
  },
  {
    q: "Can I edit my listing?",
    a: "You can follow its status under My Listings. To change the details after you submit it, contact our team and we'll update it for you.",
  },
  {
    q: "Where can I buy new equipment?",
    a: "New machines and AI smart coolers have their own pages on Vending Connector. Vending Trader is for pre-owned equipment only.",
  },
];
