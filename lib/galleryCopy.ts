import { MAX_UPLOAD_MB } from "./uploadRules";

/** Sharp on a large, high-density screen, at a fraction of the size. */
const LONGEST_SIDE = 2560;
const SMALL_ENOUGH = 3 * 1024 * 1024;

// A 45-megapixel photo takes about 180 MB of memory while it's open, so they're opened one at a time.
let turn: Promise<unknown> = Promise.resolve();

async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = LONGEST_SIDE / Math.max(image.naturalWidth, image.naturalHeight);
    if (scale >= 1 && file.size <= SMALL_ENOUGH) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * Math.min(1, scale));
    canvas.height = Math.round(image.naturalHeight * Math.min(1, scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas");
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    canvas.width = 0;
    if (!copy) throw new Error("No copy");
    return copy;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The smaller copy people look at in the gallery. The original is stored separately, untouched. */
export function makeGalleryCopy(file: File): Promise<Blob> {
  const job = turn.then(() => shrink(file)).catch(() => {
    // Most browsers can't open HEIC, but Cloudinary can.
    if (file.size <= MAX_UPLOAD_MB * 1024 * 1024) return file;
    throw new Error(`This browser can't open ${file.name}. Export it as a JPG and try again.`);
  });
  turn = job.catch(() => undefined);
  return job;
}
