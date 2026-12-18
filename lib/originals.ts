import { createHash, createHmac, randomUUID } from "crypto";
import { MAX_ORIGINAL_MB } from "./uploadRules";
import { reportProblem } from "./techAlert";

/**
 * Full-size photos, untouched, in private Cloudflare R2 storage (it speaks Amazon's S3 language). Nothing here is
 * public: uploads and downloads use signed links that stop working after a while. Without the R2_ keys the app works
 * as before, with one copy of each photo in Cloudinary.
 */
export type S3Config = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string };

function readConfig(): S3Config | null {
  const read = (name: string) => process.env[name]?.trim() || "";
  const account = read("R2_ACCOUNT_ID");
  // R2_ENDPOINT is only needed for buckets with a data location rule, and for tests.
  const endpoint = (read("R2_ENDPOINT") || (account && `https://${account}.r2.cloudflarestorage.com`)).replace(/\/$/, "");
  const config = { endpoint, bucket: read("R2_BUCKET"), accessKeyId: read("R2_ACCESS_KEY_ID"), secretAccessKey: read("R2_SECRET_ACCESS_KEY") };
  return Object.values(config).every(Boolean) ? config : null;
}

export const areOriginalsOn = () => readConfig() !== null;

const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest();

/** A link that allows one action on one file until it expires (AWS Signature Version 4, query form). */
export function presign(config: S3Config, method: "GET" | "PUT" | "HEAD" | "DELETE", key: string, seconds: number, extra: Record<string, string> = {}, now = new Date()) {
  const url = new URL(`${config.endpoint}/${encode(config.bucket)}/${key.split("/").map(encode).join("/")}`);
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = `${stamp.slice(0, 8)}/auto/s3/aws4_request`;
  const query = Object.entries({
    ...extra,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${config.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(seconds),
    "X-Amz-SignedHeaders": "host",
  })
    .map(([name, value]) => `${encode(name)}=${encode(value)}`)
    .sort()
    .join("&");
  const request = [method, url.pathname, query, `host:${url.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, createHash("sha256").update(request).digest("hex")].join("\n");
  const signingKey = ["auto", "s3", "aws4_request"].reduce<Buffer>(hmac, hmac(`AWS4${config.secretAccessKey}`, stamp.slice(0, 8)));
  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${createHmac("sha256", signingKey).update(toSign).digest("hex")}`;
}

const HOUR = 60 * 60;
const safeName = (filename: string) => filename.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^\.+/, "").slice(-100) || "photo.jpg";

/** Where a new original goes, and a link to send it to. Null when originals aren't set up. */
export function signOriginalUpload(projectId: string, filename: string) {
  const config = readConfig();
  if (!config) return null;
  const key = `originals/${projectId}/${randomUUID()}/${safeName(filename)}`;
  return { key, uploadUrl: presign(config, "PUT", key, 2 * HOUR) };
}

export const isOwnOriginal = (key: string, projectId: string) => {
  const parts = key.split("/");
  return parts.length === 4 && parts[0] === "originals" && parts[1] === projectId && /^[0-9a-f-]{36}$/.test(parts[2]) && parts[3].length > 0;
};

/** Link that saves the file under its own name. */
export function originalDownloadUrl(key: string, filename: string, seconds = 10 * 60) {
  const config = readConfig();
  if (!config) return null;
  const plain = filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return presign(config, "GET", key, seconds, { "response-content-disposition": `attachment; filename="${plain}"; filename*=UTF-8''${encode(filename)}` });
}

/** The size of an uploaded original, or null when it isn't there. Anything over the limit is deleted. */
export async function checkOriginal(key: string): Promise<number | "too-big" | null> {
  const config = readConfig();
  if (!config) return null;
  const response = await fetch(presign(config, "HEAD", key, 60), { method: "HEAD" });
  const bytes = Number(response.headers.get("content-length"));
  if (!response.ok || !bytes) return null;
  if (bytes <= MAX_ORIGINAL_MB * 1024 * 1024) return bytes;
  await deleteOriginal(key);
  return "too-big";
}

/** True when the file is gone, including when it never existed. */
export async function deleteOriginal(key: string | null) {
  if (!key) return true;
  const config = readConfig();
  if (!config) return false;
  // Storage has the odd hiccup, so it gets a second go before this counts as failed.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(presign(config, "DELETE", key, 60), { method: "DELETE" });
      if (response.ok || response.status === 404) return true;
      reportProblem("[originals] Couldn't delete", key, response.status);
    } catch (error) {
      reportProblem("[originals] Couldn't delete", key, error);
    }
  }
  return false;
}
