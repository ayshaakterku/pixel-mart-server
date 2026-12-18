import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { validate } from "../../middlewares/validate.js";
import { createImageUpload } from "./uploads.controller.js";
import { imageUploadSchema } from "./uploads.validation.js";

export const uploadsRouter = Router();

const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many image uploads. Please wait a few minutes and try again.",
  },
});

uploadsRouter.post(
  "/image",
  uploadLimiter,
  validate({ body: imageUploadSchema }),
  createImageUpload,
);
