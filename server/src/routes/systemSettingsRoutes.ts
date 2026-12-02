/**
 * System Settings & Regional Tax Rules SSOT Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import {
  getSsotOverview,
  updateSystemSetting,
  updateRegionalTaxRule,
} from "../controllers/systemSettingsController";
import { requireAuth, requireRoles } from "../middleware/auth";

export const systemSettingsRouter = Router();

systemSettingsRouter.get(
  "/",
  requireAuth,
  requireRoles("administrator", "admin", "finance", "messenger"),
  getSsotOverview
);

systemSettingsRouter.put(
  "/:key",
  requireAuth,
  requireRoles("administrator"),
  updateSystemSetting
);

systemSettingsRouter.put(
  "/regional-rules/:id",
  requireAuth,
  requireRoles("administrator"),
  updateRegionalTaxRule
);
