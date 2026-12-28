import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export interface StorageAdapter {
  saveFile(buffer: Buffer, filename: string, mimeType: string): Promise<string>;
  readFile(key: string): Promise<{ buffer: Buffer; contentType: string } | null>;
}

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

class LocalDiskStorageAdapter implements StorageAdapter {
  private baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  async saveFile(buffer: Buffer, filename: string, mimeType: string): Promise<string> {
    await fs.mkdir(this.baseDir, { recursive: true });
    const safeExt = EXT_BY_MIME[mimeType] || path.extname(filename).toLowerCase() || ".bin";
    const key = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${safeExt}`;
    const fullPath = path.join(this.baseDir, key);
    await fs.writeFile(fullPath, buffer);
    return key;
  }

  async readFile(key: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    const cleanKey = path.basename(key);
    const fullPath = path.join(this.baseDir, cleanKey);
    try {
      const buffer = await fs.readFile(fullPath);
      const ext = path.extname(cleanKey).toLowerCase();
      return {
        buffer,
        contentType: MIME_BY_EXT[ext] || "application/octet-stream",
      };
    } catch {
      return null;
    }
  }
}

export function getStorageAdapter(): StorageAdapter {
  // Future cloud drivers (s3, gcs, r2) can be switched here via process.env.STORAGE_DRIVER
  const uploadDir = process.env.UPLOAD_DIR || "./uploads";
  return new LocalDiskStorageAdapter(uploadDir);
}
