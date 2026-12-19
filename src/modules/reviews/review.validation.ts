import { z } from "zod";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";

export const publicReviewsQuerySchema = z.object({
  page: pageQueryField,
  limit: limitQueryField(5, 20),
});

export type PublicReviewsQuery = z.infer<typeof publicReviewsQuerySchema>;
