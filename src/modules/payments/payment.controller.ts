import type { Request, Response } from "express";
import type Stripe from "stripe";
import { clientOrigin } from "../../config/auth.js";
import { ApiError } from "../../lib/apiError.js";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getStripe, getStripeWebhookSecret, isStripeConfigured } from "../../lib/stripe.js";
import { confirmPaidOrder, type StripeSessionLike } from "../orders/order.payments.js";
import {
  cancelOrderFromExpiredSession,
  confirmBuyerOrderPayment,
  findOrderByOrderId,
  getOrderPaymentStore,
} from "../orders/order.service.js";
import type { ConfirmPaymentInput } from "../orders/order.validation.js";
import {
  buildClientPaymentResultPath,
  handleStripeWebhookEvent,
  type StripeReturnOutcome,
} from "./payment.service.js";

const ORDER_ID_PATTERN = /^PM-[A-Z0-9]{8}-[A-Z0-9]{8,16}$/i;

function redirectToClientResult(
  res: Response,
  outcome: StripeReturnOutcome,
  orderId?: string | null,
) {
  return res.redirect(303, `${clientOrigin}${buildClientPaymentResultPath(outcome, orderId)}`);
}

/**
 * Stripe webhook endpoint (mounted before express.json with a raw body parser).
 * Returns 2xx for verified/ignored events so Stripe stops retrying; 4xx for
 * invalid signatures or mismatched sessions; 5xx for transient failures.
 */
export async function stripeWebhook(req: Request, res: Response) {
  try {
    const signature = req.headers["stripe-signature"];
    if (!signature || Array.isArray(signature)) {
      throw ApiError.badRequest("Missing Stripe webhook signature.");
    }

    const secret = getStripeWebhookSecret();
    const payload = Buffer.isBuffer(req.body)
      ? req.body
      : typeof req.body === "string"
        ? req.body
        : null;

    if (!payload || (typeof payload === "string" ? payload.length === 0 : payload.length === 0)) {
      throw ApiError.badRequest("Stripe webhook payload is empty.");
    }

    let event: Stripe.Event;
    try {
      event = getStripe().webhooks.constructEvent(payload, signature, secret);
    } catch (error) {
      throw new ApiError(
        400,
        `Invalid Stripe webhook signature: ${error instanceof Error ? error.message : "verification failed"}`,
      );
    }

    const result = await handleStripeWebhookEvent(event);
    res.status(200).json({ received: true, processed: result.processed });
  } catch (error) {
    if (error instanceof ApiError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("[payments] Stripe webhook failed:", error);
    res.status(500).json({
      success: false,
      message: "Stripe webhook processing failed.",
    });
  }
}

/**
 * Browser return URL configured as Stripe Checkout's `success_url`.
 * This endpoint is public because Stripe redirects the browser here without
 * our bearer token; trust comes from re-fetching the Checkout Session with the
 * server's Stripe key and verifying it against the stored order, never from
 * the query string alone. It marks a paid order idempotently (incrementing
 * totalSales at most once) and then responds with HTTP 303 to the client
 * result page. Any invalid/expired/failed return also redirects with 303.
 */
export async function stripeCheckoutReturn(req: Request, res: Response) {
  const rawOrderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : "";
  const orderId = ORDER_ID_PATTERN.test(rawOrderId) ? rawOrderId : null;
  const rawSessionId = typeof req.query.session_id === "string" ? req.query.session_id.trim() : "";
  const sessionId = rawSessionId.length > 0 && rawSessionId.length <= 255 ? rawSessionId : null;

  if (!orderId || !sessionId) {
    redirectToClientResult(res, "failed", orderId);
    return;
  }

  try {
    const order = await findOrderByOrderId(orderId);
    if (!order || order.payment.stripeSessionId !== sessionId) {
      redirectToClientResult(res, "failed", orderId);
      return;
    }

    // Webhook may already have marked this order paid; still return 303 so a
    // refreshed browser lands on the result page without calling Stripe again.
    if (order.orderStatus === "paid" && order.payment.status === "paid") {
      redirectToClientResult(res, "success", orderId);
      return;
    }

    if (!isStripeConfigured()) {
      redirectToClientResult(res, "failed", orderId);
      return;
    }

    const session = (await getStripe().checkout.sessions.retrieve(
      sessionId,
    )) as unknown as StripeSessionLike;

    if (session.payment_status === "paid") {
      await confirmPaidOrder(getOrderPaymentStore(), orderId, session);
      redirectToClientResult(res, "success", orderId);
      return;
    }

    if (session.status === "expired") {
      await cancelOrderFromExpiredSession(orderId, session);
      redirectToClientResult(res, "failed", orderId);
      return;
    }

    // Async payment methods can complete Checkout before payment settles; the
    // client success page polls /api/payments/stripe/confirm until it does.
    redirectToClientResult(res, "success", orderId);
  } catch (error) {
    console.error(
      `[payments] Stripe return verification failed for ${orderId}:`,
      error instanceof Error ? error.message : error,
    );
    redirectToClientResult(res, "failed", orderId);
  }
}

/** Re-check a pending order's Stripe session from the success page. Idempotent. */
export async function postConfirmStripePayment(req: Request, res: Response) {
  const body = (res.locals.validated as { body?: unknown } | undefined)?.body as
    | ConfirmPaymentInput
    | undefined;

  if (!body?.orderId) {
    throw ApiError.badRequest("Order id is required.");
  }

  const order = await confirmBuyerOrderPayment(req.user!.id, body.orderId);
  sendSuccess(res, { order });
}
