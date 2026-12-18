import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { createProductFileUpload } from "../../lib/storage.js";
import { uploadProfileImage } from "./uploads.service.js";
import type { ProductFileSignInput } from "./uploads.validation.js";

export async function createImageUpload(req: Request, res: Response) {
  const { image } = req.body as { image: string };
  const url = await uploadProfileImage(image);
  sendSuccess(res, { url }, { status: 201, message: "Image uploaded" });
}

/**
 * Create a short-lived signed upload URL for a private product file.
 * The client uploads directly to Supabase Storage; the file never passes
 * through this server.
 */
export async function signProductFileUpload(req: Request, res: Response) {
  const { fileName, fileSize } = req.body as ProductFileSignInput;
  const dotIndex = fileName.lastIndexOf(".");
  const fileType = fileName.slice(dotIndex + 1).toLowerCase();

  const upload = await createProductFileUpload(req.user!.id, fileType);
  sendSuccess(
    res,
    { ...upload, fileType, fileSize },
    { status: 201, message: "Upload URL created" },
  );
}
