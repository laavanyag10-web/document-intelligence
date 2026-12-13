import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { StorageProvider, StoredFileResult } from "../domain/storage";

/** Local filesystem StorageProvider rooted at a fixed uploads directory. */
export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(baseDir: string) {
    this.rootDir = path.resolve(baseDir);
    fs.mkdirSync(this.rootDir, { recursive: true });
  }

  async save(storedFilename: string, buffer: Buffer): Promise<StoredFileResult> {
    const safeName = path.basename(storedFilename);
    const fullPath = this.resolveSafePath(safeName);
    await fs.promises.writeFile(fullPath, buffer);
    return {
      storedFilename: safeName,
      storagePath: safeName
    };
  }

  openReadStream(storagePath: string): Readable {
    const fullPath = this.resolveSafePath(storagePath);
    return fs.createReadStream(fullPath);
  }

  async exists(storagePath: string): Promise<boolean> {
    const fullPath = this.resolveSafePath(storagePath);
    try {
      await fs.promises.access(fullPath, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }

  async delete(storagePath: string): Promise<void> {
    const fullPath = this.resolveSafePath(storagePath);
    try {
      await fs.promises.unlink(fullPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }

  private resolveSafePath(storagePath: string): string {
    const safeName = path.basename(storagePath);
    const resolved = path.resolve(this.rootDir, safeName);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error("Invalid storage path");
    }
    return resolved;
  }
}
