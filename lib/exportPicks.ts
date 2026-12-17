export type PickRow = { filename: string; section: string | null; label: string | null; comments: { message: string; fromStudio: boolean }[] };

/** "DSC_0412.jpg" → "DSC_0412", so a JPG the client picked also finds the raw file. */
export const baseName = (filename: string) => filename.replace(/\.[a-z0-9]{2,5}$/i, "");

/** Lightroom Classic's "Filename contains" filter reads a list split by commas. */
export const lightroomList = (rows: Pick<PickRow, "filename">[]) => [...new Set(rows.map((row) => baseName(row.filename)))].join(",");

/** That filter splits on spaces too, so names with spaces match more photos than they should. */
export const hasSpaces = (rows: Pick<PickRow, "filename">[]) => rows.some((row) => /\s/.test(baseName(row.filename)));

/** A cell that starts like a formula is run by Excel, and clients type these. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export function picksCsv(rows: PickRow[]) {
  const lines = [
    ["Filename", "Section", "Label", "Comments"],
    ...rows.map((row) => [row.filename, row.section || "", row.label || "", row.comments.map((comment) => (comment.fromStudio ? `Studio: ${comment.message}` : comment.message)).join("\n")]),
  ];
  // The mark at the start tells Excel the file is UTF-8, so names with accents read properly.
  return `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

export const exportFileName = (title: string) => `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "Gallery"}-picks.csv`;
