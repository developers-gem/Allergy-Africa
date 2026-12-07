import { z } from "zod";
import { WORLD_COUNTRY_CODES } from "../../config/countries.js";
import { paginationQuery } from "../../lib/pagination.js";
import { objectId } from "../../middleware/validate.js";
import { noSafetyClaims } from "./vendor.claims.js";
import {
  CLAIM_METHODS,
  FEEDBACK_TOPICS,
  IDENTITY_METHODS,
  LINK_TYPES,
  LISTING_STATUSES,
  REPORT_ACTIONS,
  REPORT_REASONS,
  REPORT_STATUSES,
  SERVICES,
  SHARED_EQUIPMENT,
  VENDOR_TYPES,
} from "./vendor.constants.js";

/** Vendor-written free text: trimmed, length-capped and screened for allergen-safety claims. */
const vendorText = (max) => z.string().trim().max(max).superRefine(noSafetyClaims);
const plain = (max) => z.string().trim().max(max);
const slugList = (max) =>
  z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((v) => (v === undefined ? [] : (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim().toLowerCase()).filter(Boolean)))
    .pipe(z.array(z.string().regex(/^[a-z0-9-]{1,60}$/, "Invalid allergen")).max(max));

export const country = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => WORLD_COUNTRY_CODES.has(c), "Choose a country from the list");

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, e.g. 09:30");
const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .url("Enter a full web address starting with https://")
  .refine((u) => /^https?:\/\//i.test(u), "Only web links (http or https) are allowed");
const phone = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+()\d\s.-]*$/, "Use digits, spaces and + ( ) - only");

const detailsShape = {
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120).superRefine(noSafetyClaims),
  type: z.enum(VENDOR_TYPES),
  tagline: vendorText(160),
  description: vendorText(3000),
  cuisines: z.array(plain(60).min(1)).max(10),
  services: z.array(z.enum(SERVICES)).max(SERVICES.length),
  country,
  city: z.string().trim().min(1, "City is required").max(80),
  address: z
    .object({ line1: plain(160).default(""), line2: plain(160).default(""), area: plain(80).default(""), postalCode: plain(20).default(""), directions: plain(300).default("") })
    .strict(),
  showAddress: z.boolean(),
  contact: z
    .object({
      phone: phone.default(""),
      whatsapp: phone.default(""),
      email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email address").max(200)]).default(""),
      notes: vendorText(300).default(""),
    })
    .strict(),
  links: z.array(z.object({ type: z.enum(LINK_TYPES), url: httpsUrl }).strict()).max(10),
  hours: z
    .array(z.object({ day: z.number().int().min(0).max(6), opens: time, closes: time }).strict().refine((h) => h.opens !== h.closes, "Opening and closing times can't be the same"))
    .max(21),
  hoursNote: vendorText(300),
  kitchen: z
    .object({
      allergensHandled: slugList(30),
      sharedEquipment: z.array(z.enum(SHARED_EQUIPMENT)).max(SHARED_EQUIPMENT.length).default([]),
      crossContactNotes: vendorText(2000).default(""),
      allergyPractices: vendorText(2000).default(""),
    })
    .strict(),
};

/** Registration: the minimum to start a draft listing. */
export const registerBody = {
  name: detailsShape.name,
  type: detailsShape.type,
  country: detailsShape.country,
  city: detailsShape.city,
};

/** Partial update of business details. `version` guards against overwriting someone else's change. */
export const updateDetailsBody = z
  .object({ version: z.number().int().min(0), ...Object.fromEntries(Object.entries(detailsShape).map(([k, s]) => [k, s.optional()])) })
  .strict();

export const submitBody = {
  acceptTerms: z.literal(true, { error: "Confirm the declaration to submit your listing" }),
};

export const identityRequestBody = {
  legalName: z.string().trim().min(2, "Enter the registered business name").max(200),
  registrationNumber: plain(80).default(""),
  registrationAuthority: plain(160).default(""),
  contactName: z.string().trim().min(2, "Enter the name of the person we should contact").max(120),
  contactRole: plain(80).default(""),
  applicantNotes: plain(1000).default(""),
};

const ingredient = z
  .object({ name: z.string().trim().min(1, "Ingredient name is required").max(120), ingredient: objectId.nullable().default(null), notes: vendorText(200).default("") })
  .strict();
const declaredAllergen = z
  .object({ slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,60}$/), level: z.enum(["contains", "may_contain"]).default("contains"), note: vendorText(200).default("") })
  .strict();

const dishShape = {
  name: z.string().trim().min(1, "Dish name is required").max(120).superRefine(noSafetyClaims),
  description: vendorText(1000),
  section: plain(60),
  price: plain(40),
  available: z.boolean(),
  order: z.number().int().min(0).max(10_000),
  dish: objectId.nullable(),
  ingredients: z.array(ingredient).max(60),
  ingredientListComplete: z.boolean(),
  allergenDeclaration: z.enum(["not_provided", "declared"]),
  allergens: z.array(declaredAllergen).max(30),
  allergenNotes: vendorText(1000),
  crossContactNotes: vendorText(1000),
};
const dishRules = (b, ctx) => {
  if (b.allergenDeclaration === "not_provided" && b.allergens?.length) {
    ctx.addIssue({ code: "custom", path: ["allergenDeclaration"], message: "Mark the allergen information as provided, or remove the allergens" });
  }
  const slugs = (b.allergens ?? []).map((a) => a.slug);
  if (new Set(slugs).size !== slugs.length) ctx.addIssue({ code: "custom", path: ["allergens"], message: "Each allergen can be listed once" });
};

export const createDishBody = z
  .object({
    ...dishShape,
    description: dishShape.description.default(""),
    section: dishShape.section.default(""),
    price: dishShape.price.default(""),
    available: dishShape.available.default(true),
    order: dishShape.order.optional(),
    dish: dishShape.dish.default(null),
    ingredients: dishShape.ingredients.default([]),
    ingredientListComplete: dishShape.ingredientListComplete.default(false),
    allergenDeclaration: dishShape.allergenDeclaration.default("not_provided"),
    allergens: dishShape.allergens.default([]),
    allergenNotes: dishShape.allergenNotes.default(""),
    crossContactNotes: dishShape.crossContactNotes.default(""),
  })
  .strict()
  .superRefine(dishRules);

export const updateDishBody = z
  .object({ version: z.number().int().min(0), ...Object.fromEntries(Object.entries(dishShape).map(([k, s]) => [k, s.optional()])) })
  .strict()
  .superRefine(dishRules);

export const imageMeta = { alt: z.string().trim().min(3, "Describe the image for people who cannot see it").max(300) };
export const imageUpdateBody = { alt: imageMeta.alt.optional(), cover: z.boolean().optional() };

export const idParams = { id: objectId };
export const dishParams = { id: objectId, dishId: objectId };
export const imageParams = { id: objectId, imageId: objectId };
export const feedbackParams = { id: objectId, feedbackId: objectId };
export const slugParams = { slug: z.string().trim().min(1).max(100) };

export const responseBody = { text: vendorText(2000).pipe(z.string().min(2, "Write a response")) };

// ─── Public ─────────────────────────────────────────────────────────────────

export const listVendorsQuery = {
  q: plain(100).optional(),
  dish: plain(100).optional(),
  type: z.enum(VENDOR_TYPES).optional(),
  country: country.optional(),
  city: plain(80).optional(),
  avoid: slugList(14),
  hideDeclaring: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
  identity: z.enum(["verified", "not_verified"]).optional(),
  claims: z.enum(["checked"]).optional(),
  featured: z.enum(["true"]).optional().transform((v) => v === "true"),
  sort: z.enum(["recommended", "name", "updated"]).default("recommended"),
  ...paginationQuery,
};

export const facetsQuery = { country: country.optional() };

export const feedbackBody = {
  topic: z.enum(FEEDBACK_TOPICS).default("general"),
  dish: objectId.nullable().default(null),
  text: z.string().trim().min(10, "Write at least 10 characters").max(2000),
};
export const feedbackUpdateBody = { topic: z.enum(FEEDBACK_TOPICS).optional(), text: feedbackBody.text };

export const reportBody = {
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().min(10, "Tell us what is wrong (at least 10 characters)").max(2000),
  dish: objectId.nullable().default(null),
  feedback: objectId.nullable().default(null),
};

// ─── Staff ──────────────────────────────────────────────────────────────────

const reasonText = z.string().trim().max(2000);
const needsReason = (actions) => (b, ctx) => {
  if (actions.includes(b.action) && (b.reason ?? "").length < 3) ctx.addIssue({ code: "custom", path: ["reason"], message: "Give a reason (it is shown to the vendor)" });
};

export const adminListQuery = {
  q: plain(100).optional(),
  status: z.enum(LISTING_STATUSES).optional(),
  identity: z.enum(["not_requested", "pending", "verified", "rejected"]).optional(),
  claims: z.enum(["check_requested", "changed_after_check", "disputed"]).optional(),
  featured: z.enum(["true"]).optional().transform((v) => v === "true"),
  type: z.enum(VENDOR_TYPES).optional(),
  country: country.optional(),
  ...paginationQuery,
};

export const listingActionBody = z
  .object({ action: z.enum(["approve", "reject", "suspend", "reinstate"]), reason: reasonText.default(""), version: z.number().int().min(0) })
  .strict()
  .superRefine(needsReason(["reject", "suspend"]));

export const identityActionBody = z
  .object({
    action: z.enum(["verify", "reject", "reset"]),
    method: z.enum(IDENTITY_METHODS).optional(),
    reason: reasonText.default(""),
    staffNotes: reasonText.default(""),
    version: z.number().int().min(0),
  })
  .strict()
  .superRefine(needsReason(["reject"]))
  .superRefine((b, ctx) => {
    if (b.action === "verify" && !b.method) ctx.addIssue({ code: "custom", path: ["method"], message: "Record how the identity was checked" });
  });

export const claimsActionBody = z
  .object({
    action: z.enum(["verify", "dispute", "reset"]),
    method: z.enum(CLAIM_METHODS).optional(),
    publicNote: z.string().trim().max(500).default(""),
    staffNotes: reasonText.default(""),
    version: z.number().int().min(0),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (b.action === "verify" && !b.method) ctx.addIssue({ code: "custom", path: ["method"], message: "Record how the information was checked" });
    if (b.action === "dispute" && b.publicNote.length < 10) ctx.addIssue({ code: "custom", path: ["publicNote"], message: "Explain the problem for the public (at least 10 characters)" });
  });

export const featureBody = z
  .object({ featured: z.boolean(), order: z.number().int().min(0).max(1000).default(0), until: z.coerce.date().nullable().default(null), note: z.string().trim().max(300).default("") })
  .strict()
  .refine((b) => !b.featured || !b.until || b.until > new Date(), { path: ["until"], message: "The end date must be in the future" });

export const staffNotesBody = { staffNotes: reasonText };

export const reportsQuery = {
  status: z.enum(REPORT_STATUSES).optional(),
  reason: z.enum(REPORT_REASONS).optional(),
  vendor: objectId.optional(),
  ...paginationQuery,
};
export const reportUpdateBody = z
  .object({ status: z.enum(REPORT_STATUSES), action: z.enum(REPORT_ACTIONS).default("none"), notes: reasonText.default("") })
  .strict()
  .refine((b) => !["resolved", "dismissed"].includes(b.status) || b.notes.length >= 3, { path: ["notes"], message: "Record what was done" });

export const moderateFeedbackBody = z
  .object({ action: z.enum(["hide", "restore"]), reason: reasonText.default("") })
  .strict()
  .superRefine(needsReason(["hide"]));
