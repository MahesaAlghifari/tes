/**
 * Wilayah & Samsat Office Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import { wilayahController } from "../controllers/wilayahController";
import { requireAuth, requireRoles } from "../middleware/auth";

export const wilayahRouter = Router();

// Wilayah Administratif Indonesia (38 Provinsi & 514 Kabupaten/Kota)
wilayahRouter.get("/", requireAuth, (req, res, next) => wilayahController.getWilayahList(req, res, next));
wilayahRouter.get("/provinces", requireAuth, (req, res, next) => wilayahController.getProvinces(req, res, next));
wilayahRouter.get("/:kode", requireAuth, (req, res, next) => wilayahController.getWilayahByKode(req, res, next));

// Samsat Offices
export const samsatOfficeRouter = Router();
samsatOfficeRouter.get("/", requireAuth, (req, res, next) => wilayahController.getSamsatOffices(req, res, next));
samsatOfficeRouter.post("/", requireAuth, requireRoles("administrator", "admin"), (req, res, next) =>
  wilayahController.createSamsatOffice(req, res, next)
);
samsatOfficeRouter.put("/:id", requireAuth, requireRoles("administrator", "admin"), (req, res, next) =>
  wilayahController.updateSamsatOffice(req, res, next)
);
samsatOfficeRouter.delete("/:id", requireAuth, requireRoles("administrator", "admin"), (req, res, next) =>
  wilayahController.deleteSamsatOffice(req, res, next)
);
