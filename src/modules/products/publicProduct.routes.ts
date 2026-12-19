import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { getProductReviews } from "../reviews/review.controller.js";
import { publicReviewsQuerySchema } from "../reviews/review.validation.js";
import { compareProducts, getProduct, getProducts } from "./publicProduct.controller.js";
import {
  compareProductsQuerySchema,
  publicProductParamsSchema,
  publicProductsQuerySchema,
} from "./product.validation.js";

/** Public catalog: only approved products are ever returned. */
export const publicProductsRouter = Router();
publicProductsRouter.get("/", validate({ query: publicProductsQuerySchema }), getProducts);
// Must be declared before /:idOrSlug so "compare" is not treated as a product id.
publicProductsRouter.get(
  "/compare",
  validate({ query: compareProductsQuerySchema }),
  compareProducts,
);
publicProductsRouter.get(
  "/:idOrSlug/reviews",
  validate({ params: publicProductParamsSchema, query: publicReviewsQuerySchema }),
  getProductReviews,
);
publicProductsRouter.get(
  "/:idOrSlug",
  validate({ params: publicProductParamsSchema }),
  getProduct,
);
