import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LOCAL_UPLOAD_DIR = fileURLToPath(new URL("../../../uploads", import.meta.url));

/**
 * File storage for user uploads.
 *  - local:      files under server/uploads, served by the API at MEDIA_BASE_URL (development / single server)
 *  - cloudinary: Cloudinary Upload API (signed requests, no SDK)
 * Both expose put(buffer, { key, contentType }) → { url, key, driver } and remove(key).
 */
export function createStorage(config, { fetchImpl = fetch, rootDir = config.storage.localDir ?? LOCAL_UPLOAD_DIR } = {}) {
  const { driver } = config.storage;
  if (driver === "cloudinary") return cloudinaryStorage(config.storage.cloudinary, fetchImpl);
  return localStorage(config.storage.mediaBaseUrl, rootDir);
}

function safeKey(key) {
  if (!/^[a-z0-9/_-]+\.[a-z0-9]+$/i.test(key) || key.includes("..")) throw new Error(`Unsafe storage key: ${key}`);
  return key;
}

function localStorage(baseUrl, rootDir) {
  return {
    driver: "local",
    rootDir,
    async put(buffer, { key }) {
      const file = path.join(rootDir, safeKey(key));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, buffer);
      return { url: `${baseUrl}/${key}`, key, driver: "local" };
    },
    async remove(key) {
      await rm(path.join(rootDir, safeKey(key)), { force: true });
    },
  };
}

/** Cloudinary signature: SHA-1 of the alphabetically sorted params joined with & plus the API secret. */
export function cloudinarySignature(params, apiSecret) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

function cloudinaryStorage({ cloudName, apiKey, apiSecret, folder }, fetchImpl) {
  const endpoint = (action) => `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/${action}`;
  const signed = (params) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const all = { ...params, timestamp };
    return { ...all, api_key: apiKey, signature: cloudinarySignature(all, apiSecret) };
  };

  return {
    driver: "cloudinary",
    async put(buffer, { key, contentType }) {
      const publicId = `${folder}/${safeKey(key).replace(/\.[a-z0-9]+$/i, "")}`;
      const form = new FormData();
      for (const [k, v] of Object.entries(signed({ public_id: publicId, overwrite: "true", invalidate: "true" }))) form.append(k, String(v));
      form.append("file", new Blob([buffer], { type: contentType }), "upload");
      const res = await fetchImpl(endpoint("upload"), { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Cloudinary upload failed (${res.status}): ${body?.error?.message ?? "unknown error"}`);
      return { url: body.secure_url, key: body.public_id, driver: "cloudinary" };
    },
    async remove(key) {
      const form = new FormData();
      for (const [k, v] of Object.entries(signed({ public_id: key, invalidate: "true" }))) form.append(k, String(v));
      const res = await fetchImpl(endpoint("destroy"), { method: "POST", body: form });
      if (!res.ok) throw new Error(`Cloudinary delete failed (${res.status})`);
    },
  };
}
