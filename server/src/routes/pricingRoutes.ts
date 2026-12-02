/**
 * Pricing Routes (Secured & Validated)
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import {
  getSamsatItems,
  getSamsatItemById,
  createSamsatItem,
  updateSamsatItem,
  updateSamsatItemStatus,
  applySamsatComponentToAll,
  getAllServiceStandards,
  updateServiceStandard,
  applyServiceStandard,
  getAllServicePricing,
  updateServicePricing,
  createServicePricing,
  deleteServicePricing,
  batchReplicateServicePricing,
  getSamsatOperationalTariffs,
  getEffectivePricing,
  updateSamsatOperationalTariffs,
  deleteSamsatOperationalTariff,
} from "../controllers/pricingController";
import { requireAuth, requireRoles } from "../middleware/auth";
import {
  validateBatchReplicateServicePricingPayload,
  validatePricingCreatePayload,
  validatePricingUpdatePayload,
  validateServicePricingPayload,
} from "../middleware/validation";

export const pricingRouter = Router();

// Canonical Effective Pricing (National Default + Per-Samsat Override)
pricingRouter.get("/effective", requireAuth, getEffectivePricing);

// Read operations (Protected with authentication)
pricingRouter.get("/samsat", requireAuth, getSamsatItems);
pricingRouter.get("/samsat/:id", requireAuth, getSamsatItemById);

// Create new Samsat component (Administrator & Admin only)
pricingRouter.post(
  "/samsat",
  requireAuth,
  requireRoles("administrator", "admin"),
  validatePricingCreatePayload,
  createSamsatItem
);

// Update operation (Administrator & Admin only, with numeric validation)
pricingRouter.put(
  "/samsat/:id",
  requireAuth,
  requireRoles("administrator", "admin"),
  validatePricingUpdatePayload,
  updateSamsatItem
);
pricingRouter.patch(
  "/samsat/:id/status",
  requireAuth,
  requireRoles("administrator", "admin"),
  updateSamsatItemStatus
);
pricingRouter.post(
  "/samsat/:id/apply-all",
  requireAuth,
  requireRoles("administrator", "admin"),
  applySamsatComponentToAll
);

// Service Standard Pricing (Set Tarif Standar)
pricingRouter.get("/service-standards", requireAuth, getAllServiceStandards);
pricingRouter.put(
  "/service-standards/:serviceId",
  requireAuth,
  requireRoles("administrator", "admin"),
  updateServiceStandard
);
pricingRouter.post(
  "/service-standards/:serviceId/apply",
  requireAuth,
  requireRoles("administrator", "admin"),
  applyServiceStandard
);

// Service Pricing / Biaya Layanan CRUD
pricingRouter.get("/services", requireAuth, getAllServicePricing);
pricingRouter.post(
  "/services/batch-replicate",
  requireAuth,
  requireRoles("administrator", "admin"),
  validateBatchReplicateServicePricingPayload,
  batchReplicateServicePricing
);
pricingRouter.post(
  "/services",
  requireAuth,
  requireRoles("administrator", "admin"),
  validateServicePricingPayload,
  createServicePricing
);
pricingRouter.put(
  "/services/:id",
  requireAuth,
  requireRoles("administrator", "admin"),
  validateServicePricingPayload,
  updateServicePricing
);
pricingRouter.delete(
  "/services/:id",
  requireAuth,
  requireRoles("administrator", "admin"),
  deleteServicePricing
);

// Samsat Operational Tariffs (Per-Samsat Pricing) CRUD
pricingRouter.get("/samsat-tariffs", requireAuth, getSamsatOperationalTariffs);
pricingRouter.put(
  "/samsat-tariffs",
  requireAuth,
  requireRoles("administrator", "admin"),
  updateSamsatOperationalTariffs
);
pricingRouter.delete(
  "/samsat-tariffs",
  requireAuth,
  requireRoles("administrator", "admin"),
  deleteSamsatOperationalTariff
);
pricingRouter.delete(
  "/samsat-tariffs/:id",
  requireAuth,
  requireRoles("administrator", "admin"),
  deleteSamsatOperationalTariff
);
