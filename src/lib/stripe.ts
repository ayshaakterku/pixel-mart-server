import Stripe from "stripe";
import { env } from "../config/env.js";
import { ApiError } from "./apiError.js";

let cachedStripe: Stripe | null = null;

/** Stripe is optional in local development; secret key is server-only. */
export function isStripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}

export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new ApiError(
      503,
      "Stripe payments are not configured yet. Add STRIPE_SECRET_KEY to the server environment.",
    );
  }

  if (!cachedStripe) {
    cachedStripe = new Stripe(env.STRIPE_SECRET_KEY);
  }

  return cachedStripe;
}

export function getStripeWebhookSecret(): string {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new ApiError(
      503,
      "Stripe webhooks are not configured yet. Add STRIPE_WEBHOOK_SECRET to the server environment.",
    );
  }

  return env.STRIPE_WEBHOOK_SECRET;
}
