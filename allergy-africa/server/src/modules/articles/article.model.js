import mongoose from "mongoose";
import { editorialFields } from "../content/verification.js";

const { ObjectId } = mongoose.Schema.Types;

export const ARTICLE_CATEGORIES = Object.freeze(["allergen_basics", "hidden_allergens", "eating_out", "cross_contact", "cooking", "language", "emergency"]);

/** Educational article. `body` is Markdown (rendered by the client without raw HTML). */
const articleSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, maxlength: 100 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    summary: { type: String, trim: true, maxlength: 600, default: "" },
    body: { type: String, maxlength: 50_000, default: "" },
    category: { type: String, enum: ARTICLE_CATEGORIES, default: "allergen_basics", index: true },
    language: { type: String, lowercase: true, maxlength: 15, default: "en" },
    allergens: [{ type: ObjectId, ref: "Allergen" }],
    dishes: [{ type: ObjectId, ref: "Dish" }],
    ingredients: [{ type: ObjectId, ref: "Ingredient" }],
    author: { type: ObjectId, ref: "User", default: null },
    authorName: { type: String, trim: true, maxlength: 120, default: "" },
    publishedAt: { type: Date, default: null },
    searchText: { type: String, default: "", select: false },
    ...editorialFields(),
  },
  { timestamps: true },
);
articleSchema.index({ status: 1, publishedAt: -1 });
articleSchema.index({ allergens: 1 });
articleSchema.index({ dishes: 1 });

export const EducationalArticle = mongoose.models.EducationalArticle ?? mongoose.model("EducationalArticle", articleSchema);
