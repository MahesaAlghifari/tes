/**
 * Document Routes
 * Admin SUN89 — Biro Jasa Management System
 */

import { Router } from "express";
import multer from "multer";
import { CONFIG } from "../config/env";
import { requireAuth } from "../middleware/auth";
import { uploadRateLimiter } from "../middleware/rateLimiter";
import path from "node:path";
import { ApiError } from "../middleware/errorHandler";
import {
  uploadDocument,
  getDocumentById,
  createAccessTicket,
  previewDocument,
  downloadDocument,
  getDocumentsByOrder,
  getDocumentsByInvoice,
  deleteDocument,
  linkDocumentToOrder,
} from "../controllers/documentController";

export const documentRouter = Router();

// Configure Multer with in-memory buffering & strict size limits
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: CONFIG.MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    // Fast pre-filter for dangerous executable/script extensions
    const ext = path.extname(file.originalname || "").toLowerCase();
    const disallowed = [".exe", ".dll", ".bat", ".cmd", ".sh", ".php", ".js", ".mjs", ".vbs", ".ps1", ".jar", ".msi", ".scr", ".com", ".phtml"];
    if (disallowed.includes(ext)) {
      return cb(new ApiError(400, "DISALLOWED_FILE_EXTENSION", `Ekstensi '${ext}' dilarang demi keamanan sistem.`));
    }
    cb(null, true);
  },
});

// Document Upload Route (Protected, Rate-Limited, Single File)
documentRouter.post(
  "/upload",
  requireAuth,
  uploadRateLimiter,
  (req, res, next) => {
    upload.single("file")(req, res, (err: any) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          const maxMb = Math.round(CONFIG.MAX_FILE_SIZE_BYTES / (1024 * 1024));
          return next(new ApiError(400, "FILE_TOO_LARGE", `Ukuran berkas melebihi batas maksimum yang diizinkan (${maxMb}MB).`));
        }
        if (err instanceof ApiError) {
          return next(err);
        }
        return next(new ApiError(400, "UPLOAD_ERROR", err?.message || "Gagal memproses berkas unggahan."));
      }
      next();
    });
  },
  uploadDocument
);

// Collections
documentRouter.get("/order/:orderNo", requireAuth, getDocumentsByOrder);
documentRouter.get("/invoice/:invoiceId", requireAuth, getDocumentsByInvoice);

// Short-Lived Access Ticket Issuance (Protected by Bearer JWT)
documentRouter.post("/:id/ticket", requireAuth, createAccessTicket);

// Media Streaming & Preview (Protected by Bearer JWT or Short-Lived Access Ticket)
documentRouter.get("/:id/preview", previewDocument);
documentRouter.get("/:id/download", downloadDocument);

// Single Resource Management
documentRouter.get("/:id", requireAuth, getDocumentById);
documentRouter.patch("/:id/link-order", requireAuth, linkDocumentToOrder);
documentRouter.delete("/:id", requireAuth, deleteDocument);
