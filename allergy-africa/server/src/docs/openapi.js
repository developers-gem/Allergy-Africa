import { z } from "zod";
import * as cv from "../modules/community/community.validation.js";
import { preferencesBody, pushDeviceBody, pushDeviceRemoveBody, readBody } from "../modules/notifications/notification.routes.js";
import { analyzeBody, feedbackBody } from "../modules/ai/ai.validation.js";
import { ENTITIES, ENTITY_NAMES } from "../modules/content/admin/entities.js";
import { createSchema, updateSchema } from "../modules/content/admin/schemas.js";
import * as lang from "../modules/languages/language.validation.js";
import { adminPersonalDataBody, allergyProfileBody } from "../modules/personal/personal.validation.js";
import { VENDOR_TYPES } from "../modules/vendors/vendor.constants.js";
import * as v from "../modules/vendors/vendor.validation.js";

/**
 * OpenAPI 3.1 description of /api/v1. Served at /api/v1/docs (Swagger UI) and /api/v1/docs/openapi.json.
 * tests/openapi.test.js fails if a registered route is missing here.
 */
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { "application/json": { schema } } });
const ok = (schema, description = "OK") => ({ description, ...json({ type: "object", properties: { data: schema } }) });
const list = (item) => ({
  description: "OK",
  ...json({ type: "object", properties: { data: { type: "array", items: item }, meta: ref("PageMeta") } }),
});
const err = (description) => ({ description, ...json(ref("Error")) });
const q = (name, schema = { type: "string" }, description) => ({ name, in: "query", schema, description });
const p = (name, description) => ({ name, in: "path", required: true, schema: { type: "string" }, description });
const page = [q("page", { type: "integer", minimum: 1, default: 1 }), q("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 })];
const bearer = [{ bearerAuth: [] }];
const E = { 400: err("Validation error"), 401: err("Not authenticated"), 403: err("Forbidden"), 404: err("Not found") };
const csv = { description: "CSV file (UTF-8). Headers X-Export-Rows and X-Export-Truncated say how many rows were included and whether the 10,000-row limit was reached.", content: { "text/csv": { schema: { type: "string" } } } };
const range = [q("from", { type: "string", format: "date" }, "First day (YYYY-MM-DD, UTC)"), q("to", { type: "string", format: "date" }, "Last day (YYYY-MM-DD, UTC), inclusive")];
const bulkResult = { type: "object", properties: { results: { type: "array", items: { type: "object", properties: { id: { type: "string" }, ok: { type: "boolean" }, code: { type: "string" }, message: { type: "string" } } } }, succeeded: { type: "integer" }, failed: { type: "integer" } } };
const jsonSchema = (schema) => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  return rest;
};

/** Paths for the generic food-knowledge admin API (one set per collection). */
function contentAdminPaths() {
  const paths = {};
  const verification = json({
    type: "object",
    properties: {
      status: { type: "string", enum: ["unverified", "needs_review", "verified", "disputed"] },
      notes: { type: "string" },
      resolveFlags: { type: "array", items: { type: "string" } },
      addFlags: { type: "array", items: { type: "object", required: ["message"], properties: { code: { type: "string" }, message: { type: "string" }, field: { type: "string" } } } },
    },
  });
  for (const name of ENTITY_NAMES) {
    const label = ENTITIES[name].label;
    const tags = ["Content admin"];
    const extra = name === "synonyms" ? [q("ingredient", undefined, "Ingredient id")] : name === "variations" ? [q("dish", undefined, "Dish id")] : [];
    paths[`/admin/content/${name}`] = {
      get: { tags, summary: `List ${label.toLowerCase()} records (content:write)`, security: bearer, parameters: [q("q"), q("status"), q("verification"), q("sort"), ...extra, ...page], responses: { 200: list(ref("ContentRecord")), 401: E[401], 403: E[403] } },
      post: { tags, summary: `Create a ${label.toLowerCase()} (starts as an unverified draft)`, security: bearer, requestBody: json(ref(`${name}Create`)), responses: { 201: ok(ref("ContentRecord")), ...E, 409: err("Duplicate slug") } },
    };
    paths[`/admin/content/${name}/export.csv`] = {
      get: { tags, summary: `Export ${label.toLowerCase()} records as CSV (same filters as the list; audited)`, security: bearer, parameters: [q("q"), q("status"), q("verification"), q("sort"), ...extra], responses: { 200: csv, 401: E[401], 403: E[403] } },
    };
    paths[`/admin/content/${name}/bulk-status`] = {
      post: { tags, summary: "Change the status of up to 100 records; each is checked and audited as if changed alone", security: bearer, requestBody: json({ type: "object", required: ["ids", "status"], properties: { ids: { type: "array", items: { type: "string" }, maxItems: 100 }, status: { type: "string", enum: ["draft", "in_review", "published", "archived"] } } }), responses: { 200: ok(bulkResult), 400: E[400], 401: E[401], 403: E[403] } },
    };
    paths[`/admin/content/${name}/{id}`] = {
      get: { tags, summary: `Get a ${label.toLowerCase()}`, security: bearer, parameters: [p("id")], responses: { 200: ok(ref("ContentRecord")), ...E } },
      put: { tags, summary: `Replace a ${label.toLowerCase()}'s editable fields; send the version you loaded. Editing a verified record sends it back for review.`, security: bearer, parameters: [p("id")], requestBody: json(ref(`${name}Update`)), responses: { 200: ok(ref("ContentRecord")), ...E, 409: err("Version conflict or duplicate slug") } },
      delete: { tags, summary: `Permanently delete a ${label.toLowerCase()} (content:delete). Refused while still referenced.`, security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, ...E, 409: err("Still in use") } },
    };
    paths[`/admin/content/${name}/{id}/status`] = {
      patch: { tags, summary: "Change publication status (publishing, unpublishing and archiving need content:publish)", security: bearer, parameters: [p("id")], requestBody: json({ type: "object", required: ["status"], properties: { status: { type: "string", enum: ["draft", "in_review", "published", "archived"] } } }), responses: { 200: ok(ref("ContentRecord")), ...E } },
    };
    paths[`/admin/content/${name}/{id}/verification`] = {
      patch: { tags, summary: "Record expert review: status, notes, resolve or add flags (content:verify). 'verified' needs no open flags and, for dishes, no allergen disagreements.", security: bearer, parameters: [p("id")], requestBody: verification, responses: { 200: ok(ref("ContentRecord")), ...E, 409: err("Open flags or allergen review pending") } },
    };
  }
  const imageParams = [p("id"), p("imageId")];
  paths["/admin/content/dishes/{id}/images"] = {
    post: { tags: ["Content admin"], summary: "Upload a dish photo (JPEG, PNG or WebP, max 8 MB; re-encoded to WebP without metadata). Alt text is required.", security: bearer, parameters: [p("id")], requestBody: { content: { "multipart/form-data": { schema: { type: "object", required: ["image", "alt"], properties: { image: { type: "string", format: "binary" }, alt: { type: "string" }, credit: { type: "string" }, license: { type: "string" } } } } } }, responses: { 201: ok(ref("ContentRecord")), ...E, 409: err("Too many images"), 413: err("File too large"), 415: err("Unsupported image") } },
  };
  paths["/admin/content/dishes/{id}/images/{imageId}"] = {
    patch: { tags: ["Content admin"], summary: "Edit image alt text, credit or licence; cover: true makes it the main image", security: bearer, parameters: imageParams, requestBody: json({ type: "object", properties: { alt: { type: "string" }, credit: { type: "string" }, license: { type: "string" }, cover: { type: "boolean" } } }), responses: { 200: ok(ref("ContentRecord")), ...E } },
    delete: { tags: ["Content admin"], summary: "Remove a dish image and its file", security: bearer, parameters: imageParams, responses: { 200: ok(ref("ContentRecord")), ...E } },
  };
  return paths;
}

export function buildOpenApiSpec() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Allergy Africa API",
      version: "1.0.0",
      description:
        "REST API for Allergy Africa. Errors use `{ error: { code, message, details?, requestId } }`. Lists use `{ data, meta }`. AI output is educational, never medically verified.",
    },
    servers: [{ url: "/api/v1" }],
    tags: ["System", "Auth", "Account", "Admin", "Content admin", "Allergens", "Dishes", "Ingredients", "Cuisines", "Articles", "Reference", "Languages", "Vendors", "Vendor dashboard", "Vendor admin", "Community", "Community moderation", "Notifications", "Personal dashboard", "AI"].map((name) => ({ name })),
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        refreshCookie: { type: "apiKey", in: "cookie", name: "aa_refresh" },
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string", example: "VALIDATION_ERROR" },
                message: { type: "string" },
                requestId: { type: "string" },
                details: { type: "array", items: { type: "object", properties: { location: { type: "string" }, path: { type: "string" }, message: { type: "string" } } } },
              },
            },
          },
        },
        PageMeta: { type: "object", properties: { page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } },
        User: { type: "object", properties: { id: { type: "string" }, email: { type: "string" }, displayName: { type: "string" }, role: { type: "string", enum: ["user", "vendor", "content_editor", "language_reviewer", "moderator", "admin", "super_admin"] }, permissions: { type: "array", items: { type: "string" } }, status: { type: "string", enum: ["active", "suspended", "deactivated"] }, emailVerified: { type: "boolean" }, preferredLanguage: { type: "string" }, allergenProfile: { type: "array", items: { type: "string" } }, avatarUrl: { type: ["string", "null"] }, createdAt: { type: "string" }, lastLoginAt: { type: ["string", "null"] } } },
        AdminUser: { type: "object", properties: { id: { type: "string" }, email: { type: "string" }, displayName: { type: "string" }, role: { type: "string" }, status: { type: "string" }, statusReason: { type: ["string", "null"] }, emailVerified: { type: "boolean" }, avatarUrl: { type: ["string", "null"] }, createdAt: { type: "string" }, lastLoginAt: { type: ["string", "null"] } } },
        DeviceSession: { type: "object", properties: { id: { type: "string" }, userAgent: { type: ["string", "null"] }, ip: { type: ["string", "null"] }, createdAt: { type: "string" }, lastUsedAt: { type: "string" }, current: { type: "boolean" } } },
        Message: { type: "object", properties: { message: { type: "string" } } },
        Session: { type: "object", properties: { user: ref("User"), accessToken: { type: "string" } } },
        MobileSession: { type: "object", properties: { user: ref("User"), accessToken: { type: "string" }, refreshToken: { type: "string", description: "Opaque; rotates on every refresh. Keep it in secure storage." } } },
        AllergenRef: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, level: { type: "string", enum: ["contains", "may_contain"] } } },
        Verification: {
          type: "object",
          description: "Editorial review state of reference content. Never a medical guarantee.",
          properties: { status: { type: "string", enum: ["unverified", "needs_review", "verified", "disputed"] }, reviewedAt: { type: ["string", "null"] }, openFlags: { type: "array", items: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, field: { type: ["string", "null"] } } } } },
        },
        Place: { type: "object", properties: { code: { type: "string" }, name: { type: "string" } } },
        Ref: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" } } },
        Allergen: { type: "object", properties: { id: { type: "string" }, slug: { type: "string" }, name: { type: "string" }, description: { type: "string" }, whereItHides: { type: "string" }, commonSources: { type: "array", items: { type: "string" } }, labelTerms: { type: "array", items: { type: "string" } }, crossReactivity: { type: "string" }, verification: ref("Verification") } },
        AllergenDetail: { allOf: [ref("Allergen"), { type: "object", properties: { ingredients: { type: "array", items: { type: "object" } }, dishes: { type: "array", items: { type: "object" } }, dishCount: { type: "integer" }, articles: { type: "array", items: { type: "object" } } } }] },
        DishIngredient: { type: "object", properties: { name: { type: "string" }, slug: { type: ["string", "null"] }, prevalence: { type: "string", enum: ["always", "sometimes"] }, note: { type: "string" }, labelWarning: { type: "string" }, allergens: { type: "array", items: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, relation: { type: "string", enum: ["contains", "derived_from", "may_contain", "cross_reactive"] } } } } } },
        Dish: {
          type: "object",
          properties: {
            id: { type: "string" }, slug: { type: "string" }, name: { type: "string" }, description: { type: "string" },
            originLabel: { type: "string", description: "Place as the original source wrote it" },
            countries: { type: "array", items: ref("Place") }, regions: { type: "array", items: ref("Place") }, cuisines: { type: "array", items: ref("Ref") },
            localNames: { type: "array", items: { type: "object", properties: { text: { type: "string" }, language: { type: ["string", "null"] }, label: { type: ["string", "null"] } } } },
            hiddenIngredients: { type: "array", items: { type: "object", properties: { name: { type: "string" }, note: { type: "string" }, ingredient: { oneOf: [ref("Ref"), { type: "null" }] } } } },
            allergens: { type: "array", description: "Union of declared allergens and everything the ingredient data implies. An empty list means none recorded, never 'safe'.", items: { allOf: [ref("AllergenRef"), { type: "object", properties: { sources: { type: "array", items: { type: "string", enum: ["declared", "ingredient", "hidden_ingredient", "variation", "cross_contact"] } }, via: { type: "array", items: { type: "string" } } } }] } },
            ingredients: { type: "array", items: ref("DishIngredient") },
            image: { type: ["object", "null"] },
            verification: ref("Verification"),
          },
        },
        DishDetail: {
          allOf: [
            ref("Dish"),
            {
              type: "object",
              properties: {
                images: { type: "array", items: { type: "object", properties: { id: { type: "string" }, url: { type: "string" }, alt: { type: "string" }, credit: { type: "string" }, license: { type: "string" } } } },
                preparationMethods: { type: "array", items: { type: "object", properties: { method: { type: "string" }, description: { type: "string" }, source: { type: "string" } } } },
                crossContamination: { type: "array", items: { type: "object", properties: { note: { type: "string" }, allergens: { type: "array", items: ref("Ref") }, source: { type: "string" } } } },
                declaredAllergens: { type: "array", items: { type: "object" } },
                allergenReview: { type: "array", description: "Disagreements between declared allergens and ingredient data awaiting an expert", items: { type: "object", properties: { slug: { type: "string" }, issue: { type: "string", enum: ["not_declared", "not_explained_by_ingredients", "level_differs"] }, message: { type: "string" } } } },
                originalListing: { type: ["object", "null"], description: "The record as the original prototype listed it" },
                variations: { type: "array", items: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, description: { type: "string" }, addedIngredients: { type: "array", items: ref("DishIngredient") }, removedIngredients: { type: "array", items: ref("Ref") }, verification: ref("Verification") } } },
                related: { type: "array", items: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, reason: { type: "string" }, allergens: { type: "array", items: ref("AllergenRef") } } } },
              },
            },
          ],
        },
        DishFacets: { type: "object", properties: { total: { type: "integer" }, regions: { type: "array", items: { type: "object" } }, countries: { type: "array", items: { type: "object" } }, cuisines: { type: "array", items: { type: "object" } } } },
        Ingredient: { type: "object", properties: { id: { type: "string" }, slug: { type: "string" }, name: { type: "string" }, description: { type: "string" }, category: { type: "string" }, allergens: { type: "array", items: { type: "object" } }, labelWarning: { type: "string" }, verification: ref("Verification") } },
        IngredientDetail: { allOf: [ref("Ingredient"), { type: "object", properties: { commonUses: { type: "array", items: { type: "string" } }, crossContactWarnings: { type: "array", items: { type: "string" } }, synonyms: { type: "object", description: "Grouped by kind" }, translations: { type: "array", items: { type: "object" } }, dishes: { type: "array", items: { type: "object" } }, variations: { type: "array", items: { type: "object" } } } }] },
        Cuisine: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, description: { type: "string" }, regions: { type: "array", items: ref("Place") }, countries: { type: "array", items: ref("Place") }, staples: { type: "array", items: { type: "string" } }, allergenNotes: { type: "array", items: { type: "object" } }, dishes: { type: "array", items: ref("Ref") } } },
        Article: { type: "object", properties: { slug: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, category: { type: "string" }, body: { type: "string", description: "Markdown (detail only)" }, publishedAt: { type: ["string", "null"] }, allergens: { type: "array", items: ref("Ref") }, verification: ref("Verification") } },
        ContentRecord: { type: "object", description: "Admin view of a food-knowledge record: stored fields, refs as { id, label }, `version` for optimistic concurrency, full verification with flags", properties: { id: { type: "string" }, version: { type: "integer" }, status: { type: "string", enum: ["draft", "in_review", "published", "archived"] }, verification: { type: "object" } }, additionalProperties: true },
        ...Object.fromEntries(
          ENTITY_NAMES.flatMap((name) => [
            [`${name}Create`, jsonSchema(createSchema(name))],
            [`${name}Update`, jsonSchema(updateSchema(name))],
          ]),
        ),
        Language: { type: "object", properties: { code: { type: "string" }, name: { type: "string" }, nativeName: { type: "string" }, alternateNames: { type: "array", items: { type: "string" } }, family: { type: "string" }, script: { type: "string" }, direction: { type: "string", enum: ["ltr", "rtl"] }, countries: { type: "array", items: { type: "string" } }, regions: { type: "array", items: { type: "string" } }, areas: { type: "string" }, dialects: { type: "array", items: { type: "object", properties: { slug: { type: "string" }, name: { type: "string" }, nativeName: { type: ["string", "null"] } } } }, flags: { type: "object", properties: { hub: { type: "boolean" }, aiAnswers: { type: "boolean" } } } } },
        TranslationReview: { type: "object", description: "Provenance and language-review state. AI text has aiUnreviewed=true until an assigned language reviewer approves it. Approval is a language check, never medical advice.", properties: { id: { type: "string" }, text: { type: "string" }, backTranslation: { type: ["string", "null"] }, dialect: { type: ["object", "null"] }, origin: { type: "string", enum: ["human", "community", "imported", "ai_generated"] }, aiGenerated: { type: "boolean" }, aiUnreviewed: { type: "boolean" }, reviewStatus: { type: "string", enum: ["unreviewed", "approved", "needs_revision", "rejected"] }, nativeSpeakerVerified: { type: "boolean" }, label: { type: "string", enum: ["unreviewed", "ai_generated_unreviewed", "needs_revision", "approved", "native_speaker_verified"] }, audio: { type: ["object", "null"], description: "Recorded pronunciation when available (uploads are a planned extension)" } } },
        VendorCard: { type: "object", description: "Directory entry. identity (who runs the business) and checkedDishCount (dishes whose ingredient and allergen statement staff checked) are separate: neither implies the other.", properties: { id: { type: "string" }, slug: { type: "string" }, name: { type: "string" }, type: { type: "string", enum: VENDOR_TYPES }, tagline: { type: "string" }, country: { type: ["object", "null"] }, city: { type: "string" }, cover: { type: ["object", "null"] }, identity: ref("VendorIdentity"), featured: { type: "boolean" }, dishCount: { type: "integer" }, checkedDishCount: { type: "integer" }, dishNames: { type: "array", items: { type: "string" } }, avoidSummary: { type: ["object", "null"], description: "With avoid=: dishes per status (declared_contains, declared_may_contain, usually_contains, not_provided, not_declared)" } } },
        VendorIdentity: { type: "object", properties: { status: { type: "string", enum: ["verified", "not_verified"] }, method: { type: ["string", "null"] }, verifiedAt: { type: ["string", "null"] }, notice: { type: "string" } } },
        VendorDish: { type: "object", description: "The vendor's own statement (source: vendor). Never an allergen-safe label. knowledgeGaps lists allergens the Allergy Africa database associates with the dish or its ingredients that the vendor did not declare.", properties: { id: { type: "string" }, name: { type: "string" }, description: { type: "string" }, ingredients: { type: "array", items: { type: "object" } }, ingredientListComplete: { type: "boolean" }, allergenDeclaration: { type: "string", enum: ["not_provided", "declared"] }, allergens: { type: "array", items: { type: "object" } }, allergenNotes: { type: "string" }, crossContactNotes: { type: "string" }, knowledgeGaps: { type: "array", items: { type: "object" } }, source: { type: "string", enum: ["vendor"] }, claims: { type: "object", properties: { status: { type: "string", enum: ["vendor_declared", "verified", "disputed"] }, method: { type: ["string", "null"] }, checkedAt: { type: ["string", "null"] }, publicNote: { type: "string" }, notice: { type: "string" } } }, avoid: { type: ["object", "null"], properties: { status: { type: "string", enum: ["declared_contains", "declared_may_contain", "usually_contains", "not_provided", "not_declared"] } } } } },
        Vendor: { allOf: [ref("VendorCard"), { type: "object", properties: { description: { type: "string" }, address: { type: "object" }, addressHidden: { type: "boolean" }, contact: { type: "object" }, links: { type: "array", items: { type: "object" } }, hours: { type: "array", items: { type: "object" } }, kitchen: { type: "object" }, images: { type: "array", items: { type: "object" } }, dishes: { type: "array", items: ref("VendorDish") }, allergenNotice: { type: "string" }, preview: { type: ["object", "null"], description: "Set when the owner or staff view a listing that is not public" } } }] },
        CommunityAuthor: { type: ["object", "null"], properties: { id: { type: "string" }, displayName: { type: "string" }, avatarUrl: { type: ["string", "null"] }, badge: { type: ["string", "null"], description: "Staff badge, e.g. Moderator" } } },
        ScreeningFlag: { type: "object", properties: { kind: { type: "string", enum: ["safety_claim", "dangerous_myth", "uncertain", "links"] }, excerpt: { type: "string" }, message: { type: "string" } } },
        PostState: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["pending", "published", "rejected", "hidden", "deleted"] },
            screening: { type: "array", items: ref("ScreeningFlag"), description: "Sentences highlighted by automatic screening" },
            safety: { type: ["object", "null"], properties: { flag: { type: "string", enum: ["reported", "flagged"] }, note: { type: "string" } }, description: "Dangerous-misinformation warning" },
            moderation: { type: ["object", "null"], properties: { holdReasons: { type: "array", items: { type: "string" } }, reason: { type: "string" } }, description: "Shown to the author and moderators while not published" },
            moderatorEdited: { type: ["object", "null"], properties: { at: { type: "string", format: "date-time" }, reason: { type: "string" } } },
          },
        },
        Comment: { allOf: [ref("PostState"), { type: "object", properties: { id: { type: "string" }, answerId: { type: "string" }, body: { type: "string" }, author: ref("CommunityAuthor"), canEdit: { type: "boolean" }, createdAt: { type: "string", format: "date-time" } } }] },
        Answer: {
          allOf: [
            ref("PostState"),
            {
              type: "object",
              properties: {
                id: { type: "string" },
                body: { type: "string" },
                origin: { type: "string", enum: ["human", "ai"] },
                ai: { type: ["object", "null"], description: "Set for AI-generated answers: label, notice (not medical advice), model and who shared it", properties: { label: { type: "string" }, notice: { type: "string" }, model: { type: ["string", "null"] }, sharedBy: ref("CommunityAuthor") } },
                author: ref("CommunityAuthor"),
                likeCount: { type: "integer" },
                liked: { type: "boolean" },
                commentCount: { type: "integer" },
                comments: { type: "array", items: ref("Comment") },
                canEdit: { type: "boolean" },
                createdAt: { type: "string", format: "date-time" },
              },
            },
          ],
        },
        QuestionSummary: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            excerpt: { type: "string" },
            category: { type: "string" },
            language: { type: "object", properties: { code: { type: "string" }, name: { type: "string" } } },
            links: { type: "object", properties: { dish: { type: ["object", "null"] }, ingredient: { type: ["object", "null"] }, allergens: { type: "array", items: { type: "object" } } } },
            author: ref("CommunityAuthor"),
            status: { type: "string" },
            locked: { type: "boolean" },
            answerCount: { type: "integer" },
            commentCount: { type: "integer" },
            likeTotal: { type: "integer" },
            saveCount: { type: "integer" },
            viewCount: { type: "integer" },
            hasAiAnswer: { type: "boolean" },
            saved: { type: "boolean" },
            createdAt: { type: "string", format: "date-time" },
            lastActivityAt: { type: "string", format: "date-time" },
          },
        },
        Question: { allOf: [ref("QuestionSummary"), ref("PostState"), { type: "object", properties: { body: { type: "string" }, canEdit: { type: "boolean" }, canAnswer: { type: "boolean" }, answers: { type: "array", items: ref("Answer") } } }] },
        Notification: { type: "object", properties: { id: { type: "string" }, type: { type: "string" }, actor: ref("CommunityAuthor"), questionId: { type: ["string", "null"] }, answerId: { type: ["string", "null"] }, commentId: { type: ["string", "null"] }, text: { type: "string" }, data: { type: "object" }, read: { type: "boolean" }, createdAt: { type: "string", format: "date-time" } } },
        ModerationPost: { type: "object", description: "A post as moderators see it, with screening, safety flag, hold reasons, open report count and (for one post) revisions, reports and the author's standing" },
        CommunityReport: { type: "object", properties: { id: { type: "string" }, targetType: { type: "string" }, targetId: { type: "string" }, reason: { type: "string" }, priority: { type: "string", enum: ["normal", "high"] }, status: { type: "string" }, action: { type: "string" }, excerpt: { type: "string" } } },
        Analysis: {
          type: "object",
          description: "AI allergen analysis (prompt analyze.v3). There is no 'safe' outcome, and requiresHumanVerification is always true.",
          properties: {
            id: { type: ["string", "null"], description: "History id; null when saveToHistory was false" },
            saved: { type: "boolean" },
            feedbackToken: { type: ["string", "null"], description: "Guests only: send it with feedback to prove the analysis is yours" },
            createdAt: { type: "string", format: "date-time" },
            mode: { type: "string", enum: ["dish_name", "meal_description", "ingredient_list", "local_language"] },
            summary: { type: "string" },
            identifiedDish: { type: "string" },
            detectedIngredients: { type: "array", items: { type: "object", properties: { term: { type: "string" }, name: { type: "string" }, basis: { type: "string", enum: ["stated", "database", "assumed"] }, note: { type: "string" }, matchedIngredient: { type: "string", description: "Ingredient slug" }, basisCorrected: { type: "boolean" }, addedByServer: { type: "boolean" } } } },
            allergens: { type: "array", items: { type: "object", properties: { allergen: { type: ["string", "null"], description: "Allergen slug; null for allergens outside the list" }, name: { type: "string" }, englishName: { type: "string" }, likelihood: { type: "string", enum: ["high", "possible", "unknown"] }, reason: { type: "string" }, source: { type: "string", enum: ["user_input", "database", "inference"] }, confidence: { type: ["number", "null"], minimum: 0, maximum: 1 }, relatedIngredients: { type: "array", items: { type: "string" } }, matchesAvoidList: { type: "boolean" }, adjustedByServer: { type: "boolean" }, addedByServer: { type: "boolean" } } } },
            uncertainIngredients: { type: "array", items: { type: "object", properties: { term: { type: "string" }, reason: { type: "string" } } } },
            crossContaminationRisks: { type: "array", items: { type: "object", properties: { risk: { type: "string" }, explanation: { type: "string" } } } },
            ingredientExplanations: { type: "array", items: { type: "object", properties: { term: { type: "string" }, language: { type: "string" }, meaning: { type: "string" }, allergenNote: { type: "string" } } } },
            recipeVariations: { type: "array", items: { type: "object", properties: { variation: { type: "string" }, allergenImpact: { type: "string" } } } },
            possibleSubstitutions: { type: "array", items: { type: "object", properties: { ingredient: { type: "string" }, substitute: { type: "string" }, allergenImpact: { type: "string" } } } },
            questionsForVendor: { type: "array", items: { type: "object", properties: { question: { type: "string" }, english: { type: "string" } } } },
            safetyWarnings: { type: "array", items: { type: "object", properties: { code: { type: "string", example: "emergency_guidance" }, severity: { type: "string", enum: ["critical", "high", "warning", "info"] }, message: { type: "string" } } } },
            emergency: { type: "boolean", description: "The text describes a reaction happening now" },
            answerLanguage: { type: "string" },
            answerLanguageName: { type: "string" },
            requiresHumanVerification: { type: "boolean", const: true },
            reference: { type: "object", description: "Database records used", properties: { dishes: { type: "array", items: { type: "object" } }, ingredients: { type: "array", items: { type: "object" } } } },
            disclaimer: { type: "string" },
            meta: { type: "object", properties: { model: { type: "string" }, provider: { type: "string" }, promptVersion: { type: "string" }, generatedAt: { type: "string" }, latencyMs: { type: "integer" }, safetyClaimsRemoved: { type: "integer" } } },
          },
        },
      },
    },
    paths: {
      "/health": { get: { tags: ["System"], summary: "Liveness (process up), with the running release", description: "Cheap: no database call. Use it for the platform's restart probe.", responses: { 200: ok({ type: "object", properties: { status: { type: "string" }, uptime: { type: "integer" }, version: { type: "string" }, release: { type: "string", nullable: true } } }) } } },
      "/sitemap.xml": { get: { tags: ["System"], summary: "XML sitemap of the public web pages", description: "Published dishes, ingredients, allergens, articles, active languages, approved vendors and visible community questions, as absolute URLs on APP_URL. Cached for an hour. Referenced from the site's robots.txt.", responses: { 200: { description: "Sitemap", content: { "application/xml": { schema: { type: "string" } } } } } } },
      "/ready": { get: { tags: ["System"], summary: "Readiness (database reachable, AI configured)", description: "Pings the database. Use it for load-balancer health checks and uptime monitoring: 503 means this instance should not receive traffic.", responses: { 200: ok({ type: "object" }), 503: err("Not ready") } } },
      "/auth/register": { post: { tags: ["Auth"], summary: "Create an account and start a session", requestBody: json({ type: "object", required: ["email", "password", "displayName"], properties: { email: { type: "string", format: "email" }, password: { type: "string", minLength: 10 }, displayName: { type: "string" } } }), responses: { 201: ok(ref("Session"), "Created; sets the httpOnly refresh cookie"), 400: E[400], 409: err("Email already registered") } } },
      "/auth/login": { post: { tags: ["Auth"], summary: "Sign in", requestBody: json({ type: "object", required: ["email", "password"], properties: { email: { type: "string" }, password: { type: "string" } } }), responses: { 200: ok(ref("Session")), 401: err("Invalid credentials"), 403: err("Account suspended or deactivated"), 423: err("Account temporarily locked"), 429: err("Rate limited") } } },
      "/auth/refresh": { post: { tags: ["Auth"], summary: "Rotate the refresh token and issue a new access token", description: "Requires the refresh cookie and `X-Requested-With: XMLHttpRequest`. Reusing a rotated token revokes the whole session family.", security: [{ refreshCookie: [] }], responses: { 200: ok(ref("Session")), 401: err("No or invalid session") } } },
      "/auth/logout": { post: { tags: ["Auth"], summary: "End the current session", security: [{ refreshCookie: [] }], responses: { 204: { description: "Signed out" } } } },
      "/auth/mobile/register": { post: { tags: ["Auth"], summary: "Create an account (mobile app)", description: "Like /auth/register, but returns the refresh token in the body and sets no cookie. Store it in the platform keychain/keystore.", requestBody: json({ type: "object", required: ["email", "password", "displayName"], properties: { email: { type: "string", format: "email" }, password: { type: "string", minLength: 10 }, displayName: { type: "string" } } }), responses: { 201: ok(ref("MobileSession")), 400: E[400], 403: err("Registration closed"), 409: err("Email already registered"), 429: err("Rate limited") } } },
      "/auth/mobile/login": { post: { tags: ["Auth"], summary: "Sign in (mobile app)", description: "Like /auth/login, but returns the refresh token in the body and sets no cookie.", requestBody: json({ type: "object", required: ["email", "password"], properties: { email: { type: "string" }, password: { type: "string" } } }), responses: { 200: ok(ref("MobileSession")), 401: err("Invalid credentials"), 403: err("Account suspended or deactivated"), 423: err("Account temporarily locked"), 429: err("Rate limited") } } },
      "/auth/mobile/refresh": { post: { tags: ["Auth"], summary: "Rotate the refresh token (mobile app)", description: "Send the current refresh token; returns a new access token and a new refresh token. The old one stops working. Replaying a rotated token revokes the session.", requestBody: json({ type: "object", required: ["refreshToken"], properties: { refreshToken: { type: "string" } } }), responses: { 200: ok(ref("MobileSession")), 400: E[400], 401: err("No or invalid session"), 429: err("Rate limited") } } },
      "/auth/mobile/logout": { post: { tags: ["Auth"], summary: "End the session (mobile app)", requestBody: json({ type: "object", required: ["refreshToken"], properties: { refreshToken: { type: "string" } } }), responses: { 204: { description: "Signed out" }, 400: E[400] } } },
      "/auth/logout-all": { post: { tags: ["Auth"], summary: "End all sessions for this user", security: bearer, responses: { 204: { description: "Signed out everywhere" }, 401: E[401] } } },
      "/auth/me": { get: { tags: ["Auth"], summary: "Current user", security: bearer, responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 401: E[401] } } },
      "/auth/verify-email": { post: { tags: ["Auth"], summary: "Confirm an email address with the emailed token", requestBody: json({ type: "object", required: ["token"], properties: { token: { type: "string" } } }), responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 400: err("Invalid or expired token") } } },
      "/auth/resend-verification": { post: { tags: ["Auth"], summary: "Send a new confirmation email", security: bearer, responses: { 202: ok(ref("Message")), 401: E[401], 409: err("Already verified"), 429: err("Rate limited") } } },
      "/auth/forgot-password": { post: { tags: ["Auth"], summary: "Email a password reset link", description: "Always answers 202, whether or not the account exists.", requestBody: json({ type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } }), responses: { 202: ok(ref("Message")), 400: E[400], 429: err("Rate limited") } } },
      "/auth/reset-password": { post: { tags: ["Auth"], summary: "Set a new password with the emailed token; signs out every session", requestBody: json({ type: "object", required: ["token", "password"], properties: { token: { type: "string" }, password: { type: "string", minLength: 10 } } }), responses: { 200: ok(ref("Message")), 400: err("Invalid token or password") } } },
      "/auth/confirm-email-change": { post: { tags: ["Auth"], summary: "Confirm a new email address", requestBody: json({ type: "object", required: ["token"], properties: { token: { type: "string" } } }), responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 400: err("Invalid or expired token"), 409: err("Email taken") } } },
      "/auth/delete-user": { post: { tags: ["Auth"], summary: "Delete account (immediate when signed in with own email, or sends confirmation email)", requestBody: json({ type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } }), responses: { 200: ok(ref("Message")), 202: ok(ref("Message")), 400: E[400], 409: err("Owns business listings or last super admin"), 429: err("Rate limited") } } },
      "/auth/confirm-delete-user": { post: { tags: ["Auth"], summary: "Confirm permanent account deletion with the emailed token", requestBody: json({ type: "object", required: ["token"], properties: { token: { type: "string" } } }), responses: { 200: ok(ref("Message")), 400: err("Invalid or expired token"), 409: err("Owns business listings or last super admin"), 429: err("Rate limited") } } },
      "/users/me": {
        get: { tags: ["Account"], summary: "Your profile", security: bearer, responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 401: E[401] } },
        patch: { tags: ["Account"], summary: "Update your profile", security: bearer, requestBody: json({ type: "object", properties: { displayName: { type: "string" }, preferredLanguage: { type: "string" }, allergenProfile: { type: "array", items: { type: "string" } }, bio: { type: "string", maxLength: 300, description: "Shown on your community profile; no links" }, country: { type: ["string", "null"], description: "ISO 3166-1 alpha-2" }, region: { type: "string", maxLength: 80 } } }), responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 400: E[400], 401: E[401] } },
      },
      "/users/me/avatar": {
        put: { tags: ["Account"], summary: "Upload a profile image (JPEG, PNG or WebP, max 2 MB; re-encoded to 256×256 WebP without metadata)", security: bearer, requestBody: { content: { "multipart/form-data": { schema: { type: "object", required: ["avatar"], properties: { avatar: { type: "string", format: "binary" } } } } } }, responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 400: E[400], 413: err("File too large"), 415: err("Unsupported image") } },
        delete: { tags: ["Account"], summary: "Remove your profile image", security: bearer, responses: { 200: ok({ type: "object", properties: { user: ref("User") } }), 401: E[401] } },
      },
      "/users/me/password": { post: { tags: ["Account"], summary: "Change password; other sessions are signed out and a new access token is returned", security: bearer, requestBody: json({ type: "object", required: ["currentPassword", "newPassword"], properties: { currentPassword: { type: "string" }, newPassword: { type: "string", minLength: 10 } } }), responses: { 200: ok(ref("Session")), 400: E[400], 401: E[401] } } },
      "/users/me/email": { post: { tags: ["Account"], summary: "Request an email change (confirmed from the new inbox)", security: bearer, requestBody: json({ type: "object", required: ["newEmail", "currentPassword"], properties: { newEmail: { type: "string" }, currentPassword: { type: "string" } } }), responses: { 202: ok(ref("Message")), 400: E[400], 409: err("Email taken") } } },
      "/users/me/deactivate": { post: { tags: ["Account"], summary: "Deactivate your account and sign out everywhere", security: bearer, requestBody: json({ type: "object", required: ["currentPassword"], properties: { currentPassword: { type: "string" }, reason: { type: "string" } } }), responses: { 204: { description: "Deactivated" }, 400: E[400], 409: err("Last super admin") } } },
      "/users/me/sessions": { get: { tags: ["Account"], summary: "Your signed-in devices", security: bearer, responses: { 200: ok({ type: "array", items: ref("DeviceSession") }), 401: E[401] } } },
      "/users/me/sessions/revoke-others": { post: { tags: ["Account"], summary: "Sign out every other device", security: bearer, responses: { 200: ok({ type: "object", properties: { revoked: { type: "integer" } } }) } } },
      "/users/me/sessions/{id}": { delete: { tags: ["Account"], summary: "Sign out one device", security: bearer, parameters: [p("id")], responses: { 204: { description: "Revoked" }, 404: E[404] } } },
      "/admin/users": {
        get: { tags: ["Admin"], summary: "List users (admin, super admin). Deleted accounts only with status=deleted.", security: bearer, parameters: [q("q"), q("role"), q("status"), q("verified", { type: "string", enum: ["true", "false"] }), q("sort", { type: "string", enum: ["newest", "oldest", "last_login", "name"] }), ...range, ...page], responses: { 200: list(ref("AdminUser")), 401: E[401], 403: E[403] } },
        post: { tags: ["Admin"], summary: "Create an account and email the person a link to choose a password. Roles follow the same rank rules as role changes; administrator roles need a super admin.", security: bearer, requestBody: json({ type: "object", required: ["email", "displayName"], properties: { email: { type: "string" }, displayName: { type: "string" }, role: { type: "string" }, preferredLanguage: { type: "string" } } }), responses: { 201: ok(ref("AdminUser")), ...E, 409: err("Email taken") } },
      },
      "/admin/users/export.csv": { get: { tags: ["Admin"], summary: "Export users as CSV (same filters as the list; audited)", security: bearer, parameters: [q("q"), q("role"), q("status"), q("verified"), q("sort"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
      "/admin/users/bulk": { post: { tags: ["Admin"], summary: "Suspend, restore or sign out up to 100 accounts; each goes through the single-account checks", security: bearer, requestBody: json({ type: "object", required: ["ids", "action"], properties: { ids: { type: "array", items: { type: "string" } }, action: { type: "string", enum: ["suspend", "restore", "revoke_sessions"] }, reason: { type: "string" } } }), responses: { 200: ok(bulkResult), ...E } } },
      "/admin/users/{id}/resend-invite": { post: { tags: ["Admin"], summary: "Send a new invitation link to a staff-created account that has never signed in", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object" }), ...E, 409: err("Not an unused invitation") } } },
      "/admin/roles": { get: { tags: ["Admin"], summary: "Roles, their permissions and member counts, and which roles you can grant", security: bearer, responses: { 200: ok({ type: "object" }), 401: E[401], 403: E[403] } } },
      "/admin/users/{id}": {
        get: { tags: ["Admin"], summary: "Get a user", security: bearer, parameters: [p("id")], responses: { 200: ok(ref("AdminUser")), ...E } },
        delete: { tags: ["Admin"], summary: "Permanently erase an account's personal data (super admin: user:delete). Type the email to confirm; a reason is required and audited.", security: bearer, parameters: [p("id")], requestBody: json({ type: "object", required: ["confirmEmail", "reason"], properties: { confirmEmail: { type: "string" }, reason: { type: "string" } } }), responses: { 200: ok({ type: "object" }), ...E, 409: err("Owns business listings") } },
      },
      "/admin/users/{id}/role": { patch: { tags: ["Admin"], summary: "Change a user's role (only for users below you; admin roles need a super admin)", security: bearer, parameters: [p("id")], requestBody: json({ type: "object", required: ["role"], properties: { role: { type: "string" } } }), responses: { 200: ok(ref("AdminUser")), ...E } } },
      "/admin/users/{id}/status": { patch: { tags: ["Admin"], summary: "Suspend or reactivate a user", security: bearer, parameters: [p("id")], requestBody: json({ type: "object", required: ["status"], properties: { status: { type: "string", enum: ["active", "suspended"] }, reason: { type: "string" } } }), responses: { 200: ok(ref("AdminUser")), ...E } } },
      "/admin/users/{id}/revoke-sessions": { post: { tags: ["Admin"], summary: "Sign a user out everywhere", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object", properties: { revoked: { type: "integer" } } }), ...E } } },
      ...contentAdminPaths(),
      "/admin/audit-logs": { get: { tags: ["Admin"], summary: "Audit log (audit:view)", security: bearer, parameters: [q("action"), q("prefix", undefined, 'e.g. "admin." for every admin action'), q("user"), ...range, ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
      "/admin/audit-logs/actions": { get: { tags: ["Admin"], summary: "Action names present in the audit log", security: bearer, responses: { 200: ok({ type: "array", items: { type: "string" } }), 401: E[401], 403: E[403] } } },
      "/admin/audit-logs/export.csv": { get: { tags: ["Admin"], summary: "Export the audit log as CSV, with IP addresses (audited)", security: bearer, parameters: [q("action"), q("prefix"), q("user"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
      ...platformAdminPaths(),
      "/allergens": { get: { tags: ["Allergens"], summary: "List allergens with explanations", responses: { 200: ok({ type: "array", items: ref("Allergen") }) } } },
      "/allergens/{slug}": { get: { tags: ["Allergens"], summary: "Allergen explanation with linked ingredients, dishes and articles", parameters: [p("slug")], responses: { 200: ok(ref("AllergenDetail")), 404: E[404] } } },
      "/dishes": {
        get: {
          tags: ["Dishes"],
          summary: "Browse and search dishes",
          parameters: [
            q("q", undefined, "Search names, local names, ingredients and their synonyms (diacritic-insensitive)"),
            q("country", undefined, "Comma-separated ISO country codes, e.g. NG,GH"),
            q("region", undefined, "Comma-separated: north, west, central, east, south"),
            q("cuisine", undefined, "Comma-separated cuisine slugs"),
            q("ingredient", undefined, "Ingredient slug"),
            q("exclude", undefined, "Comma-separated allergen slugs. Hides dishes where the allergen appears at any level from any source. Excluding allergens never makes a dish safe."),
            q("contains", undefined, "Comma-separated allergen slugs: only dishes that contain or may contain them"),
            q("verification", { type: "string", enum: ["unverified", "needs_review", "verified", "disputed"] }),
            q("sort", undefined, "name, createdAt, updatedAt; prefix - for descending"),
            ...page,
          ],
          responses: { 200: list(ref("Dish")), 400: E[400] },
        },
      },
      "/dishes/facets": { get: { tags: ["Dishes"], summary: "Countries, regions and cuisines with published dishes, with counts", responses: { 200: ok(ref("DishFacets")) } } },
      "/dishes/{slug}": { get: { tags: ["Dishes"], summary: "Dish with variations, preparation, cross-contact notes, review notes and related dishes", parameters: [p("slug")], responses: { 200: ok(ref("DishDetail")), 404: E[404] } } },
      "/ingredients": { get: { tags: ["Ingredients"], summary: "List and search ingredients (names and synonyms)", parameters: [q("q"), q("allergen", undefined, "Comma-separated allergen slugs"), q("category"), q("sort"), ...page], responses: { 200: list(ref("Ingredient")), 400: E[400] } } },
      "/ingredients/{slug}": { get: { tags: ["Ingredients"], summary: "Ingredient with synonyms, translations, allergen relations and the dishes that use it", parameters: [p("slug")], responses: { 200: ok(ref("IngredientDetail")), 404: E[404] } } },
      "/cuisines": { get: { tags: ["Cuisines"], summary: "List regional cuisines", responses: { 200: ok({ type: "array", items: ref("Cuisine") }) } } },
      "/cuisines/{slug}": { get: { tags: ["Cuisines"], summary: "Cuisine with its dishes", parameters: [p("slug")], responses: { 200: ok(ref("Cuisine")), 404: E[404] } } },
      "/articles": { get: { tags: ["Articles"], summary: "List published educational articles", parameters: [q("q"), q("category"), q("allergen"), ...page], responses: { 200: list(ref("Article")) } } },
      "/articles/{slug}": { get: { tags: ["Articles"], summary: "Article with Markdown body", parameters: [p("slug")], responses: { 200: ok(ref("Article")), 404: E[404] } } },
      "/reference": { get: { tags: ["Reference"], summary: "Countries, regions and the vocabularies used by food-knowledge records", responses: { 200: ok({ type: "object" }) } } },
      "/languages": { get: { tags: ["Languages"], summary: "Language directory. q matches names, native names, places and dialects", parameters: [q("flag", { type: "string", enum: ["hub", "aiAnswers"] }), q("q"), q("region", { type: "string", enum: ["north", "west", "central", "east", "south"] }), q("country", undefined, "ISO 3166-1 alpha-2")], responses: { 200: ok({ type: "array", items: ref("Language") }), 400: E[400] } } },
      "/languages/{code}": { get: { tags: ["Languages"], summary: "Language with dialects and every allergy phrase with its translations and review status", parameters: [p("code", "BCP-47 code, e.g. yo"), q("dialect", undefined, "Dialect slug")], responses: { 200: ok({ allOf: [ref("Language"), { type: "object", properties: { phrases: { type: "array", items: { type: "object", properties: { key: { type: "string" }, english: { type: "string" }, category: { type: "string" }, translations: { type: "array", items: ref("TranslationReview") } } } } } }] }), 404: E[404] } } },
      "/languages/{code}/ingredients": { get: { tags: ["Languages"], summary: "Ingredient names in this language", parameters: [p("code"), q("q"), q("dialect"), ...page], responses: { 200: list(ref("TranslationReview")), 404: E[404] } } },
      "/languages/{code}/dishes": { get: { tags: ["Languages"], summary: "Dish names and descriptions in this language, by dish", parameters: [p("code"), q("q"), q("dialect"), ...page], responses: { 200: list({ type: "object" }), 404: E[404] } } },
      "/dialects": { get: { tags: ["Languages"], summary: "Search dialects across languages", parameters: [q("q"), q("language")], responses: { 200: ok({ type: "array", items: { type: "object" } }) } } },
      "/phrases/{key}": { get: { tags: ["Languages"], summary: "One phrase in every hub language that has a general translation", parameters: [p("key", "e.g. peanut")], responses: { 200: ok({ type: "object" }), 404: E[404] } } },
      "/offline/pack": {
        get: {
          tags: ["Dishes"],
          summary: "Everything the mobile app needs offline in one response: published dishes and ingredients (same objects as their detail endpoints), allergens, and the language hub with phrases. Rebuilt at most every 10 minutes; supports ETag / If-None-Match.",
          responses: { 200: ok({ type: "object", properties: { generatedAt: { type: "string", format: "date-time" }, notice: { type: "string" }, allergens: { type: "array", items: { type: "object" } }, languages: { type: "array", items: { type: "object" } }, languageDetails: { type: "array", items: { type: "object" } }, dishes: { type: "array", items: { type: "object" } }, ingredients: { type: "array", items: { type: "object" } } } }), 304: { description: "Not modified" } },
        },
      },
      ...communityPaths(),
      ...personalPaths(),
      "/ai/status": { get: { tags: ["AI"], summary: "Whether AI can be used now (gateway configured and not switched off in Settings), and which provider and model answer", responses: { 200: ok({ type: "object", properties: { configured: { type: "boolean" }, disabled: { type: "boolean" }, provider: { type: ["string", "null"] }, model: { type: ["string", "null"] } } }) } } },
      "/ai/analyze": {
        post: {
          tags: ["AI"],
          summary: "Identify possible allergens in a dish name, meal description, ingredient list or local-language text",
          description: "Cross-references the database, calls the AI gateway with a strict JSON schema, validates the answer and applies server safety rules. Guests get a feedbackToken; signed-in users' analyses go to their history. Rate limited per IP (guests) or per account.",
          security: [{}, ...bearer],
          requestBody: json(jsonSchema(analyzeBody)),
          responses: { 200: ok(ref("Analysis")), 400: E[400], 422: err("Blocked by the AI provider's content filter"), 429: err("Rate limited"), 502: err("AI returned invalid output or rejected the request"), 503: err("AI not configured, unavailable, out of credits or over the daily cost cap"), 504: err("AI timed out") },
        },
      },
      "/ai/analyses/{id}/feedback": { post: { tags: ["AI"], summary: "Rate an analysis (owner only: signed-in user, or guest with feedbackToken)", security: [{}, ...bearer], parameters: [p("id")], requestBody: json(jsonSchema(feedbackBody)), responses: { 200: ok({ type: "object" }), 400: E[400], 404: E[404], 429: err("Rate limited") } } },
      "/ai/history": {
        get: { tags: ["AI"], summary: "Your AI analyses, newest first", security: bearer, parameters: [q("page", { type: "integer", minimum: 1, default: 1 }), q("limit", { type: "integer", minimum: 1, maximum: 50, default: 20 })], responses: { 200: list({ type: "object" }), 401: E[401] } },
        delete: { tags: ["AI"], summary: "Delete all your AI analyses", security: bearer, responses: { 200: ok({ type: "object", properties: { deleted: { type: "integer" } } }), 401: E[401] } },
      },
      "/ai/history/{id}": {
        get: { tags: ["AI"], summary: "One of your analyses, with the full answer", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object", properties: { result: ref("Analysis") } }), 401: E[401], 404: E[404] } },
        delete: { tags: ["AI"], summary: "Delete one of your analyses", security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, 401: E[401], 404: E[404] } },
      },
      "/admin/ai/usage": { get: { tags: ["Admin"], summary: "AI requests, tokens, cost, latency, errors and feedback (ai:view), for the last N days or a date range", security: bearer, parameters: [q("days", { type: "integer", minimum: 1, maximum: 365, default: 30 }), ...range], responses: { 200: ok({ type: "object" }), 401: E[401], 403: E[403] } } },
      "/admin/ai/usage/export.csv": { get: { tags: ["Admin"], summary: "Export AI usage log rows (no user text) as CSV", security: bearer, parameters: [q("days", { type: "integer" }), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
      "/admin/ai/analyses": { get: { tags: ["Admin"], summary: "Stored AI analyses with an excerpt of the question (ai:view)", security: bearer, parameters: [q("q", undefined, "Identified dish"), q("mode"), q("who", { type: "string", enum: ["members", "guests"] }), q("user"), q("feedback", { type: "string", enum: ["any", "helpful", "not_helpful"] }), q("injection"), q("emergency"), ...range, ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
      "/admin/ai/analyses/export.csv": { get: { tags: ["Admin"], summary: "Export analysis metadata as CSV (never the text people typed or the answer)", security: bearer, parameters: [q("q"), q("mode"), q("who"), q("user"), q("feedback"), q("injection"), q("emergency"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
      "/admin/ai/analyses/{id}": {
        get: { tags: ["Admin"], summary: "One analysis in full, with its usage rows. Every view is audited.", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object" }), ...E } },
        delete: { tags: ["Admin"], summary: "Delete an analysis (ai:manage), with a reason", security: bearer, parameters: [p("id")], requestBody: json({ type: "object", required: ["reason"], properties: { reason: { type: "string" } } }), responses: { 204: { description: "Deleted" }, ...E } },
      },
      ...languageAdminPaths(),
      ...vendorPaths(),
      "/admin/ai/feedback": { get: { tags: ["Admin"], summary: "Analyses with user feedback, for quality review (ai:view)", security: bearer, parameters: [q("rating", { type: "string", enum: ["helpful", "not_helpful"] }), q("issue", { type: "string" }), ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
    },
  };
}

/** /admin/languages: language hub administration. */
function languageAdminPaths() {
  const tags = ["Language admin"];
  const body = (schema) => ({ requestBody: json(jsonSchema(schema)) });
  const r = (summary, extra = {}, responses = { 200: ok({ type: "object" }), ...E }) => ({ tags, summary, security: bearer, ...extra, responses });
  const del = (summary, params) => r(summary, { parameters: params }, { 204: { description: "Deleted" }, ...E, 409: err("Still in use") });
  return {
    "/admin/languages": {
      get: r("Languages with coverage: translated, missing, approved, native-speaker verified and AI-unreviewed counts (translation:write)"),
      post: r("Add a language (language:manage)", body(lang.createLanguageBody), { 201: ok({ type: "object" }), ...E, 409: err("Code exists") }),
    },
    "/admin/languages/phrases": { get: r("All allergy phrases with how many languages translate them"), post: r("Add an English allergy phrase (translation:write)", body(lang.createPhraseBody), { 201: ok({ type: "object" }), ...E, 409: err("Key exists") }) },
    "/admin/languages/phrases/{key}": {
      put: r("Edit a phrase; changing the English sends its translations back for review", { parameters: [p("key")], ...body(lang.updatePhraseBody) }),
      delete: del("Delete a phrase with no translations (language:manage)", [p("key")]),
    },
    "/admin/languages/reviewer-candidates": { get: r("Users whose role can review translations (language:manage)", { parameters: [q("q")] }) },
    "/admin/languages/translations": { post: r("Add a translation of a phrase, ingredient or dish (translation:write)", body(lang.createTranslationBody), { 201: ok({ type: "object" }), ...E, 409: err("Duplicate") }) },
    "/admin/languages/translations/{kind}/{id}": {
      put: r("Edit a translation (send the version you loaded). Any change resets it to unreviewed.", { parameters: [p("kind", "phrase, ingredient or dish"), p("id")], ...body(lang.updateTranslationBody) }),
      delete: del("Delete a translation (language:manage)", [p("kind"), p("id")]),
    },
    "/admin/languages/translations/{kind}/{id}/review": {
      post: r("Approve, request changes, reject or reopen (translation:verify and assigned reviewer of the language; native-speaker verification needs a native-speaker reviewer; nobody approves their own text)", { parameters: [p("kind"), p("id")], ...body(lang.reviewBody) }),
    },
    "/admin/languages/dialects/{id}": { put: r("Edit a dialect (language:manage)", { parameters: [p("id")], ...body(lang.updateDialectBody) }), delete: del("Delete an unused dialect (language:manage)", [p("id")]) },
    "/admin/languages/{code}": { get: r("Language settings, dialects, reviewers and coverage", { parameters: [p("code")] }), put: r("Edit a language (language:manage)", { parameters: [p("code")], ...body(lang.updateLanguageBody) }) },
    "/admin/languages/{code}/translations": {
      get: { tags, summary: "Phrases, ingredients or dishes with their translations in this language, including missing ones", security: bearer, parameters: [p("code"), q("kind", { type: "string", enum: lang.TRANSLATION_KINDS }), q("state", { type: "string", enum: lang.TRANSLATION_STATES }), q("q"), ...page], responses: { 200: list({ type: "object" }), ...E } },
    },
    "/admin/languages/{code}/dialects": { post: r("Add a dialect (language:manage)", { parameters: [p("code")], ...body(lang.createDialectBody) }, { 201: ok({ type: "object" }), ...E, 409: err("Slug exists") }) },
    "/admin/languages/{code}/reviewers/{userId}": {
      put: r("Assign or update a language reviewer (language:manage)", { parameters: [p("code"), p("userId")], ...body(lang.reviewerBody) }),
      delete: r("Remove a language reviewer (language:manage)", { parameters: [p("code"), p("userId")] }),
    },
    "/admin/languages/{code}/ai-drafts": {
      post: r("Draft missing phrase translations with AI (stored as AI-generated and unreviewed)", { parameters: [p("code")], ...body(lang.aiDraftBody) }, { 201: ok({ type: "object" }), ...E, 503: err("AI not configured") }),
    },
  };
}

/** Vendor directory: public listings, the vendor dashboard and staff review. */
function vendorPaths() {
  const pub = ["Vendors"];
  const dash = ["Vendor dashboard"];
  const staff = ["Vendor admin"];
  const body = (schema) => ({ requestBody: json(jsonSchema(schema instanceof z.ZodType ? schema : z.object(schema))) });
  const upload = { requestBody: { content: { "multipart/form-data": { schema: { type: "object", required: ["image", "alt"], properties: { image: { type: "string", format: "binary" }, alt: { type: "string" } } } } } } };
  const r = (tags, summary, extra = {}, responses = { 200: ok({ type: "object" }), ...E }) => ({ tags, summary, security: bearer, ...extra, responses });
  const gone = { 204: { description: "Deleted" }, ...E };
  const id = [p("id")];
  const dish = [p("id"), p("dishId")];
  return {
    "/vendors": {
      get: {
        tags: pub,
        summary: "Approved listings. avoid annotates each dish against allergens; hideDeclaring keeps only vendors with a dish that does not declare them (not a guarantee they are absent)",
        parameters: [q("q"), q("dish"), q("type", { type: "string", enum: VENDOR_TYPES }), q("country", undefined, "ISO 3166-1 alpha-2"), q("city"), q("avoid", undefined, "Comma-separated allergen slugs"), q("hideDeclaring", { type: "boolean" }), q("identity", { type: "string", enum: ["verified", "not_verified"] }), q("claims", { type: "string", enum: ["checked"] }), q("featured", { type: "boolean" }), q("sort", { type: "string", enum: ["recommended", "name", "updated"] }), ...page],
        responses: { 200: list(ref("VendorCard")), 400: E[400] },
      },
    },
    "/vendors/facets": { get: { tags: pub, summary: "Countries, cities (for one country) and vendor types with public listings", parameters: [q("country")], responses: { 200: ok({ type: "object" }) } } },
    "/vendors/{slug}": { get: { tags: pub, summary: "One listing with dishes. Owners and staff can preview listings that are not public", parameters: [p("slug"), q("avoid")], responses: { 200: ok(ref("Vendor")), 404: E[404] } } },
    "/vendors/{slug}/feedback": {
      get: { tags: pub, summary: "Published customer feedback with the business's responses; meta.mine is the viewer's own", parameters: [p("slug"), ...page], responses: { 200: list({ type: "object" }), 404: E[404] } },
      post: r(pub, "Leave feedback (one per person per listing; not on your own listing)", { parameters: [p("slug")], ...body(v.feedbackBody) }, { 201: ok({ type: "object" }), ...E, 409: err("Already left feedback") }),
    },
    "/vendors/feedback/{id}": { put: r(pub, "Edit your feedback", { parameters: id, ...body(v.feedbackUpdateBody) }), delete: r(pub, "Delete your feedback", { parameters: id }, gone) },
    "/vendors/{slug}/reports": { post: r(pub, "Report wrong or harmful information. Allergic-reaction reports are high priority", { parameters: [p("slug")], ...body(v.reportBody) }, { 201: ok({ type: "object" }), ...E, 409: err("You already have an open report about this") }) },

    "/vendor-dashboard/vendors": {
      get: r(dash, "Your businesses with listing status and feedback awaiting a response"),
      post: r(dash, "Register a business (creates a private draft; needs a confirmed email)", body(v.registerBody), { 201: ok({ type: "object" }), ...E, 409: err("Too many businesses") }),
    },
    "/vendor-dashboard/vendors/{id}": {
      get: r(dash, "Your listing with status, identity request and dishes (owner or vendor:manage_any)", { parameters: id }),
      patch: r(dash, "Edit business details (send the version you loaded). Text calling food allergen-free or safe is rejected", { parameters: id, ...body(v.updateDetailsBody) }, { 200: ok({ type: "object" }), ...E, 409: err("Version conflict") }),
      delete: r(dash, "Delete the listing, its dishes, images and feedback", { parameters: id }, gone),
    },
    "/vendor-dashboard/vendors/{id}/submit": { post: r(dash, "Submit for review after accepting the declaration", { parameters: id, ...body(v.submitBody) }, { 200: ok({ type: "object" }), ...E, 409: err("Wrong state"), 422: err("Listing incomplete") }) },
    "/vendor-dashboard/vendors/{id}/withdraw": { post: r(dash, "Take a pending or published listing out of public view", { parameters: id }) },
    "/vendor-dashboard/vendors/{id}/identity": { post: r(dash, "Ask for business identity verification", { parameters: id, ...body(v.identityRequestBody) }) },
    "/vendor-dashboard/vendors/{id}/dishes": { post: r(dash, "Add a dish or product", { parameters: id, ...body(v.createDishBody) }, { 201: ok(ref("VendorDish")), ...E }) },
    "/vendor-dashboard/vendors/{id}/dishes/{dishId}": {
      patch: r(dash, "Edit a dish (send its version). Changing contents resets a staff check", { parameters: dish, ...body(v.updateDishBody) }),
      delete: r(dash, "Delete a dish", { parameters: dish }, gone),
    },
    "/vendor-dashboard/vendors/{id}/dishes/{dishId}/claims-check": { post: r(dash, "Ask staff to check this dish's ingredient and allergen statement", { parameters: dish }) },
    "/vendor-dashboard/vendors/{id}/dishes/{dishId}/image": { put: r(dash, "Set the dish photo (JPEG, PNG or WebP, 8 MB max; re-encoded)", { parameters: dish, ...upload }), delete: r(dash, "Remove the dish photo", { parameters: dish }) },
    "/vendor-dashboard/vendors/{id}/images": { post: r(dash, "Add a business image (max 10; the first is the cover)", { parameters: id, ...upload }, { 201: ok({ type: "object" }), ...E, 409: err("Too many images"), 413: err("Too large"), 415: err("Not an image") }) },
    "/vendor-dashboard/vendors/{id}/images/{imageId}": { patch: r(dash, "Edit alt text or make the cover", { parameters: [p("id"), p("imageId")], ...body(v.imageUpdateBody) }), delete: r(dash, "Remove an image", { parameters: [p("id"), p("imageId")] }) },
    "/vendor-dashboard/vendors/{id}/feedback": { get: { tags: dash, summary: "All feedback on your listing, including hidden items with the moderator's reason", security: bearer, parameters: [p("id"), q("awaiting", { type: "boolean" }), ...page], responses: { 200: list({ type: "object" }), ...E } } },
    "/vendor-dashboard/vendors/{id}/feedback/{feedbackId}/response": {
      put: r(dash, "Respond publicly to feedback (or edit the response)", { parameters: [p("id"), p("feedbackId")], ...body(v.responseBody) }),
      delete: r(dash, "Remove your response", { parameters: [p("id"), p("feedbackId")] }, gone),
    },

    "/admin/vendors/export.csv": { get: { tags: staff, summary: "Export listings as CSV (same filters as the list; audited)", security: bearer, parameters: [q("q"), q("status"), q("identity"), q("claims"), q("featured"), q("type"), q("country")], responses: { 200: csv, ...E } } },
    "/admin/vendors": { get: { tags: staff, summary: "Listings for review (vendor:verify, vendor:verify_claims or vendor:manage_any)", security: bearer, parameters: [q("q"), q("status"), q("identity"), q("claims", { type: "string", enum: ["check_requested", "changed_after_check", "disputed"] }), q("featured"), q("type"), q("country"), ...page], responses: { 200: list({ type: "object" }), ...E } } },
    "/admin/vendors/summary": { get: r(staff, "Queue counts: pending listings, identity requests, claim checks, open reports, featured") },
    "/admin/vendors/reports": { get: { tags: staff, summary: "Reports, high priority first (vendor:verify)", security: bearer, parameters: [q("status"), q("reason"), q("vendor"), ...page], responses: { 200: list({ type: "object" }), ...E } } },
    "/admin/vendors/reports/{id}": { patch: r(staff, "Update or close a report (closing needs notes)", { parameters: id, ...body(v.reportUpdateBody) }) },
    "/admin/vendors/feedback/{id}/moderation": { post: r(staff, "Hide or restore feedback (vendor:verify)", { parameters: id, ...body(v.moderateFeedbackBody) }) },
    "/admin/vendors/{id}": { get: r(staff, "Full listing with staff notes, readiness, reports and history", { parameters: id }) },
    "/admin/vendors/{id}/feedback": { get: { tags: staff, summary: "All feedback on a listing", security: bearer, parameters: [p("id"), ...page], responses: { 200: list({ type: "object" }), ...E } } },
    "/admin/vendors/{id}/listing": { post: r(staff, "Approve, reject, suspend or reinstate (vendor:verify). Reasons are shown to the owner", { parameters: id, ...body(v.listingActionBody) }, { 200: ok({ type: "object" }), ...E, 409: err("Wrong state or version"), 422: err("Listing incomplete") }) },
    "/admin/vendors/{id}/identity": { post: r(staff, "Verify, reject or reset business identity (vendor:verify). Does not affect dish claims", { parameters: id, ...body(v.identityActionBody) }) },
    "/admin/vendors/{id}/dishes/{dishId}/claims": { post: r(staff, "Verify (vendor:verify_claims), dispute or reset a dish's ingredient and allergen statement. Does not affect identity", { parameters: dish, ...body(v.claimsActionBody) }) },
    "/admin/vendors/{id}/featured": { put: r(staff, "Feature or unfeature an approved listing (vendor:manage_any)", { parameters: id, ...body(v.featureBody) }) },
    "/admin/vendors/{id}/notes": { put: r(staff, "Staff-only notes (vendor:verify)", { parameters: id, ...body(v.staffNotesBody) }) },
  };
}

/** Community Q&A, its AI tools, notifications and moderation. */
function platformAdminPaths() {
  const tags = ["Admin"];
  const id = [p("id")];
  return {
    "/admin/dashboard": { get: { tags, summary: "Live counts from the database for the blocks your role may see, plus daily series (default: last 30 days)", security: bearer, parameters: range, responses: { 200: ok({ type: "object" }), 401: E[401], 403: E[403] } } },
    "/admin/dashboard/report.csv": { get: { tags, summary: "Daily report as CSV (analytics:view): registrations, AI analyses and cost, community, vendors, feedback", security: bearer, parameters: range, responses: { 200: csv, 401: E[401], 403: E[403] } } },
    "/admin/reports": { get: { tags, summary: "Community and vendor reports in one list (each source needs its own permission)", security: bearer, parameters: [q("source", { type: "string", enum: ["all", "community", "vendor"] }), q("status", { type: "string", enum: ["active", "any", "open", "in_review", "resolved", "dismissed"] }), q("priority"), ...range, ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
    "/admin/reports/export.csv": { get: { tags, summary: "Export reports as CSV", security: bearer, parameters: [q("source"), q("status"), q("priority"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
    "/admin/feedback": { get: { tags, summary: "User feedback (feedback:manage)", security: bearer, parameters: [q("q"), q("status"), q("category"), ...range, ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
    "/admin/feedback/export.csv": { get: { tags, summary: "Export user feedback as CSV", security: bearer, parameters: [q("q"), q("status"), q("category"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
    "/admin/feedback/bulk": { post: { tags, summary: "Set the status of up to 100 feedback items", security: bearer, requestBody: json({ type: "object", required: ["ids", "status"], properties: { ids: { type: "array", items: { type: "string" } }, status: { type: "string", enum: ["new", "in_review", "resolved", "dismissed"] } } }), responses: { 200: ok({ type: "object" }), ...E } } },
    "/admin/feedback/{id}": {
      patch: { tags, summary: "Update status or staff notes", security: bearer, parameters: id, requestBody: json({ type: "object", properties: { status: { type: "string" }, staffNotes: { type: "string" } } }), responses: { 200: ok({ type: "object" }), ...E } },
      delete: { tags, summary: "Delete a feedback item", security: bearer, parameters: id, responses: { 204: { description: "Deleted" }, ...E } },
    },
    "/admin/announcements": {
      get: { tags, summary: "Announcements sent (notification:send)", security: bearer, parameters: page, responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } },
      post: { tags, summary: "Send an in-app announcement to everyone, some roles or chosen members (members who muted announcements are skipped)", security: bearer, requestBody: json({ type: "object", required: ["title", "audience"], properties: { title: { type: "string" }, body: { type: "string" }, link: { type: "string" }, audience: { type: "object", properties: { type: { type: "string", enum: ["all", "roles", "users"] }, roles: { type: "array", items: { type: "string" } }, users: { type: "array", items: { type: "string" } } } } } }), responses: { 201: ok({ type: "object" }), ...E } },
    },
    "/admin/announcements/preview": { post: { tags, summary: "How many members an audience reaches", security: bearer, requestBody: json({ type: "object", properties: { audience: { type: "object" } } }), responses: { 200: ok({ type: "object", properties: { recipients: { type: "integer" } } }), ...E } } },
    "/admin/announcements/{id}": { delete: { tags, summary: "Withdraw an announcement from every inbox", security: bearer, parameters: id, responses: { 200: ok({ type: "object" }), ...E, 409: err("Already withdrawn") } } },
    "/admin/settings": {
      get: { tags, summary: "Platform settings (settings:view)", security: bearer, responses: { 200: ok({ type: "object" }), 401: E[401], 403: E[403] } },
      put: { tags, summary: "Change platform settings (super admin: system:configure). Send the version you loaded; audited with before and after values.", security: bearer, requestBody: json({ type: "object" }), responses: { 200: ok({ type: "object" }), ...E, 409: err("Version conflict") } },
    },
    "/settings/public": { get: { tags: ["Platform"], summary: "Site-wide announcement and which features are open", responses: { 200: ok({ type: "object" }) } } },
    "/feedback": { post: { tags: ["Platform"], summary: "Send feedback about the site (members and visitors)", security: [{}, ...bearer], requestBody: json({ type: "object", required: ["category", "message"], properties: { category: { type: "string" }, message: { type: "string" }, page: { type: "string" }, email: { type: "string" } } }), responses: { 201: ok({ type: "object" }), 400: E[400], 429: err("Too many submissions") } } },
  };
}

function personalPaths() {
  const tags = ["Personal dashboard"];
  const body = (shape) => json(jsonSchema(shape));
  const typeParams = [p("type", "dish, ingredient or vendor"), p("id")];
  const profile = {
    type: "object",
    properties: {
      entries: { type: "array", items: { type: "object", properties: { allergen: { type: "string" }, name: { type: "string" }, severity: { type: "string", enum: ["not_specified", "mild", "moderate", "severe"] }, reactionNotes: { type: "string" } } } },
      emergencyNotes: { type: "string" },
      carriesAdrenaline: { type: ["boolean", "null"] },
      healthDetailsConsent: { type: "boolean" },
      notice: { type: "string" },
    },
  };
  return {
    "/users/me/dashboard": { get: { tags, summary: "Counts and recent activity for your dashboard", security: bearer, responses: { 200: ok({ type: "object" }), 401: E[401] } } },
    "/users/me/allergy-profile": {
      get: { tags, summary: "Your allergy profile (private; self-reported, not a diagnosis)", security: bearer, responses: { 200: ok(profile), 401: E[401] } },
      put: {
        tags,
        summary: "Replace your allergy profile. Severity, notes and adrenaline need healthDetailsConsent: true; false removes them.",
        security: bearer,
        requestBody: body(allergyProfileBody),
        responses: { 200: ok(profile), 400: E[400], 401: E[401], 422: err("Consent required for health details") },
      },
      delete: { tags, summary: "Delete your allergy profile and its health details", security: bearer, responses: { 204: { description: "Deleted" }, 401: E[401] } },
    },
    "/users/me/saved": { get: { tags, summary: "Saved dishes, ingredients or favourite vendors, with matches against your allergy profile", security: bearer, parameters: [q("type", { type: "string", enum: ["dish", "ingredient", "vendor"] }), ...page], responses: { 200: list({ type: "object" }), 400: E[400], 401: E[401] } } },
    "/users/me/saved/ids": { get: { tags, summary: "Ids of everything of one type you saved", security: bearer, parameters: [q("type", { type: "string", enum: ["dish", "ingredient", "vendor"] })], responses: { 200: ok({ type: "array", items: { type: "string" } }), 401: E[401] } } },
    "/users/me/saved/{type}/{id}": {
      put: { tags, summary: "Save a published dish or ingredient, or an approved vendor", security: bearer, parameters: typeParams, responses: { 200: ok({ type: "object", properties: { saved: { type: "boolean" } } }), ...E } },
      delete: { tags, summary: "Remove a saved item", security: bearer, parameters: typeParams, responses: { 200: ok({ type: "object", properties: { saved: { type: "boolean" } } }), ...E } },
    },
    "/admin/users/{id}/personal-data": {
      post: {
        tags: ["Admin"],
        summary: "View a member's personal data for support (user:manage, members ranked below you). The reason is recorded in the audit log.",
        security: bearer,
        parameters: [p("id")],
        requestBody: body(adminPersonalDataBody),
        responses: { 200: ok({ type: "object" }), ...E },
      },
    },
  };
}

function communityPaths() {
  const tags = ["Community"];
  const mod = ["Community moderation"];
  const body = (shape) => json(jsonSchema(shape instanceof z.ZodType ? shape : z.object(shape)));
  const ai503 = { 429: err("Rate limited"), 503: err("AI not configured, unavailable or over the daily cost cap") };
  const postParams = [p("type", "question, answer or comment"), p("id")];
  return {
    "/questions": {
      get: {
        tags,
        summary: "List discussions (published only; `mine` adds your held and rejected posts)",
        parameters: [q("q"), q("language"), q("category"), q("dish", undefined, "Dish slug"), q("ingredient", undefined, "Ingredient slug"), q("allergen", undefined, "Allergen slug"), q("author", undefined, "Member id"), q("sort", { type: "string", enum: ["latest", "trending", "active", "unanswered", "top"] }), q("saved", { type: "boolean" }), q("mine", { type: "boolean" }), ...page],
        responses: { 200: list(ref("QuestionSummary")), 400: E[400], 401: err("saved or mine without signing in") },
      },
      post: { tags, summary: "Ask a question. Screened: safety claims, dangerous myths and links are held for approval (status pending).", security: bearer, requestBody: body(cv.questionBody), responses: { 201: ok(ref("Question")), ...E, 403: err("Email not confirmed or suspended from the community") } },
    },
    "/questions/{id}": {
      get: { tags, summary: "A discussion with a page of answers and their comments", parameters: [p("id"), q("answerSort", { type: "string", enum: ["helpful", "oldest", "newest"] }), ...page], responses: { 200: list(ref("Question")), 404: E[404] } },
      patch: { tags, summary: "Edit your question (re-screened; a rejected question goes back for approval)", security: bearer, parameters: [p("id")], requestBody: body(cv.questionPatchBody), responses: { 200: ok(ref("Question")), ...E, 409: err("Removed by a moderator") } },
      delete: { tags, summary: "Delete your question", security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, ...E } },
    },
    "/questions/{id}/answers": { post: { tags, summary: "Answer a question (screened like questions)", security: bearer, parameters: [p("id")], requestBody: body(cv.answerBody), responses: { 201: ok(ref("Answer")), ...E, 409: err("Discussion locked or not published") } } },
    "/questions/{id}/save": {
      put: { tags, summary: "Save a discussion", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object", properties: { saved: { type: "boolean" } } }), ...E } },
      delete: { tags, summary: "Unsave a discussion", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object", properties: { saved: { type: "boolean" } } }), ...E } },
    },
    "/questions/{id}/ai-suggestion": { post: { tags: ["AI"], summary: "Generate an AI answer grounded in the database, in the question's language. Labelled AI-generated, not medical advice; kept for 24 hours so it can be shared.", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object" }), 401: E[401], 404: E[404], ...ai503 } } },
    "/questions/{id}/ai-suggestions/{suggestionId}/share": { post: { tags: ["AI"], summary: "Post your generated suggestion, unchanged, as an AI-labelled answer (one AI answer per discussion)", security: bearer, parameters: [p("id"), p("suggestionId")], responses: { 201: ok(ref("Answer")), ...E, 409: err("Already shared, or the discussion already has an AI answer") } } },
    "/answers/{id}": {
      patch: { tags, summary: "Edit your answer (AI answers can't be edited)", security: bearer, parameters: [p("id")], requestBody: body(cv.answerBody), responses: { 200: ok(ref("Answer")), ...E, 409: err("AI answer or removed by a moderator") } },
      delete: { tags, summary: "Delete your answer", security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, ...E } },
    },
    "/answers/{id}/like": {
      put: { tags, summary: "Mark an answer helpful (not your own)", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object", properties: { liked: { type: "boolean" }, likeCount: { type: "integer" } } }), ...E } },
      delete: { tags, summary: "Remove your helpful vote", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object" }), ...E } },
    },
    "/answers/{id}/comments": { post: { tags, summary: "Comment on an answer", security: bearer, parameters: [p("id")], requestBody: body(cv.commentBody), responses: { 201: ok(ref("Comment")), ...E, 409: err("Locked or not published") } } },
    "/comments/{id}": {
      patch: { tags, summary: "Edit your comment", security: bearer, parameters: [p("id")], requestBody: body(cv.commentBody), responses: { 200: ok(ref("Comment")), ...E } },
      delete: { tags, summary: "Delete your comment", security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, ...E } },
    },
    "/community/reports": { post: { tags, summary: "Report a question, answer, comment or member. Dangerous misinformation reports show a public 'under review' warning; three reporters take a post out of view until reviewed.", security: bearer, requestBody: body(cv.reportBody), responses: { 201: ok({ type: "object" }), ...E, 409: err("Already reported") } } },
    "/community/reports/mine": { get: { tags, summary: "Your reports and their status", security: bearer, parameters: page, responses: { 200: list(ref("CommunityReport")), 401: E[401] } } },
    "/community/users/{id}": { get: { tags, summary: "Public member profile: name, bio, staff badge, contribution counts, recent posts", parameters: [p("id")], responses: { 200: ok({ type: "object" }), 404: E[404] } } },
    "/community/users/{id}/activity": { get: { tags, summary: "A member's published questions or answers", parameters: [p("id"), q("type", { type: "string", enum: ["questions", "answers"] }), ...page], responses: { 200: list({ type: "object" }), 404: E[404] } } },
    "/community/screen": { post: { tags, summary: "Preview automatic screening of a draft (no AI): flags, and which would hold the post", requestBody: body(cv.screenBody), responses: { 200: ok({ type: "object", properties: { flags: { type: "array", items: ref("ScreeningFlag") }, hold: { type: "array", items: { type: "string" } } } }), 400: E[400] } } },
    "/community/ai/explain": { post: { tags: ["AI"], summary: "Explain a food term: database matches always; an AI explanation for signed-in users when AI is configured", security: [{}, ...bearer], requestBody: body(cv.explainBody), responses: { 200: ok({ type: "object" }), 400: E[400], 429: err("Rate limited") } } },
    "/community/ai/translate": { post: { tags: ["AI"], summary: "AI translation of a post, labelled and cached until the post is edited", security: bearer, requestBody: body(cv.translateBody), responses: { 200: ok({ type: "object" }), ...E, ...ai503 } } },
    "/community/ai/review": { post: { tags: ["AI"], summary: "Highlight uncertain food-safety claims in a draft: automatic screening plus an AI review when configured", security: bearer, requestBody: body(cv.reviewBody), responses: { 200: ok({ type: "object" }), ...E, 429: err("Rate limited") } } },
    "/notifications": { get: { tags: ["Notifications"], summary: "Your notifications, newest first; meta.unread counts unread ones", security: bearer, parameters: [q("unread", { type: "boolean" }), ...page], responses: { 200: list(ref("Notification")), 401: E[401] } } },
    "/notifications/unread-count": { get: { tags: ["Notifications"], summary: "Number of unread notifications", security: bearer, responses: { 200: ok({ type: "object", properties: { unread: { type: "integer" } } }), 401: E[401] } } },
    "/notifications/read": { post: { tags: ["Notifications"], summary: "Mark notifications read: { ids } or { all: true }", security: bearer, requestBody: json(jsonSchema(readBody)), responses: { 200: ok({ type: "object" }), 400: E[400], 401: E[401] } } },
    "/notifications/preferences": {
      get: { tags: ["Notifications"], summary: "Which optional notifications are on", security: bearer, responses: { 200: ok({ type: "object" }), 401: E[401] } },
      put: { tags: ["Notifications"], summary: "Switch optional notifications on or off (moderation, report and standing notices are always sent)", security: bearer, requestBody: json(jsonSchema(preferencesBody)), responses: { 200: ok({ type: "object" }), 400: E[400], 401: E[401] } },
    },
    "/notifications/push-devices": {
      put: {
        tags: ["Notifications"],
        summary: "Register this phone's FCM token for push notifications, tied to the current session (signing out stops pushes). pushConfigured says whether the server can send push at all.",
        security: bearer,
        requestBody: json(jsonSchema(pushDeviceBody)),
        responses: { 200: ok({ type: "object", properties: { registered: { type: "boolean" }, pushConfigured: { type: "boolean" } } }), 400: E[400], 401: E[401] },
      },
      delete: { tags: ["Notifications"], summary: "Stop push notifications to this phone", security: bearer, requestBody: json(jsonSchema(pushDeviceRemoveBody)), responses: { 204: { description: "Removed" }, 400: E[400], 401: E[401] } },
    },
    "/notifications/{id}": { delete: { tags: ["Notifications"], summary: "Delete one of your notifications", security: bearer, parameters: [p("id")], responses: { 204: { description: "Deleted" }, 404: E[404] } } },
    "/admin/community/bulk": { post: { tags: mod, summary: "Approve, reject, remove or restore up to 50 posts of one type; each is handled as a single decision", security: bearer, requestBody: json({ type: "object", required: ["type", "ids", "action"], properties: { type: { type: "string", enum: ["question", "answer", "comment"] }, ids: { type: "array", items: { type: "string" } }, action: { type: "string", enum: ["approve", "reject", "hide", "restore"] }, reason: { type: "string" } } }), responses: { 200: ok(bulkResult), ...E } } },
    "/admin/community/questions/export.csv": { get: { tags: mod, summary: "Export questions as CSV (titles, status, counts; no answer text)", security: bearer, parameters: [q("status"), q("q"), ...range], responses: { 200: csv, 401: E[401], 403: E[403] } } },
    "/admin/community/summary": { get: { tags: mod, summary: "Counts for the moderation queues (moderation:manage)", security: bearer, responses: { 200: ok({ type: "object" }), 401: E[401], 403: E[403] } } },
    "/admin/community/queue": { get: { tags: mod, summary: "Held, safety-flagged, hidden or rejected posts of one type", security: bearer, parameters: [q("type", { type: "string", enum: ["question", "answer", "comment"] }), q("view", { type: "string", enum: ["pending", "safety", "hidden", "rejected"] }), q("q"), ...page], responses: { 200: list(ref("ModerationPost")), 401: E[401], 403: E[403] } } },
    "/admin/community/posts/{type}/{id}": {
      get: { tags: mod, summary: "A post with its revisions, reports and the author's standing", security: bearer, parameters: postParams, responses: { 200: ok(ref("ModerationPost")), ...E } },
      patch: { tags: mod, summary: "Edit a post; the reason is shown to the author and the previous text is kept", security: bearer, parameters: postParams, requestBody: body(cv.moderatorEditBody), responses: { 200: ok(ref("ModerationPost")), ...E } },
    },
    "/admin/community/posts/{type}/{id}/moderate": { post: { tags: mod, summary: "approve, reject (reason), hide (reason), restore, lock or unlock. Closes the post's open reports and notifies the author.", security: bearer, parameters: postParams, requestBody: body(cv.moderateBody), responses: { 200: ok(ref("ModerationPost")), ...E, 409: err("Not allowed from the current status") } } },
    "/admin/community/posts/{type}/{id}/safety": { post: { tags: mod, summary: "Flag a post as possible dangerous allergy misinformation (public note required), or clear the warning", security: bearer, parameters: postParams, requestBody: body(cv.safetyBody), responses: { 200: ok(ref("ModerationPost")), ...E } } },
    "/admin/community/reports": { get: { tags: mod, summary: "Reports, high priority first", security: bearer, parameters: [q("status", { type: "string", enum: ["active", "open", "in_review", "resolved", "dismissed"] }), q("priority"), q("reason"), q("targetType"), ...page], responses: { 200: list(ref("CommunityReport")), 401: E[401], 403: E[403] } } },
    "/admin/community/reports/{id}": { patch: { tags: mod, summary: "Update a report; notes are required to resolve or dismiss. The reporter is told.", security: bearer, parameters: [p("id")], requestBody: body(cv.reportUpdateBody), responses: { 200: ok(ref("CommunityReport")), ...E } } },
    "/admin/community/members": { get: { tags: mod, summary: "Members, by default only those premoderated or suspended", security: bearer, parameters: [q("q"), q("standing", { type: "string", enum: ["restricted", "all"] }), ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
    "/admin/community/members/{id}": { get: { tags: mod, summary: "A member's standing, post counts, reports against them and moderation history", security: bearer, parameters: [p("id")], responses: { 200: ok({ type: "object" }), ...E } } },
    "/admin/community/members/{id}/standing": { put: { tags: mod, summary: "Premoderate or suspend a member from the community (optionally until a date), or lift it. Only members ranked below you.", security: bearer, parameters: [p("id")], requestBody: body(cv.standingBody), responses: { 200: ok({ type: "object" }), ...E } } },
    "/admin/community/log": { get: { tags: mod, summary: "Moderation audit log (community.* actions)", security: bearer, parameters: [q("action"), q("user"), ...page], responses: { 200: list({ type: "object" }), 401: E[401], 403: E[403] } } },
  };
}
