export const BROWSER_OCR_MAX_BYTES = 2 * 1024 * 1024;
export const BROWSER_OCR_MAX_WIDTH = 2000;

const ALLOWED_INPUT_TYPES = new Set(["image/png", "image/webp", "image/jpeg", "image/jpg"]);

export type ShrinkImageResult =
  | { ok: true; file: File; width: number; height: number; sizeBytes: number }
  | { ok: false; error: string };

/**
 * Computes scaled dimensions preserving aspect ratio with maxWidth <= 2000px.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth: number = BROWSER_OCR_MAX_WIDTH,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  if (width <= maxWidth) return { width, height };
  const ratio = maxWidth / width;
  return {
    width: maxWidth,
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeWithinLimit(
  canvas: HTMLCanvasElement,
  preferredMime: string,
): Promise<{ blob: Blob; mimeType: string } | null> {
  const candidates =
    preferredMime === "image/png"
      ? [
          { mime: "image/png", q: undefined },
          { mime: "image/webp", q: 0.85 },
          { mime: "image/webp", q: 0.65 },
          { mime: "image/jpeg", q: 0.5 },
        ]
      : [
          { mime: preferredMime, q: 0.88 },
          { mime: preferredMime, q: 0.72 },
          { mime: preferredMime, q: 0.56 },
          { mime: preferredMime, q: 0.4 },
        ];

  for (const step of candidates) {
    const blob = await canvasToBlob(canvas, step.mime, step.q);
    if (blob && blob.size <= BROWSER_OCR_MAX_BYTES) {
      return { blob, mimeType: step.mime };
    }
  }
  return null;
}

/**
 * Immediately shrinks a PNG, WEBP, or JPG image in the browser to <= 2000px width and <= 2MB.
 */
export async function shrinkImageForOcr(file: File): Promise<ShrinkImageResult> {
  const normalizedType =
    file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type.toLowerCase();
  if (!ALLOWED_INPUT_TYPES.has(normalizedType)) {
    return { ok: false, error: "Only PNG, WEBP, and JPG images are supported." };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return {
      ok: false,
      error: "Could not decode this image file. Please try another PNG, WEBP, or JPG.",
    };
  }

  try {
    const target = computeTargetDimensions(bitmap.width, bitmap.height, BROWSER_OCR_MAX_WIDTH);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "Browser canvas is unavailable for image shrinking." };
    ctx.drawImage(bitmap, 0, 0, target.width, target.height);

    const encoded = await encodeWithinLimit(canvas, normalizedType);
    if (!encoded) {
      return {
        ok: false,
        error:
          "Image is still larger than 2MB after shrinking. Please crop or use a smaller photo.",
      };
    }

    const ext =
      encoded.mimeType === "image/png" ? "png" : encoded.mimeType === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "lecture-note";
    const shrunkFile = new File([encoded.blob], `${baseName}.${ext}`, { type: encoded.mimeType });
    return {
      ok: true,
      file: shrunkFile,
      width: target.width,
      height: target.height,
      sizeBytes: shrunkFile.size,
    };
  } finally {
    bitmap.close();
  }
}
