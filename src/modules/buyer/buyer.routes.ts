import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/verifyToken.js";
import { getBuyerDashboardOverview } from "./buyer.controller.js";

/** Buyer-only dashboard data. User identity always comes from the verified token. */
export const buyerRouter = Router();
buyerRouter.use(verifyToken, verifyBuyer);
buyerRouter.get("/dashboard", getBuyerDashboardOverview);
