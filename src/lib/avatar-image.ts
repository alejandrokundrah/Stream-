const MAX_FILE_BYTES = 15 * 1024 * 1024;

/**
 * Turns a photo the person picked into a small square JPEG data URL that can be stored with the
 * profile. The photo is centre-cropped and scaled down, so a 12 MB camera picture ends up around
 * 20 KB and never leaves the device.
 */
export async function fileToAvatarDataUrl(file: File, size = 256): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > MAX_FILE_BYTES)
    throw new Error("That photo is too large. Choose one under 15 MB.");

  const source = await loadImage(file);
  try {
    const side = Math.min(source.width, source.height);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot resize photos.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.drawImage(
      source.image,
      (source.width - side) / 2,
      (source.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    source.release();
  }
}

type LoadedImage = {
  image: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

async function loadImage(file: File): Promise<LoadedImage> {
  // createImageBitmap applies the photo's rotation (EXIF) so portrait shots are not sideways.
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall through to the <img> path (for example HEIC on some browsers).
    }
  }

  const url = URL.createObjectURL(file);
  const release = () => URL.revokeObjectURL(url);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, width: image.naturalWidth, height: image.naturalHeight, release };
  } catch {
    release();
    throw new Error("That photo could not be opened. Try a JPG or PNG.");
  }
}
