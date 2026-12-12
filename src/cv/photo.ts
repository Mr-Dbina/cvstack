const MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Why the file cannot be used, null when it can. */
export function photoError({ type, size }: Pick<File, 'type' | 'size'>): string | null {
  if (!PHOTO_TYPES.includes(type)) return 'This file type does not work. Use a JPEG, PNG or WebP photo up to 10 MB.';
  if (size > MAX_BYTES) return 'This photo is too large. Use a JPEG, PNG or WebP photo up to 10 MB.';
  return null;
}

/** `x` and `y` go from 0 (left, top) to 1 (right, bottom). `zoom` is 1 for the largest square. */
export interface Crop {
  zoom: number;
  x: number;
  y: number;
}

type Size = Pick<ImageBitmap, 'width' | 'height'>;

/** The square of the image to keep, in image pixels. */
export function cropSquare({ width, height }: Size, { zoom, x, y }: Crop) {
  const side = Math.min(width, height) / zoom;
  return { left: (width - side) * x, top: (height - side) * y, side };
}

/** Moves the photo inside the frame. `dx` and `dy` are fractions of the frame. */
export function dragCrop(image: Size, crop: Crop, dx: number, dy: number): Crop {
  const { side } = cropSquare(image, crop);
  const shift = (position: number, delta: number, room: number) =>
    room > 0 ? Math.min(1, Math.max(0, position - (delta * side) / room)) : position;
  return { ...crop, x: shift(crop.x, dx, image.width - side), y: shift(crop.y, dy, image.height - side) };
}
