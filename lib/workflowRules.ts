export type AppRole = "ADMIN" | "CLIENT";
export type AppProjectStatus = "DRAFT" | "SHARED" | "IN_REVIEW" | "APPROVED" | "COMPLETED";
export type AppApprovalStatus = "PENDING" | "SUBMITTED" | "APPROVED";

type RouteRedirectInput = {
  pathname: string;
  hasToken: boolean;
  role?: AppRole | null;
  /** An admin signing in to a second account, so being signed in doesn't send them away. */
  addingAccount?: boolean;
};

type ReviewAccessInput = {
  role: AppRole;
  sessionUserId: string;
  /** Null while a draft has no client yet, which matches nobody. */
  projectClientId: string | null;
};

type ClientProjectAccessInput = {
  sessionUserId: string;
  /**
   * Set when the client came in with a gallery's link and code: that session opens that gallery only.
   * Null when they signed in with their email and password. Required, so no page or API can forget it.
   */
  sessionGalleryId: string | null | undefined;
  projectId: string;
  /** Null while a draft has no client yet, which matches nobody. */
  projectClientId: string | null;
  projectStatus: AppProjectStatus;
  /** Required, so no new page or API can forget it. */
  closesAt: Date | null;
};

type SelectionValidationInput = {
  selectedLayoutId?: string | null;
  selectedImageIds: string[];
  allowedLayoutIds: Iterable<string>;
  allowedImageIds: Iterable<string>;
};

/** The closing date itself still counts as open: it's stored as the end of that day. */
export const isGalleryClosed = (closesAt: Date | null, now = Date.now()) => closesAt !== null && closesAt.getTime() < now;

const adminPaths = ["/admin"];
const clientPaths = ["/client", "/projects"];
const projectReviewPath = /^\/projects\/[^/]+\/review\/?$/;

export function getRouteRedirect({ pathname, hasToken, role, addingAccount }: RouteRedirectInput) {
  const isProtectedPath =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/client") ||
    pathname.startsWith("/projects");
  const isAuthPage = pathname.startsWith("/login");
  // A removed or deactivated account keeps its cookie but loses its role: treat it as signed out.
  const signedIn = hasToken && Boolean(role);

  if (!signedIn && isProtectedPath) {
    return "/login";
  }

  if (signedIn && isAuthPage) {
    if (role === "ADMIN" && addingAccount) return null;
    return role === "ADMIN" ? "/admin" : "/client";
  }

  if (!hasToken || !role) {
    return null;
  }

  if (adminPaths.some((path) => pathname.startsWith(path)) && role !== "ADMIN") {
    return "/client";
  }

  if (clientPaths.some((path) => pathname.startsWith(path)) && role !== "CLIENT") {
    if (role === "ADMIN" && projectReviewPath.test(pathname)) {
      return null;
    }
    return "/admin";
  }

  return null;
}

export function canAccessProjectReview({
  role,
  sessionUserId,
  projectClientId,
}: ReviewAccessInput) {
  return role === "ADMIN" || (role === "CLIENT" && sessionUserId === projectClientId);
}

export function canClientAccessProject({
  sessionUserId,
  sessionGalleryId,
  projectId,
  projectClientId,
  projectStatus,
  closesAt,
}: ClientProjectAccessInput) {
  if (sessionGalleryId && sessionGalleryId !== projectId) return false;
  return projectStatus !== "DRAFT" && sessionUserId === projectClientId && !isGalleryClosed(closesAt);
}

/**
 * Clients choose (heart) photos only while a gallery is shared with them, or reopened with changes requested.
 * Draft, approved and delivered galleries have nothing left to choose.
 */
export const canClientPick = (projectStatus: AppProjectStatus) => projectStatus === "SHARED" || projectStatus === "IN_REVIEW";

/** A delivered gallery is for saving photos: no more comments, prints, edits or other requests. */
export const canClientAsk = (projectStatus: AppProjectStatus) => projectStatus !== "COMPLETED";

export function isSelectionLocked(
  approvalStatus: AppApprovalStatus | null | undefined,
  projectStatus: AppProjectStatus,
) {
  return !canClientPick(projectStatus) || approvalStatus === "APPROVED" || (
    approvalStatus === "SUBMITTED" && projectStatus !== "IN_REVIEW"
  );
}

export function validateSelectionChoices({
  selectedLayoutId,
  selectedImageIds,
  allowedLayoutIds,
  allowedImageIds,
}: SelectionValidationInput) {
  const layoutIds = new Set(allowedLayoutIds);
  const imageIds = new Set(allowedImageIds);

  if (selectedLayoutId && !layoutIds.has(selectedLayoutId)) {
    return "Invalid layout selection";
  }

  if (selectedImageIds.some((imageId) => !imageIds.has(imageId))) {
    return "Invalid image selection";
  }

  return null;
}
