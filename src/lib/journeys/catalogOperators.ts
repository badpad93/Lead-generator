/**
 * Journeys for operators and buyers (S4-01C brief §8 A, B, D, E, F),
 * adapted to what the platform does today. Steps are guidance only: they
 * add no requirement, eligibility condition or approval. Pure module.
 */
import type { JourneyDefinition, StepDefinition } from "./types";
import {
  accountStep, financingDecision, financingDocument, financingOptionStep, financingSubmitted, listingManagement, listingReview, listingSubmitted,
  locationRequestSubmitted, orderTracking, profileStep, purchaseRecorded, workflowTracking,
} from "./stepLibrary";

const HOW_IT_WORKS: StepDefinition = {
  id: "learn", title: "Learn how vending works", description: "How equipment, locations and financing fit together on Vending Connector.",
  href: "/how-it-works", cta: "Read How It Works", milestone: "learned_how_it_works", notNeededWhen: ["operating_business"],
};

export const START_BUSINESS: JourneyDefinition = {
  goal: "start_business",
  objective: "Go from first questions to a vending operation of your own.",
  steps: [
    accountStep(),
    profileStep(),
    HOW_IT_WORKS,
    {
      id: "explore_equipment", title: "Explore available equipment", description: "Smart coolers and traditional machines from sellers on the marketplace.",
      href: "/machines-for-sale", cta: "Browse machines", milestone: "reviewed_equipment", alsoCompletedBy: ["owns_equipment"],
      sources: ["purchases"], evaluate: purchaseRecorded,
    },
    financingOptionStep(),
    {
      id: "explore_locations", title: "Explore vending locations", description: "Businesses that want vending, posted on the location marketplace.",
      href: "/browse-requests", cta: "Browse locations", milestone: "reviewed_locations", alsoCompletedBy: ["has_location"], sources: ["saved"],
      evaluate: (c) => (c.evidence.saved.locations > 0 ? { state: "completed", label: "Locations saved" } : null),
    },
    {
      id: "location_help", title: "Request location assistance", description: "Optional. Our locating team can look for placements for you.",
      href: "/request-location", cta: "Request location services", optional: true, notNeededWhen: ["has_location"],
      sources: ["workflows"], evaluate: locationRequestSubmitted,
    },
    {
      id: "select_equipment", title: "Select your equipment", description: "Complete a purchase through the existing checkout. Only a confirmed order completes this step.",
      href: "/machines-for-sale", cta: "Choose equipment", notNeededWhen: ["owns_equipment"], sources: ["purchases"], evaluate: purchaseRecorded,
    },
    {
      id: "track", title: "Track your orders and applications", description: "Follow anything in progress from your account.",
      href: "/account/workflows", cta: "View order status", sources: ["workflows"], evaluate: workflowTracking,
    },
    {
      id: "resources", title: "Review operator resources", description: "Optional. Every service available to operators, in one place.",
      href: "/how-it-works#use-case", cta: "See every service", optional: true, milestone: "reviewed_resources",
    },
  ],
};

export const GROW_BUSINESS: JourneyDefinition = {
  goal: "grow_business",
  objective: "Add locations, machines and routes to the operation you already run.",
  steps: [
    profileStep("Review your operator profile"),
    {
      id: "expansion", title: "Identify your expansion interests", description: "Optional. Decide whether you're adding locations, machines or routes first.",
      href: "/dashboard/goals", cta: "Review my goals", optional: true, milestone: "identified_expansion",
    },
    {
      id: "browse_locations", title: "Browse location opportunities", description: "Open requests from businesses that want vending.",
      href: "/browse-requests", cta: "Browse locations", milestone: "reviewed_locations", sources: ["saved"],
      evaluate: (c) => (c.evidence.saved.locations > 0 ? { state: "completed", label: "Locations saved" } : null),
    },
    {
      id: "location_services", title: "Review location acquisition services", description: "Optional. Have our locating team work your markets.",
      href: "/request-location", cta: "Request location services", optional: true, milestone: "reviewed_location_services",
      sources: ["workflows"], evaluate: locationRequestSubmitted,
    },
    {
      id: "more_equipment", title: "Explore additional equipment", description: "Optional. Machines and smart coolers for new placements.",
      href: "/machines-for-sale", cta: "Browse machines", optional: true, milestone: "reviewed_equipment", sources: ["purchases"], evaluate: purchaseRecorded,
    },
    {
      id: "routes", title: "Explore route acquisitions", description: "Optional. Established routes listed for sale.",
      href: "/routes-for-sale", cta: "Browse routes", optional: true, milestone: "reviewed_routes",
    },
    financingOptionStep(),
    {
      id: "track", title: "Track active requests and acquisitions", description: "Orders and location requests in progress.",
      href: "/account/workflows", cta: "View status", sources: ["workflows"], evaluate: workflowTracking,
    },
  ],
};

export const PURCHASE_EQUIPMENT: JourneyDefinition = {
  goal: "purchase_equipment",
  objective: "Find, compare and buy the right vending equipment.",
  steps: [
    profileStep("Complete your account information"),
    {
      id: "categories", title: "Explore equipment categories", description: "AI smart coolers and traditional snack, drink and combo machines.",
      href: "/smart-coolers", cta: "See smart coolers", milestone: "reviewed_equipment",
      sources: ["purchases"], evaluate: purchaseRecorded,
    },
    {
      id: "machines", title: "Review machines and specifications", description: "Each listing shows the make, model, condition and specifications.",
      href: "/machines-for-sale", cta: "Browse machines", milestone: "reviewed_machines",
      sources: ["purchases"], evaluate: purchaseRecorded,
    },
    financingOptionStep(),
    {
      id: "purchase", title: "Complete your purchase", description: "Buy through the existing checkout. Only a confirmed order completes this step.",
      href: "/machines-for-sale", cta: "Choose equipment", sources: ["purchases"], evaluate: purchaseRecorded,
    },
    {
      id: "track_order", title: "Track your order", description: "Delivery and installation progress for your equipment.",
      href: "/account/workflows", cta: "View order status", sources: ["purchases"], evaluate: orderTracking,
    },
  ],
};

export const OBTAIN_FINANCING: JourneyDefinition = {
  goal: "obtain_financing",
  objective: "Work through the financing application at your own pace. Financing is always optional.",
  steps: [
    accountStep(),
    profileStep("Complete your contact information"),
    {
      id: "review_info", title: "Review financing information", description: "Programs, terms and what pre-qualification involves.",
      href: "/services/financing", cta: "Read about financing", milestone: "reviewed_financing", sources: ["financing"], evaluate: financingSubmitted,
    },
    {
      id: "apply", title: "Complete your pre-qualification application", description: "One short form. Submitting it is not an approval.",
      href: "/financing", cta: "Start my application", sources: ["financing"], evaluate: financingSubmitted,
    },
    {
      id: "decision", title: "Review your application status", description: "Our team reviews every application. The decision appears here.",
      href: "/dashboard#my-activity", cta: "View status", sources: ["financing"], evaluate: financingDecision,
    },
    {
      id: "document", title: "Return your completed application", description: "Only for applicants we emailed the lender's application.",
      href: "/dashboard#my-activity", cta: "View status", sources: ["financing"], evaluate: financingDocument,
    },
    {
      id: "equipment", title: "Return to equipment selection", description: "Optional. Pick up where you left off with equipment.",
      href: "/machines-for-sale", cta: "Browse machines", optional: true, milestone: "reviewed_equipment", sources: ["financing", "purchases"],
      evaluate: (c) => {
        if (c.evidence.purchases.confirmed > 0) return { state: "completed", label: "Purchase recorded" };
        const id = c.evidence.financing.machineId;
        return id ? { state: "not_started", href: `/machines-for-sale/${encodeURIComponent(id)}`, cta: "Back to my machine" } : null;
      },
    },
  ],
};

export const SELL_EQUIPMENT: JourneyDefinition = {
  goal: "sell_equipment",
  objective: "List a machine or route and reach operators who are buying.",
  steps: [
    accountStep(),
    profileStep("Complete your account information"),
    {
      id: "requirements", title: "Review listing requirements", description: "What a machine or route listing needs before our team reviews it.",
      href: "/vending-trader/sell", cta: "See what to prepare", milestone: "reviewed_listing_requirements", sources: ["listings"], evaluate: listingSubmitted,
    },
    {
      id: "create", title: "Create and submit your listing", description: "Post a machine or a route. Every listing is reviewed before it goes live.",
      href: "/post-machine", cta: "Post a machine", sources: ["listings"], evaluate: listingSubmitted,
    },
    {
      id: "review", title: "Listing review", description: "Our team approves listings before buyers can see them.",
      href: "/my-listings", cta: "View my listings", sources: ["listings"], evaluate: listingReview,
    },
    {
      id: "manage", title: "Manage your listing and inquiries", description: "Keep your listing current and respond to buyers.",
      href: "/my-listings", cta: "Manage listings", sources: ["listings"],
      evaluate: listingManagement,
    },
  ],
};
