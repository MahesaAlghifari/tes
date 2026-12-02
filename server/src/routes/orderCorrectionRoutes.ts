/**
 * Order Correction Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import { requireAuth, requireRoles } from "../middleware/auth";
import {
  reviewOrderCorrection,
  getOrderCorrectionById,
  listOrderCorrections,
} from "../controllers/orderCorrectionController";

export const orderCorrectionRouter = Router();

orderCorrectionRouter.get(
  "/",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  listOrderCorrections
);
orderCorrectionRouter.get(
  "/:id",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  getOrderCorrectionById
);
orderCorrectionRouter.post(
  "/:id/review",
  requireAuth,
  requireRoles("administrator", "admin"),
  reviewOrderCorrection
);
