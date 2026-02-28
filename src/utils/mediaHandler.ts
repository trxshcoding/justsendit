import {
  type CobaltResponseType,
  type CobaltPickerType,
  fetchFromCobalt,
  fetchTunnelFile,
} from "../services/cobalt.ts";
import { externalUploader } from "../services/externalUpload.ts";
import { DISCORD_MAX_FILE_SIZE, MAX_GALLERY_ITEMS } from "../constants.ts";
import type { CobaltRequestOptions } from "../services/cobalt.ts";
import { needsConversion, convertMedia, replaceExtension } from "./mediaConverter.ts";
import {
  ComponentTypes,
  type CreateMessageOptions,
  MessageFlags,
  type MediaGalleryItem,
} from "oceanic.js";
import { inspect } from "util";
import { toHumanReadableTime } from "./parsing.ts";

export interface MediaFile {
  buffer: Buffer;
  filename: string;
  contentType: string;
  externalUrl?: string;
  expiresIn?: number | null;
}

export interface MediaResult {
  files: MediaFile[];
  hasMore: boolean;
  totalItems: number;
}

export class MediaTooLargeError extends Error {
  constructor(
    public size: number,
    public filename: string,
  ) {
    super(`File "${filename}" (${(size / 1024 / 1024).toFixed(2)}MB) exceeds Discord's 10MB limit`);
    this.name = "MediaTooLargeError";
  }
}

export class CobaltError extends Error {
  constructor(
    public code: string,
    public context?: Record<string, unknown>,
  ) {
    super(`Cobalt error: ${code}`);
    this.name = "CobaltError";
  }
}

export async function processMedia(
  url: string,
  options: Omit<CobaltRequestOptions, "url"> = {},
): Promise<MediaResult> {
  const response = await fetchFromCobalt({ url, ...options });
  return handleCobaltResponse(response);
}

export async function handleCobaltResponse(response: CobaltResponseType): Promise<MediaResult> {
  switch (response.status) {
    case "error":
      throw new CobaltError(response.error.code, response.error.context);

    case "redirect":
    case "tunnel": {
      const file = await downloadAndHandleSize(response.url, response.filename);
      return { files: [file], hasMore: false, totalItems: 1 };
    }

    case "picker": {
      return handlePickerResponse(response);
    }

    case "local-processing": {
      const files: MediaFile[] = [];
      for (const tunnelUrl of response.tunnel) {
        const file = await downloadAndHandleSize(tunnelUrl, response.output.filename);
        files.push(file);
      }
      return { files, hasMore: false, totalItems: files.length };
    }

    default:
      throw new Error(`Unknown cobalt response status: ${(response as { status: string }).status}`);
  }
}

async function handlePickerResponse(response: CobaltPickerType): Promise<MediaResult> {
  const items = response.picker;
  const totalItems = items.length;
  const itemsToSend = items.slice(0, MAX_GALLERY_ITEMS);
  const hasMore = totalItems > MAX_GALLERY_ITEMS;

  const downloadPromises = itemsToSend.map((item) =>
    downloadAndHandleSize(item.url, generatePickerItemFilename(item.url, item.type)),
  );

  if (response.audio) {
    downloadPromises.push(
      downloadAndHandleSize(response.audio, response.audioFilename ?? "audio.mp3"),
    );
  }

  const files = await Promise.all(downloadPromises);

  return { files, hasMore, totalItems };
}

async function downloadAndHandleSize(url: string, filename: string): Promise<MediaFile> {
  let { buffer, contentType, contentLength } = await fetchTunnelFile(url);
  filename = replaceExtension(filename, contentType);

  if (needsConversion(contentType)) {
    try {
      const converted = await convertMedia(buffer, filename, contentType);
      ({ buffer, contentType, contentLength, filename } = converted);
    } catch (error) {
      console.error(`Failed to convert ${filename}:`, error);
    }
  }

  const size = contentLength ?? buffer.length;
  if (
    process.env.EXTERNAL_UPLOADS_ALWAYS_USE ||
    size > DISCORD_MAX_FILE_SIZE ||
    buffer.length > DISCORD_MAX_FILE_SIZE
  ) {
    if (process.env.EXTERNAL_UPLOADS_TYPE?.toLowerCase() !== "none") {
      const { url, expiresIn } = await externalUploader.upload(buffer, filename, contentType);
      return { buffer, filename, contentType, externalUrl: url, expiresIn };
    }
    throw new MediaTooLargeError(buffer.length, filename);
  }

  return { buffer, filename, contentType };
}

function generatePickerItemFilename(url: string, type: string): string {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname;
    const segments = pathname.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? "file";
    const extension =
      type === "photo" ? ".jpg" : type === "video" ? ".mp4" : type === "gif" ? ".gif" : "";
    if (lastSegment.includes(".")) return lastSegment;
    return `${lastSegment}${extension}`;
  } catch {
    return `media_${type}`;
  }
}

export async function processPickerSelection(
  pickerResponse: CobaltPickerType,
  selectedIndices: number[],
): Promise<MediaFile[]> {
  const files: MediaFile[] = [];
  const selectedItems = selectedIndices
    .map((i) => pickerResponse.picker[i])
    .filter((item): item is NonNullable<typeof item> => item !== undefined);

  for (const item of selectedItems) {
    const file = await downloadAndHandleSize(
      item.url,
      generatePickerItemFilename(item.url, item.type),
    );
    files.push(file);
  }

  return files;
}

export interface DiscordFile {
  name: string;
  contents: Buffer;
  contentType: string;
}

export function formatFilesForDiscord(files: MediaFile[]): DiscordFile[] {
  return files
    .filter((f) => !f.externalUrl)
    .map((f) => ({
      name: f.filename,
      contents: f.buffer,
      contentType: f.contentType,
    }));
}

export function buildResponseContent(result: MediaResult): CreateMessageOptions {
  let content = "";
  if (result.hasMore) {
    content += `
-# has ${result.totalItems} items - only the first ${result.files.length} shown`;
  }

  const expiries = result.files.map((f) => f.expiresIn).filter((e): e is number => !!e || e === 0);
  if (expiries.length > 0) {
    // realistically they should all be identical
    const shortestExpiry = Math.min(...expiries);
    content += `
-# some files are above discord's 10mb limit and will expire in ${toHumanReadableTime(shortestExpiry)}`;
  }

  const response: CreateMessageOptions = {
    components: [],
  };
  if (content.length)
    response.components!.push({
      type: ComponentTypes.TEXT_DISPLAY,
      content,
    });

  if (result.files.length > 0) {
    const galleryItems = result.files.map((f) => ({
      media: { url: f.externalUrl ?? `attachment://${f.filename}`, content_type: f.contentType },
      description: f.filename,
    })) satisfies MediaGalleryItem[];

    response.components!.push({
      type: ComponentTypes.MEDIA_GALLERY,
      items: galleryItems,
    });
    response.flags = MessageFlags.IS_COMPONENTS_V2;
  }

  return response;
}

export function handleCommandError(error: unknown, context: string) {
  if (error instanceof MediaTooLargeError) {
    return {
      content: error.message.toLowerCase(),
      files: [],
    };
  } else if (error instanceof CobaltError) {
    switch (error.code) {
      case "error.api.link.invalid":
        return {
          content: "unknown link",
          files: [],
        };
      case "error.api.fetch.empty":
        return {
          content: "couldn't find anything to save",
          files: [],
        };
      default:
        return {
          content: `could not fetch: ${error.code}`,
          files: [],
        };
    }
  } else {
    console.error(`${context} error:`, inspect(error, { depth: 6, colors: true }));
    return {
      content: "something went wrong!",
      files: [],
    };
  }
}
