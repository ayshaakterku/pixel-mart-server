import { z } from "zod";
import { OBJECT_ID_PATTERN } from "../../lib/objectId.js";
import { limitQueryField, pageQueryField } from "../../lib/pagination.js";
import { ORDER_STATUSES } from "./order.types.js";

const productIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_PATTERN, "Invalid product id");

const productIdsSchema = z
  .array(productIdSchema)
  .min(1, "Add at least one product to checkout")
  .max(20, "You can check out at most 20 products at once")
  .transform((ids) => Array.from(new Set(ids)));

/**
 * Strict checkout payload: only product IDs are accepted. Any client-sent
 * price, quantity or total field is rejected with 400.
 */
export const checkoutOrderSchema = z
  .object({
    productIds: productIdsSchema,
  })
  .strict();

export const orderIdParamsSchema = z.object({
  orderId: z
    .string()
    .trim()
    .regex(/^PM-[A-Z0-9]{8}-[A-Z0-9]{8,16}$/i, "Invalid order id"),
});

export const downloadParamsSchema = z.object({
  orderId: z
    .string()
    .trim()
    .regex(/^PM-[A-Z0-9]{8}-[A-Z0-9]{8,16}$/i, "Invalid order id"),
  productId: productIdSchema,
});

export const myOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  page: pageQueryField,
  limit: limitQueryField(8, 30),
});

export const confirmPaymentSchema = z
  .object({
    orderId: z
      .string()
      .trim()
      .regex(/^PM-[A-Z0-9]{8}-[A-Z0-9]{8,16}$/i, "Invalid order id"),
  })
  .strict();

export type CheckoutOrderInput = z.infer<typeof checkoutOrderSchema>;
export type MyOrdersQuery = z.infer<typeof myOrdersQuerySchema>;
export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
