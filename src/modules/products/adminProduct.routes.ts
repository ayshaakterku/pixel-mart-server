import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  approveProduct,
  archiveProduct,
  getAdminProduct,
  getAdminProducts,
  rejectProduct,
  removeProduct,
  restoreProduct,
} from "./adminProduct.controller.js";
import {
  adminProductsQuerySchema,
  productIdParamsSchema,
  rejectProductSchema,
} from "./product.validation.js";

/** Admin product moderation. */
export const adminProductsRouter = Router();
adminProductsRouter.use(verifyToken, verifyAdmin);

adminProductsRouter.get(
  "/",
  validate({ query: adminProductsQuerySchema }),
  getAdminProducts,
);
adminProductsRouter.get(
  "/:id",
  validate({ params: productIdParamsSchema }),
  getAdminProduct,
);
adminProductsRouter.patch(
  "/:id/approve",
  validate({ params: productIdParamsSchema }),
  approveProduct,
);
adminProductsRouter.patch(
  "/:id/reject",
  validate({ params: productIdParamsSchema, body: rejectProductSchema }),
  rejectProduct,
);
adminProductsRouter.patch(
  "/:id/archive",
  validate({ params: productIdParamsSchema }),
  archiveProduct,
);
adminProductsRouter.patch(
  "/:id/restore",
  validate({ params: productIdParamsSchema }),
  restoreProduct,
);
adminProductsRouter.delete(
  "/:id",
  validate({ params: productIdParamsSchema }),
  removeProduct,
);
