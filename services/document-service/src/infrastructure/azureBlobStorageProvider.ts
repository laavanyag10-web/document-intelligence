import {
  BlobSASPermissions,
  BlobServiceClient,
  ContainerClient,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters
} from "@azure/storage-blob";
import { Readable } from "stream";
import { StorageProvider, StoredFileResult } from "../domain/storage";

export interface AzureBlobOptions {
  connectionString: string;
  containerName: string;
}

function parseSharedKeyCredential(connectionString: string): StorageSharedKeyCredential | null {
  const parts = Object.fromEntries(
    connectionString
      .split(";")
      .map((segment) => segment.trim())
      .filter(Boolean)
      .map((segment) => {
        const eq = segment.indexOf("=");
        return eq > 0 ? [segment.slice(0, eq), segment.slice(eq + 1)] : [segment, ""];
      })
  );

  if (parts.AccountName && parts.AccountKey) {
    return new StorageSharedKeyCredential(parts.AccountName, parts.AccountKey);
  }
  return null;
}

/** Azure Blob Storage implementation of StorageProvider. */
export class AzureBlobStorageProvider implements StorageProvider {
  private readonly containerClient: ContainerClient;
  private readonly sharedKeyCredential: StorageSharedKeyCredential | null;
  private containerEnsured = false;

  constructor(
    options: AzureBlobOptions,
    containerClientOverride?: ContainerClient,
    sharedKeyOverride?: StorageSharedKeyCredential | null
  ) {
    if (containerClientOverride) {
      this.containerClient = containerClientOverride;
      this.sharedKeyCredential = sharedKeyOverride ?? null;
    } else {
      const serviceClient = BlobServiceClient.fromConnectionString(options.connectionString);
      this.containerClient = serviceClient.getContainerClient(options.containerName);
      this.sharedKeyCredential = parseSharedKeyCredential(options.connectionString);
    }
  }

  private async ensureContainer(): Promise<void> {
    if (!this.containerEnsured) {
      await this.containerClient.createIfNotExists();
      this.containerEnsured = true;
    }
  }

  async save(
    storedFilename: string,
    buffer: Buffer,
    contentType?: string
  ): Promise<StoredFileResult> {
    await this.ensureContainer();
    const blobName = storedFilename.replace(/^\/+/, "");
    const blockBlob = this.containerClient.getBlockBlobClient(blobName);

    await blockBlob.uploadData(buffer, {
      blobHTTPHeaders: contentType ? { blobContentType: contentType } : undefined
    });

    return {
      storedFilename: blobName,
      storagePath: blobName
    };
  }

  async openReadStream(storagePath: string): Promise<Readable> {
    const blockBlob = this.containerClient.getBlockBlobClient(storagePath);
    const download = await blockBlob.download(0);
    if (!download.readableStreamBody) {
      throw new Error(`Azure blob stream unavailable for '${storagePath}'`);
    }
    return download.readableStreamBody as Readable;
  }

  async exists(storagePath: string): Promise<boolean> {
    const blockBlob = this.containerClient.getBlockBlobClient(storagePath);
    return blockBlob.exists();
  }

  async delete(storagePath: string): Promise<void> {
    const blockBlob = this.containerClient.getBlockBlobClient(storagePath);
    await blockBlob.deleteIfExists();
  }

  async getReadSasUrl(storagePath: string, ttlSeconds: number): Promise<string | null> {
    if (!this.sharedKeyCredential) {
      return null;
    }
    const blockBlob = this.containerClient.getBlockBlobClient(storagePath);
    const expiresOn = new Date(Date.now() + ttlSeconds * 1000);
    const sas = generateBlobSASQueryParameters(
      {
        containerName: this.containerClient.containerName,
        blobName: storagePath,
        permissions: BlobSASPermissions.parse("r"),
        expiresOn
      },
      this.sharedKeyCredential
    ).toString();

    return `${blockBlob.url}?${sas}`;
  }
}
