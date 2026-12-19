import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";

export const publicReviewsQuerySchema = z.object({
  page: pageQueryField,
  limit: limitQueryField(5, 20),
});

export const reviewIdParamsSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid review id"),
});

export const reviewEligibilityQuerySchema = z.object({
  productId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid product id"),
});

const ratingSchema = z
  .number()
  .int("Rating must be a whole number")
  .min(1, "Rating must be between 1 and 5")
  .max(5, "Rating must be between 1 and 5");

const commentSchema = z
  .string()
  .trim()
  .min(10, "Review must be at least 10 characters")
  .max(1000, "Review must be at most 1000 characters");

export const createReviewSchema = z
  .object({
    productId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid product id"),
    rating: ratingSchema,
    comment: commentSchema,
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: ratingSchema.optional(),
    comment: commentSchema.optional(),
  })
  .strict()
  .refine((value) => value.rating !== undefined || value.comment !== undefined, {
    message: "Provide a rating or comment to update",
  });

export const myReviewsQuerySchema = z.object({
  page: pageQueryField,
  limit: limitQueryField(8, 30),
});

export type PublicReviewsQuery = z.infer<typeof publicReviewsQuerySchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type MyReviewsQuery = z.infer<typeof myReviewsQuerySchema>;
