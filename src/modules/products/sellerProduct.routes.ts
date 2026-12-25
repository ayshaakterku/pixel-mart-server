import { Router } from "express";
import { verifySeller, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  archiveMyProduct,
  deleteMyProduct,
  getMyProduct,
  getMyProducts,
  patchMyProduct,
  postMyProduct,
  restoreMyProduct,
} from "./sellerProduct.controller.js";
import {
  createProductSchema,
  productIdParamsSchema,
  sellerProductsQuerySchema,
  updateProductSchema,
} from "./product.validation.js";

/** Seller-owned product routes. Only active sellers can access these. */
export const sellerProductsRouter = Router();
sellerProductsRouter.use(verifyToken, verifySeller);

sellerProductsRouter.get(
  "/",
  validate({ query: sellerProductsQuerySchema }),
  getMyProducts,
);
sellerProductsRouter.post(
  "/",
  validate({ body: createProductSchema }),
  postMyProduct,
);
sellerProductsRouter.get(
  "/:id",
  validate({ params: productIdParamsSchema }),
  getMyProduct,
);
sellerProductsRouter.patch(
  "/:id",
  validate({ params: productIdParamsSchema, body: updateProductSchema }),
  patchMyProduct,
);
sellerProductsRouter.post(
  "/:id/archive",
  validate({ params: productIdParamsSchema }),
  archiveMyProduct,
);
sellerProductsRouter.post(
  "/:id/restore",
  validate({ params: productIdParamsSchema }),
  restoreMyProduct,
);
sellerProductsRouter.delete(
  "/:id",
  validate({ params: productIdParamsSchema }),
  deleteMyProduct,
);
