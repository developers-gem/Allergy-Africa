/**
 * Vocabularies of the vendor directory. Two kinds of verification are kept apart on purpose:
 *
 *  - identity: staff checked that the business is who it says it is (registration, visit, call).
 *    It says nothing about the food.
 *  - claims (per dish): staff checked the vendor's ingredient and allergen statement for that dish.
 *    It says nothing about who runs the business, and it never makes a dish "allergen-safe".
 */
export const VENDOR_TYPES = Object.freeze(["restaurant", "food_market", "home_cook", "caterer", "food_producer"]);

/** Listing lifecycle. Only `approved` listings are public. */
export const LISTING_STATUSES = Object.freeze(["draft", "pending", "approved", "rejected", "suspended"]);

export const IDENTITY_STATUSES = Object.freeze(["not_requested", "pending", "verified", "rejected"]);
export const IDENTITY_METHODS = Object.freeze(["business_registration", "documents_seen", "site_visit", "phone_call", "other"]);

export const CLAIM_STATUSES = Object.freeze(["vendor_declared", "verified", "disputed"]);
export const CLAIM_METHODS = Object.freeze(["recipe_review", "kitchen_visit", "product_labels", "lab_test", "other"]);

/** `declared`: the vendor has stated the dish's allergens (an empty list is a statement). `not_provided`: they have not. */
export const ALLERGEN_DECLARATION = Object.freeze(["not_provided", "declared"]);

export const LINK_TYPES = Object.freeze(["website", "instagram", "facebook", "x", "tiktok", "youtube", "linkedin", "other"]);
export const SERVICES = Object.freeze(["dine_in", "takeaway", "delivery", "pre_order", "event_catering", "market_stall", "wholesale", "online_shop"]);
export const SHARED_EQUIPMENT = Object.freeze(["fryer_oil", "grill", "pots", "utensils", "prep_surfaces", "grinder_mill", "packaging_line"]);

export const REPORT_REASONS = Object.freeze([
  "allergic_reaction",
  "incorrect_allergens",
  "incorrect_ingredients",
  "incorrect_details",
  "closed",
  "impersonation",
  "inappropriate",
  "other",
]);
export const REPORT_STATUSES = Object.freeze(["open", "in_review", "resolved", "dismissed"]);
export const REPORT_ACTIONS = Object.freeze(["none", "vendor_contacted", "listing_corrected", "claims_disputed", "listing_suspended", "feedback_hidden"]);

export const FEEDBACK_TOPICS = Object.freeze(["general", "allergy_experience", "question"]);
export const FEEDBACK_STATUSES = Object.freeze(["published", "hidden"]);

/** Version of the declaration a vendor accepts when submitting a listing for review. */
export const VENDOR_TERMS_VERSION = "vendor-terms.v1";

export const MAX_VENDORS_PER_OWNER = 10;
export const MAX_VENDOR_IMAGES = 10;
export const MAX_DISHES_PER_VENDOR = 150;
export const VENDOR_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** Shown with every public dish disclosure. */
export const ALLERGEN_NOTICE =
  "Allergen information comes from the vendor. Allergy Africa does not label any food as allergen-safe. Recipes, suppliers and kitchens change: confirm with the vendor every time you order.";
export const IDENTITY_NOTICE = "Identity verification checks who runs the business. It does not check the food, ingredients or allergen information.";
export const CLAIMS_NOTICE = "A checked dish means our team reviewed the vendor's ingredient and allergen statement on the date shown. It is not a guarantee and does not make the dish safe for anyone.";
