/**
 * DEMO ONLY: sample studio data, shared by the client and studio demo screens so that what a client
 * does shows up on the studio side. Kept in this browser tab; closing the tab resets it.
 */
import type { ClientUploadItem } from "./clientUploads";
import type { LabelColor } from "./labels";
import type { AppApprovalStatus, AppProjectStatus } from "./workflowRules";

export type DemoPhoto = {
  id: string;
  src: string;
  filename: string;
  downloadable: boolean;
  status: "HIDDEN" | "CLIENT_REVIEW" | "APPROVED";
  favourite: boolean;
  label: LabelColor | null;
  comments: { id: string; message: string; createdAt: string }[];
};

export type DemoProject = {
  id: string;
  title: string;
  description: string | null;
  clientId: string;
  status: AppProjectStatus;
  requestMessage: string | null;
  createdAt: string;
  codeActive: boolean;
  photos: DemoPhoto[];
  uploads: ClientUploadItem[];
  selection: { id: string; notes: string | null; approvalStatus: AppApprovalStatus; submittedAt: string | null } | null;
};

export type DemoUser = { id: string; name: string | null; email: string; role: "ADMIN" | "CLIENT"; active: boolean; createdAt: string };
export type DemoState = { projects: DemoProject[]; users: DemoUser[] };

const KEY = "trumi-demo-v1";

const photo = (src: string, i: number, extra: Partial<DemoPhoto> = {}): DemoPhoto => ({
  id: `${src}-${i}`,
  src,
  filename: `TME_${2140 + i * 3}.jpg`,
  downloadable: true,
  status: "CLIENT_REVIEW",
  favourite: false,
  label: null,
  comments: [],
  ...extra,
});

const upload = (id: string, src: string, kind: ClientUploadItem["kind"], status: ClientUploadItem["status"], note: string, filename: string): ClientUploadItem => ({
  id,
  imageUrl: src,
  thumbUrl: src,
  downloadUrl: src,
  filename,
  kind,
  status,
  note,
  createdAt: "2026-12-14T09:00:00.000Z",
});

function seed(): DemoState {
  const base = { description: null, requestMessage: null, codeActive: true, uploads: [], selection: null };
  return {
    users: [
      { id: "studio", name: "TruMiEyes Studio", email: "studio@example.com", role: "ADMIN", active: true, createdAt: "2026-01-01T09:00:00.000Z" },
      { id: "thandi", name: "Thandi", email: "thandi@example.com", role: "CLIENT", active: true, createdAt: "2026-11-01T09:00:00.000Z" },
      { id: "naledi", name: "Naledi", email: "naledi@example.com", role: "CLIENT", active: true, createdAt: "2026-10-20T09:00:00.000Z" },
      { id: "amahle", name: "Amahle", email: "amahle@example.com", role: "CLIENT", active: true, createdAt: "2026-10-02T09:00:00.000Z" },
      { id: "daniel", name: "Daniel", email: "daniel@example.com", role: "CLIENT", active: true, createdAt: "2026-09-12T09:00:00.000Z" },
    ],
    projects: [
      {
        ...base,
        id: "demo",
        title: "Thandi & Sipho",
        clientId: "thandi",
        status: "SHARED",
        createdAt: "2026-11-01T09:00:00.000Z",
        photos: [
          photo("/demo/hero.jpg", 0, { favourite: true }),
          photo("/demo/perfume.jpg", 1, { favourite: true }),
          photo("/login/2.jpg", 2, { label: "GREEN" }),
          photo("/demo/lace.jpg", 3, { favourite: true }),
          photo("/demo/ring.jpg", 4, { comments: [{ id: "c1", message: "Could we soften the background a little on this one?", createdAt: "2026-12-10T09:00:00.000Z" }] }),
          photo("/demo/lips.jpg", 5, { label: "AMBER" }),
          photo("/demo/neck.jpg", 6, { favourite: true }),
          photo("/login/3.jpg", 7),
          photo("/demo/choker.jpg", 8),
          photo("/demo/bottle.jpg", 9),
          photo("/demo/nails.jpg", 10),
        ],
        uploads: [
          upload("u2", "/demo/choker.jpg", "EDIT", "NEW", "Please remove the mark on the left and brighten the necklace.", "IMG_4471.jpg"),
          upload("u1", "/demo/neck.jpg", "PRINT", "IN_PROGRESS", "Two A4 prints, matt.", "IMG_4402.jpg"),
        ],
      },
      {
        ...base,
        id: "naledi-portraits",
        title: "Naledi portraits",
        clientId: "naledi",
        status: "SHARED",
        createdAt: "2026-10-20T09:00:00.000Z",
        photos: [photo("/login/3.jpg", 20, { favourite: true }), photo("/demo/lips.jpg", 21, { favourite: true }), photo("/demo/choker.jpg", 22)],
        selection: { id: "s-naledi", notes: "The first one is for my mom, so please print it bigger.", approvalStatus: "SUBMITTED", submittedAt: "2026-12-12T09:00:00.000Z" },
      },
      {
        ...base,
        id: "amahle-jewellery",
        title: "Amahle jewellery",
        clientId: "amahle",
        status: "APPROVED",
        createdAt: "2026-10-02T09:00:00.000Z",
        photos: [photo("/demo/choker.jpg", 30, { favourite: true }), photo("/demo/ring.jpg", 31, { favourite: true }), photo("/demo/neck.jpg", 32)],
        selection: { id: "s-amahle", notes: null, approvalStatus: "APPROVED", submittedAt: "2026-11-20T09:00:00.000Z" },
      },
      {
        ...base,
        id: "perfume-launch",
        title: "Perfume launch",
        clientId: "daniel",
        status: "DRAFT",
        createdAt: "2026-09-12T09:00:00.000Z",
        codeActive: false,
        photos: [photo("/demo/perfume.jpg", 40), photo("/demo/bottle.jpg", 41)],
      },
    ],
  };
}

let state: DemoState | null = null;

export function demoState(): DemoState {
  if (state) return state;
  try {
    const saved = window.sessionStorage.getItem(KEY);
    if (saved) state = JSON.parse(saved);
  } catch {
    // Storage unavailable: start fresh.
  }
  state = state || seed();
  return state;
}

export function saveDemo() {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Full or unavailable: the demo still works until the page reloads.
  }
}

export const clientOf = (project: DemoProject) => demoState().users.find((user) => user.id === project.clientId);
