import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import { confirmPaymentSchema } from "../orders/order.validation.js";
import { postConfirmStripePayment, stripeCheckoutReturn } from "./payment.controller.js";

/**
 * Stripe payment routes. The raw-body webhook is mounted directly in app.ts
 * before express.json(); this router only holds authenticated JSON endpoints.
 */
export const paymentsRouter = Router();

const confirmLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many payment confirmation checks. Please wait a moment and try again.",
  },
});

const returnLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many payment return requests. Please wait a moment and try again.",
  },
});

// Stripe's browser return endpoint: public by necessity, verified against
// Stripe's API before marking paid, then answers with an HTTP 303 redirect.
paymentsRouter.get("/stripe/return", returnLimiter, stripeCheckoutReturn);

paymentsRouter.post(
  "/stripe/confirm",
  confirmLimiter,
  verifyToken,
  verifyBuyer,
  validate({ body: confirmPaymentSchema }),
  postConfirmStripePayment,
);
