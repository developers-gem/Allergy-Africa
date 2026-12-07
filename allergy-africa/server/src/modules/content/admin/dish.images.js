import { randomBytes } from "node:crypto";
import { ApiError } from "../../../lib/ApiError.js";
import { processContentImage } from "../../../services/storage/image.js";
import { audit } from "../../audit/audit.model.js";
import { Dish } from "../../dishes/dish.model.js";
import { getRecord } from "./content.admin.service.js";

export const MAX_DISH_IMAGES = 12;
export const DISH_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

const log = (action, dish, actor, meta, ctx, details) =>
  audit(`content.${action}`, { actor: actor._id, ip: meta.ip, details: { entity: "Dish", id: String(dish._id), title: dish.name, ...details } }, ctx.logger);

/** Uploads a dish photo: decoded and re-encoded server-side (never stored as sent), alt text required. */
export async function addDishImage(id, file, { alt, credit, license }, actor, meta, ctx) {
  if (!file) throw ApiError.validation([{ location: "body", path: "image", message: "Attach an image in the \"image\" field" }]);
  const dish = await Dish.findById(id).select("name images").lean();
  if (!dish) throw ApiError.notFound("Dish");
  if ((dish.images ?? []).length >= MAX_DISH_IMAGES) throw ApiError.conflict(`A dish can have at most ${MAX_DISH_IMAGES} images.`, "TOO_MANY_IMAGES");
  const { buffer, width, height } = await processContentImage(file.buffer);
  const stored = await ctx.storage.put(buffer, { key: `dishes/${id}/${randomBytes(12).toString("hex")}.webp`, contentType: "image/webp" });
  const result = await Dish.updateOne(
    { _id: id, [`images.${MAX_DISH_IMAGES - 1}`]: { $exists: false } },
    { $push: { images: { url: stored.url, key: stored.key, alt, credit, license, width, height } }, $set: { updatedBy: actor._id }, $inc: { __v: 1 } },
  );
  if (!result.modifiedCount) {
    await ctx.storage.remove(stored.key).catch(() => {});
    throw ApiError.conflict(`A dish can have at most ${MAX_DISH_IMAGES} images.`, "TOO_MANY_IMAGES");
  }
  await log("image_added", dish, actor, meta, ctx, { key: stored.key });
  return getRecord("dishes", id);
}

/** Updates alt text, credit or licence; `cover: true` moves the image to the front. */
export async function updateDishImage(id, imageId, { alt, credit, license, cover }, actor, meta, ctx) {
  const dish = await Dish.findById(id);
  if (!dish) throw ApiError.notFound("Dish");
  const image = dish.images.id(imageId);
  if (!image) throw ApiError.notFound("Image");
  if (alt !== undefined) image.alt = alt;
  if (credit !== undefined) image.credit = credit;
  if (license !== undefined) image.license = license;
  if (cover) {
    const copy = image.toObject();
    dish.images.pull(imageId);
    dish.images.unshift(copy);
  }
  dish.updatedBy = actor._id;
  await dish.save();
  await log("image_updated", dish, actor, meta, ctx, { imageId });
  return getRecord("dishes", id);
}

export async function removeDishImage(id, imageId, actor, meta, ctx) {
  const dish = await Dish.findById(id).select("name images").lean();
  if (!dish) throw ApiError.notFound("Dish");
  const image = dish.images.find((i) => String(i._id) === imageId);
  if (!image) throw ApiError.notFound("Image");
  await Dish.updateOne({ _id: id }, { $pull: { images: { _id: image._id } }, $set: { updatedBy: actor._id }, $inc: { __v: 1 } });
  if (image.key) await ctx.storage.remove(image.key).catch((err) => ctx.logger?.warn({ err }, "Could not delete dish image file"));
  await log("image_removed", dish, actor, meta, ctx, { key: image.key });
  return getRecord("dishes", id);
}
