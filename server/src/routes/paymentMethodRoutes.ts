/**
 * Payment Method Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import {
  getPaymentMethods,
  getPaymentMethodById,
  createPaymentMethod,
  updatePaymentMethod,
  updatePaymentMethodStatus,
  deletePaymentMethod,
} from "../controllers/paymentMethodController";
import { requireAuth, requireRoles, requirePermission } from "../middleware/auth";

export const paymentMethodRouter = Router();

// Read operations (authenticated users across modules need active channels; full/CRUD gated per role & dynamic RBAC)
paymentMethodRouter.get("/", requireAuth, getPaymentMethods);
paymentMethodRouter.get("/:id", requireAuth, getPaymentMethodById);

// Create, Update, Delete (Enforced dynamically by 'master-metode-pembayaran' manage permission)
paymentMethodRouter.post(
  "/",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  requirePermission("master-metode-pembayaran", "manage"),
  createPaymentMethod
);
paymentMethodRouter.put(
  "/:id",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  requirePermission("master-metode-pembayaran", "manage"),
  updatePaymentMethod
);
paymentMethodRouter.patch(
  "/:id/status",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  requirePermission("master-metode-pembayaran", "manage"),
  updatePaymentMethodStatus
);
paymentMethodRouter.delete(
  "/:id",
  requireAuth,
  requireRoles("administrator", "admin", "finance"),
  requirePermission("master-metode-pembayaran", "manage"),
  deletePaymentMethod
);
