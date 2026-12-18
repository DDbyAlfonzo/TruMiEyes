import test from "node:test";
import assert from "node:assert/strict";

import { isSessionOver } from "../lib/idle";
import {
  canAccessProjectReview,
  canClientAccessProject,
  getRouteRedirect,
  canClientAsk,
  canClientPick,
  isSelectionLocked,
  validateSelectionChoices,
} from "../lib/workflowRules";

test("unauthenticated users are redirected to login on protected routes", () => {
  assert.equal(getRouteRedirect({
    pathname: "/projects/project-123",
    hasToken: false,
    role: null,
  }), "/login");
});

test("authenticated users are redirected away from login based on role", () => {
  assert.equal(getRouteRedirect({
    pathname: "/login",
    hasToken: true,
    role: "ADMIN",
  }), "/admin");

  assert.equal(getRouteRedirect({
    pathname: "/login",
    hasToken: true,
    role: "CLIENT",
  }), "/client");
});

test("admins can access project review but not the main client project page", () => {
  assert.equal(getRouteRedirect({
    pathname: "/projects/project-123/review",
    hasToken: true,
    role: "ADMIN",
  }), null);

  assert.equal(getRouteRedirect({
    pathname: "/projects/project-123",
    hasToken: true,
    role: "ADMIN",
  }), "/admin");
});

test("clients are redirected away from admin routes", () => {
  assert.equal(getRouteRedirect({
    pathname: "/admin/projects",
    hasToken: true,
    role: "CLIENT",
  }), "/client");
});

test("project review access is limited to admins or the owning client", () => {
  assert.equal(canAccessProjectReview({
    role: "ADMIN",
    sessionUserId: "admin-1",
    projectClientId: "client-1",
  }), true);

  assert.equal(canAccessProjectReview({
    role: "CLIENT",
    sessionUserId: "client-1",
    projectClientId: "client-1",
  }), true);

  assert.equal(canAccessProjectReview({
    role: "CLIENT",
    sessionUserId: "client-2",
    projectClientId: "client-1",
  }), false);
});

test("client project access requires ownership and a non-draft project", () => {
  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1",
    sessionUserId: "client-1",
    projectClientId: "client-1",
    projectStatus: "SHARED",
    closesAt: null,
  }), true);

  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1",
    sessionUserId: "client-2",
    projectClientId: "client-1",
    projectStatus: "SHARED",
    closesAt: null,
  }), false);

  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1",
    sessionUserId: "client-1",
    projectClientId: "client-1",
    projectStatus: "DRAFT",
    closesAt: null,
  }), false);
});

test("selection lock rules match the reopened review workflow", () => {
  // Delivered galleries lock the selection, even if nothing was ever sent.
  assert.equal(isSelectionLocked("PENDING", "COMPLETED"), true);
  assert.equal(isSelectionLocked(null, "COMPLETED"), true);
  // Hearting only works while the gallery is shared (or reopened for changes).
  assert.equal(isSelectionLocked("PENDING", "APPROVED"), true);
  assert.equal(canClientPick("SHARED"), true);
  assert.equal(canClientPick("IN_REVIEW"), true);
  assert.equal(canClientPick("APPROVED"), false);
  assert.equal(canClientPick("COMPLETED"), false);
  // Delivered galleries take no more comments or photo requests.
  assert.equal(canClientAsk("SHARED"), true);
  assert.equal(canClientAsk("COMPLETED"), false);
  assert.equal(isSelectionLocked("APPROVED", "APPROVED"), true);
  assert.equal(isSelectionLocked("SUBMITTED", "SHARED"), true);
  assert.equal(isSelectionLocked("SUBMITTED", "IN_REVIEW"), false);
  assert.equal(isSelectionLocked("PENDING", "IN_REVIEW"), false);
  assert.equal(isSelectionLocked(undefined, "SHARED"), false);
});

test("selection validation rejects foreign layouts and images", () => {
  assert.equal(validateSelectionChoices({
    selectedLayoutId: "layout-1",
    selectedImageIds: ["image-1", "image-2"],
    allowedLayoutIds: ["layout-1", "layout-2"],
    allowedImageIds: ["image-1", "image-2", "image-3"],
  }), null);

  assert.equal(validateSelectionChoices({
    selectedLayoutId: "layout-9",
    selectedImageIds: ["image-1"],
    allowedLayoutIds: ["layout-1", "layout-2"],
    allowedImageIds: ["image-1", "image-2", "image-3"],
  }), "Invalid layout selection");

  assert.equal(validateSelectionChoices({
    selectedLayoutId: "layout-1",
    selectedImageIds: ["image-999"],
    allowedLayoutIds: ["layout-1", "layout-2"],
    allowedImageIds: ["image-1", "image-2", "image-3"],
  }), "Invalid image selection");
});

test("only a signed-in admin can open the sign-in page to add an account", () => {
  assert.equal(getRouteRedirect({ pathname: "/login", hasToken: true, role: "ADMIN" }), "/admin");
  assert.equal(getRouteRedirect({ pathname: "/login", hasToken: true, role: "ADMIN", addingAccount: true }), null);
  assert.equal(getRouteRedirect({ pathname: "/login", hasToken: true, role: "CLIENT", addingAccount: true }), "/client");
});

test("a gallery link and code only open that gallery", () => {
  const base = { sessionUserId: "client-1", projectClientId: "client-1", projectStatus: "SHARED" as const, closesAt: null };
  assert.equal(canClientAccessProject({ ...base, sessionGalleryId: "gallery-a", projectId: "gallery-a" }), true);
  assert.equal(canClientAccessProject({ ...base, sessionGalleryId: "gallery-a", projectId: "gallery-b" }), false);
  // Signed in with email and password: all of their galleries.
  assert.equal(canClientAccessProject({ ...base, sessionGalleryId: null, projectId: "gallery-b" }), true);
});

test("admins are signed out after an hour away or a week on one password; clients aren't", () => {
  const now = Date.parse("2026-12-17T15:00:00Z");
  const ago = (minutes: number) => now - minutes * 60_000;
  const week = 7 * 24 * 60;
  assert.equal(isSessionOver({ role: "ADMIN", seen: ago(59), since: ago(600) }, now), false);
  assert.equal(isSessionOver({ role: "ADMIN", seen: ago(62), since: ago(600) }, now), true);
  assert.equal(isSessionOver({ role: "ADMIN", seen: ago(1), since: ago(week + 1) }, now), true);
  assert.equal(isSessionOver({ role: "ADMIN" }, now), false);
  assert.equal(isSessionOver({ role: "CLIENT", seen: ago(week), since: ago(week * 2) }, now), false);
});
