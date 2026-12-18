import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";

const categoryName = z
  .string()
  .trim()
  .min(2, "Category name must be at least 2 characters")
  .max(50, "Category name must be at most 50 characters");

const categorySlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(60, "Slug must be at most 60 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug can only contain lowercase letters, numbers and single hyphens",
  );

export const categoryIdParamsSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid category id"),
});

export const createCategorySchema = z
  .object({
    name: categoryName,
    slug: categorySlug.optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    name: categoryName.optional(),
    slug: categorySlug.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update",
  });

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
