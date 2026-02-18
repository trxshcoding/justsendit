import { z } from "zod";

const CobaltTunnelResponse = z.object({
  status: z.literal("tunnel"),
  url: z.string(),
  filename: z.string(),
});

const CobaltRedirectResponse = z.object({
  status: z.literal("redirect"),
  url: z.string(),
  filename: z.string(),
});

const CobaltPickerItem = z.object({
  type: z.enum(["photo", "video", "gif"]),
  url: z.string(),
  thumb: z.string().optional(),
});

const CobaltPickerResponse = z.object({
  status: z.literal("picker"),
  audio: z.string().optional(),
  audioFilename: z.string().optional(),
  picker: z.array(CobaltPickerItem),
});

const CobaltErrorObject = z.object({
  code: z.string(),
  context: z.record(z.string(), z.unknown()).optional(),
});

const CobaltErrorResponse = z.object({
  status: z.literal("error"),
  error: CobaltErrorObject,
});

const CobaltOutputMetadata = z.object({
  album: z.string().optional(),
  composer: z.string().optional(),
  genre: z.string().optional(),
  copyright: z.string().optional(),
  title: z.string().optional(),
  artist: z.string().optional(),
  album_artist: z.string().optional(),
  track: z.string().optional(),
  date: z.string().optional(),
  sublanguage: z.string().optional(),
});

const CobaltOutput = z.object({
  type: z.string(),
  filename: z.string(),
  metadata: CobaltOutputMetadata.optional(),
  subtitles: z.boolean().optional(),
});

const CobaltAudio = z.object({
  copy: z.boolean(),
  format: z.string(),
  bitrate: z.string(),
  cover: z.boolean().optional(),
  cropCover: z.boolean().optional(),
});

const CobaltLocalProcessingResponse = z.object({
  status: z.literal("local-processing"),
  type: z.enum(["merge", "mute", "audio", "gif", "remux"]),
  service: z.string(),
  tunnel: z.array(z.string()),
  output: CobaltOutput,
  audio: CobaltAudio.optional(),
  isHLS: z.boolean().optional(),
});

export const CobaltResponse = z.discriminatedUnion("status", [
  CobaltTunnelResponse,
  CobaltRedirectResponse,
  CobaltPickerResponse,
  CobaltErrorResponse,
  CobaltLocalProcessingResponse,
]);

export type CobaltResponseType = z.infer<typeof CobaltResponse>;
export type CobaltTunnelType = z.infer<typeof CobaltTunnelResponse>;
export type CobaltRedirectType = z.infer<typeof CobaltRedirectResponse>;
export type CobaltPickerType = z.infer<typeof CobaltPickerResponse>;
export type CobaltErrorType = z.infer<typeof CobaltErrorResponse>;
export type CobaltLocalProcessingType = z.infer<typeof CobaltLocalProcessingResponse>;
export type CobaltPickerItemType = z.infer<typeof CobaltPickerItem>;

export interface CobaltRequestOptions {
  url: string;
  audioOnly?: boolean;
  audioFormat?: "best" | "mp3" | "ogg" | "wav" | "opus";
  audioBitrate?: "320" | "256" | "128" | "96" | "64" | "8";
  videoQuality?: "max" | "4320" | "2160" | "1440" | "1080" | "720" | "480" | "360" | "240" | "144";
}

interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
}

let rateLimitInfo: RateLimitInfo | null = null;
let requestQueue: Array<() => void> = [];
let isProcessing = false;

function getRateLimitWaitTime(): number {
  if (!rateLimitInfo || rateLimitInfo.remaining > 0) return 0;
  const now = Date.now();
  const resetTime = rateLimitInfo.reset * 1000;
  return Math.max(0, resetTime - now);
}

async function waitForRateLimit(): Promise<void> {
  const waitTime = getRateLimitWaitTime();
  if (waitTime > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitTime));
  }
}

function updateRateLimit(headers: Headers): void {
  const limit = headers.get("ratelimit-limit");
  const remaining = headers.get("ratelimit-remaining");
  const reset = headers.get("ratelimit-reset");

  if (limit && remaining && reset) {
    rateLimitInfo = {
      limit: parseInt(limit, 10),
      remaining: parseInt(remaining, 10),
      reset: parseInt(reset, 10),
    };
  }
}

async function processQueue(): Promise<void> {
  if (isProcessing || requestQueue.length === 0) return;
  isProcessing = true;

  while (requestQueue.length > 0) {
    await waitForRateLimit();
    const next = requestQueue.shift();
    if (next) next();
  }

  isProcessing = false;
}

function enqueueRequest(): Promise<void> {
  return new Promise((resolve) => {
    requestQueue.push(() => {
      resolve();
    });
    void processQueue();
  });
}

export async function fetchFromCobalt(options: CobaltRequestOptions): Promise<CobaltResponseType> {
  const endpoint = process.env.COBALT_API_ENDPOINT;
  const apiKey = process.env.COBALT_API_KEY;

  if (!endpoint) {
    throw new Error("COBALT_API_ENDPOINT is not configured");
  }

  if (rateLimitInfo && rateLimitInfo.remaining === 0) {
    await enqueueRequest();
  }

  const body: Record<string, unknown> = {
    url: options.url,
  };

  if (options.audioOnly) {
    body.downloadMode = "audio";
    body.audioFormat = options.audioFormat ?? "mp3";
    body.audioBitrate = options.audioBitrate ?? "128";
  }

  if (options.videoQuality) {
    body.videoQuality = options.videoQuality;
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  if (apiKey) {
    headers["Authorization"] = `Api-Key ${apiKey}`;
  }

  const response = await fetch(`${endpoint}/`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  updateRateLimit(response.headers);

  if (response.status === 429) {
    updateRateLimit(response.headers);
    await waitForRateLimit();
    return fetchFromCobalt(options);
  }

  const data = await response.json();
  return CobaltResponse.parse(data);
}

export async function fetchTunnelFile(url: string): Promise<{
  buffer: Buffer;
  contentType: string;
  contentLength: number | null;
}> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Tunnel fetch failed: ${response.status}`);
  }

  const contentType = response.headers.get("content-type") ?? "application/octet-stream";
  const contentLength = response.headers.get("content-length");
  const estimatedLength = response.headers.get("estimated-content-length");

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  return {
    buffer,
    contentType,
    contentLength: contentLength
      ? parseInt(contentLength, 10)
      : estimatedLength
        ? parseInt(estimatedLength, 10)
        : null,
  };
}
