import sharp from "sharp";
import { ApiError } from "../../lib/ApiError.js";

const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

/**
 * Validates an uploaded image by decoding it (the client-supplied MIME type is not trusted) and
 * re-encodes it as a square WebP. Re-encoding strips EXIF metadata such as GPS location and
 * neutralises polyglot files.
 */
export async function processAvatar(buffer, { size = 256 } = {}) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw new ApiError(415, "UNSUPPORTED_IMAGE", "The file is not a valid image. Use JPEG, PNG or WebP.");
  }
  if (!ACCEPTED_FORMATS.has(meta.format)) {
    throw new ApiError(415, "UNSUPPORTED_IMAGE", "Unsupported image format. Use JPEG, PNG or WebP.");
  }
  try {
    return await sharp(buffer, { limitInputPixels: 40_000_000, animated: false })
      .rotate() // honour EXIF orientation before metadata is dropped
      .resize(size, size, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new ApiError(415, "UNSUPPORTED_IMAGE", "The image could not be processed. Try another file.");
  }
}

/**
 * Validates and re-encodes a content image (dish photos): fitted within maxWidth × maxHeight without
 * enlarging, EXIF stripped, WebP. Returns the buffer and its final dimensions.
 */
export async function processContentImage(buffer, { maxWidth = 1600, maxHeight = 1200 } = {}) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 60_000_000 }).metadata();
  } catch {
    throw new ApiError(415, "UNSUPPORTED_IMAGE", "The file is not a valid image. Use JPEG, PNG or WebP.");
  }
  if (!ACCEPTED_FORMATS.has(meta.format)) throw new ApiError(415, "UNSUPPORTED_IMAGE", "Unsupported image format. Use JPEG, PNG or WebP.");
  try {
    const { data, info } = await sharp(buffer, { limitInputPixels: 60_000_000, animated: false })
      .rotate()
      .resize(maxWidth, maxHeight, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  } catch {
    throw new ApiError(415, "UNSUPPORTED_IMAGE", "The image could not be processed. Try another file.");
  }
}
