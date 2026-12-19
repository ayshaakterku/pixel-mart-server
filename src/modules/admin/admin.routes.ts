import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  blockAdminUserAccount,
  getAdminDashboardOverview,
  getAdminOrderDetail,
  getAdminOrders,
  getAdminPayments,
  getAdminReviews,
  getAdminUserDetail,
  getAdminUsers,
  patchAdminReviewRemoval,
  patchAdminUserRole,
  unblockAdminUserAccount,
} from "./admin.controller.js";
import {
  adminOrderIdParamsSchema,
  adminOrdersQuerySchema,
  adminPaymentsQuerySchema,
  adminReviewIdParamsSchema,
  adminReviewsQuerySchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  changeUserRoleSchema,
  moderateReviewSchema,
} from "./admin.validation.js";

/**
 * Admin-only platform management: analytics, users, orders, payments and
 * review moderation. Identity and admin role are always resolved from the
 * verified token + live database profile.
 */
export const adminRouter = Router();
adminRouter.use(verifyToken, verifyAdmin);

adminRouter.get("/dashboard", getAdminDashboardOverview);

adminRouter.get("/users", validate({ query: adminUsersQuerySchema }), getAdminUsers);
adminRouter.get(
  "/users/:id",
  validate({ params: adminUserIdParamsSchema }),
  getAdminUserDetail,
);
adminRouter.patch(
  "/users/:id/role",
  validate({ params: adminUserIdParamsSchema, body: changeUserRoleSchema }),
  patchAdminUserRole,
);
adminRouter.patch(
  "/users/:id/block",
  validate({ params: adminUserIdParamsSchema }),
  blockAdminUserAccount,
);
adminRouter.patch(
  "/users/:id/unblock",
  validate({ params: adminUserIdParamsSchema }),
  unblockAdminUserAccount,
);

adminRouter.get("/orders", validate({ query: adminOrdersQuerySchema }), getAdminOrders);
adminRouter.get(
  "/orders/:orderId",
  validate({ params: adminOrderIdParamsSchema }),
  getAdminOrderDetail,
);

adminRouter.get(
  "/payments",
  validate({ query: adminPaymentsQuerySchema }),
  getAdminPayments,
);

adminRouter.get("/reviews", validate({ query: adminReviewsQuerySchema }), getAdminReviews);
adminRouter.patch(
  "/reviews/:id/remove",
  validate({ params: adminReviewIdParamsSchema, body: moderateReviewSchema }),
  patchAdminReviewRemoval,
);
