import mongoose from "mongoose";
import { SAVED_TYPES } from "./personal.constants.js";

/** A dish, ingredient or vendor a member saved (vendors are shown as "favourite vendors"). */
const savedItemSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: SAVED_TYPES, required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
savedItemSchema.index({ user: 1, type: 1, target: 1 }, { unique: true });
savedItemSchema.index({ user: 1, type: 1, createdAt: -1 });
savedItemSchema.index({ type: 1, target: 1 });

export const SavedItem = mongoose.models.SavedItem ?? mongoose.model("SavedItem", savedItemSchema);
