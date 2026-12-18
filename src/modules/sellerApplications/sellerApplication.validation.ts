import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";
import { SELLER_APPLICATION_STATUSES } from "./sellerApplication.types.js";

const optionalHttpUrl = z
  .string()
  .trim()
  .max(500, "Portfolio URL must be at most 500 characters")
  .refine(
    (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
    "Enter a valid URL starting with http:// or https://",
  )
  .optional()
  .transform((value) => (value ? value : undefined));

export const sellerApplicationIdParamsSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid application id"),
});

export const createSellerApplicationSchema = z
  .object({
    storeName: z
      .string()
      .trim()
      .min(2, "Store name must be at least 2 characters")
      .max(80, "Store name must be at most 80 characters"),
    description: z
      .string()
      .trim()
      .min(20, "Describe your store in at least 20 characters")
      .max(1500, "Description must be at most 1500 characters"),
    phone: z
      .string()
      .trim()
      .max(30, "Phone number is too long")
      .refine(
        (value) => /^[+0-9()\-.\s]{6,30}$/.test(value),
        "Enter a valid phone number (digits, spaces, +, -, parentheses)",
      ),
    portfolioUrl: optionalHttpUrl,
    experience: z
      .string()
      .trim()
      .max(1000, "Experience must be at most 1000 characters")
      .optional()
      .transform((value) => (value ? value : undefined)),
  })
  .strict();

export const rejectSellerApplicationSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Give a clear rejection reason (at least 5 characters)")
      .max(500, "Reason must be at most 500 characters"),
  })
  .strict();

export const listSellerApplicationsQuerySchema = z.object({
  status: z.enum(SELLER_APPLICATION_STATUSES).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export type CreateSellerApplicationInput = z.infer<typeof createSellerApplicationSchema>;
export type RejectSellerApplicationInput = z.infer<typeof rejectSellerApplicationSchema>;
export type ListSellerApplicationsQuery = z.infer<typeof listSellerApplicationsQuerySchema>;
