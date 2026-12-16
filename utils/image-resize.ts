/**
 * Photo downscaling for AI food analysis: smaller uploads are faster and stay
 * within free API limits. Size maths is pure; the canvas work is web only.
 */
export const MAX_PHOTO_SIDE = 1280;
export const PHOTO_JPEG_QUALITY = 0.8;

/** Target size so the long side is at most `max`; never upscales. */
export function fitWithin(width: number, height: number, max: number = MAX_PHOTO_SIDE) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const long = Math.max(width, height);
  if (long <= max) return { width: Math.round(width), height: Math.round(height) };
  const scale = max / long;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Web: decode a picked file, downscale on a canvas and re-encode as JPEG.
 * Resolves with raw base64 (no data: prefix). Throws if the image can't be decoded.
 */
export async function resizeImageFileToJpegBase64(
  file: Blob,
  max: number = MAX_PHOTO_SIDE,
  quality: number = PHOTO_JPEG_QUALITY,
): Promise<{ base64: string; mimeType: 'image/jpeg' }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image.'));
      el.src = url;
    });
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, max);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process that image.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return { base64: dataUrl.substring(dataUrl.indexOf(',') + 1), mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Long side used when decoding a barcode from a phone photo. */
export const BARCODE_PHOTO_SIDE = 1600;

export interface DecodeAttempt {
  /** Long-side cap in px; Infinity means full size. */
  max: number;
  /** Clockwise rotation in degrees. */
  rotate: 0 | 90;
}

/** Barcode-from-photo strategy: downscaled, full size, then rotated 90° (downscaled, then full). */
export function barcodePhotoAttempts(): DecodeAttempt[] {
  return [
    { max: BARCODE_PHOTO_SIDE, rotate: 0 },
    { max: Infinity, rotate: 0 },
    { max: BARCODE_PHOTO_SIDE, rotate: 90 },
    { max: Infinity, rotate: 90 },
  ];
}

/** Canvas size for an attempt (rotation swaps width and height). */
export function attemptSize(width: number, height: number, a: DecodeAttempt) {
  const fit = fitWithin(width, height, a.max);
  return a.rotate === 90 ? { width: fit.height, height: fit.width } : fit;
}

/** Web: load a picked file into an <img>. Caller revokes via the returned `release`. */
export async function loadImageFile(file: Blob): Promise<{ img: HTMLImageElement; release: () => void }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image.'));
      el.src = url;
    });
    return { img, release: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Web: draw an image onto a white-backed canvas for the given attempt. */
export function drawAttempt(img: HTMLImageElement, a: DecodeAttempt): HTMLCanvasElement {
  const { width, height } = attemptSize(img.naturalWidth, img.naturalHeight, a);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process that image.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  if (a.rotate === 90) {
    ctx.translate(width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, 0, 0, height, width);
  } else {
    ctx.drawImage(img, 0, 0, width, height);
  }
  return canvas;
}
