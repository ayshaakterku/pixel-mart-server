import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getBuyerDashboard } from "./buyer.service.js";

/** GET /api/buyer/dashboard — the signed-in buyer's live overview. */
export async function getBuyerDashboardOverview(req: Request, res: Response) {
  const dashboard = await getBuyerDashboard(req.user!.id);
  sendSuccess(res, dashboard);
}
