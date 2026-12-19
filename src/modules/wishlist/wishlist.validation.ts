import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";

export const wishlistProductBodySchema = z
  .object({
    productId: z
      .string()
      .trim()
      .regex(OBJECT_ID_PATTERN, "Choose a valid product"),
  })
  .strict();

export const wishlistProductParamsSchema = z.object({
  productId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid product id"),
});

export type WishlistProductInput = z.infer<typeof wishlistProductBodySchema>;
