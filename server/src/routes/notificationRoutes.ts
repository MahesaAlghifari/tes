/**
 * Notification Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import {
  getNotificationSettings,
  updateNotificationSettings,
  sendTestEmail,
  getNotificationLogs,
} from "../controllers/notificationController";
import { requireAuth, requireRoles } from "../middleware/auth";

export const notificationRouter = Router();

// Retrieve global notification settings & SMTP engine status (read-only view for non-SVP roles)
notificationRouter.get(
  "/settings",
  requireAuth,
  requireRoles("administrator", "admin", "finance", "messenger"),
  getNotificationSettings
);

// Update global notification settings (strictly SPV / administrator only)
notificationRouter.put(
  "/settings",
  requireAuth,
  requireRoles("administrator"),
  updateNotificationSettings
);

// Trigger a diagnostic test email (strictly SPV / administrator only)
notificationRouter.post(
  "/test-email",
  requireAuth,
  requireRoles("administrator"),
  sendTestEmail
);

// Get historical notification delivery logs (strictly SPV / administrator only)
notificationRouter.get(
  "/logs",
  requireAuth,
  requireRoles("administrator"),
  getNotificationLogs
);
