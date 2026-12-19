import { z } from "zod";
import { dollarsToCents } from "../../lib/money.js";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";
import {
  MAX_PRODUCT_FILE_BYTES,
  MAX_PRODUCT_PRICE_CENTS,
  MIN_PRODUCT_PRICE_CENTS,
  PRODUCT_FILE_TYPES,
  PRODUCT_SORTS,
  PRODUCT_STATUSES,
} from "./product.types.js";

const httpUrl = z
  .string()
  .trim()
  .max(500, "Image URL is too long")
  .refine((value) => /^https?:\/\/\S+$/i.test(value), "Enter a valid image URL (http or https)");

const nameSchema = z
  .string()
  .trim()
  .min(3, "Product name must be at least 3 characters")
  .max(120, "Product name must be at most 120 characters");

const categoryIdSchema = z
  .string()
  .regex(OBJECT_ID_PATTERN, "Choose a valid category");

const shortDescriptionSchema = z
  .string()
  .trim()
  .min(10, "Short description must be at least 10 characters")
  .max(200, "Short description must be at most 200 characters");

const descriptionSchema = z
  .string()
  .trim()
  .min(30, "Full description must be at least 30 characters")
  .max(5000, "Full description must be at most 5000 characters");

const previewsSchema = z
  .array(httpUrl)
  .min(1, "Add at least one preview image")
  .max(6, "Add at most 6 preview images");

const tagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Tags cannot be empty")
      .max(24, "Each tag must be at most 24 characters"),
  )
  .min(1, "Add at least one tag")
  .max(10, "Use at most 10 tags")
  .transform((tags) => Array.from(new Set(tags.map((tag) => tag.toLowerCase()))));

const priceSchema = z
  .number()
  .int("Price must be an integer number of cents")
  .min(MIN_PRODUCT_PRICE_CENTS, "Price must be at least $0.50")
  .max(MAX_PRODUCT_PRICE_CENTS, "Price must be at most $10,000.00");

const discountPriceSchema = z
  .number()
  .int("Discount price must be an integer number of cents")
  .min(MIN_PRODUCT_PRICE_CENTS, "Discount price must be at least $0.50")
  .max(MAX_PRODUCT_PRICE_CENTS, "Discount price must be at most $10,000.00");

const fileKeySchema = z
  .string()
  .trim()
  .min(5, "Upload the product file first")
  .max(300)
  .regex(
    /^products\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/,
    "Invalid product file key. Upload the file again.",
  );

const fileTypeSchema = z.enum(PRODUCT_FILE_TYPES);

const fileSizeSchema = z
  .number()
  .int("File size must be a whole number of bytes")
  .positive("File size must be greater than zero")
  .max(MAX_PRODUCT_FILE_BYTES, "Product file must be 100 MB or smaller");

const productFields = {
  name: nameSchema,
  categoryId: categoryIdSchema,
  shortDescription: shortDescriptionSchema,
  description: descriptionSchema,
  thumbnail: httpUrl,
  previews: previewsSchema,
  price: priceSchema,
  discountPrice: discountPriceSchema.nullable(),
  tags: tagsSchema,
  fileKey: fileKeySchema,
  fileType: fileTypeSchema,
  fileSize: fileSizeSchema,
};

export const productIdParamsSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid product id"),
});

export const publicProductParamsSchema = z.object({
  idOrSlug: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid product identifier"),
});

export const createProductSchema = z
  .object({
    ...productFields,
    discountPrice: discountPriceSchema.nullable().optional().transform((value) => value ?? null),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.discountPrice !== null && data.discountPrice >= data.price) {
      ctx.addIssue({
        code: "custom",
        path: ["discountPrice"],
        message: "Discount price must be lower than the regular price",
      });
    }
  });

export const updateProductSchema = z
  .object({
    name: nameSchema.optional(),
    categoryId: categoryIdSchema.optional(),
    shortDescription: shortDescriptionSchema.optional(),
    description: descriptionSchema.optional(),
    thumbnail: httpUrl.optional(),
    previews: previewsSchema.optional(),
    price: priceSchema.optional(),
    discountPrice: discountPriceSchema.nullable().optional(),
    tags: tagsSchema.optional(),
    fileKey: fileKeySchema.optional(),
    fileType: fileTypeSchema.optional(),
    fileSize: fileSizeSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update",
  })
  .superRefine((data, ctx) => {
    if (
      data.price !== undefined &&
      data.discountPrice !== undefined &&
      data.discountPrice !== null &&
      data.discountPrice >= data.price
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["discountPrice"],
        message: "Discount price must be lower than the regular price",
      });
    }
  });

const decimalPriceQuery = z
  .string()
  .trim()
  .regex(/^\d{1,6}(?:\.\d{1,2})?$/, "Use a valid price amount (for example 19.99)")
  .transform((value) => dollarsToCents(value) ?? 0);

export const publicProductsQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    category: z
      .string()
      .trim()
      .toLowerCase()
      .max(60)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid category slug")
      .optional(),
    minPrice: decimalPriceQuery.optional(),
    maxPrice: decimalPriceQuery.optional(),
    rating: z.coerce.number().min(1, "Rating must be between 1 and 5").max(5, "Rating must be between 1 and 5").optional(),
    fileType: z.enum(PRODUCT_FILE_TYPES).optional(),
    sort: z.enum(PRODUCT_SORTS).default("newest"),
    page: pageQueryField,
    limit: limitQueryField(12, 24),
  })
  .refine(
    (query) =>
      query.minPrice === undefined ||
      query.maxPrice === undefined ||
      query.minPrice <= query.maxPrice,
    { message: "Minimum price cannot be greater than maximum price", path: ["minPrice"] },
  );

export const sellerProductsQuerySchema = z.object({
  status: z.enum(PRODUCT_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  page: pageQueryField,
  limit: limitQueryField(8, 50),
});

export const adminProductsQuerySchema = z.object({
  status: z.enum(PRODUCT_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export const rejectProductSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Give a clear rejection reason (at least 5 characters)")
      .max(500, "Rejection reason must be at most 500 characters"),
  })
  .strict();

export const compareProductsQuerySchema = z.object({
  ids: z
    .string()
    .trim()
    .min(1, "Select at least one product to compare")
    .transform((value) =>
      value
        .split(",")
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(
          z
            .string()
            .regex(OBJECT_ID_PATTERN, "One or more product ids are invalid"),
        )
        .min(1, "Select at least one product to compare")
        .max(3, "You can compare up to 3 products"),
    )
    .refine((ids) => new Set(ids).size === ids.length, {
      message: "Choose different products to compare",
    }),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type PublicProductsQuery = z.infer<typeof publicProductsQuerySchema>;
export type CompareProductsQuery = z.infer<typeof compareProductsQuerySchema>;
export type SellerProductsQuery = z.infer<typeof sellerProductsQuerySchema>;
export type AdminProductsQuery = z.infer<typeof adminProductsQuerySchema>;
export type RejectProductInput = z.infer<typeof rejectProductSchema>;
