import { Readable } from "stream";

export interface StoredFileResult {
  storedFilename: string;
  storagePath: string;
}

/** Storage abstraction supporting local disk and Azure Blob Storage. */
export interface StorageProvider {
  save(storedFilename: string, buffer: Buffer, contentType?: string): Promise<StoredFileResult>;
  openReadStream(storagePath: string): Promise<Readable> | Readable;
  exists(storagePath: string): Promise<boolean>;
  delete(storagePath: string): Promise<void>;
  getReadSasUrl?(storagePath: string, ttlSeconds: number): Promise<string | null> | string | null;
}
