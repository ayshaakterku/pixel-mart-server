import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getPublicCreatorProfile } from "./creator.service.js";
import type { CreatorParams } from "./creator.validation.js";

export async function getCreator(_req: Request, res: Response) {
  const { params } = (res.locals.validated ?? {}) as { params: CreatorParams };
  const profile = await getPublicCreatorProfile(params.id);
  sendSuccess(res, profile);
}
