export interface ExternalUploader {
  upload(buffer: Buffer, filename: string, mimeType: string): Promise<string>;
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

  async upload(): Promise<string> {
    throw new NotImplementedError();
  }
}

class StubUploader implements ExternalUploader {
  readonly name = "stub";

  async upload(): Promise<string> {
    throw new NotImplementedError("External uploads are not yet implemented. Check back later!");
  }
}

export function getUploader(): ExternalUploader {
  const type = process.env.EXTERNAL_UPLOADS_TYPE;
  if (!type || type === "none") {
    return new NoOpUploader();
  }
  return new StubUploader();
}

export const externalUploader = getUploader();
