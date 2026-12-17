import type { LabelColor } from "../../lib/labels";
import type { StudioComment } from "./CommentThread";

export type PhotoStatus = "HIDDEN" | "CLIENT_REVIEW" | "APPROVED";

export type StudioPhoto = {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  downloadUrl: string;
  /** The file was deleted after delivery. Its name, picks and comments stay. */
  removed?: boolean;
  filename: string;
  downloadable: boolean;
  status: PhotoStatus;
  sectionId: string | null;
  favourite: boolean;
  label: LabelColor | null;
  comments: StudioComment[];
};
