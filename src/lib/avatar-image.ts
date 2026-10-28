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

const MAX_GIF_BYTES = 3 * 1024 * 1024;

export const isGifFile = (file: File) => file.type === "image/gif";

/**
 * Animated GIFs can't go through the canvas (it keeps only the first frame, and a data URL of a
 * real GIF would bloat every profile request), so they are uploaded as-is to the public `avatars`
 * storage bucket under the person's own folder and the profile stores the returned link.
 */
export async function uploadGifAvatar(file: File): Promise<string> {
  if (!isGifFile(file)) throw new Error("Choose a GIF file.");
  if (file.size > MAX_GIF_BYTES) throw new Error("That GIF is too large. Choose one under 3 MB.");

  const { supabase } = await import("./supabase");
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to use a GIF as your profile picture.");

  const path = `${session.user.id}/${crypto.randomUUID()}.gif`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, file, { contentType: "image/gif", cacheControl: "31536000" });
  if (error) throw new Error("GIF upload isn't available right now. Try a photo instead.");
  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}
