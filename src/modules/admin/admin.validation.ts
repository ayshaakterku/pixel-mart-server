import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "../orders/order.types.js";
import { USER_ROLES, USER_STATUSES } from "../users/user.types.js";

export const adminUserIdParamsSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid user id"),
});

export const adminOrderIdParamsSchema = z.object({
  orderId: z
    .string()
    .trim()
    .regex(/^PM-[A-Z0-9]{8}-[A-Z0-9]{8,16}$/i, "Invalid order id"),
});

export const adminReviewIdParamsSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid review id"),
});

const searchField = z.string().trim().min(1).max(100).optional();

export const adminUsersQuerySchema = z.object({
  q: searchField,
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export const adminOrdersQuerySchema = z.object({
  q: searchField,
  status: z.enum(ORDER_STATUSES).optional(),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export const adminPaymentsQuerySchema = z.object({
  q: searchField,
  status: z.enum(PAYMENT_STATUSES).optional(),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

export const adminReviewsQuerySchema = z.object({
  q: searchField,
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
  status: z.enum(["active", "removed", "all"]).default("active"),
  page: pageQueryField,
  limit: limitQueryField(10, 50),
});

/** Admin role changes: only `role` is accepted; no status or profile fields. */
export const changeUserRoleSchema = z
  .object({
    role: z.enum(USER_ROLES),
  })
  .strict();

/** Moderation removal must always include a clear reason. */
export const moderateReviewSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Give a clear moderation reason (at least 5 characters)")
      .max(500, "Moderation reason must be at most 500 characters"),
  })
  .strict();

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;
export type AdminPaymentsQuery = z.infer<typeof adminPaymentsQuerySchema>;
export type AdminReviewsQuery = z.infer<typeof adminReviewsQuerySchema>;
export type ChangeUserRoleInput = z.infer<typeof changeUserRoleSchema>;
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;
