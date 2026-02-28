export interface ExternalUpload {
  url: string;
  expiresIn: number | null; // seconds
}

export interface ExternalUploader {
  upload(buffer: Buffer, filename: string, mimeType: string): Promise<ExternalUpload>;
  readonly name: string;
}

export class NotImplementedError extends Error {
  constructor(message = "External uploads are not implemented") {
    super(message);
    this.name = "NotImplementedError";
  }
}

class NoOpUploader implements ExternalUploader {
  readonly name = "none";

  async upload(): Promise<ExternalUpload> {
    throw new NotImplementedError();
  }
}

class LitterboxUploader implements ExternalUploader {
  readonly name = "litterbox";
  private readonly apiUrl = "https://litterbox.catbox.moe/resources/internals/api.php";

  async upload(buffer: Buffer, filename: string, mimeType: string): Promise<ExternalUpload> {
    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimeType });
    formData.append("reqtype", "fileupload");
    formData.append("time", "1h");
    formData.append("fileToUpload", blob, filename);

    const response = await fetch(this.apiUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Litterbox upload failed: ${response.status} ${response.statusText}`);
    }

    const url = await response.text();
    return {
      url: url.trim(),
      expiresIn: 3600,
    };
  }
}

class ZiplineUploader implements ExternalUploader {
  readonly name = "zipline";
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly additionalHeaders: Record<string, string> | null;

  private parseDuration(date: string): number | null {
    if (date.startsWith("date=")) {
      const time = new Date(date.replace("date=", "")).getTime() - Date.now();
      if (Number.isNaN(time)) return null;
      else return time;
    }

    const parts = date.match(/(\d+|\D+)/g);
    if (!parts || !parts.length) return null;
    if (parts.length % 2 === 1) return null;

    let time = 0;
    const multipliers = {
      ms: 1,
      second: 1000,
      minute: 1000 * 60,
      hour: 1000 * 60 * 60,
      day: 1000 * 60 * 60 * 24,
      week: 1000 * 60 * 60 * 24 * 7,
      year: 1000 * 60 * 60 * 24 * 365,
    };

    for (let i = 0; i < parts.length; i += 2) {
      const val = parseInt(parts[i]!, 10);
      const unit = parts[i + 1]!.replace(/[^a-zA-Z]/g, "");

      let mult = 0;
      switch (unit) {
        case "ms":
        case "msec":
        case "msecs":
        case "millisecond":
        case "milliseconds":
          mult = multipliers.ms;
        case "s":
        case "sec":
        case "secs":
        case "second":
        case "seconds":
          mult = multipliers.second;
          break;
        case "m":
        case "min":
        case "mins":
        case "minute":
        case "minutes":
          mult = multipliers.minute;
          break;
        case "h":
        case "hr":
        case "hrs":
        case "hour":
        case "hours":
          mult = multipliers.hour;
          break;
        case "d":
        case "day":
        case "days":
          mult = multipliers.day;
          break;
        case "w":
        case "wk":
        case "wks":
        case "week":
        case "weeks":
          mult = multipliers.week;
          break;
        case "y":
        case "yr":
        case "yrs":
        case "year":
        case "years":
          mult = multipliers.year;
          break;
        default:
          return null;
      }
      time += val * mult;
    }
    return time;
  }

  constructor() {
    const endpoint = process.env.EXTERNAL_UPLOADS_ZIPLINE_ENDPOINT;
    const apiKey = process.env.EXTERNAL_UPLOADS_ZIPLINE_API_KEY;
    const additionalHeaders = process.env.EXTERNAL_UPLOADS_ZIPLINE_ADDITIONAL_HEADERS;

    if (!endpoint || !apiKey) {
      throw new Error(
        "Zipline uploader requires EXTERNAL_UPLOADS_ZIPLINE_ENDPOINT and EXTERNAL_UPLOADS_ZIPLINE_API_KEY environment variables",
      );
    }

    this.endpoint = endpoint;
    this.apiKey = apiKey;
    this.additionalHeaders =
      additionalHeaders && additionalHeaders.length > 0
        ? additionalHeaders.split(";").reduce(
            (acc, header) => {
              const [key, value] = header.split("=");
              if (key && value) {
                acc[key] = value;
              }
              return acc;
            },
            {} as Record<string, string>,
          )
        : { "x-zipline-deletes-at": "1h" };
  }

  async upload(buffer: Buffer, filename: string, mimeType: string): Promise<ExternalUpload> {
    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimeType });
    formData.append("file", blob, filename);

    const headers: Record<string, string> = {
      Authorization: this.apiKey,
    };

    if (this.additionalHeaders) {
      Object.assign(headers, this.additionalHeaders);
    }

    const response = await fetch(`${this.endpoint}/api/upload`, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Zipline upload failed: ${response.status} ${response.statusText}`);
    }

    const result = (await response.json()) as { files: Array<{ url: string }> };
    if (!result.files[0]?.url) throw new Error("Failed to upload " + filename);

    const expiresInMs = headers["x-zipline-deletes-at"]
      ? this.parseDuration(headers["x-zipline-deletes-at"])
      : null;
    return {
      url: result.files[0]?.url,
      expiresIn: expiresInMs ? Math.round(expiresInMs / 1000) : null,
    };
  }
}

export function getUploader(): ExternalUploader {
  const type = process.env.EXTERNAL_UPLOADS_TYPE;
  if (!type || type === "none") {
    return new NoOpUploader();
  }
  if (type === "litterbox") {
    return new LitterboxUploader();
  }
  if (type === "zipline") {
    return new ZiplineUploader();
  }
  return new NoOpUploader();
}

export const externalUploader = getUploader();
