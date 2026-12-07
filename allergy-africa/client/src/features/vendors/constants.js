/** Labels for the vendor directory's vocabularies (values come from the API). */
export const TYPES = [
  { value: "restaurant", label: "Restaurant" },
  { value: "food_market", label: "Food market" },
  { value: "home_cook", label: "Home cook" },
  { value: "caterer", label: "Catering business" },
  { value: "food_producer", label: "Food producer" },
];
export const typeLabel = (value) => TYPES.find((t) => t.value === value)?.label ?? value;

export const SERVICES = {
  dine_in: "Dine in",
  takeaway: "Takeaway",
  delivery: "Delivery",
  pre_order: "Pre-order",
  event_catering: "Event catering",
  market_stall: "Market stall",
  wholesale: "Wholesale",
  online_shop: "Online shop",
};

export const SHARED_EQUIPMENT = {
  fryer_oil: "Shared frying oil",
  grill: "Shared grill",
  pots: "Shared pots",
  utensils: "Shared utensils and ladles",
  prep_surfaces: "Shared preparation surfaces",
  grinder_mill: "Shared grinder or mill",
  packaging_line: "Shared packaging line",
};

export const LINK_TYPES = { website: "Website", instagram: "Instagram", facebook: "Facebook", x: "X", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", other: "Link" };

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const LISTING_STATUS = {
  draft: { label: "Draft (not public)", tone: "bg-muted text-muted-foreground" },
  pending: { label: "Waiting for review", tone: "bg-accent text-accent-foreground" },
  approved: { label: "Published", tone: "bg-secondary/15 text-secondary" },
  rejected: { label: "Changes needed", tone: "bg-destructive/15 text-destructive" },
  suspended: { label: "Suspended", tone: "bg-destructive text-destructive-foreground" },
};

export const IDENTITY_STATUS = {
  not_requested: "Not requested",
  pending: "Check in progress",
  verified: "Verified",
  rejected: "Not verified",
};
export const IDENTITY_METHODS = {
  business_registration: "business registration record",
  documents_seen: "documents seen by our team",
  site_visit: "visit to the premises",
  phone_call: "phone call",
  other: "other check",
};

export const CLAIM_METHODS = {
  recipe_review: "recipe review",
  kitchen_visit: "kitchen visit",
  product_labels: "product label check",
  lab_test: "laboratory test",
  other: "other check",
};

/** How a dish relates to the allergens the visitor avoids. None of these means "safe". */
export const AVOID_STATUS = {
  // `risk` picks the icon and words (components/common/risk.js), so the level never depends on colour.
  declared_contains: { label: "Vendor says it contains", risk: "high", tone: "border-l-4 border-l-risk-high bg-risk-high-bg" },
  declared_may_contain: { label: "Vendor says it may contain", risk: "possible", tone: "border-l-4 border-l-risk-possible bg-risk-possible-bg" },
  usually_contains: { label: "Not declared, but this dish usually contains", risk: "possible", tone: "border-l-4 border-l-risk-possible bg-risk-possible-bg" },
  not_provided: { label: "Allergen information not provided", risk: "unknown", tone: "border-l-4 border-l-risk-unknown bg-risk-unknown-bg" },
  not_declared: { label: "Not declared by the vendor (not a guarantee)", risk: "unknown", tone: "border-l-4 border-l-risk-unknown bg-card" },
};

export const REPORT_REASONS = {
  allergic_reaction: "I or someone I was with had an allergic reaction",
  incorrect_allergens: "Allergen information is wrong",
  incorrect_ingredients: "Ingredient information is wrong",
  incorrect_details: "Business details are wrong",
  closed: "The business has closed or moved",
  impersonation: "This listing impersonates another business",
  inappropriate: "Inappropriate content",
  other: "Something else",
};

export const FEEDBACK_TOPICS = { general: "General", allergy_experience: "Allergy experience", question: "Question" };

export const formatDate = (v) => (v ? new Date(v).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

export const claimMethodLabel = (method) => CLAIM_METHODS[method] ?? "a check by our team";
