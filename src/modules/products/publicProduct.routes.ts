import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { getProduct, getProducts } from "./publicProduct.controller.js";
import { publicProductParamsSchema, publicProductsQuerySchema } from "./product.validation.js";

/** Public catalog: only approved products are ever returned. */
export const publicProductsRouter = Router();
publicProductsRouter.get("/", validate({ query: publicProductsQuerySchema }), getProducts);
publicProductsRouter.get(
  "/:idOrSlug",
  validate({ params: publicProductParamsSchema }),
  getProduct,
);
