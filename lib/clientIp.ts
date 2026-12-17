import type { IncomingMessage } from "http";

type Headers = IncomingMessage["headers"] | Record<string, unknown> | undefined;

/** Vercel sets x-forwarded-for itself, so visitors can't fake it there. */
export function clientIp(headers: Headers) {
  const value = (headers as Record<string, unknown> | undefined)?.["x-forwarded-for"];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.split(",")[0].trim() : "unknown";
}
