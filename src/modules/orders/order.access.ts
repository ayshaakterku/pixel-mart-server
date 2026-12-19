import type { ObjectId } from "mongodb";
import { ApiError } from "../../lib/apiError.js";
import type { OrderItem, OrderStatus, PaymentStatus } from "./order.types.js";

export type DownloadableOrder = {
  buyerId: string;
  orderStatus: OrderStatus | string;
  payment: { status: PaymentStatus | string };
  items: Array<Pick<OrderItem, "productId">>;
};

/**
 * Secure download gate:
 * - the order must belong to the requesting buyer (403 otherwise),
 * - the order must be paid (403 otherwise),
 * - the product must be part of that order (404 otherwise).
 */
export function assertDownloadAccess<T extends DownloadableOrder>(
  order: T | null,
  buyerId: string,
  productId: ObjectId,
): T["items"][number] {
  if (!order) {
    throw ApiError.notFound("Order not found");
  }

  if (order.buyerId !== buyerId) {
    throw ApiError.forbidden("You can only download products from your own orders.");
  }

  if (order.orderStatus !== "paid" || order.payment.status !== "paid") {
    throw ApiError.forbidden("Downloads unlock once your payment is confirmed.");
  }

  const item = order.items.find((entry) => entry.productId.equals(productId));
  if (!item) {
    throw ApiError.notFound("This product is not part of the order.");
  }

  return item;
}
