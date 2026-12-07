import { normalizeText } from "../../lib/text.js";
import { clearGroundingCache } from "../ai/ai.grounding.js";
import { recomputeDishes } from "../content/recompute.js";
import { Dish } from "../dishes/dish.model.js";
import { DishTranslation } from "./dishTranslation.model.js";

/**
 * Language-tagged dish names live in DishTranslation (one record each, with its own review state).
 * Dish.localNames is the copy that dish pages, search and the AI checker read:
 *
 *  - syncDishLocalNames(dishId) rebuilds the tagged part of Dish.localNames from DishTranslation
 *    (rejected names are left out). Untagged names ("Bambara" with no language code) stay as they are.
 *  - syncTranslationsFromDish(dish, previous) mirrors names an editor added or removed in the dish
 *    CMS into DishTranslation, then rebuilds.
 *
 * Every rebuild bumps the dish's version, so an editor with the dish open gets a version conflict
 * instead of overwriting a name added in the hub.
 */
const nameKey = (language, text) => `${language}|${normalizeText(text)}`;

export async function syncDishLocalNames(dishId) {
  const dish = await Dish.findById(dishId).select("localNames").lean();
  if (!dish) return;
  const translations = await DishTranslation.find({ dish: dishId, field: "name", "review.status": { $ne: "rejected" } })
    .populate({ path: "dialect", select: "name" })
    .sort({ createdAt: 1 })
    .lean();
  const tagged = new Map(translations.map((t) => [nameKey(t.language, t.text), { text: t.text, language: t.language, label: t.label || t.dialect?.name || null }]));
  const next = [];
  for (const l of dish.localNames ?? []) {
    if (!l.language) next.push({ text: l.text, language: null, label: l.label ?? null });
    else if (tagged.has(nameKey(l.language, l.text))) {
      next.push(tagged.get(nameKey(l.language, l.text)));
      tagged.delete(nameKey(l.language, l.text));
    }
  }
  next.push(...tagged.values());
  const same = JSON.stringify(next) === JSON.stringify((dish.localNames ?? []).map((l) => ({ text: l.text, language: l.language ?? null, label: l.label ?? null })));
  if (same) return;
  await Dish.updateOne({ _id: dishId }, { $set: { localNames: next }, $inc: { __v: 1 } });
  await recomputeDishes({ _id: dishId });
  clearGroundingCache();
}

export async function syncTranslationsFromDish(dish, previous, actor = null) {
  const tagged = (list) => new Map((list ?? []).filter((l) => l.language).map((l) => [nameKey(l.language, l.text), l]));
  const before = tagged(previous?.localNames);
  const after = tagged(dish.localNames);
  for (const [key, l] of after) {
    const normalized = normalizeText(l.text);
    if (!before.has(key)) {
      await DishTranslation.updateOne(
        { dish: dish._id, language: l.language, field: "name", normalized },
        { $setOnInsert: { text: l.text, label: l.label ?? null, origin: actor ? "human" : "imported", textBy: actor?._id ?? null, createdBy: actor?._id ?? null } },
        { upsert: true },
      );
    } else if ((before.get(key).label ?? null) !== (l.label ?? null)) {
      await DishTranslation.updateOne({ dish: dish._id, language: l.language, field: "name", normalized }, { $set: { label: l.label ?? null, updatedBy: actor?._id ?? null } });
    }
  }
  for (const [key, l] of before) {
    if (!after.has(key)) await DishTranslation.deleteOne({ dish: dish._id, language: l.language, field: "name", normalized: normalizeText(l.text) });
  }
  await syncDishLocalNames(dish._id);
}
