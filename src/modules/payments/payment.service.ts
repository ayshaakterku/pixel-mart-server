import type Stripe from "stripe";
import { getStripe } from "../../lib/stripe.js";
import { confirmPaidOrder, type StripeSessionLike } from "../orders/order.payments.js";
import {
  cancelOrderFromExpiredSession,
  findOrderByOrderId,
  getOrderPaymentStore,
  markOrderPaymentFailedOnce,
} from "../orders/order.service.js";

export type WebhookResult = {
  processed: boolean;
  reason?: string;
};

export type StripeReturnOutcome = "success" | "failed";

/** Client result path used after Express verifies a Stripe Checkout return. */
export function buildClientPaymentResultPath(
  outcome: StripeReturnOutcome,
  orderId?: string | null,
): string {
  const path = outcome === "success" ? "/payment/success" : "/payment/failed";
  return orderId ? `${path}?orderId=${encodeURIComponent(orderId)}` : path;
}

function sessionFromEvent(event: Stripe.Event): Stripe.Checkout.Session | null {
  const object = event.data?.object as Stripe.Checkout.Session | undefined;
  if (!object || typeof object !== "object") return null;
  return object;
}

/**
 * Process verified Stripe webhook events.
 * Paid transitions re-fetch the Checkout Session from Stripe and verify the
 * amount, currency and metadata before marking an order paid exactly once.
 */
export async function handleStripeWebhookEvent(event: Stripe.Event): Promise<WebhookResult> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const eventSession = sessionFromEvent(event);
      if (!eventSession) return { processed: false, reason: "missing session" };

      // Delayed payment methods complete checkout before payment settles; wait
      // for checkout.session.async_payment_succeeded in that case.
      if (eventSession.payment_status !== "paid") {
        return { processed: false, reason: "payment not settled yet" };
      }

      const orderId = eventSession.metadata?.orderId;
      if (!orderId) return { processed: false, reason: "missing order metadata" };

      const order = await findOrderByOrderId(orderId);
      if (!order) {
        console.warn(`[payments] Stripe webhook referenced unknown order ${orderId}`);
        return { processed: false, reason: "order not found" };
      }

      // Re-fetch from Stripe instead of trusting the webhook payload alone.
      const freshSession = await getStripe().checkout.sessions.retrieve(eventSession.id);
      const result = await confirmPaidOrder(
        getOrderPaymentStore(),
        orderId,
        freshSession as unknown as StripeSessionLike,
      );
      return { processed: !result.alreadyPaid, reason: result.alreadyPaid ? "already paid" : undefined };
    }

    case "checkout.session.async_payment_failed": {
      const eventSession = sessionFromEvent(event);
      const orderId = eventSession?.metadata?.orderId;
      if (!eventSession || !orderId) return { processed: false, reason: "missing order metadata" };
      const order = await findOrderByOrderId(orderId);
      if (!order) return { processed: false, reason: "order not found" };
      await markOrderPaymentFailedOnce(orderId, eventSession as unknown as StripeSessionLike);
      return { processed: true };
    }

    case "checkout.session.expired": {
      const eventSession = sessionFromEvent(event);
      const orderId = eventSession?.metadata?.orderId;
      if (!eventSession || !orderId) return { processed: false, reason: "missing order metadata" };
      const order = await findOrderByOrderId(orderId);
      if (!order) return { processed: false, reason: "order not found" };
      await cancelOrderFromExpiredSession(orderId, eventSession as unknown as StripeSessionLike);
      return { processed: true };
    }

    default:
      return { processed: false, reason: "unhandled event" };
  }
}
