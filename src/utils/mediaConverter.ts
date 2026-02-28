import sharp from "sharp";

const DISCORD_SUPPORTED_IMAGES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
// const DISCORD_SUPPORTED_VIDEOS = new Set([
//   "video/mp4",
//   "video/webm",
// ]);
const CONVERSION_TIMEOUT_MS = 60_000;

export interface ConvertedMedia {
  buffer: Buffer;
  filename: string;
  contentType: string;
  contentLength: number;
}

function getExtension(contentType: string) {
  const extensions: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
  };
  return extensions[contentType] ?? "";
}
function stripExtension(filename: string) {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot > 0) {
    return filename.slice(0, lastDot);
  }
  return filename;
}
export const replaceExtension = (filename: string, contentType: string) => {
  const ext = getExtension(contentType);
  if (ext) return `${stripExtension(filename)}${ext}`;
  return filename;
};

export function needsConversion(contentType: string) {
  if (!contentType) return false;
  const normalized = contentType.split(";")[0]?.toLowerCase()?.trim() ?? "";

  if (normalized.startsWith("image/")) {
    return !DISCORD_SUPPORTED_IMAGES.has(normalized);
  }
  // else if (normalized.startsWith("video/")) {
  //   return !DISCORD_SUPPORTED_VIDEOS.has(normalized);
  // }

  return false;
}

async function convertImage(buffer: Buffer): Promise<{ buffer: Buffer; contentType: string }> {
  const converted = await sharp(buffer).png().toBuffer();
  return { buffer: converted, contentType: "image/png" };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeoutId: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export async function convertMedia(
  buffer: Buffer,
  filename: string,
  contentType: string,
): Promise<ConvertedMedia> {
  const normalizedContentType = contentType?.split(";")[0]?.toLowerCase()?.trim() ?? "";

  let converted: { buffer: Buffer; contentType: string };

  if (normalizedContentType.startsWith("image/")) {
    converted = await withTimeout(
      convertImage(buffer),
      CONVERSION_TIMEOUT_MS,
      "Image conversion timed out",
    );
  } else {
    throw new Error(`Unsupported content type for conversion: ${contentType}`);
  }

  return {
    buffer: converted.buffer,
    filename: replaceExtension(filename, converted.contentType),
    contentType: converted.contentType,
    contentLength: converted.buffer.length,
  };
}
