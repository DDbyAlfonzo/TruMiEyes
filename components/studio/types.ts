import type { LabelColor } from "../../lib/labels";
import type { StudioComment } from "./CommentThread";

export type PhotoStatus = "HIDDEN" | "CLIENT_REVIEW" | "APPROVED";

export type StudioPhoto = {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  downloadUrl: string;
  filename: string;
  downloadable: boolean;
  status: PhotoStatus;
  sectionId: string | null;
  favourite: boolean;
  label: LabelColor | null;
  comments: StudioComment[];
};
