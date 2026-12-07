import mongoose from "mongoose";
import {
  ALLERGEN_DECLARATION,
  CLAIM_METHODS,
  CLAIM_STATUSES,
  IDENTITY_METHODS,
  IDENTITY_STATUSES,
  LINK_TYPES,
  LISTING_STATUSES,
  SERVICES,
  SHARED_EQUIPMENT,
  VENDOR_TYPES,
} from "./vendor.constants.js";

const { ObjectId } = mongoose.Schema.Types;

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    key: { type: String, required: true },
    alt: { type: String, trim: true, maxlength: 300, required: true },
    width: Number,
    height: Number,
  },
  { _id: true },
);

const vendorSchema = new mongoose.Schema(
  {
    owner: { type: ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, unique: true, maxlength: 100 },
    type: { type: String, enum: VENDOR_TYPES, required: true, index: true },
    tagline: { type: String, trim: true, maxlength: 160, default: "" },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    cuisines: [{ type: String, trim: true, maxlength: 60 }],
    services: [{ type: String, enum: SERVICES }],

    // Location. City is always public; the street address is shown only when showAddress is true
    // (home cooks usually trade from home, so it defaults to hidden for them).
    country: { type: String, uppercase: true, maxlength: 2, default: null, index: true },
    city: { type: String, trim: true, maxlength: 80, required: true },
    cityKey: { type: String, maxlength: 80, index: true },
    address: {
      line1: { type: String, trim: true, maxlength: 160, default: "" },
      line2: { type: String, trim: true, maxlength: 160, default: "" },
      area: { type: String, trim: true, maxlength: 80, default: "" },
      postalCode: { type: String, trim: true, maxlength: 20, default: "" },
      directions: { type: String, trim: true, maxlength: 300, default: "" },
    },
    showAddress: { type: Boolean, default: true },

    contact: {
      phone: { type: String, trim: true, maxlength: 40, default: "" },
      whatsapp: { type: String, trim: true, maxlength: 40, default: "" },
      email: { type: String, trim: true, lowercase: true, maxlength: 200, default: "" },
      notes: { type: String, trim: true, maxlength: 300, default: "" },
    },
    links: [{ _id: false, type: { type: String, enum: LINK_TYPES, required: true }, url: { type: String, required: true, maxlength: 300 } }],

    // Weekly hours in the vendor's local time. closes < opens means the period runs past midnight.
    hours: [{ _id: false, day: { type: Number, min: 0, max: 6, required: true }, opens: { type: String, required: true }, closes: { type: String, required: true } }],
    hoursNote: { type: String, trim: true, maxlength: 300, default: "" },

    // Kitchen-wide allergen handling, as stated by the vendor.
    kitchen: {
      allergensHandled: [{ type: ObjectId, ref: "Allergen" }],
      sharedEquipment: [{ type: String, enum: SHARED_EQUIPMENT }],
      crossContactNotes: { type: String, trim: true, maxlength: 2000, default: "" },
      allergyPractices: { type: String, trim: true, maxlength: 2000, default: "" },
    },

    images: { type: [imageSchema], default: [] },

    listing: {
      status: { type: String, enum: LISTING_STATUSES, default: "draft", index: true },
      reason: { type: String, trim: true, maxlength: 2000, default: "" }, // rejection or suspension reason, shown to the owner
      submittedAt: { type: Date, default: null },
      reviewedAt: { type: Date, default: null },
      reviewedBy: { type: ObjectId, ref: "User", default: null },
      approvedAt: { type: Date, default: null },
      termsVersion: { type: String, default: null },
      termsAcceptedAt: { type: Date, default: null },
      migrationNote: { type: String, default: "" },
    },

    identity: {
      status: { type: String, enum: IDENTITY_STATUSES, default: "not_requested", index: true },
      legalName: { type: String, trim: true, maxlength: 200, default: "" },
      registrationNumber: { type: String, trim: true, maxlength: 80, default: "" },
      registrationAuthority: { type: String, trim: true, maxlength: 160, default: "" },
      contactName: { type: String, trim: true, maxlength: 120, default: "" },
      contactRole: { type: String, trim: true, maxlength: 80, default: "" },
      applicantNotes: { type: String, trim: true, maxlength: 1000, default: "" },
      requestedAt: { type: Date, default: null },
      method: { type: String, enum: [...IDENTITY_METHODS, null], default: null },
      decidedAt: { type: Date, default: null },
      decidedBy: { type: ObjectId, ref: "User", default: null },
      reason: { type: String, trim: true, maxlength: 2000, default: "" }, // shown to the owner when rejected
      staffNotes: { type: String, trim: true, maxlength: 2000, default: "" }, // never shown to the owner
    },

    featured: {
      active: { type: Boolean, default: false, index: true },
      order: { type: Number, default: 0 },
      until: { type: Date, default: null },
      note: { type: String, trim: true, maxlength: 300, default: "" },
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
    },

    staffNotes: { type: String, trim: true, maxlength: 4000, default: "" },

    // Denormalised from the dishes by refreshVendorIndex(); never written directly.
    dishCount: { type: Number, default: 0 },
    checkedDishCount: { type: Number, default: 0 },
    dishText: { type: String, default: "", select: false },
    searchText: { type: String, default: "", select: false },
  },
  { timestamps: true },
);
vendorSchema.index({ "listing.status": 1, country: 1, cityKey: 1 });
vendorSchema.index({ "listing.status": 1, updatedAt: -1 });
vendorSchema.index({ createdAt: -1 });

const vendorDishSchema = new mongoose.Schema(
  {
    vendor: { type: ObjectId, ref: "Vendor", required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    section: { type: String, trim: true, maxlength: 60, default: "" },
    price: { type: String, trim: true, maxlength: 40, default: "" },
    available: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    // Optional link to the knowledge base, used to show what this dish usually contains.
    dish: { type: ObjectId, ref: "Dish", default: null },
    image: { type: imageSchema, default: null },

    ingredients: [
      {
        _id: false,
        name: { type: String, required: true, trim: true, maxlength: 120 },
        ingredient: { type: ObjectId, ref: "Ingredient", default: null },
        notes: { type: String, trim: true, maxlength: 200, default: "" },
      },
    ],
    ingredientListComplete: { type: Boolean, default: false },

    allergenDeclaration: { type: String, enum: ALLERGEN_DECLARATION, default: "not_provided" },
    allergens: [
      {
        _id: false,
        allergen: { type: ObjectId, ref: "Allergen", required: true },
        level: { type: String, enum: ["contains", "may_contain"], default: "contains" },
        note: { type: String, trim: true, maxlength: 200, default: "" },
      },
    ],
    allergenNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    crossContactNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    declaredAt: { type: Date, default: null },
    declaredBy: { type: ObjectId, ref: "User", default: null },

    // Staff check of this dish's ingredient and allergen statement. Reset by any change to it.
    claims: {
      status: { type: String, enum: CLAIM_STATUSES, default: "vendor_declared" },
      method: { type: String, enum: [...CLAIM_METHODS, null], default: null },
      publicNote: { type: String, trim: true, maxlength: 500, default: "" },
      staffNotes: { type: String, trim: true, maxlength: 2000, default: "" },
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
      checkRequestedAt: { type: Date, default: null },
      changedAfterCheck: { type: Boolean, default: false },
    },
  },
  { timestamps: true },
);
vendorDishSchema.index({ vendor: 1, order: 1 });
vendorDishSchema.index({ "claims.status": 1, "claims.checkRequestedAt": 1 });
vendorDishSchema.index({ "allergens.allergen": 1 });

export const Vendor = mongoose.models.Vendor ?? mongoose.model("Vendor", vendorSchema);
export const VendorDish = mongoose.models.VendorDish ?? mongoose.model("VendorDish", vendorDishSchema);
