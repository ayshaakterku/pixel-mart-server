import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";

export const sellerSalesQuerySchema = z.object({
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export const sellerReviewsQuerySchema = z.object({
  productId: z
    .string()
    .trim()
    .regex(OBJECT_ID_PATTERN, "Invalid product id")
    .optional(),
  rating: z.coerce
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .optional(),
  page: pageQueryField,
  limit: limitQueryField(8, 50),
});

export type SellerSalesQuery = z.infer<typeof sellerSalesQuerySchema>;
export type SellerReviewsQuery = z.infer<typeof sellerReviewsQuerySchema>;
