import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getHomeOverview } from "./home.service.js";

export async function getHome(_req: Request, res: Response) {
  const overview = await getHomeOverview();
  sendSuccess(res, overview);
}
