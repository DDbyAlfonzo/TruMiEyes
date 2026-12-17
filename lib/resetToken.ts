import { createHash } from "crypto";

/** Only the hash is stored, so someone who sees the database still can't use a reset link. */
export const hashResetToken = (token: string) => createHash("sha256").update(token).digest("hex");
