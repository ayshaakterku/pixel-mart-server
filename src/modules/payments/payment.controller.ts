import type { Request, Response } from "express";
import type Stripe from "stripe";
import { ApiError } from "../../lib/apiError.js";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getStripe, getStripeWebhookSecret } from "../../lib/stripe.js";
import { confirmBuyerOrderPayment } from "../orders/order.service.js";
import type { ConfirmPaymentInput } from "../orders/order.validation.js";
import { handleStripeWebhookEvent } from "./payment.service.js";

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
