import type { AppProjectStatus } from "./workflowRules";

/** Studio wording for each gallery status. */
export const STATUS_NAMES: Record<AppProjectStatus, string> = {
  DRAFT: "Draft",
  SHARED: "Shared",
  IN_REVIEW: "Changes requested",
  APPROVED: "Approved",
  COMPLETED: "Delivered",
};
