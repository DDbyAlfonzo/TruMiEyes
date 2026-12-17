import { toDateInput } from "./dueDate";

export const SHOOT_TYPES = [
  "Wedding",
  "Traditional wedding",
  "Engagement",
  "Family",
  "Couple",
  "Portraits",
  "Maternity",
  "Newborn",
  "Children",
  "Birthday",
  "Matric dance",
  "Graduation",
  "Baptism",
  "Anniversary",
  "Corporate",
  "Event",
  "Concert",
  "Sport",
  "Fashion",
  "Product",
  "Property",
  "Other",
] as const;

export const MAX_LOCATION = 120;

/** "" or null → none. Undefined when it isn't on the list. */
export function parseShootType(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return SHOOT_TYPES.find((type) => type === value);
}

/** "" or null → no date. Undefined when it isn't a real day between 2000 and two years from now. */
export function parseShootDate(value: unknown, now = Date.now()): Date | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T12:00:00+02:00`);
  if (Number.isNaN(date.getTime()) || toDateInput(date) !== value) return undefined;
  return date.getUTCFullYear() >= 2000 && date.getTime() < now + 2 * 366 * 24 * 60 * 60_000 ? date : undefined;
}

/** "12 December 2026" */
export const formatShootDate = (value: string | Date) => new Date(value).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

/** What the studio calls a gallery's client before there is one. Reads well in the middle of a sentence. */
export const clientNameOf = (client: { name: string | null; email: string } | null) => client?.name || client?.email || "the client";
