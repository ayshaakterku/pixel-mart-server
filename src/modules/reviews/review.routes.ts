import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  deleteReview,
  getEligibleReviews,
  getMyReviews,
  getProductReviewEligibility,
  patchReview,
  postReview,
} from "./review.controller.js";
import {
  createReviewSchema,
  myReviewsQuerySchema,
  reviewEligibilityQuerySchema,
  reviewIdParamsSchema,
  updateReviewSchema,
} from "./review.validation.js";

/**
 * Authenticated review routes. Only active buyer accounts can create, edit or
 * delete reviews; verified purchase + one-per-product is enforced in the service.
 */
export const reviewsRouter = Router();
reviewsRouter.use(verifyToken, verifyBuyer);

reviewsRouter.get("/me", validate({ query: myReviewsQuerySchema }), getMyReviews);
reviewsRouter.get("/eligible", getEligibleReviews);
reviewsRouter.get(
  "/eligibility",
  validate({ query: reviewEligibilityQuerySchema }),
  getProductReviewEligibility,
);
reviewsRouter.post("/", validate({ body: createReviewSchema }), postReview);
reviewsRouter.patch(
  "/:id",
  validate({ params: reviewIdParamsSchema, body: updateReviewSchema }),
  patchReview,
);
reviewsRouter.delete("/:id", validate({ params: reviewIdParamsSchema }), deleteReview);
