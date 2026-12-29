import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { getStorageAdapter } from "./storage";

const originalUploadDir = process.env.UPLOAD_DIR;
let tempDir: string;

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "harborbooks-storage-"));
  process.env.UPLOAD_DIR = tempDir;
});

afterEach(async () => {
  if (originalUploadDir === undefined) delete process.env.UPLOAD_DIR;
  else process.env.UPLOAD_DIR = originalUploadDir;
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe("LocalDiskStorageAdapter via getStorageAdapter", () => {
  it("saves and reads files with preserved binary contents and key format", async () => {
    const adapter = getStorageAdapter();
    const payload = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const key = await adapter.saveFile(payload, "invoice.JPG", "image/png");

    expect(key).toMatch(/^\d+-[a-f0-9]{12}\.png$/);

    const loaded = await adapter.readFile(key);
    expect(loaded).not.toBeNull();
    expect(loaded?.buffer.equals(payload)).toBe(true);
    expect(loaded?.contentType).toBe("image/png");
  });

  it("creates missing nested upload directory automatically", async () => {
    process.env.UPLOAD_DIR = path.join(tempDir, "nested", "uploads");
    const adapter = getStorageAdapter();
    const key = await adapter.saveFile(Buffer.from("pdf"), "bill", "application/pdf");

    expect(key.endsWith(".pdf")).toBe(true);
    const loaded = await adapter.readFile(key);
    expect(loaded?.contentType).toBe("application/pdf");
  });

  it.each([
    ["image/jpeg", ".jpg", "image/jpeg"],
    ["image/png", ".png", "image/png"],
    ["image/webp", ".webp", "image/webp"],
    ["application/pdf", ".pdf", "application/pdf"],
  ])("maps MIME type %s to extension %s and contentType %s", async (mime, ext, contentType) => {
    const adapter = getStorageAdapter();
    const key = await adapter.saveFile(Buffer.from("data"), "file.bin", mime);
    expect(key.endsWith(ext)).toBe(true);
    const loaded = await adapter.readFile(key);
    expect(loaded?.contentType).toBe(contentType);
  });

  it("falls back to lowercased filename extension or .bin when MIME type is unknown", async () => {
    const adapter = getStorageAdapter();

    const jpegKey = await adapter.saveFile(Buffer.from("img"), "receipt.JPEG", "application/x-custom");
    expect(jpegKey.endsWith(".jpeg")).toBe(true);
    expect((await adapter.readFile(jpegKey))?.contentType).toBe("image/jpeg");

    const binKey = await adapter.saveFile(Buffer.from("raw"), "noext", "application/x-unknown");
    expect(binKey.endsWith(".bin")).toBe(true);
    expect((await adapter.readFile(binKey))?.contentType).toBe("application/octet-stream");
  });

  it("returns null for missing files and strips path traversal segments", async () => {
    const adapter = getStorageAdapter();
    expect(await adapter.readFile("does-not-exist.png")).toBeNull();

    const safeFile = await adapter.saveFile(Buffer.from("safe"), "note.pdf", "application/pdf");
    const traversed = await adapter.readFile(`../../nested/${safeFile}`);
    expect(traversed?.buffer.toString()).toBe("safe");

    expect(await adapter.readFile("../../etc/passwd")).toBeNull();
  });
});
