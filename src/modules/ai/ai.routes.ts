import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { validate } from "../../middlewares/validate.js";
import { postAiRecommend } from "./ai.controller.js";
import { recommendQuerySchema } from "./ai.validation.js";

export const aiRouter = Router();

// Protect the server-only LLM key and upstream quota from bursts.
const recommendLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many AI Finder requests. Please wait a few minutes and try again.",
  },
});

aiRouter.post(
  "/recommend",
  recommendLimiter,
  validate({ body: recommendQuerySchema }),
  postAiRecommend,
);
