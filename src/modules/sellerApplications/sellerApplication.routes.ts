import { Router } from "express";
import { verifyAdmin, verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  approveApplication,
  getAdminApplications,
  getMyApplication,
  rejectApplication,
  submitMyApplication,
} from "./sellerApplication.controller.js";
import {
  createSellerApplicationSchema,
  listSellerApplicationsQuerySchema,
  rejectSellerApplicationSchema,
  sellerApplicationIdParamsSchema,
} from "./sellerApplication.validation.js";

/** Buyer application routes. */
export const sellerApplicationsRouter = Router();
sellerApplicationsRouter.get("/me", verifyToken, getMyApplication);
sellerApplicationsRouter.post(
  "/",
  verifyToken,
  verifyBuyer,
  validate({ body: createSellerApplicationSchema }),
  submitMyApplication,
);

/** Admin review routes. */
export const adminSellerApplicationsRouter = Router();
adminSellerApplicationsRouter.use(verifyToken, verifyAdmin);
adminSellerApplicationsRouter.get(
  "/",
  validate({ query: listSellerApplicationsQuerySchema }),
  getAdminApplications,
);
adminSellerApplicationsRouter.patch(
  "/:id/approve",
  validate({ params: sellerApplicationIdParamsSchema }),
  approveApplication,
);
adminSellerApplicationsRouter.patch(
  "/:id/reject",
  validate({ params: sellerApplicationIdParamsSchema, body: rejectSellerApplicationSchema }),
  rejectApplication,
);
