import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { ApiError } from "./apiError.js";

let cachedClient: SupabaseClient | null = null;

export function isStorageConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function getStorageClient() {
  if (!isStorageConfigured()) {
    throw new ApiError(
      503,
      "Private file storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment.",
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  return cachedClient.storage.from(env.SUPABASE_BUCKET);
}

type StorageErrorLike = {
  status?: number;
  statusCode?: string;
  code?: string;
  message?: string;
};

function isNotFound(error: unknown): boolean {
  const candidate = error as StorageErrorLike | undefined;
  return (
    candidate?.status === 404 ||
    candidate?.statusCode === "NoSuchKey" ||
    candidate?.statusCode === "404" ||
    candidate?.code === "NoSuchKey"
  );
}

/**
 * Create a direct-to-Supabase signed upload URL for a product file.
 * The file never passes through the Express server; the server only stores
 * the generated storage key after verifying the object exists.
 */
export async function createProductFileUpload(sellerId: string, extension: string) {
  const storage = getStorageClient();
  const fileKey = `products/${sellerId}/${randomUUID()}.${extension}`;

  const { data, error } = await storage.createSignedUploadUrl(fileKey, { upsert: false });
  if (error || !data) {
    throw new ApiError(502, error?.message ?? "Could not create a file upload URL.");
  }

  return {
    uploadUrl: data.signedUrl,
    token: data.token,
    fileKey: data.path,
    bucket: env.SUPABASE_BUCKET,
    // Signed upload URLs are valid for 2 hours in Supabase Storage.
    expiresInSeconds: 7200,
  };
}

/** Read object metadata for an uploaded product file. Returns null when missing. */
export async function getProductFileInfo(
  fileKey: string,
): Promise<{ size: number | null; contentType: string | null } | null> {
  const storage = getStorageClient();

  const { data, error } = await storage.info(fileKey);
  if (error || !data) {
    if (isNotFound(error)) return null;
    throw new ApiError(502, error?.message ?? "Could not verify the uploaded file.");
  }

  return {
    size: typeof data.size === "number" ? data.size : null,
    contentType: typeof data.contentType === "string" ? data.contentType : null,
  };
}

/**
 * Short-lived signed download URL for a private product file.
 * When a file name is supplied Supabase serves the object as an attachment.
 */
export async function createProductFileDownloadUrl(
  fileKey: string,
  expiresInSeconds = 120,
  downloadFileName?: string,
) {
  const storage = getStorageClient();
  const { data, error } = await storage.createSignedUrl(
    fileKey,
    expiresInSeconds,
    downloadFileName ? { download: downloadFileName } : undefined,
  );
  if (error || !data) {
    throw new ApiError(502, error?.message ?? "Could not create a download link.");
  }
  return { downloadUrl: data.signedUrl, expiresInSeconds };
}

/** Best-effort cleanup when a product or its file is removed. */
export async function removeProductFile(fileKey: string): Promise<void> {
  if (!isStorageConfigured()) return;
  try {
    await getStorageClient().remove([fileKey]);
  } catch (error) {
    console.error("[storage] failed to remove product file:", error);
  }
}
