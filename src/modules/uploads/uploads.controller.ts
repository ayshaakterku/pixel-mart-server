import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { uploadProfileImage } from "./uploads.service.js";

export async function createImageUpload(req: Request, res: Response) {
  const { image } = req.body as { image: string };
  const url = await uploadProfileImage(image);
  sendSuccess(res, { url }, { status: 201, message: "Image uploaded" });
}
