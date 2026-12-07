import { WORLD_COUNTRIES } from "../../config/countries.js";
import { normalizeText } from "../../lib/text.js";
import { refreshVendorIndex } from "./vendor.dto.js";
import { Vendor, VendorDish } from "./vendor.model.js";

const KIND_TO_TYPE = { restaurant: "restaurant", market: "food_market", cook: "home_cook" };
const COUNTRY_BY_NAME = new Map(WORLD_COUNTRIES.flatMap((c) => [[normalizeText(c.name), c.code], [c.code.toLowerCase(), c.code]]));
COUNTRY_BY_NAME.set("ivory coast", "CI");
COUNTRY_BY_NAME.set("cote d'ivoire", "CI");
COUNTRY_BY_NAME.set("uk", "GB");
COUNTRY_BY_NAME.set("england", "GB");
COUNTRY_BY_NAME.set("usa", "US");
COUNTRY_BY_NAME.set("united states of america", "US");
COUNTRY_BY_NAME.set("drc", "CD");

/**
 * Upgrades vendor listings created before the vendor directory (Phase 7). Idempotent: only documents
 * still carrying the old `kind` field are changed.
 *
 *  - kind → type; free-text country → ISO code (unmatched countries leave the listing in draft).
 *  - The old one-line contact becomes contact notes.
 *  - Old listings were never reviewed, so they go to the review queue (pending), not straight to
 *    "approved". Hidden ones become drafts; suspended ones stay suspended.
 *  - The old verification field was never set through the API: a "verified" value is not trusted and
 *    becomes a pending identity check.
 *  - Dishes: an empty allergen list was ambiguous ("none" or "not filled in"), so it becomes
 *    "not provided"; listed allergens are kept as the vendor's declaration. Notes become allergen notes.
 */
export async function migrateVendors() {
  const vendors = Vendor.collection;
  const legacy = await vendors.find({ kind: { $exists: true } }).toArray();
  for (const v of legacy) {
    const code = COUNTRY_BY_NAME.get(normalizeText(v.country ?? "")) ?? null;
    const oldStatus = v.status ?? "active";
    let listing = oldStatus === "suspended" ? "suspended" : oldStatus === "hidden" ? "draft" : "pending";
    const notes = [`Listed before vendor review existed (status "${oldStatus}"); needs review.`];
    if (!code) {
      notes.push(`Country "${v.country}" was not recognised; the owner must choose it.`);
      if (listing === "pending") listing = "draft";
    }
    await vendors.updateOne(
      { _id: v._id },
      {
        $set: {
          type: KIND_TO_TYPE[v.kind] ?? "restaurant",
          country: code,
          cityKey: normalizeText(v.city ?? ""),
          showAddress: v.kind !== "cook",
          contact: { phone: "", whatsapp: "", email: "", notes: typeof v.contact === "string" ? v.contact.slice(0, 300) : "" },
          listing: { status: listing, reason: "", submittedAt: listing === "pending" ? v.updatedAt ?? new Date() : null, migrationNote: notes.join(" ") },
          identity: { status: v.verification?.status === "verified" ? "pending" : "not_requested", staffNotes: v.verification?.status === "verified" ? "Marked verified before Phase 7 with no recorded check; verify again." : "" },
        },
        $unset: { kind: "", status: "", verification: "" },
      },
    );
  }

  const dishes = VendorDish.collection;
  const legacyDishes = await dishes.find({ allergenDeclaration: { $exists: false } }).toArray();
  for (const d of legacyDishes) {
    await dishes.updateOne(
      { _id: d._id },
      {
        $set: {
          allergenDeclaration: (d.allergens ?? []).length ? "declared" : "not_provided",
          allergenNotes: d.notes ?? "",
          claims: { status: "vendor_declared" },
          available: true,
          ingredients: [],
          ingredientListComplete: false,
        },
        $unset: { notes: "" },
      },
    );
  }

  const indexes = await vendors.indexes().catch(() => []);
  for (const name of ["status_1_createdAt_-1", "status_1"]) if (indexes.some((i) => i.name === name)) await vendors.dropIndex(name);
  for (const v of legacy) await refreshVendorIndex(v._id);
  return { vendors: legacy.length, dishes: legacyDishes.length };
}
