import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  deleteWishlistProduct,
  getMyWishlist,
  postWishlistProduct,
} from "./wishlist.controller.js";
import {
  wishlistProductBodySchema,
  wishlistProductParamsSchema,
} from "./wishlist.validation.js";

/** Buyer-only wishlist embedded in the signed-in user's profile. */
export const wishlistRouter = Router();
wishlistRouter.use(verifyToken, verifyBuyer);

wishlistRouter.get("/", getMyWishlist);
wishlistRouter.post(
  "/",
  validate({ body: wishlistProductBodySchema }),
  postWishlistProduct,
);
wishlistRouter.delete(
  "/:productId",
  validate({ params: wishlistProductParamsSchema }),
  deleteWishlistProduct,
);
