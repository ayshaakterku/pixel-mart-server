import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { verifySeller, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import { createImageUpload, signProductFileUpload } from "./uploads.controller.js";
import { imageUploadSchema, productFileSignSchema } from "./uploads.validation.js";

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

const productUploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many upload requests. Please wait a few minutes and try again.",
  },
});

uploadsRouter.post(
  "/image",
  uploadLimiter,
  validate({ body: imageUploadSchema }),
  createImageUpload,
);

uploadsRouter.post(
  "/product-file/sign",
  productUploadLimiter,
  verifyToken,
  verifySeller,
  validate({ body: productFileSignSchema }),
  signProductFileUpload,
);
