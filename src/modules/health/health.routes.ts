import { Router } from "express";
import { env } from "../../config/env.js";
import { sendSuccess } from "../../lib/apiResponse.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  sendSuccess(res, {
    status: "ok",
    service: "pixelmart-server",
    environment: env.NODE_ENV,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});
