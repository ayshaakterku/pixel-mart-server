import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  getMyOrder,
  getMyOrders,
  postOrderCancel,
  postOrderCheckout,
  postOrderDownloadUrl,
  postOrderQuote,
} from "./order.controller.js";
import {
  checkoutOrderSchema,
  downloadParamsSchema,
  myOrdersQuerySchema,
  orderIdParamsSchema,
} from "./order.validation.js";

export const ordersRouter = Router();

// Only active buyer accounts can quote, check out, view purchases or download.
ordersRouter.use(verifyToken, verifyBuyer);

const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many checkout attempts. Please wait a few minutes and try again.",
  },
});

const downloadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many download requests. Please wait a few minutes and try again.",
  },
});

ordersRouter.post("/quote", validate({ body: checkoutOrderSchema }), postOrderQuote);

ordersRouter.post(
  "/checkout",
  checkoutLimiter,
  validate({ body: checkoutOrderSchema }),
  postOrderCheckout,
);

ordersRouter.get("/mine", validate({ query: myOrdersQuerySchema }), getMyOrders);

ordersRouter.post(
  "/:orderId/products/:productId/download-url",
  downloadLimiter,
  validate({ params: downloadParamsSchema }),
  postOrderDownloadUrl,
);

ordersRouter.post(
  "/:orderId/cancel",
  validate({ params: orderIdParamsSchema }),
  postOrderCancel,
);

ordersRouter.get("/:orderId", validate({ params: orderIdParamsSchema }), getMyOrder);
