import { ContainerClient, StorageSharedKeyCredential } from "@azure/storage-blob";
import { Readable } from "stream";
import { describe, expect, it, vi } from "vitest";
import { AzureBlobStorageProvider } from "../src/infrastructure/azureBlobStorageProvider";

function createMockContainerClient() {
  const blockBlobClient = {
    url: "https://docintelacct.blob.core.windows.net/documents/sample.pdf",
    uploadData: vi.fn(async () => ({})),
    download: vi.fn(async () => ({
      readableStreamBody: Readable.from(["%PDF-1.4\n"])
    })),
    exists: vi.fn(async () => true),
    deleteIfExists: vi.fn(async () => ({ succeeded: true }))
  };

  const containerClient = {
    containerName: "documents",
    createIfNotExists: vi.fn(async () => ({ succeeded: true })),
    getBlockBlobClient: vi.fn(() => blockBlobClient)
  } as unknown as ContainerClient;

  return { containerClient, blockBlobClient };
}

describe("AzureBlobStorageProvider", () => {
  it("saves, reads, checks existence, deletes, and generates SAS URLs with shared key", async () => {
    const { containerClient, blockBlobClient } = createMockContainerClient();
    const sharedKey = new StorageSharedKeyCredential(
      "docintelacct",
      Buffer.from("secret-account-key-bytes-32chars!").toString("base64")
    );
    const provider = new AzureBlobStorageProvider(
      { connectionString: "UseDevelopmentStorage=true", containerName: "documents" },
      containerClient,
      sharedKey
    );

    const saved = await provider.save("/folder/sample.pdf", Buffer.from("pdf-data"), "application/pdf");
    expect(saved).toEqual({
      storedFilename: "folder/sample.pdf",
      storagePath: "folder/sample.pdf"
    });
    expect(containerClient.createIfNotExists).toHaveBeenCalledTimes(1);
    expect(blockBlobClient.uploadData).toHaveBeenCalledWith(Buffer.from("pdf-data"), {
      blobHTTPHeaders: { blobContentType: "application/pdf" }
    });

    // Second save reuses container check without calling createIfNotExists again
    await provider.save("second.pdf", Buffer.from("next"), "application/pdf");
    expect(containerClient.createIfNotExists).toHaveBeenCalledTimes(1);

    const stream = await provider.openReadStream("folder/sample.pdf");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks).toString("utf8")).toBe("%PDF-1.4\n");

    expect(await provider.exists("folder/sample.pdf")).toBe(true);
    await provider.delete("folder/sample.pdf");
    expect(blockBlobClient.deleteIfExists).toHaveBeenCalledTimes(1);

    const sasUrl = await provider.getReadSasUrl("folder/sample.pdf", 300);
    expect(sasUrl).not.toBeNull();
    expect(sasUrl).toContain("https://docintelacct.blob.core.windows.net/documents/sample.pdf?");
    expect(sasUrl).toContain("sp=r");
    expect(sasUrl).toContain("sig=");
  });

  it("returns null SAS URL when no shared key credential is available", async () => {
    const { containerClient } = createMockContainerClient();
    const provider = new AzureBlobStorageProvider(
      { connectionString: "BlobEndpoint=https://example.invalid;", containerName: "documents" },
      containerClient,
      null
    );

    expect(await provider.getReadSasUrl("sample.pdf", 300)).toBeNull();
  });
});
