  /**
 * Public Customer API Controller
 * Admin SUN89 — Biro Jasa Management System
 * 
 * Provides public endpoints for the Customer Website:
 * 1. Master Data (Services, Samsat Offices, Safe Pricing Estimates)
 * 2. Customer Order Creation (Idempotent, Anti-Tampering, File Upload)
 * 3. Customer Order Tracking (Nopol Search & Detail Timeline)
 */

import { Request, Response, NextFunction } from "express";
import { runInTransaction } from "../database/db";
import { serviceRepository } from "../repositories/dbServiceRepository";
import { dbWilayahRepository } from "../repositories/dbWilayahRepository";
import { dbPaymentMethodRepository } from "../repositories/dbPaymentMethodRepository";
import { dbDocumentRepository } from "../repositories/dbDocumentRepository";
import { dbOrderRepository } from "../repositories/dbOrderRepository";
import { dbFinanceRepository } from "../repositories/dbFinanceRepository";
import { dbCustomerRepository, PublicCustomerAccountRow } from "../repositories/dbCustomerRepository";
import { dbVehicleRepository } from "../repositories/dbVehicleRepository";
import { dbSystemSettingsRepository } from "../repositories/dbSystemSettingsRepository";
import { orderService } from "../services/orderService";
import { documentService } from "../services/documentService";
import { validateUploadedDocument } from "../utils/fileValidation";
import {
  buildPublicPricingCatalog,
  calculatePublicOrderPricing,
} from "../utils/publicPricingEstimator";
import { ApiError } from "../middleware/errorHandler";
import { extractIdempotencyKey } from "../utils/idempotency";
import { TokenPayload, generateToken, hashPassword, verifyPassword, verifyToken } from "../utils/crypto";
import { inferDocumentFileType, normalizeDocSlotKey } from "../../../src/domain/document/documentSlots";

function normalizePublicVehicleType(value: unknown): "Mobil" | "Motor" {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  return raw === "motor" || raw === "r2" ? "Motor" : "Mobil";
}

function sanitizeOptionalText(value: unknown, maxLen = 255): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PUBLIC MASTER DATA
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/v1/public/services
 * Returns list of active services available for customer ordering.
 */
export async function getPublicServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const activeServices = serviceRepository.getActive();

    const data = activeServices.map((s, idx) => ({
      serviceId: s.id,
      serviceName: s.nama_layanan,
      kodeLayanan: s.kode_layanan,
      kategori: s.kategori,
      memerlukanSamsatTujuan: Boolean(s.memerlukan_samsat_tujuan),
      deskripsi: s.deskripsi || "",
      persyaratan: s.requirements || [],
      urutan: s.urutan ?? idx + 1,
    }));

    res.status(200).json({
      success: true,
      message: "Daftar layanan aktif berhasil diambil.",
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/samsat
 * Returns canonical active Samsat offices for selection.
 */
export async function getPublicSamsatOffices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const provinsi = typeof req.query.provinsi === "string" ? req.query.provinsi.trim().toLowerCase() : "";

    const allOffices = dbWilayahRepository.getAllSamsatOffices();
    const activeOffices = allOffices.filter((o) => o.status_aktif === true && o.id !== "-");
    const wilayahTypeByKode = new Map(
      dbWilayahRepository.getAllWilayah().map((w) => [w.kode_kabupaten_kota, w.jenis_wilayah])
    );

    let filtered = activeOffices;
    if (provinsi) {
      filtered = filtered.filter((o) => (o.nama_provinsi || "").toLowerCase().includes(provinsi));
    }
    if (search) {
      filtered = filtered.filter(
        (o) =>
          o.name.toLowerCase().includes(search) ||
          o.wilayah.toLowerCase().includes(search) ||
          (o.nama_kabupaten_kota || "").toLowerCase().includes(search) ||
          (o.nama_provinsi || "").toLowerCase().includes(search)
      );
    }

    const data = filtered.map((o) => {
      const fromKode = o.kode_kabupaten_kota ? wilayahTypeByKode.get(o.kode_kabupaten_kota) : undefined;
      const inferredJenis: "Kota" | "Kabupaten" =
        fromKode === "Kota" || fromKode === "Kabupaten"
          ? fromKode
          : /^(kota|samsat\s+kota)\b/i.test(`${o.wilayah} ${o.name}`) ||
            /^jakarta\s+(pusat|utara|barat|selatan|timur)\b/i.test(o.wilayah || "")
          ? "Kota"
          : "Kabupaten";

      return {
        samsatId: o.id,
        namaSamsat: o.name,
        wilayah: o.wilayah,
        alamat: o.alamat || "",
        mapsUrl: o.maps_url || "",
        kabupatenKota: o.nama_kabupaten_kota || "",
        provinsi: o.nama_provinsi || "",
        jenisWilayah: inferredJenis,
      };
    });

    res.status(200).json({
      success: true,
      message: "Daftar kantor Samsat resmi berhasil diambil.",
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/wilayah
 * Returns official Indonesian provinces and kabupaten/kota from `wilayah_administratif`.
 */
export async function getPublicWilayah(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const provinsi = typeof req.query.provinsi === "string" ? req.query.provinsi.trim() : "";

    const provinces = dbWilayahRepository.getProvinces().map((p) => ({
      kodeProvinsi: p.kode_provinsi,
      namaProvinsi: p.nama_provinsi,
    }));

    const regencies = dbWilayahRepository
      .getAllWilayah(provinsi ? { provinsi } : undefined)
      .map((w) => ({
        kodeKabKota: w.kode_kabupaten_kota,
        kodeProvinsi: w.kode_provinsi,
        namaProvinsi: w.nama_provinsi,
        namaKabKota: w.nama_kabupaten_kota,
        jenisWilayah: w.jenis_wilayah,
      }));

    res.status(200).json({
      success: true,
      message: "Daftar wilayah administratif berhasil diambil.",
      data: {
        provinces,
        regencies,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/payment-methods
 * Returns active official payment channels for Customer Website instructions.
 */
export async function getPublicPaymentMethods(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const activeMethods = dbPaymentMethodRepository.getActive();

    const data = activeMethods.map((m) => ({
      paymentMethodId: m.id,
      namaMetode: m.nama_metode,
      bank: m.bank || "",
      namaRekening: m.nama_rekening || "",
      nomorRekening: m.nomor_rekening || "",
    }));

    res.status(200).json({
      success: true,
      message: "Daftar metode pembayaran aktif berhasil diambil.",
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

function resolvePublicDeliveryMethod(
  rawMethod: unknown
): "Antar Jemput" | "Datang Langsung" | "Antar Saja" | "Jemput Saja" {
  const clean = typeof rawMethod === "string" ? rawMethod.trim() : "";
  if (/datang\s*langsung/i.test(clean)) return "Datang Langsung";
  const policy = dbSystemSettingsRepository.getPolicySetting<{
    allowPartialCourierMethods?: boolean;
  }>("public_pricing_policy");
  if (policy.isApproved && policy.value?.allowPartialCourierMethods === true) {
    if (/^antar\s*saja$/i.test(clean)) return "Antar Saja";
    if (/^jemput\s*saja$/i.test(clean)) return "Jemput Saja";
  }
  return "Antar Jemput";
}

/**
 * GET /api/v1/public/pricing
 * Returns safe price estimates without exposing internal margins or sensitive finance metrics.
 */
export async function getPublicPricingEstimate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const serviceIdQuery = typeof req.query.serviceId === "string" ? req.query.serviceId.trim() : "";
    const samsatIdQuery = typeof req.query.samsatId === "string" ? req.query.samsatId.trim() : "";
    const samsatTujuanIdQuery =
      typeof req.query.samsatTujuanId === "string"
        ? req.query.samsatTujuanId.trim()
        : typeof req.query.samsatDestinationId === "string"
          ? req.query.samsatDestinationId.trim()
          : "";
    const metodeLayanan = resolvePublicDeliveryMethod(req.query.metodeLayanan);
    const tipeKendaraan = normalizePublicVehicleType(req.query.tipeKendaraan);
    const pkbBerlakuSdQuery =
      typeof req.query.pkbBerlakuSd === "string"
        ? req.query.pkbBerlakuSd.trim()
        : typeof req.query.taxDueDate === "string"
          ? req.query.taxDueDate.trim()
          : "";
    const nominalPkbQuery = Number(req.query.nominalPkbTerakhir ?? req.query.pkbAmount ?? 0);
    const nominalSwdklljQuery = Number(req.query.nominalSwdkllj ?? req.query.swdklljAmount ?? 0);
    const njkbQuery = Number(req.query.njkb ?? 0);

    // 1. If specific service requested
    if (serviceIdQuery) {
      let masterService = serviceRepository.getById(serviceIdQuery);
      if (!masterService) {
        masterService = serviceRepository.getByKode(serviceIdQuery);
      }
      if (!masterService || masterService.status_aktif !== 1) {
        throw new ApiError(404, "SERVICE_NOT_FOUND", `Layanan '${serviceIdQuery}' tidak ditemukan atau sedang tidak aktif.`);
      }

      let officeAsal = null;
      if (samsatIdQuery) {
        if (samsatIdQuery === "-") {
          throw new ApiError(400, "VALIDATION_ERROR", `Kantor Samsat dengan ID '${samsatIdQuery}' tidak valid untuk estimasi layanan.`);
        }
        const office = dbWilayahRepository.getSamsatOfficeById(samsatIdQuery);
        if (!office || !office.status_aktif) {
          throw new ApiError(400, "VALIDATION_ERROR", `Kantor Samsat dengan ID '${samsatIdQuery}' tidak ditemukan atau sedang tidak aktif.`);
        }
        officeAsal = office;
      }

      let officeTujuan = null;
      if (samsatTujuanIdQuery && samsatTujuanIdQuery !== "-") {
        const tujuan = dbWilayahRepository.getSamsatOfficeById(samsatTujuanIdQuery);
        if (tujuan && tujuan.status_aktif) {
          officeTujuan = tujuan;
        }
      }

      const calculated = calculatePublicOrderPricing({
        masterService,
        officeAsal,
        officeTujuan,
        metodeLayanan,
        tipeKendaraan,
        pkbDasar: Number.isFinite(nominalPkbQuery) && nominalPkbQuery > 0 ? nominalPkbQuery : 0,
        nominalSwdkllj: Number.isFinite(nominalSwdklljQuery) && nominalSwdklljQuery > 0 ? nominalSwdklljQuery : 0,
        pkbBerlakuSd: pkbBerlakuSdQuery,
        ...(Number.isFinite(njkbQuery) && njkbQuery > 0 ? { njkb: Math.round(njkbQuery) } : {}),
      });

      res.status(200).json({
        success: true,
        message: "Estimasi biaya layanan berhasil diambil.",
        data: {
          serviceId: calculated.serviceId,
          serviceName: calculated.serviceName,
          samsatId: calculated.samsatId,
          namaSamsat: calculated.namaSamsat,
          samsatTujuanId: calculated.samsatTujuanId,
          namaSamsatTujuan: calculated.namaSamsatTujuan,
          metodeLayanan: calculated.metodeLayanan,
          tipeKendaraan: calculated.tipeKendaraan,
          antarJemputTersedia: calculated.antarJemputTersedia,
          estimasiBiayaJasa: calculated.estimasiBiayaJasa,
          estimasiBiayaAntarJemput: calculated.estimasiBiayaAntarJemput,
          estimasiBiayaLainnya: calculated.estimasiBiayaLainnya,
          rincianLayananTambahan: calculated.rincianLayananTambahan,
          estimasiPkbPokok: calculated.estimasiPkbPokok,
          ...(calculated.estimasiOpsenPkb !== undefined ? { estimasiOpsenPkb: calculated.estimasiOpsenPkb } : {}),
          ...(calculated.estimasiOpsenBbnkb !== undefined ? { estimasiOpsenBbnkb: calculated.estimasiOpsenBbnkb } : {}),
          estimasiDendaPkb: calculated.estimasiDendaPkb,
          estimasiSwdklljDefault: calculated.estimasiSwdklljDefault,
          estimasiSwdklljTotal: calculated.estimasiSwdklljTotal,
          estimasiDendaSwdkllj: calculated.estimasiDendaSwdkllj,
          estimasiBiayaProsesAdmin: calculated.estimasiBiayaProsesAdmin,
          estimasiPnbpCekFisik: calculated.estimasiPnbpCekFisik,
          totalBiayaSamsat: calculated.totalBiayaSamsat,
          rincianResmi: calculated.rincianResmi,
          durasiKeterlambatan: calculated.durasiKeterlambatan,
          tahunTunggakan: calculated.tahunTunggakan,
          bulanTunggakan: calculated.bulanTunggakan,
          totalEstimasiAwal: calculated.totalEstimasiAwal,
          catatan: calculated.catatan,
          isUnconfigured: Boolean(calculated.isUnconfigured),
          baselineSource: calculated.baselineSource,
          policyStatus: calculated.policyStatus,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // 2. If no specific service requested, return baseline catalog for all active services
    const activeServices = serviceRepository.getActive();
    const catalog = buildPublicPricingCatalog(activeServices, tipeKendaraan);

    res.status(200).json({
      success: true,
      message: "Katalog estimasi biaya standar layanan berhasil diambil.",
      data: {
        services: catalog,
        catatan: "Estimasi sudah menghitung SWDKLLJ, administrasi proses Samsat, serta jasa & kurir standar. Masukkan PKB dan tanggal jatuh tempo pajak untuk simulasi total beserta denda.",
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. PUBLIC ORDER CREATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/v1/public/orders
 * Creates a new customer order from Customer Website with business logic integration,
 * server-side price enforcement, idempotency, and document upload handling.
 */
export async function createPublicOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  const uploadedDocIds: string[] = [];

  try {
    const rawBody = req.body || {};

    // 1. Validate customer name
    const customer = typeof rawBody.customer === "string" ? rawBody.customer.trim() : "";
    if (!customer || customer.length < 3 || customer.length > 100) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama pemesan (customer) wajib diisi dengan panjang antara 3 hingga 100 karakter.");
    }

    // 2. Validate & normalize phone / WhatsApp
    const rawHP = typeof rawBody.nomorHP === "string" ? rawBody.nomorHP.trim() : (typeof rawBody.nomor_hp === "string" ? rawBody.nomor_hp.trim() : "");
    if (!rawHP) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor WhatsApp (nomorHP) pemesan wajib diisi.");
    }
    // Normalize phone number (strip whitespace, dashes, leading +62 to 08)
    let cleanHP = rawHP.replace(/[\s\-]/g, "");
    if (cleanHP.startsWith("+62")) {
      cleanHP = "0" + cleanHP.substring(3);
    } else if (cleanHP.startsWith("62")) {
      cleanHP = "0" + cleanHP.substring(2);
    }
    if (!/^08\d{7,13}$/.test(cleanHP)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor WhatsApp tidak valid. Gunakan format nomor ponsel Indonesia (contoh: 08123456789).");
    }

    // 3. Validate license plate (nopol)
    const rawNopol = typeof rawBody.nopol === "string" ? rawBody.nopol.trim() : "";
    if (!rawNopol) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor polisi kendaraan (nopol) wajib diisi.");
    }
    const cleanNopol = rawNopol.toUpperCase().replace(/\s+/g, " ");
    const nopolRegex = /^[A-Z]{1,2}\s?[0-9]{1,4}\s?[A-Z]{1,3}$/;
    if (!nopolRegex.test(cleanNopol)) {
      throw new ApiError(400, "VALIDATION_ERROR", `Format nomor polisi '${rawNopol}' tidak valid (contoh format: B 1234 ABC).`);
    }

    // 4. Validate Service (must be active in master data)
    const rawServiceId = typeof rawBody.serviceId === "string" ? rawBody.serviceId.trim() : (typeof rawBody.service_id === "string" ? rawBody.service_id.trim() : "");
    const rawLayanan = typeof rawBody.layanan === "string" ? rawBody.layanan.trim() : "";

    if (!rawServiceId && !rawLayanan) {
      throw new ApiError(400, "VALIDATION_ERROR", "Layanan yang dipesan wajib dipilih.");
    }

    let masterService = rawServiceId ? serviceRepository.getById(rawServiceId) : undefined;
    if (!masterService && rawServiceId) {
      masterService = serviceRepository.getByKode(rawServiceId);
    }
    if (!masterService && rawLayanan) {
      masterService = serviceRepository.getByKode(rawLayanan) ||
        serviceRepository.getAll().find((s) => s.nama_layanan.toLowerCase() === rawLayanan.toLowerCase());
    }

    if (!masterService) {
      throw new ApiError(400, "INVALID_SERVICE", `Layanan '${rawServiceId || rawLayanan}' tidak ditemukan dalam master data.`);
    }
    if (masterService.status_aktif !== 1) {
      throw new ApiError(400, "SERVICE_INACTIVE", `Layanan '${masterService.nama_layanan}' sedang nonaktif dan tidak dapat dipesan.`);
    }

    // 5. Validate Samsat Asal (must exist & be active)
    const rawSamsatAsalId = typeof rawBody.samsatAsalId === "string" ? rawBody.samsatAsalId.trim() : (typeof rawBody.samsat_asal_id === "string" ? rawBody.samsat_asal_id.trim() : "");
    const rawWilayahAsal = typeof rawBody.wilayahSamsatAsal === "string" ? rawBody.wilayahSamsatAsal.trim() : (typeof rawBody.samsat_asal === "string" ? rawBody.samsat_asal.trim() : "");

    let officeAsal = rawSamsatAsalId && rawSamsatAsalId !== "-" ? dbWilayahRepository.getSamsatOfficeById(rawSamsatAsalId) : undefined;
    if (!officeAsal && rawWilayahAsal && rawWilayahAsal !== "-") {
      const allOffices = dbWilayahRepository.getAllSamsatOffices();
      officeAsal = allOffices.find(
        (o) =>
          o.id !== "-" &&
          (o.wilayah.toLowerCase() === rawWilayahAsal.toLowerCase() || o.name.toLowerCase() === rawWilayahAsal.toLowerCase())
      );
    }

    if (!officeAsal || officeAsal.id === "-") {
      throw new ApiError(400, "INVALID_SAMSAT", "Samsat Asal wajib dipilih dari daftar kantor Samsat resmi yang tersedia.");
    }
    if (!officeAsal.status_aktif) {
      throw new ApiError(400, "SAMSAT_INACTIVE", `Samsat Asal '${officeAsal.name}' saat ini sedang nonaktif.`);
    }

    // 6. Validate Samsat Tujuan if required by service
    const requiresSamsatTujuan = masterService.memerlukan_samsat_tujuan === 1 || masterService.nama_layanan.toLowerCase().includes("mutasi");
    let officeTujuan: any = null;

    if (requiresSamsatTujuan) {
      const rawSamsatTujuanId = typeof rawBody.samsatTujuanId === "string" ? rawBody.samsatTujuanId.trim() : (typeof rawBody.samsat_tujuan_id === "string" ? rawBody.samsat_tujuan_id.trim() : "");
      const rawWilayahTujuan = typeof rawBody.wilayahSamsatTujuan === "string" ? rawBody.wilayahSamsatTujuan.trim() : (typeof rawBody.samsat_tujuan === "string" ? rawBody.samsat_tujuan.trim() : "");

      if (rawSamsatTujuanId && rawSamsatTujuanId !== "-") {
        officeTujuan = dbWilayahRepository.getSamsatOfficeById(rawSamsatTujuanId);
      } else if (rawWilayahTujuan && rawWilayahTujuan !== "-") {
        const allOffices = dbWilayahRepository.getAllSamsatOffices();
        officeTujuan = allOffices.find(
          (o) => o.wilayah.toLowerCase() === rawWilayahTujuan.toLowerCase() || o.name.toLowerCase() === rawWilayahTujuan.toLowerCase()
        );
      }

      if (!officeTujuan) {
        throw new ApiError(400, "VALIDATION_ERROR", `Layanan '${masterService.nama_layanan}' memerlukan Samsat Tujuan yang valid.`);
      }
      if (!officeTujuan.status_aktif) {
        throw new ApiError(400, "SAMSAT_INACTIVE", `Samsat Tujuan '${officeTujuan.name}' saat ini sedang nonaktif.`);
      }
    }

    // 7. Vehicle Type & Service Delivery Method (parity with GET /public/pricing)
    const tipeKendaraan = normalizePublicVehicleType(
      rawBody.tipeKendaraan ?? rawBody.jenisKendaraan ?? rawBody.r4R2
    );
    const metodeLayanan = resolvePublicDeliveryMethod(rawBody.metodeLayanan);

    // 8. Canonical Server-Side Price Resolution (Anti-Tampering, 100% synced with GET /public/pricing)
    const parsedPkbInput = Number(rawBody.nominalPkbTerakhir ?? rawBody.pkbAmount ?? 0);
    const safePkbInput = Number.isFinite(parsedPkbInput) && parsedPkbInput > 0 ? Math.round(parsedPkbInput) : 0;
    const parsedSwdklljInput = Number(rawBody.nominalSwdkllj ?? rawBody.swdklljAmount ?? 0);
    const safeSwdklljInput = Number.isFinite(parsedSwdklljInput) && parsedSwdklljInput > 0 ? Math.round(parsedSwdklljInput) : 0;
    const parsedNjkbInput = Number(rawBody.njkb ?? 0);
    const safeNjkbInput = Number.isFinite(parsedNjkbInput) && parsedNjkbInput > 0 ? Math.round(parsedNjkbInput) : 0;
    const pkbBerlakuSdInput =
      typeof rawBody.pkbBerlakuSd === "string"
        ? rawBody.pkbBerlakuSd.trim()
        : typeof rawBody.taxDueDate === "string"
          ? rawBody.taxDueDate.trim()
          : "";

    const publicPricing = calculatePublicOrderPricing({
      masterService,
      officeAsal,
      officeTujuan,
      metodeLayanan,
      tipeKendaraan,
      pkbDasar: safePkbInput,
      nominalSwdkllj: safeSwdklljInput,
      pkbBerlakuSd: pkbBerlakuSdInput,
      ...(safeNjkbInput > 0 ? { njkb: safeNjkbInput } : {}),
    });

    if (publicPricing.isUnconfigured) {
      throw new ApiError(
        422,
        "UNCONFIGURED_TARIFF",
        `Tarif standar layanan '${masterService.nama_layanan}' belum dikonfigurasi pada database.`
      );
    }

    const resolvedBiayaJasa = publicPricing.estimasiBiayaJasa;
    const resolvedBiayaAntarJemput = publicPricing.estimasiBiayaAntarJemput;
    const resolvedBiayaLainnya = publicPricing.estimasiBiayaLainnya;
    const resolvedSwdklljInitial = publicPricing.estimasiSwdklljTotal;
    const estimatedBiayaSamsat = publicPricing.totalBiayaSamsat;
    const totalBiayaAwal = publicPricing.totalEstimasiAwal;

    // 9. Process and Stage Document Uploads (Controlled Finalization Pattern - PUB-03)
    const reqFiles = (req as any).files as Express.Multer.File[] | undefined;
    const validatedFiles: Array<{ buffer: Buffer; originalName: string; mimeType: string }> = [];

    if (Array.isArray(reqFiles) && reqFiles.length > 0) {
      for (const file of reqFiles) {
        const val = validateUploadedDocument(file.buffer, file.originalname, file.mimetype);
        validatedFiles.push({
          buffer: file.buffer,
          originalName: val.sanitizedOriginalName,
          mimeType: val.mimeType,
        });
      }
    }

    const publicSystemUser: TokenPayload = {
      id: "usr-public-web",
      userId: "usr-public-web",
      email: rawBody.email ? String(rawBody.email).trim() : "customer@sunbirojasa.com",
      nama: "Customer Public API",
      jabatan: "Customer",
      role: "customer" as any,
      exp: Math.floor(Date.now() / 1000) + 86400,
    };

    let uploadedSlotMeta: Array<{ key?: string; label?: string }> = [];
    if (typeof rawBody.documentSlots === "string" && rawBody.documentSlots.trim()) {
      try {
        const parsedSlots = JSON.parse(rawBody.documentSlots);
        if (Array.isArray(parsedSlots)) uploadedSlotMeta = parsedSlots;
      } catch {
        uploadedSlotMeta = [];
      }
    } else if (Array.isArray(rawBody.documentSlots)) {
      uploadedSlotMeta = rawBody.documentSlots;
    }

    // Stage files to storage BEFORE creating order/invoice transactions (PUB-03)
    const stagedDocIds: string[] = [];
    let stagedPaymentProofDocId: string | undefined;
    if (validatedFiles.length > 0) {
      try {
        for (let idx = 0; idx < validatedFiles.length; idx++) {
          const f = validatedFiles[idx];
          const slotInfo = uploadedSlotMeta[idx];
          const rawKey = typeof slotInfo?.key === "string" ? slotInfo.key.trim() : "";
          const rawLabel = typeof slotInfo?.label === "string" ? slotInfo.label.trim() : "";
          const slotKey = rawKey
            ? normalizeDocSlotKey(rawKey, idx)
            : normalizeDocSlotKey(f.originalName, idx);
          const isPaymentProofSlot = /^(bukti[_\s-]?(pembayaran|bayar|transfer)|payment[_\s-]?proof|proof[_\s-]?pembayaran)$/i.test(
            rawKey || slotKey
          );
          const doc = await documentService.uploadDocument({
            buffer: f.buffer,
            originalName: f.originalName,
            reportedMime: f.mimeType,
            documentType: isPaymentProofSlot ? "BUKTI_PEMBAYARAN" : "DOKUMEN_PERSYARATAN",
            metadata: {
              phase: "BEFORE",
              category: isPaymentProofSlot ? "Bukti Pembayaran" : "Dokumen Lama",
              documentKey: slotKey,
              ...(rawLabel ? { documentLabel: rawLabel } : {}),
              source: "CUSTOMER_WEB",
            },
            user: publicSystemUser,
          });
          stagedDocIds.push(doc.id);
          if (isPaymentProofSlot && !stagedPaymentProofDocId) {
            stagedPaymentProofDocId = doc.id;
          }
        }
      } catch (uploadErr) {
        console.error("[PublicController] Storage staging error during public order document upload:", uploadErr);
        // Compensating cleanup of staged files
        for (const docId of stagedDocIds) {
          try {
            dbDocumentRepository.softDelete(docId);
          } catch {}
        }
        throw new ApiError(500, "DOCUMENT_STORAGE_FAILED", "Gagal menyimpan berkas dokumen persyaratan ke sistem penyimpanan.");
      }
    }

    // 10. Assemble Protected Order Payload
    const idempotencyKey = extractIdempotencyKey(req) || "";

    const parsedTahunKendaraan = Number(rawBody.tahunKendaraan || rawBody.vehicleYear);
    const pickupCity = typeof rawBody.kotaPenjemputan === "string" && rawBody.kotaPenjemputan.trim()
      ? rawBody.kotaPenjemputan.trim()
      : typeof rawBody.pickupCity === "string" && rawBody.pickupCity.trim()
        ? rawBody.pickupCity.trim()
        : officeAsal.wilayah;
    const returnCity = typeof rawBody.kotaPengantaran === "string" && rawBody.kotaPengantaran.trim()
      ? rawBody.kotaPengantaran.trim()
      : typeof rawBody.returnCity === "string" && rawBody.returnCity.trim()
        ? rawBody.returnCity.trim()
        : pickupCity;
    const pickupDetail = typeof rawBody.alamatPenjemputan === "string" && rawBody.alamatPenjemputan.trim()
      ? rawBody.alamatPenjemputan.trim()
      : typeof rawBody.pickupAddress === "string" && rawBody.pickupAddress.trim()
        ? rawBody.pickupAddress.trim()
        : (metodeLayanan === "Datang Langsung" ? "Datang Langsung ke Kantor" : "Menunggu konfirmasi alamat");
    const returnDetail = typeof rawBody.alamatPengantaran === "string" && rawBody.alamatPengantaran.trim()
      ? rawBody.alamatPengantaran.trim()
      : typeof rawBody.returnAddress === "string" && rawBody.returnAddress.trim()
        ? rawBody.returnAddress.trim()
        : pickupDetail;

    const namaPemilik =
      typeof rawBody.namaPemilik === "string" && rawBody.namaPemilik.trim()
        ? rawBody.namaPemilik.trim()
        : customer;
    const kepemilikanKendaraan =
      rawBody.kepemilikanKendaraan === "Perusahaan" || rawBody.ownershipType === "Perusahaan"
        ? "Perusahaan"
        : "Pribadi";

    // Resolve customer-selected payment scheme ("Bayar di Awal" vs "Bayar di Akhir") & optional payment method
    const rawSchemeInput = String(
      rawBody.tipePembayaran ?? rawBody.skemaPembayaran ?? rawBody.paymentScheme ?? ""
    )
      .trim()
      .toLowerCase();
    const hasExplicitPaymentScheme = rawSchemeInput.length > 0;
    const resolvedTipePembayaran: "Bayar di Awal" | "Bayar di Akhir" =
      rawSchemeInput === "bayar di awal" || rawSchemeInput === "bayar awal"
        ? "Bayar di Awal"
        : "Bayar di Akhir";

    let resolvedPaymentMethodId: string | undefined;
    let resolvedMetodePembayaran = "";
    let resolvedPmRow: any = null;
    const rawPmId = typeof rawBody.paymentMethodId === "string" ? rawBody.paymentMethodId.trim() : "";
    const rawPmName = typeof rawBody.metodePembayaran === "string" ? rawBody.metodePembayaran.trim() : "";
    const shouldResolvePaymentMethod =
      resolvedTipePembayaran === "Bayar di Awal" || !hasExplicitPaymentScheme;

    const cleanupStagedDocuments = () => {
      for (const docId of stagedDocIds) {
        try {
          dbDocumentRepository.softDelete(docId);
        } catch {}
      }
    };

    try {
      if (shouldResolvePaymentMethod && rawPmId) {
        const pm = dbPaymentMethodRepository.getById(rawPmId);
        if (!pm) {
          throw new ApiError(400, "PAYMENT_METHOD_INACTIVE", "Metode pembayaran yang dipilih tidak ditemukan.");
        }
        if (String(pm.status || "").trim().toLowerCase() !== "aktif") {
          throw new ApiError(400, "PAYMENT_METHOD_INACTIVE", `Metode pembayaran '${pm.nama_metode}' sedang nonaktif.`);
        }
        resolvedPmRow = pm;
        resolvedPaymentMethodId = pm.id;
        const cleanBank = (pm.bank || "").trim();
        const cleanName = (pm.nama_metode || "").trim();
        resolvedMetodePembayaran =
          cleanBank &&
          cleanBank.toLowerCase() !== cleanName.toLowerCase() &&
          !cleanName.toLowerCase().includes(cleanBank.toLowerCase()) &&
          cleanName.toLowerCase() !== "cash"
            ? `${cleanName} - ${cleanBank}`
            : cleanName;
      } else if (shouldResolvePaymentMethod && rawPmName) {
        const activePms = dbPaymentMethodRepository.getActive();
        const matchedPm = activePms.find(
          (m) =>
            m.nama_metode.toLowerCase() === rawPmName.toLowerCase() ||
            (m.bank && `${m.nama_metode} - ${m.bank}`.toLowerCase() === rawPmName.toLowerCase())
        );
        if (matchedPm) {
          resolvedPmRow = matchedPm;
          resolvedPaymentMethodId = matchedPm.id;
          resolvedMetodePembayaran = matchedPm.nama_metode;
        } else {
          resolvedMetodePembayaran = rawPmName;
        }
      }
    } catch (pmErr) {
      cleanupStagedDocuments();
      throw pmErr;
    }

    // Parse & validate optional initial payment submitted via Customer Web.
    // Proof upload is strictly optional and NEVER auto-verifies payment on submission.
    // Verification requires authenticated Finance confirmation (or a signed gateway callback).
    const nestedPaymentObj =
      rawBody.payment && typeof rawBody.payment === "object" && !Array.isArray(rawBody.payment)
        ? (rawBody.payment as Record<string, any>)
        : undefined;
    const candidateNominalRaw =
      rawBody.nominalDibayarAwal ??
      rawBody.nominal_dibayar_awal ??
      rawBody.paymentAmount ??
      rawBody.dibayar ??
      nestedPaymentObj?.nominalDibayarAwal ??
      nestedPaymentObj?.dibayar;
    const hasExplicitNominalInput =
      candidateNominalRaw !== undefined &&
      candidateNominalRaw !== null &&
      String(candidateNominalRaw).trim() !== "";

    let validatedPublicNominal = 0;
    let optionalProofDocId: string | undefined;

    try {
      const clientForgedVerified =
        rawBody.isPaymentVerified === true ||
        rawBody.is_payment_verified === true ||
        nestedPaymentObj?.isPaymentVerified === true ||
        nestedPaymentObj?.is_payment_verified === true ||
        (Array.isArray(nestedPaymentObj?.paymentRecords) &&
          nestedPaymentObj.paymentRecords.some(
            (pr: any) =>
              String(pr?.statusVerifikasi || pr?.status_verifikasi || "").trim().toUpperCase() === "TERVERIFIKASI"
          ));
      if (clientForgedVerified) {
        throw new ApiError(
          403,
          "UNAUTHORIZED_PAYMENT_VERIFICATION",
          "Pelanggan tidak memiliki kewenangan untuk menandai pembayaran terverifikasi."
        );
      }

      if (hasExplicitNominalInput) {
        if (typeof candidateNominalRaw === "boolean") {
          throw new ApiError(400, "VALIDATION_ERROR", "Nominal pembayaran awal harus berupa angka yang valid.");
        }
        const parsedNom = Number(candidateNominalRaw);
        if (!Number.isFinite(parsedNom) || parsedNom < 0) {
          throw new ApiError(400, "VALIDATION_ERROR", "Nominal pembayaran awal tidak boleh bernilai negatif atau tidak valid.");
        }
        validatedPublicNominal = Math.round(parsedNom);
      }

      if (nestedPaymentObj?.paymentRecords?.[0]?.nominal !== undefined) {
        const recNom = Number(nestedPaymentObj.paymentRecords[0].nominal);
        if (!Number.isFinite(recNom) || recNom < 0) {
          throw new ApiError(400, "VALIDATION_ERROR", "Nominal snapshot pembayaran awal tidak valid.");
        }
        if (hasExplicitNominalInput && Math.round(recNom) !== validatedPublicNominal) {
          throw new ApiError(400, "VALIDATION_ERROR", "Nominal pembayaran awal tidak konsisten dengan snapshot.");
        }
        if (!hasExplicitNominalInput) {
          validatedPublicNominal = Math.round(recNom);
        }
      }

      const rawProvidedProofDocId =
        typeof rawBody.paymentProofDocumentId === "string" && rawBody.paymentProofDocumentId.trim()
          ? rawBody.paymentProofDocumentId.trim()
          : typeof nestedPaymentObj?.buktiPembayaran?.documentId === "string" &&
            nestedPaymentObj.buktiPembayaran.documentId.trim()
          ? nestedPaymentObj.buktiPembayaran.documentId.trim()
          : "";

      if (stagedPaymentProofDocId) {
        optionalProofDocId = stagedPaymentProofDocId;
      } else if (rawProvidedProofDocId) {
        const existingProofDoc = dbDocumentRepository.findById(rawProvidedProofDocId);
        if (
          !existingProofDoc ||
          existingProofDoc.orderNo ||
          String(existingProofDoc.documentType || "").trim().toUpperCase() !== "BUKTI_PEMBAYARAN"
        ) {
          throw new ApiError(
            400,
            "INVALID_PAYMENT_PROOF",
            "Referensi dokumen bukti pembayaran tidak ditemukan, bukan tipe BUKTI_PEMBAYARAN, atau sudah digunakan."
          );
        }
        optionalProofDocId = existingProofDoc.id;
      }

      if (validatedPublicNominal > 0) {
        if (resolvedTipePembayaran !== "Bayar di Awal") {
          throw new ApiError(
            400,
            "VALIDATION_ERROR",
            "Pembayaran awal hanya berlaku untuk skema Bayar di Awal."
          );
        }
        if (!resolvedPmRow || !resolvedPaymentMethodId) {
          throw new ApiError(
            400,
            "PAYMENT_METHOD_REQUIRED",
            "Metode pembayaran resmi yang aktif wajib dipilih untuk pembayaran awal."
          );
        }
      }
    } catch (payValErr) {
      cleanupStagedDocuments();
      throw payValErr;
    }

    const pickupKecamatan = sanitizeOptionalText(rawBody.kecamatanPenjemputan ?? rawBody.pickupDistrict, 120) || "";
    const pickupKelurahan = sanitizeOptionalText(rawBody.kelurahanPenjemputan ?? rawBody.pickupVillage, 120) || "";
    const pickupRtRw = sanitizeOptionalText(rawBody.rtRwPenjemputan ?? rawBody.pickupRtRw, 30) || "";
    const pickupNomor = sanitizeOptionalText(rawBody.noRumahPenjemputan ?? rawBody.pickupHouseNo, 50) || "";
    const pickupLandmark = sanitizeOptionalText(rawBody.patokanPenjemputan ?? rawBody.pickupLandmark, 200) || "";
    const pickupMapsUrl = sanitizeOptionalText(rawBody.mapsPenjemputan ?? rawBody.pickupMapsUrl, 500) || "";
    const pickupProvinsi =
      sanitizeOptionalText(rawBody.provinsiPenjemputan ?? rawBody.pickupProvince ?? rawBody.provinsi, 120) ||
      officeAsal.nama_provinsi ||
      "";
    const returnProvinsi =
      sanitizeOptionalText(rawBody.provinsiPengantaran ?? rawBody.returnProvince, 120) || pickupProvinsi;

    const orderPayload = {
      customer,
      nomorHP: cleanHP,
      layanan: masterService.nama_layanan,
      serviceId: masterService.id,
      nopol: cleanNopol,
      jenisKendaraan: tipeKendaraan,
      tipeKendaraan,
      metodeLayanan,
      namaPemilik,
      kepemilikanKendaraan,
      statusKepemilikan: kepemilikanKendaraan,
      tahunKendaraan: !isNaN(parsedTahunKendaraan) && parsedTahunKendaraan >= 1950 ? parsedTahunKendaraan : new Date().getFullYear(),
      pkbBerlakuSd: pkbBerlakuSdInput,
      nominalPkbTerakhir: safePkbInput,
      ...(safeNjkbInput > 0 ? { njkb: safeNjkbInput } : {}),
      nominalSwdkllj: resolvedSwdklljInitial,
      pkb: publicPricing.estimasiPkbPokok + publicPricing.estimasiDendaPkb,
      ...(publicPricing.estimasiOpsenPkb !== undefined ? { opsenPkb: publicPricing.estimasiOpsenPkb } : {}),
      ...(publicPricing.estimasiOpsenBbnkb !== undefined ? { opsenBbnkb: publicPricing.estimasiOpsenBbnkb } : {}),
      dendaPkb: publicPricing.estimasiDendaPkb,
      swdkllj: publicPricing.estimasiSwdklljTotal,
      dendaSwdkllj: publicPricing.estimasiDendaSwdkllj,
      biayaSamsat: estimatedBiayaSamsat,
      isDraftEstimate: safePkbInput === 0,
      merkKendaraan: sanitizeOptionalText(rawBody.merkKendaraan ?? rawBody.merk, 80) || "",
      modelKendaraan: sanitizeOptionalText(rawBody.modelKendaraan ?? rawBody.model, 80) || "",
      warnaKendaraan: sanitizeOptionalText(rawBody.warnaKendaraan ?? rawBody.warna, 50) || "",
      wilayahSamsatAsal: officeAsal.wilayah,
      samsatAsalId: officeAsal.id,
      wilayahSamsatTujuan: officeTujuan ? officeTujuan.wilayah : "-",
      samsatTujuanId: officeTujuan ? officeTujuan.id : "-",
      channel_order: "CUSTOMER_WEB",
      clientRequestId: idempotencyKey || undefined,
      biayaJasa: resolvedBiayaJasa,
      biayaAntarJemput: resolvedBiayaAntarJemput,
      biayaLainnya: resolvedBiayaLainnya,
      totalEstimasi: totalBiayaAwal,
      estimationResult: publicPricing.estimationResult || undefined,
      costSnapshot: publicPricing.costSnapshot,
      costBreakdown: publicPricing.costSnapshot.breakdown,
      alamatPenjemputan: {
        kota: pickupCity,
        kecamatan: pickupKecamatan,
        kelurahan: pickupKelurahan,
        detail: pickupDetail,
        rtRw: pickupRtRw,
        nomor: pickupNomor,
        landmark: pickupLandmark,
        mapsUrl: pickupMapsUrl,
        ...(pickupProvinsi ? { provinsi: pickupProvinsi } : {}),
      },
      alamatPengantaran: {
        kota: returnCity,
        kecamatan: sanitizeOptionalText(rawBody.kecamatanPengantaran ?? rawBody.returnDistrict, 120) || pickupKecamatan,
        kelurahan: sanitizeOptionalText(rawBody.kelurahanPengantaran ?? rawBody.returnVillage, 120) || pickupKelurahan,
        detail: returnDetail,
        rtRw: sanitizeOptionalText(rawBody.rtRwPengantaran ?? rawBody.returnRtRw, 30) || pickupRtRw,
        nomor: sanitizeOptionalText(rawBody.noRumahPengantaran ?? rawBody.returnHouseNo, 50) || pickupNomor,
        landmark: sanitizeOptionalText(rawBody.patokanPengantaran ?? rawBody.returnLandmark, 200) || pickupLandmark,
        mapsUrl: sanitizeOptionalText(rawBody.mapsPengantaran ?? rawBody.returnMapsUrl, 500) || pickupMapsUrl,
        ...(returnProvinsi ? { provinsi: returnProvinsi } : {}),
      },
      catatanOrder: typeof rawBody.catatan === "string" && rawBody.catatan.trim()
        ? rawBody.catatan.slice(0, 500)
        : "Order dibuat dari Customer Website SUNBiroJasa.",
      ...(resolvedPaymentMethodId
        ? { paymentMethodId: resolvedPaymentMethodId, paymentMethodIdMasuk: resolvedPaymentMethodId }
        : {}),
      payment:
        validatedPublicNominal > 0
          ? {
              paymentMethodId: resolvedPaymentMethodId,
              tipePembayaran: "Bayar di Awal" as const,
              metodePembayaran: resolvedMetodePembayaran,
              namaBank: resolvedPmRow?.bank || "",
              namaRekening: resolvedPmRow?.nama_rekening || "",
              noRekening: resolvedPmRow?.nomor_rekening || "",
              totalBiaya: totalBiayaAwal,
              nominalDibayarAwal: validatedPublicNominal,
              kurang: totalBiayaAwal,
              overpayment: 0,
              statusPembayaran: "Belum Lunas" as const,
              isPaymentVerified: false,
              ...(optionalProofDocId
                ? {
                    buktiPembayaran: {
                      documentId: optionalProofDocId,
                      fileUrl: `/api/documents/${encodeURIComponent(optionalProofDocId)}/preview`,
                    },
                  }
                : {}),
              paymentRecords: [
                {
                  id: `pay-web-${Date.now()}`,
                  nominal: validatedPublicNominal,
                  tanggal: new Date().toISOString(),
                  metodePembayaran: resolvedMetodePembayaran,
                  paymentMethodId: resolvedPaymentMethodId,
                  namaBank: resolvedPmRow?.bank || "",
                  namaRekening: resolvedPmRow?.nama_rekening || "",
                  noRekening: resolvedPmRow?.nomor_rekening || "",
                  ...(optionalProofDocId
                    ? {
                        documentId: optionalProofDocId,
                        buktiPembayaran: {
                          documentId: optionalProofDocId,
                          fileUrl: `/api/documents/${encodeURIComponent(optionalProofDocId)}/preview`,
                        },
                      }
                    : {}),
                  statusVerifikasi: optionalProofDocId ? "MENUNGGU_VERIFIKASI" : "MENUNGGU_BUKTI",
                  uploadedBy: customer || "Customer Web",
                },
              ],
            }
          : {
              ...(resolvedPaymentMethodId ? { paymentMethodId: resolvedPaymentMethodId } : {}),
              tipePembayaran: resolvedTipePembayaran,
              metodePembayaran: resolvedMetodePembayaran,
              totalBiaya: totalBiayaAwal,
              dibayar: 0,
              kurang: totalBiayaAwal,
              statusPembayaran: "Belum Lunas",
              isPaymentVerified: false,
              ...(optionalProofDocId
                ? {
                    buktiPembayaran: {
                      documentId: optionalProofDocId,
                      fileUrl: `/api/documents/${encodeURIComponent(optionalProofDocId)}/preview`,
                    },
                  }
                : {}),
            },
    };

    // 11. Create Order through Canonical Order Service (PUB-03 Atomic Finalization)
    let result: { order: any; isExisting: boolean };
    try {
      result = orderService.createOrderWithIdempotency(orderPayload, publicSystemUser, idempotencyKey, {
        enforcePaymentVerificationAuthority: true,
      });
    } catch (createErr) {
      cleanupStagedDocuments();
      throw createErr;
    }

    const order = result.order;

    // Link customer_id, vehicle_id, and channel_order = 'CUSTOMER_WEB' on the order row
    if (!result.isExisting) {
      try {
        let resolvedCustomerId: string | null = null;
        const authHeader = req.headers["authorization"];
        const bearerToken = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        if (bearerToken) {
          const tokenPayload = verifyToken(bearerToken);
          if (tokenPayload && tokenPayload.role === "customer" && (tokenPayload.userId || tokenPayload.id)) {
            const acc = dbCustomerRepository.findAccountAndCustomerByIdentity(
              String(tokenPayload.userId || tokenPayload.id)
            );
            if (acc && String(acc.status_akun || "AKTIF").toUpperCase() === "AKTIF") {
              resolvedCustomerId = acc.customer_id;
            }
          }
        }
        if (!resolvedCustomerId && typeof rawBody.customerId === "string" && rawBody.customerId.trim()) {
          resolvedCustomerId = dbCustomerRepository.findCustomerIdById(rawBody.customerId.trim());
        }
        if (!resolvedCustomerId) {
          resolvedCustomerId = dbCustomerRepository.findCustomerIdByPhone(cleanHP);
        }

        let resolvedVehicleId: string | null = null;
        if (resolvedCustomerId) {
          resolvedVehicleId = dbVehicleRepository.upsertVehicleForCustomer({
            customerId: resolvedCustomerId,
            nopol: cleanNopol,
            tipeKendaraan,
            namaPemilikStnk: namaPemilik,
            merk: sanitizeOptionalText(rawBody.merkKendaraan ?? rawBody.merk, 80),
            model: sanitizeOptionalText(rawBody.modelKendaraan ?? rawBody.model, 80),
            tahunPembuatan: orderPayload.tahunKendaraan,
            warna: sanitizeOptionalText(rawBody.warnaKendaraan ?? rawBody.warna, 50),
          });
        }

        dbOrderRepository.linkPublicOrderMetadata(
          order.orderNo,
          resolvedCustomerId,
          resolvedVehicleId
        );
      } catch {}
    }

    // 12. Finalize Document Relations (PUB-03 & PUB-04)
    if (result.isExisting) {
      // Duplicate idempotency call: clean up redundant staged documents so no orphans are created
      for (const docId of stagedDocIds) {
        try {
          dbDocumentRepository.softDelete(docId);
        } catch {}
      }
    } else {
      const docsToLink = Array.from(
        new Set([...stagedDocIds, ...(optionalProofDocId ? [optionalProofDocId] : [])])
      );
      if (docsToLink.length > 0) {
        try {
          runInTransaction(() => {
            for (const docId of docsToLink) {
              dbDocumentRepository.linkOrder(docId, order.orderNo);
            }
          });
        } catch (linkErr) {
          console.error(`[PublicController] Error linking staged documents to order ${order.orderNo}:`, linkErr);
        }
      }
    }

    // Count currently attached documents for this order and expose BEFORE docs in clientDocuments + order rekap
    const attachedDocs = dbDocumentRepository.findByOrderNo(order.orderNo);
    const documentsAttached = attachedDocs.length;
    if (!result.isExisting && attachedDocs.length > 0) {
      try {
        const nextClientDocs: Record<string, any> = { ...(order.clientDocuments || {}) };
        const mappedRekap = attachedDocs.map((d, idx) => {
          const previewUrl = `/api/documents/${encodeURIComponent(d.id)}/preview`;
          const inferredType = inferDocumentFileType(d.originalName, undefined, d.mimeType);
          const metaKey = d.metadata?.documentKey
            ? normalizeDocSlotKey(String(d.metadata.documentKey), idx)
            : normalizeDocSlotKey(d.originalName || "", idx);
          const docLabel = String(d.metadata?.documentLabel || d.originalName || "Dokumen Pelanggan");

          // Bind directly into canonical clientDocuments slot (or extra key if not in requirements)
          nextClientDocs[metaKey] = {
            name: d.originalName || docLabel,
            label: docLabel,
            status: "Sudah Diunggah",
            isOptional: true,
            fileType: inferredType,
            fileUrl: previewUrl,
            documentId: d.id,
            updatedAt: d.createdAt || new Date().toISOString(),
            uploadedBy: customer || "Customer Website",
            source: "CUSTOMER_WEB",
            phase: "BEFORE",
          };

          return {
            id: d.id,
            orderId: order.orderNo,
            phase: "BEFORE" as const,
            documentType: "OTHER" as const,
            documentKey: metaKey,
            label: docLabel,
            fileName: d.originalName || "Dokumen Pelanggan",
            fileType: inferredType === "pdf" ? ("PDF" as const) : ("IMAGE" as const),
            fileUrl: previewUrl,
            documentId: d.id,
            uploadedAt: d.createdAt || new Date().toISOString(),
            uploadedBy: customer || "Customer Website",
            source: "CUSTOMER_WEB",
          };
        });
        dbOrderRepository.updateOrder(order.orderNo, {
          clientDocuments: nextClientDocs,
          rekapDocuments: mappedRekap,
        } as any);
      } catch (rekapErr) {
        console.warn(`[PublicController] Failed syncing BEFORE clientDocuments/rekapDocuments for ${order.orderNo}:`, rekapErr);
      }
    }

    // 13. Return Sanitized Public Confirmation Response
    res.status(201).json({
      success: true,
      message: result.isExisting ? "Order telah terdaftar sebelumnya (Idempotent)." : "Order berhasil dibuat.",
      data: {
        orderNo: order.orderNo,
        noInvoice: order.noInvoice,
        customer: order.customer,
        nomorHP: order.nomorHP,
        layanan: order.layanan,
        nopol: order.nopol,
        tipeKendaraan: order.jenisKendaraan || tipeKendaraan,
        samsatAsal: order.wilayahSamsatAsal,
        samsatTujuan: order.wilayahSamsatTujuan,
        metodeLayanan: order.metodeLayanan,
        tipePembayaran: order.payment?.tipePembayaran || resolvedTipePembayaran,
        metodePembayaran: order.payment?.metodePembayaran || resolvedMetodePembayaran,
        currentStageName: order.currentStageName,
        currentStep: order.currentStep,
        estimasiBiayaJasa: resolvedBiayaJasa,
        estimasiBiayaAntarJemput: resolvedBiayaAntarJemput,
        estimasiBiayaLainnya: resolvedBiayaLainnya,
        totalEstimasiAwal: totalBiayaAwal,
        dibayar: order.payment?.dibayar ?? 0,
        isPaymentVerified: Boolean(order.payment?.isPaymentVerified),
        paymentStatus: order.payment?.statusPembayaran || "Belum Lunas",
        documentsAttached,
        createdAt: order.createdAt,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. CANONICAL STAGE TRANSLATOR (PUB-01)
// ─────────────────────────────────────────────────────────────────────────────

export interface PublicTimelineItem {
  step: number;
  stageName: string;
  label: string;
  status: "WAITING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  waktuSelesai: string | null;
  estimasiHari?: number | null;
  estimasiDurasi?: string | null;
}

export interface PublicWorkflowPresentation {
  statusPengerjaan: "Diproses" | "Selesai" | "Dibatalkan";
  publicStageName: string;
  isCompleted: boolean;
  isCancelled: boolean;
  timeline: PublicTimelineItem[];
}

function resolvePublicSamsatDurationInfo(
  order: {
    serviceId?: string;
    layanan?: string;
    currentStep?: number;
    tanggalProsesSamsat?: string;
    samsatStartedAt?: string;
    samsatCompletedAt?: string;
    createdAt?: string;
    samsatProcesses?: any[];
    messengerComponentProgress?: Record<string, any>;
  },
  h3Transition?: string | null,
  h4Transition?: string | null,
  isStep4Completed?: boolean
): { estimasiHari: number; estimasiDurasi: string } {
  let maxCustomDays = 0;
  let hasSubDayMinutes = false;

  const inspectComp = (comp: any, isLiveMessengerProgress: boolean) => {
    if (!comp || typeof comp !== "object") return;
    const customDays = Number(comp.customDurationDays ?? comp.estimasiHari ?? 0);
    const mins = Number(comp.estimatedDurationMinutes ?? comp.estimasiDurasiMenit ?? 0);
    if (customDays > 0) {
      if (customDays > maxCustomDays) maxCustomDays = customDays;
    } else if (mins >= 1440) {
      const days = Math.ceil(mins / 1440);
      if (days > maxCustomDays) maxCustomDays = days;
    } else if (isLiveMessengerProgress && Number(comp.estimatedDurationMinutes ?? 0) > 0) {
      hasSubDayMinutes = true;
    }
  };

  if (Array.isArray(order.samsatProcesses)) {
    order.samsatProcesses.forEach((c) => inspectComp(c, false));
  }
  if (order.messengerComponentProgress && typeof order.messengerComponentProgress === "object") {
    Object.values(order.messengerComponentProgress).forEach((c) => inspectComp(c, true));
  }

  if (maxCustomDays > 0) {
    return {
      estimasiHari: maxCustomDays,
      estimasiDurasi: isStep4Completed
        ? `Durasi pengerjaan: ${maxCustomDays} Hari`
        : `Estimasi pengerjaan: ${maxCustomDays} Hari`,
    };
  }

  if (isStep4Completed) {
    const startRaw = order.samsatStartedAt || order.tanggalProsesSamsat || h3Transition || order.createdAt;
    const endRaw = order.samsatCompletedAt || h4Transition;
    if (startRaw && endRaw) {
      const startMs = new Date(startRaw).getTime();
      const endMs = new Date(endRaw).getTime();
      if (!isNaN(startMs) && !isNaN(endMs) && endMs >= startMs) {
        const diffDays = Math.max(1, Math.ceil((endMs - startMs) / 86_400_000));
        return {
          estimasiHari: diffDays,
          estimasiDurasi: `Durasi pengerjaan: ${diffDays} Hari`,
        };
      }
    }
    return {
      estimasiHari: 1,
      estimasiDurasi: "Durasi pengerjaan: 1 Hari",
    };
  }

  if (hasSubDayMinutes) {
    return {
      estimasiHari: 1,
      estimasiDurasi: "Estimasi pengerjaan: 1 Hari",
    };
  }

  // Canonical Database SSOT: Read SLA directly from `services` table instead of hardcoded conditionals
  const svcEntity =
    (order.serviceId ? serviceRepository.getById(order.serviceId) : undefined) ||
    serviceRepository.getAll().find(
      (s) =>
        s.nama_layanan.toLowerCase() === String(order.layanan || "").trim().toLowerCase() ||
        s.kode_layanan.toLowerCase() === String(order.serviceId || "").trim().toLowerCase()
    );

  if (svcEntity && svcEntity.estimasi_hari_max && svcEntity.estimasi_hari_max > 0) {
    return {
      estimasiHari: svcEntity.estimasi_hari_max,
      estimasiDurasi:
        svcEntity.estimasi_durasi_label ||
        (svcEntity.estimasi_hari_min && svcEntity.estimasi_hari_min < svcEntity.estimasi_hari_max
          ? `Estimasi pengerjaan: ${svcEntity.estimasi_hari_min}–${svcEntity.estimasi_hari_max} Hari Kerja`
          : `Estimasi pengerjaan: ${svcEntity.estimasi_hari_max} Hari Kerja`),
    };
  }

  return {
    estimasiHari: 0,
    estimasiDurasi: "Estimasi pengerjaan belum dikonfigurasi pada Master Layanan",
  };
}

/**
 * Canonical Semantic Stage Translator (PUB-01)
 * Maps SUNBiroJasa 8 internal stages to canonical customer public presentation.
 */
export function mapInternalStageToPublicWorkflow(
  order: {
    currentStep?: number;
    currentStageName?: string;
    isCancelled?: boolean;
    isArchived?: boolean | number;
    metodeLayanan?: string;
    createdAt?: string;
    serviceId?: string;
    layanan?: string;
    tanggalProsesSamsat?: string;
    samsatStartedAt?: string;
    samsatCompletedAt?: string;
    samsatProcesses?: any[];
    messengerComponentProgress?: Record<string, any>;
  },
  historyRows: Array<{
    step_sebelumnya: number;
    step_baru: number;
    stage_name: string;
    waktu_transisi: string;
  }> = []
): PublicWorkflowPresentation {
  const currentStep = Number(order.currentStep || 1);
  const currentStageName = order.currentStageName || "";
  const isCancelled = currentStageName === "Dibatalkan" || order.isCancelled === true;
  const isDatangLangsung = order.metodeLayanan === "Datang Langsung";

  // Check completion: strictly canonical completed conditions (Step 8 / Dokumen Telah Diterima / Selesai / Archived)
  const isCompleted =
    !isCancelled &&
    (currentStep === 8 ||
      currentStageName === "Dokumen Telah Diterima" ||
      currentStageName === "Selesai" ||
      Boolean(order.isArchived) === true);

  // Determine overall status
  let statusPengerjaan: "Diproses" | "Selesai" | "Dibatalkan" = "Diproses";
  if (isCancelled) {
    statusPengerjaan = "Dibatalkan";
  } else if (isCompleted) {
    statusPengerjaan = "Selesai";
  }

  // Determine public stage presentation description according to the required baseline
  let publicStageName = "Dalam Proses";
  if (isCancelled) {
    publicStageName = "Order Dibatalkan";
  } else if (isCompleted) {
    publicStageName = "Selesai";
  } else {
    switch (currentStep) {
      case 1:
        publicStageName = "Verifikasi";
        break;
      case 2:
        publicStageName = isDatangLangsung ? "Penyerahan Berkas di Loket" : "Penjadwalan";
        break;
      case 3:
        publicStageName = "Verifikasi Dokumen";
        break;
      case 4:
        publicStageName = "Proses Samsat";
        break;
      case 5:
        // Explicit requirement: Step 5 must NOT show as delivery or completed
        publicStageName = "Proses Samsat selesai, pemeriksaan ulang di kantor";
        break;
      case 6:
        // Explicit requirement: Step 6 must NOT show as completed or delivery
        publicStageName = "Menunggu persetujuan supervisi di kantor";
        break;
      case 7:
        // Explicit requirement: Step 7 shows delivery in progress, NOT completed
        publicStageName = "Pengantaran sedang berlangsung";
        break;
      case 8:
        publicStageName = "Selesai";
        break;
      default:
        // Fallback for legacy stage names if currentStep is not 1-8
        if (currentStageName === "Verifikasi") publicStageName = "Verifikasi";
        else if (currentStageName === "Penjadwalan") publicStageName = "Penjadwalan";
        else if (currentStageName === "Verifikasi Dokumen") publicStageName = "Verifikasi Dokumen";
        else if (currentStageName === "Proses Samsat") publicStageName = "Proses Samsat";
        else if (currentStageName === "Verifikasi Ulang") publicStageName = "Proses Samsat selesai, pemeriksaan ulang di kantor";
        else if (currentStageName === "Supervisi") publicStageName = "Menunggu persetujuan supervisi di kantor";
        else if (currentStageName === "Pengantaran") publicStageName = "Pengantaran sedang berlangsung";
        else if (currentStageName === "Dokumen Telah Diterima") publicStageName = "Selesai";
        else publicStageName = "Dalam Proses";
        break;
    }
  }

  // Standard 6 milestones for Customer Tracking Timeline
  const PUBLIC_WORKFLOW_MILESTONES = [
    { step: 1, stageName: "Verifikasi", label: "Verifikasi Order" },
    { step: 2, stageName: "Penjadwalan", label: isDatangLangsung ? "Penyerahan Berkas di Loket" : "Penjemputan Berkas" },
    { step: 3, stageName: "Verifikasi Dokumen", label: "Pemeriksaan Dokumen Fisik" },
    { step: 4, stageName: "Proses Samsat", label: "Pengurusan Loket Samsat" },
    { step: 5, stageName: "Pengantaran", label: "Pengantaran Dokumen Selesai" },
    { step: 6, stageName: "Dokumen Telah Diterima", label: "Order Selesai" },
  ];

  // Map transition timestamps from history (strictly non-synthetic)
  const h1 = historyRows.find((h) => h.step_baru === 2 || (isDatangLangsung && h.step_baru === 3) || h.step_sebelumnya === 1);
  const h2 = historyRows.find((h) => h.step_baru === 3 || h.step_sebelumnya === 2);
  const h3 = historyRows.find((h) => h.step_baru === 4 || h.step_sebelumnya === 3);
  const h4 = historyRows.find((h) => h.step_baru >= 5 || h.step_sebelumnya === 4);
  const h5 = historyRows.find((h) => h.step_baru === 8 || (h.step_sebelumnya === 7 && h.step_baru === 8));
  const h6 = historyRows.find((h) => h.step_baru === 8 || h.stage_name === "Dokumen Telah Diterima" || h.stage_name === "Selesai");

  const timeline: PublicTimelineItem[] = PUBLIC_WORKFLOW_MILESTONES.map((wf) => {
    let stageStatus: "WAITING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" = "WAITING";
    let waktuSelesai: string | null = null;

    if (isCancelled) {
      if (wf.step === 1 && currentStep > 1) {
        stageStatus = "COMPLETED";
        waktuSelesai = h1?.waktu_transisi || order.createdAt || null;
      } else if (wf.step === 2 && currentStep > 2) {
        stageStatus = "COMPLETED";
        waktuSelesai = h2?.waktu_transisi || null;
      } else if (wf.step === 3 && currentStep > 3) {
        stageStatus = "COMPLETED";
        waktuSelesai = h3?.waktu_transisi || null;
      } else if (wf.step === 4 && currentStep >= 5) {
        stageStatus = "COMPLETED";
        waktuSelesai = h4?.waktu_transisi || null;
      } else if (wf.step === 5 && currentStep === 8) {
        stageStatus = "COMPLETED";
        waktuSelesai = h5?.waktu_transisi || null;
      } else {
        stageStatus = "CANCELLED";
      }
    } else if (isCompleted) {
      stageStatus = "COMPLETED";
      if (wf.step === 1) waktuSelesai = h1?.waktu_transisi || order.createdAt || null;
      else if (wf.step === 2) waktuSelesai = h2?.waktu_transisi || null;
      else if (wf.step === 3) waktuSelesai = h3?.waktu_transisi || null;
      else if (wf.step === 4) waktuSelesai = h4?.waktu_transisi || null;
      else if (wf.step === 5) waktuSelesai = h5?.waktu_transisi || null;
      else if (wf.step === 6) waktuSelesai = h6?.waktu_transisi || null;
    } else {
      switch (wf.step) {
        case 1:
          if (currentStep === 1) {
            stageStatus = "IN_PROGRESS";
          } else if (currentStep > 1) {
            stageStatus = "COMPLETED";
            waktuSelesai = h1?.waktu_transisi || order.createdAt || null;
          }
          break;

        case 2:
          if (isDatangLangsung) {
            if (currentStep === 1) {
              stageStatus = "WAITING";
            } else if (currentStep === 2) {
              stageStatus = "IN_PROGRESS";
            } else {
              stageStatus = "COMPLETED";
              waktuSelesai = h1?.waktu_transisi || order.createdAt || null;
            }
          } else {
            if (currentStep < 2) stageStatus = "WAITING";
            else if (currentStep === 2) stageStatus = "IN_PROGRESS";
            else {
              stageStatus = "COMPLETED";
              waktuSelesai = h2?.waktu_transisi || null;
            }
          }
          break;

        case 3:
          if (currentStep < 3) stageStatus = "WAITING";
          else if (currentStep === 3) stageStatus = "IN_PROGRESS";
          else {
            stageStatus = "COMPLETED";
            waktuSelesai = h3?.waktu_transisi || null;
          }
          break;

        case 4:
          if (currentStep < 4) stageStatus = "WAITING";
          else if (currentStep === 4) stageStatus = "IN_PROGRESS";
          else {
            stageStatus = "COMPLETED";
            waktuSelesai = h4?.waktu_transisi || null;
          }
          break;

        case 5:
          // Strictly WAITING while at internal step 5 and step 6
          if (currentStep < 7) {
            stageStatus = "WAITING";
          } else if (currentStep === 7) {
            stageStatus = "IN_PROGRESS";
          } else if (currentStep === 8) {
            stageStatus = "COMPLETED";
            waktuSelesai = h5?.waktu_transisi || null;
          }
          break;

        case 6:
          if (currentStep < 8) {
            stageStatus = "WAITING";
          } else {
            stageStatus = "COMPLETED";
            waktuSelesai = h6?.waktu_transisi || null;
          }
          break;
      }
    }

    const isStep4Item = wf.step === 4;
    const samsatDuration = isStep4Item
      ? resolvePublicSamsatDurationInfo(
          order,
          h3?.waktu_transisi || null,
          h4?.waktu_transisi || null,
          stageStatus === "COMPLETED"
        )
      : null;

    return {
      step: wf.step,
      stageName: wf.stageName,
      label: wf.label,
      status: stageStatus,
      waktuSelesai: stageStatus === "COMPLETED" ? waktuSelesai : null,
      ...(samsatDuration
        ? {
            estimasiHari: samsatDuration.estimasiHari,
            estimasiDurasi: samsatDuration.estimasiDurasi,
          }
        : {}),
    };
  });

  return {
    statusPengerjaan,
    publicStageName,
    isCompleted,
    isCancelled,
    timeline,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. PUBLIC ORDER TRACKING
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/v1/public/orders/tracking?nopol={nopol}
 * Searches orders by license plate number.
 * Features:
 * - Normalizes input (spaces, dashes, case-insensitive)
 * - Safe parameterized SQL
 * - Returns all matching orders, sorted latest first
 * - Returns consistent empty array if not found (no 404, no data leak)
 * - Sanitizes all sensitive fields (no PII, no internal costs/margins, no employee data)
 */
export async function trackOrderByNopol(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawNopol = typeof req.query.nopol === "string" ? req.query.nopol : "";
    if (!rawNopol || !rawNopol.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "Parameter query 'nopol' wajib diisi untuk melakukan tracking.");
    }

    // Normalize: strip all spaces, dashes, dots, convert to uppercase
    const cleanNopol = rawNopol.toUpperCase().replace(/[\s\-\.]/g, "");

    // Repository lookup matching normalized nopol
    const rows = dbOrderRepository.findPublicOrdersByNormalizedNopol(cleanNopol);

    if (!rows || rows.length === 0) {
      res.status(200).json({
        success: true,
        message: "Pencarian order selesai. Tidak ada order yang cocok dengan nomor polisi tersebut.",
        data: [],
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Map each order to strict sanitized public representation using canonical translator (PUB-01)
    const sanitizedOrders = rows.map((r) => {
      let parsed: any = {};
      try {
        parsed = JSON.parse(r.data_json);
      } catch {}

      const historyRows = dbOrderRepository.getStatusHistoryByOrderNo(r.order_no);

      const enrichment = fetchSanitizedOrderEnrichment(r.order_no, { includeDocuments: false });

      const translation = mapInternalStageToPublicWorkflow(
        {
          currentStep: r.current_step,
          currentStageName: r.current_stage_name,
          isCancelled: parsed.isCancelled === true,
          isArchived: Boolean(r.is_archived),
          metodeLayanan: parsed.metodeLayanan,
          createdAt: r.created_at,
          serviceId: r.service_id || parsed.serviceId,
          layanan: r.layanan,
          tanggalProsesSamsat: parsed.tanggalProsesSamsat,
          samsatStartedAt: parsed.samsatStartedAt,
          samsatCompletedAt: parsed.samsatCompletedAt,
          samsatProcesses: enrichment.samsatProcesses,
          messengerComponentProgress: parsed.messengerComponentProgress,
        },
        historyRows
      );

      const totalBiaya =
        enrichment.totalTagihan ??
        Number(r.total_biaya ?? parsed.totalBiaya ?? parsed.payment?.totalBiaya ?? 0);
      const dibayar = enrichment.dibayar ?? Number(parsed.payment?.dibayar ?? 0);
      const sisa = enrichment.sisa ?? Number(parsed.payment?.kurang ?? Math.max(0, totalBiaya - dibayar));

      return {
        orderNo: r.order_no,
        noInvoice: enrichment.noInvoice || parsed.noInvoice || parsed.payment?.invoiceNo || undefined,
        serviceId: r.service_id || parsed.serviceId || undefined,
        nopol: r.nopol,
        layanan: r.layanan,
        tipeKendaraan: parsed.jenisKendaraan || parsed.tipeKendaraan || "Mobil",
        samsatAsal: r.samsat_asal || parsed.wilayahSamsatAsal || "-",
        samsatTujuan: r.samsat_tujuan || parsed.wilayahSamsatTujuan || "-",
        metodeLayanan: parsed.metodeLayanan || "Antar Jemput",
        tipePembayaran: parsed.payment?.tipePembayaran || undefined,
        metodePembayaran: parsed.payment?.metodePembayaran || undefined,
        currentStep: r.current_step,
        currentStageName: r.current_stage_name,
        publicStageName: translation.publicStageName,
        statusPengerjaan: translation.statusPengerjaan,
        paymentStatus: enrichment.paymentStatus || r.payment_status || "Belum Lunas",
        biayaJasa: Number(r.biaya_jasa ?? parsed.biayaJasa ?? 0),
        biayaAntarJemput: Number(r.biaya_antar_jemput ?? parsed.biayaAntarJemput ?? 0),
        biayaLainnya: enrichment.biayaLainnya ?? Number(parsed.biayaLainnya ?? parsed.biaya_lainnya ?? 0),
        totalBiaya,
        dibayar,
        sisa,
        kendalaCatatan: r.alasan_pending || parsed.alasanPending || parsed.alasan_pending || null,
        tanggalOrder: r.created_at,
        lastUpdated: r.updated_at,
        isCompleted: translation.isCompleted,
        isCancelled: translation.isCancelled,
        timeline: translation.timeline,
        samsatProcesses: enrichment.samsatProcesses,
      };
    });

    res.status(200).json({
      success: true,
      message: `Ditemukan ${sanitizedOrders.length} order untuk nomor polisi '${rawNopol.trim()}'.`,
      data: sanitizedOrders,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/orders/:orderNo/tracking?nopol={nopol}
 * Detailed tracking view and stage progress timeline for a specific order.
 * Strictly sanitizes internal notes, employee names, costs, margins, and document links.
 * Requires license plate verification (PUB-02 anti-enumeration).
 */
export async function getPublicOrderDetailTracking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawOrderNo = typeof req.params.orderNo === "string" ? req.params.orderNo.trim() : "";
    if (!rawOrderNo) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor order wajib disertakan dalam parameter URL.");
    }

    // Anti-Enumeration Protection (PUB-02): Require valid 'nopol' query parameter
    const rawNopol = typeof req.query.nopol === "string" ? req.query.nopol.trim() : "";
    if (!rawNopol) {
      throw new ApiError(400, "VALIDATION_ERROR", "Parameter query 'nopol' wajib disertakan untuk verifikasi pelacakan order.");
    }

    const cleanQueryNopol = rawNopol.toUpperCase().replace(/[\s\-\.]/g, "");

    let order: any = null;
    try {
      order = orderService.getByOrderNo(rawOrderNo);
    } catch {
      order = null;
    }
    if (!order) {
      // Safe generic 404: Do not disclose whether order number exists (PUB-02)
      throw new ApiError(404, "ORDER_NOT_FOUND", "Order tidak ditemukan atau informasi verifikasi nomor polisi tidak sesuai.");
    }

    const cleanOrderNopol = (order.nopol || "").toUpperCase().replace(/[\s\-\.]/g, "");
    if (cleanOrderNopol !== cleanQueryNopol) {
      // Safe generic 404: Do not disclose mismatch vs non-existence (PUB-02)
      throw new ApiError(404, "ORDER_NOT_FOUND", "Order tidak ditemukan atau informasi verifikasi nomor polisi tidak sesuai.");
    }

    // Query status transition history via repository
    const historyRows = dbOrderRepository.getStatusHistoryByOrderNo(order.orderNo);

    // Apply Canonical Semantic Stage Translator (PUB-01)
    const enrichment = fetchSanitizedOrderEnrichment(order.orderNo, { includeDocuments: false });
    const translation = mapInternalStageToPublicWorkflow(
      {
        ...order,
        samsatProcesses: enrichment.samsatProcesses,
      },
      historyRows
    );

    res.status(200).json({
      success: true,
      message: "Detail progres order berhasil diambil.",
      data: {
        orderNo: order.orderNo,
        noInvoice: enrichment.noInvoice || order.noInvoice || order.payment?.invoiceNo || undefined,
        nopol: order.nopol,
        layanan: order.layanan,
        tipeKendaraan: order.jenisKendaraan || "Mobil",
        samsatAsal: order.wilayahSamsatAsal || "-",
        samsatTujuan: order.wilayahSamsatTujuan || "-",
        metodeLayanan: order.metodeLayanan || "Antar Jemput",
        metodePembayaran: order.payment?.metodePembayaran || "Belum Ditentukan",
        statusPengerjaan: translation.statusPengerjaan,
        currentStep: order.currentStep,
        currentStageName: order.currentStageName,
        publicStageName: translation.publicStageName,
        paymentStatus: enrichment.paymentStatus || order.payment?.statusPembayaran || "Belum Lunas",
        biayaJasa: Number(order.biayaJasa ?? 0),
        biayaAntarJemput: Number(order.biayaAntarJemput ?? 0),
        biayaLainnya: enrichment.biayaLainnya ?? Number((order as any).biayaLainnya ?? (order as any).biaya_lainnya ?? 0),
        totalBiaya: enrichment.totalTagihan ?? Number(order.totalBiaya ?? order.payment?.totalBiaya ?? 0),
        dibayar: enrichment.dibayar ?? Number(order.payment?.dibayar ?? 0),
        sisa: enrichment.sisa ?? Number(order.payment?.kurang ?? 0),
        kendalaCatatan: order.alasanPending || order.alasan_pending || null,
        tanggalOrder: order.createdAt,
        isCompleted: translation.isCompleted,
        isCancelled: translation.isCancelled,
        timeline: translation.timeline,
        samsatProcesses: enrichment.samsatProcesses,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. SHARED ENRICHMENT & VEHICLE HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function mapInvoiceStatusToPublicPaymentStatus(
  rawStatus: unknown,
  paid: number,
  total: number
): string | null {
  const norm = String(rawStatus || "").trim().toUpperCase();
  if (!norm) return null;
  if (norm === "PAID" || norm === "LUNAS") return "Lunas";
  if (norm === "OVERPAID" || norm === "KELEBIHAN BAYAR") return "Kelebihan Bayar";
  if (norm === "PARTIAL" || norm === "KURANG BAYAR") return "Kurang Bayar";
  if (norm === "CANCELLED" || norm === "DIBATALKAN") return "Dibatalkan";
  if (norm === "UNPAID" || norm === "BELUM LUNAS" || norm === "BELUM BAYAR") {
    if (total > 0 && paid > 0 && paid < total) return "Kurang Bayar";
    return "Belum Lunas";
  }
  return String(rawStatus).trim();
}

function fetchSanitizedOrderEnrichment(
  orderNo: string,
  options?: { includeDocuments?: boolean }
): {
  noInvoice: string | null;
  totalTagihan: number | null;
  dibayar: number | null;
  sisa: number | null;
  biayaLainnya: number | null;
  paymentStatus: string | null;
  samsatProcesses: Array<{
    id: number;
    namaProses: string;
    urutan: number;
    status: string;
    estimasiDurasiMenit: number;
    estimasiHari?: number | null;
    waktuMulai: string | null;
    estimasiSelesai: string | null;
    waktuSelesai: string | null;
    catatanKendala: string | null;
  }>;
  documents: Array<{
    id: string;
    name: string;
    documentType: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
} {
  let noInvoice: string | null = null;
  let totalTagihan: number | null = null;
  let dibayar: number | null = null;
  let sisa: number | null = null;
  let biayaLainnya: number | null = null;
  let paymentStatus: string | null = null;

  try {
    const invoices = dbFinanceRepository.getInvoicesByOrderNo(orderNo);
    const inv = invoices.length > 0 ? invoices[invoices.length - 1] : undefined;
    if (inv) {
      noInvoice = inv.invoiceNo || null;
      totalTagihan = inv.totalTagihan !== undefined && inv.totalTagihan !== null ? Number(inv.totalTagihan) : null;
      dibayar = inv.dibayar !== undefined && inv.dibayar !== null ? Number(inv.dibayar) : null;
      sisa = inv.sisa !== undefined && inv.sisa !== null ? Number(inv.sisa) : null;
      biayaLainnya = inv.biayaLainnya !== undefined && inv.biayaLainnya !== null ? Number(inv.biayaLainnya) : null;
      paymentStatus = mapInvoiceStatusToPublicPaymentStatus(
        inv.status,
        dibayar ?? 0,
        totalTagihan ?? 0
      );
    }
  } catch {}

  let samsatProcesses: Array<{
    id: number;
    namaProses: string;
    urutan: number;
    status: string;
    estimasiDurasiMenit: number;
    estimasiHari?: number | null;
    waktuMulai: string | null;
    estimasiSelesai: string | null;
    waktuSelesai: string | null;
    catatanKendala: string | null;
  }> = [];

  try {
    const defaultProcMinsRes = dbSystemSettingsRepository.getNumericSetting(
      "default_process_duration_minutes"
    );
    const defaultProcessMinutes =
      defaultProcMinsRes.isConfigured && defaultProcMinsRes.value !== null && defaultProcMinsRes.value > 0
        ? Math.round(defaultProcMinsRes.value)
        : 30;
    const rows = dbOrderRepository.getOrderTimelineProcesses(orderNo);
    samsatProcesses = rows.map((p) => {
      const mins = Number(p.estimasi_durasi_menit || defaultProcessMinutes);
      return {
        id: Number(p.id),
        namaProses: String(p.nama_proses || ""),
        urutan: Number(p.urutan || 0),
        status: String(p.status || "MENUNGGU"),
        estimasiDurasiMenit: mins,
        estimasiHari: mins >= 1440 ? Math.ceil(mins / 1440) : null,
        waktuMulai: p.waktu_mulai || null,
        estimasiSelesai: p.estimasi_selesai || null,
        waktuSelesai: p.waktu_selesai || null,
        catatanKendala: p.catatan_kendala || null,
      };
    });

    const rawOrderJson = dbOrderRepository.getRawOrderJsonByOrderNo(orderNo);
    if (rawOrderJson) {
      const parsedOrder = JSON.parse(rawOrderJson);
      const hasLiveProgress =
        parsedOrder.messengerComponentProgress &&
        typeof parsedOrder.messengerComponentProgress === "object" &&
        Object.keys(parsedOrder.messengerComponentProgress).length > 0;

      if (samsatProcesses.length === 0 || hasLiveProgress) {
        const componentMap = new Map<
          string,
          {
            namaProses: string;
            urutan: number;
            status: string;
            estimasiDurasiMenit: number;
            estimasiHari: number | null;
            waktuMulai: string | null;
            estimasiSelesai: string | null;
            waktuSelesai: string | null;
            catatanKendala: string | null;
          }
        >();

        const normalizeProcStatus = (raw: unknown): string => {
          const v = String(raw || "").trim().toUpperCase();
          if (v === "COMPLETED" || v === "SELESAI") return "SELESAI";
          if (v === "IN_PROGRESS" || v === "DALAM PROSES" || v === "PROSES" || v === "SEDANG_DIPROSES") return "DALAM PROSES";
          if (v === "CONSTRAINT" || v === "TERKENDALA" || v === "KENDALA" || v === "WAITING") return "TERKENDALA";
          return "MENUNGGU";
        };

        if (samsatProcesses.length > 0) {
          samsatProcesses.forEach((p, index) => {
            componentMap.set(p.namaProses.toLowerCase(), {
              namaProses: p.namaProses,
              urutan: p.urutan || index + 1,
              status: p.status,
              estimasiDurasiMenit: p.estimasiDurasiMenit,
              estimasiHari: p.estimasiHari ?? null,
              waktuMulai: p.waktuMulai,
              estimasiSelesai: p.estimasiSelesai,
              waktuSelesai: p.waktuSelesai,
              catatanKendala: p.catatanKendala,
            });
          });
        } else if (Array.isArray(parsedOrder.samsatProcesses)) {
          parsedOrder.samsatProcesses.forEach((proc: any, index: number) => {
            if (!proc || !proc.name) return;
            const key = String(proc.id || proc.name).trim();
            const customDays = Number(proc.customDurationDays || 0);
            const mins = Number(
              proc.estimatedDurationMinutes ??
                (customDays > 0 ? customDays * 1440 : undefined) ??
                proc.estimasiDurasiMenit ??
                defaultProcessMinutes
            );
            const estimasiHari = customDays > 0 ? customDays : mins >= 1440 ? Math.ceil(mins / 1440) : null;
            componentMap.set(key, {
              namaProses: String(proc.name),
              urutan: Number(proc.urutan || index + 1),
              status: normalizeProcStatus(proc.status),
              estimasiDurasiMenit: mins,
              estimasiHari,
              waktuMulai: proc.startedAt || proc.waktuMulai || null,
              estimasiSelesai: proc.estimatedCompletedAt || proc.estimasiSelesai || null,
              waktuSelesai: proc.completedAt || proc.waktuSelesai || null,
              catatanKendala: proc.waitingReason || proc.kendalaNote || proc.catatanKendala || null,
            });
          });
        }

        if (parsedOrder.messengerComponentProgress && typeof parsedOrder.messengerComponentProgress === "object") {
          let idx = componentMap.size;
          for (const [key, comp] of Object.entries<any>(parsedOrder.messengerComponentProgress)) {
            if (!comp || !comp.name) continue;
            const compKey = String(comp.componentId || key).trim();
            const byKey = componentMap.get(compKey);
            const byName = componentMap.get(String(comp.name).toLowerCase());
            const existing = byKey || byName;
            const mapTargetKey = byKey ? compKey : byName ? String(comp.name).toLowerCase() : compKey;
            idx += 1;
            const customDays = Number(comp.customDurationDays || 0);
            const mins = Number(
              comp.estimatedDurationMinutes ??
                (customDays > 0 ? customDays * 1440 : undefined) ??
                existing?.estimasiDurasiMenit ??
                defaultProcessMinutes
            );
            const estimasiHari =
              customDays > 0
                ? customDays
                : mins >= 1440
                  ? Math.ceil(mins / 1440)
                  : (existing?.estimasiHari ?? null);
            componentMap.set(mapTargetKey, {
              namaProses: String(comp.name),
              urutan: existing?.urutan ?? idx,
              status: normalizeProcStatus(comp.status),
              estimasiDurasiMenit: mins,
              estimasiHari,
              waktuMulai: comp.startedAt || existing?.waktuMulai || null,
              estimasiSelesai: comp.estimatedCompletedAt || existing?.estimasiSelesai || null,
              waktuSelesai: comp.completedAt || existing?.waktuSelesai || null,
              catatanKendala: comp.waitingReason || comp.notes || existing?.catatanKendala || null,
            });
          }
        }

        samsatProcesses = Array.from(componentMap.values())
          .sort((a, b) => a.urutan - b.urutan)
          .map((item, idx) => ({
            id: idx + 1,
            ...item,
          }));
      }
    }
  } catch {}

  let documents: Array<{
    id: string;
    name: string;
    documentType: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }> = [];

  if (options?.includeDocuments) {
    try {
      const docs = dbDocumentRepository.findByOrderNo(orderNo);
      documents = docs.map((d) => ({
        id: String(d.id),
        name: String(d.originalName || "Dokumen"),
        documentType: String(d.documentType || "DOKUMEN_PERSYARATAN"),
        mimeType: String(d.mimeType || ""),
        sizeBytes: Number(d.sizeBytes || 0),
        createdAt: String(d.createdAt || ""),
      }));
    } catch {}
  }

  return { noInvoice, totalTagihan, dibayar, sisa, biayaLainnya, paymentStatus, samsatProcesses, documents };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. PUBLIC CUSTOMER AUTHENTICATION, PROFILE, VEHICLES & ORDERS
// ─────────────────────────────────────────────────────────────────────────────

function extractCustomerAuth(req: Request): TokenPayload {
  const authHeader = req.headers["authorization"];
  const token = authHeader ? (authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader.trim()) : "";
  if (!token) {
    throw new ApiError(401, "UNAUTHENTICATED", "Token autentikasi pelanggan tidak ditemukan. Silakan login terlebih dahulu.");
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== "customer") {
    throw new ApiError(401, "UNAUTHENTICATED", "Sesi pelanggan tidak valid atau telah berakhir. Silakan login kembali.");
  }
  const account = dbCustomerRepository.findAccountAndCustomerByIdentity(
    String(payload.userId || payload.id)
  );
  if (!account) {
    throw new ApiError(401, "UNAUTHENTICATED", "Akun pelanggan tidak ditemukan. Silakan login kembali.");
  }
  if (String(account.status_akun || "AKTIF").toUpperCase() !== "AKTIF") {
    throw new ApiError(403, "ACCOUNT_INACTIVE", "Akun pelanggan tidak aktif.");
  }
  return payload;
}

function normalizePhoneIndonesia(rawHP: string): string {
  let cleanHP = rawHP.trim().replace(/[\s\-]/g, "");
  if (cleanHP.startsWith("+62")) {
    cleanHP = "0" + cleanHP.substring(3);
  } else if (cleanHP.startsWith("62")) {
    cleanHP = "0" + cleanHP.substring(2);
  }
  return cleanHP;
}

type CanonicalCustomerType = "PERORANGAN" | "PERUSAHAAN_PT";

function normalizeCustomerType(value: unknown): CanonicalCustomerType {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (normalized === "PERUSAHAAN_PT" || normalized === "PERUSAHAAN" || normalized === "PT") {
    return "PERUSAHAAN_PT";
  }
  return "PERORANGAN";
}

function validateGoogleMapsUrl(value: unknown): string | null {
  const cleaned = sanitizeOptionalText(value, 500);
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Invalid protocol");
    }
    return cleaned;
  } catch {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Link Google Maps harus berupa URL valid (dimulai dengan http:// atau https://)."
    );
  }
}

function formatPublicCustomerProfile(row: PublicCustomerAccountRow) {
  return {
    id: row.customer_id,
    accountId: row.account_id,
    customerType: normalizeCustomerType(row.tipe_pelanggan),
    fullName: row.nama_lengkap,
    email: row.email,
    phone: row.nomor_wa,
    provinsi: row.provinsi || "",
    kotaKabupaten: row.kota_kabupaten || "",
    kecamatan: row.kecamatan || "",
    desaKelurahan: row.desa_kelurahan || "",
    rtRw: row.rt_rw || "",
    noRumah: row.no_rumah || "",
    patokan: row.patokan || "",
    detailAlamat: row.detail_alamat || "",
    linkGoogleMaps: row.link_google_maps || "",
    address: row.detail_alamat || "",
  };
}

function queryPublicCustomerByIdentity(accountOrCustomerId: string): PublicCustomerAccountRow | undefined {
  return dbCustomerRepository.findAccountAndCustomerByIdentity(accountOrCustomerId);
}

/**
 * POST /api/v1/public/auth/login
 * Authenticates a customer account from `customer_accounts` joined with `customers`.
 */
export async function loginPublicCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      throw new ApiError(400, "VALIDATION_ERROR", "Email dan password wajib diisi.");
    }

    const row = dbCustomerRepository.findAccountAndCustomerByEmail(email);

    if (!row) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password tidak valid.");
    }

    if (String(row.status_akun || "AKTIF").toUpperCase() !== "AKTIF") {
      throw new ApiError(403, "ACCOUNT_INACTIVE", "Akun pelanggan tidak aktif.");
    }

    const valid = verifyPassword(password, row.password_hash, row.password_salt || "");
    if (!valid) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password tidak valid.");
    }

    dbCustomerRepository.touchLastLogin(row.account_id);

    const token = generateToken({
      userId: row.account_id,
      id: row.customer_id,
      email: row.email,
      nama: row.nama_lengkap,
      jabatan: "Customer",
      role: "customer",
    });

    res.status(200).json({
      success: true,
      message: "Login pelanggan berhasil.",
      data: {
        token,
        customer: formatPublicCustomerProfile(row),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/v1/public/auth/register
 * Registers a new customer account in `customers` & `customer_accounts`.
 */
export async function registerPublicCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const customerType = normalizeCustomerType(req.body?.customerType ?? req.body?.tipePelanggan);
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const rawPhone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const provinsi = sanitizeOptionalText(req.body?.provinsi, 120);
    const kotaKabupaten = sanitizeOptionalText(req.body?.kotaKabupaten ?? req.body?.kota_kabupaten, 120);
    const kecamatan = sanitizeOptionalText(req.body?.kecamatan, 120);
    const desaKelurahan = sanitizeOptionalText(req.body?.desaKelurahan ?? req.body?.desa_kelurahan, 120);
    const rtRw = sanitizeOptionalText(req.body?.rtRw ?? req.body?.rt_rw, 30);
    const noRumah = sanitizeOptionalText(req.body?.noRumah ?? req.body?.no_rumah, 50);
    const patokan = sanitizeOptionalText(req.body?.patokan, 200);
    const detailAlamat = sanitizeOptionalText(req.body?.detailAlamat ?? req.body?.address, 500);
    const linkGoogleMaps = validateGoogleMapsUrl(req.body?.linkGoogleMaps ?? req.body?.link_google_maps);

    if (!fullName || fullName.length < 3) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama lengkap minimal 3 karakter.");
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Format email tidak valid.");
    }
    const cleanPhone = normalizePhoneIndonesia(rawPhone);
    if (!/^08\d{7,13}$/.test(cleanPhone)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor telepon tidak valid. Gunakan format nomor HP Indonesia (contoh: 08123456789).");
    }
    if (!password || password.length < 6) {
      throw new ApiError(400, "VALIDATION_ERROR", "Password minimal 6 karakter.");
    }

    const existingAccount = dbCustomerRepository.findAccountByEmail(email);
    if (existingAccount) {
      throw new ApiError(409, "DUPLICATE_EMAIL", "Email sudah terdaftar. Silakan gunakan halaman Login.");
    }

    const { hash, salt } = hashPassword(password);

    const created = dbCustomerRepository.registerOrLinkCustomerAccount({
      customerType,
      fullName,
      cleanPhone,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      provinsi,
      kotaKabupaten,
      kecamatan,
      desaKelurahan,
      rtRw,
      noRumah,
      patokan,
      detailAlamat,
      linkGoogleMaps,
    });

    const profileRow = queryPublicCustomerByIdentity(created.accountId)!;
    const token = generateToken({
      userId: created.accountId,
      id: created.customerId,
      email,
      nama: fullName,
      jabatan: "Customer",
      role: "customer",
    });

    res.status(201).json({
      success: true,
      message: "Registrasi akun pelanggan berhasil.",
      data: {
        token,
        customer: formatPublicCustomerProfile(profileRow),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/customer/me
 * Returns the authenticated customer's profile.
 */
export async function getPublicCustomerMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const row = queryPublicCustomerByIdentity(String(payload.userId || payload.id));

    if (!row) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data profil pelanggan tidak ditemukan.");
    }

    res.status(200).json({
      success: true,
      message: "Profil pelanggan berhasil diambil.",
      data: formatPublicCustomerProfile(row),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/v1/public/customer/me
 * Updates the authenticated customer's profile.
 */
export async function updatePublicCustomerMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const existing = queryPublicCustomerByIdentity(String(payload.userId || payload.id));

    if (!existing) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data profil pelanggan tidak ditemukan.");
    }

    const customerType =
      req.body?.customerType !== undefined || req.body?.tipePelanggan !== undefined
        ? normalizeCustomerType(req.body?.customerType ?? req.body?.tipePelanggan)
        : normalizeCustomerType(existing.tipe_pelanggan);

    const fullName =
      typeof req.body?.fullName === "string" && req.body.fullName.trim()
        ? req.body.fullName.trim()
        : existing.nama_lengkap;
    if (fullName.length < 3) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama lengkap minimal 3 karakter.");
    }

    const email =
      typeof req.body?.email === "string" && req.body.email.trim()
        ? req.body.email.trim().toLowerCase()
        : existing.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Format email tidak valid.");
    }

    const phone =
      typeof req.body?.phone === "string" && req.body.phone.trim()
        ? normalizePhoneIndonesia(req.body.phone)
        : existing.nomor_wa;
    if (!/^08\d{7,13}$/.test(phone)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor WhatsApp tidak valid. Gunakan format nomor HP Indonesia (contoh: 08123456789).");
    }

    const provinsi =
      req.body?.provinsi !== undefined ? sanitizeOptionalText(req.body.provinsi, 120) : existing.provinsi;
    const kotaKabupaten =
      req.body?.kotaKabupaten !== undefined || req.body?.kota_kabupaten !== undefined
        ? sanitizeOptionalText(req.body?.kotaKabupaten ?? req.body?.kota_kabupaten, 120)
        : existing.kota_kabupaten;
    const kecamatan =
      req.body?.kecamatan !== undefined ? sanitizeOptionalText(req.body.kecamatan, 120) : existing.kecamatan;
    const desaKelurahan =
      req.body?.desaKelurahan !== undefined || req.body?.desa_kelurahan !== undefined
        ? sanitizeOptionalText(req.body?.desaKelurahan ?? req.body?.desa_kelurahan, 120)
        : existing.desa_kelurahan;
    const rtRw =
      req.body?.rtRw !== undefined || req.body?.rt_rw !== undefined
        ? sanitizeOptionalText(req.body?.rtRw ?? req.body?.rt_rw, 30)
        : existing.rt_rw;
    const noRumah =
      req.body?.noRumah !== undefined || req.body?.no_rumah !== undefined
        ? sanitizeOptionalText(req.body?.noRumah ?? req.body?.no_rumah, 50)
        : existing.no_rumah;
    const patokan =
      req.body?.patokan !== undefined ? sanitizeOptionalText(req.body.patokan, 200) : existing.patokan;
    const detailAlamat =
      req.body?.detailAlamat !== undefined || req.body?.address !== undefined
        ? sanitizeOptionalText(req.body?.detailAlamat ?? req.body?.address, 500)
        : existing.detail_alamat;
    const linkGoogleMaps =
      req.body?.linkGoogleMaps !== undefined || req.body?.link_google_maps !== undefined
        ? validateGoogleMapsUrl(req.body?.linkGoogleMaps ?? req.body?.link_google_maps)
        : existing.link_google_maps;

    if (email !== existing.email.toLowerCase()) {
      const emailTaken = dbCustomerRepository.findAccountByEmail(email, existing.account_id);
      if (emailTaken) {
        throw new ApiError(409, "DUPLICATE_EMAIL", "Email sudah digunakan oleh akun lain.");
      }
    }

    dbCustomerRepository.updateCustomerAndAccountProfile({
      customerId: existing.customer_id,
      accountId: existing.account_id,
      customerType,
      fullName,
      phone,
      email,
      provinsi,
      kotaKabupaten,
      kecamatan,
      desaKelurahan,
      rtRw,
      noRumah,
      patokan,
      detailAlamat,
      linkGoogleMaps,
    });

    const updated = queryPublicCustomerByIdentity(existing.account_id)!;

    res.status(200).json({
      success: true,
      message: "Profil pelanggan berhasil diperbarui.",
      data: formatPublicCustomerProfile(updated),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/v1/public/customer/password
 * Changes the authenticated customer's password.
 */
export async function changePublicCustomerPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const existing = queryPublicCustomerByIdentity(String(payload.userId || payload.id));

    if (!existing) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Akun pelanggan tidak ditemukan.");
    }

    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!currentPassword || !newPassword) {
      throw new ApiError(400, "VALIDATION_ERROR", "Password saat ini dan password baru wajib diisi.");
    }
    if (newPassword.length < 6) {
      throw new ApiError(400, "VALIDATION_ERROR", "Password baru minimal 6 karakter.");
    }
    if (!verifyPassword(currentPassword, existing.password_hash, existing.password_salt || "")) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Password saat ini tidak sesuai.");
    }

    const { hash, salt } = hashPassword(newPassword);
    dbCustomerRepository.updateAccountPassword(existing.account_id, hash, salt);

    res.status(200).json({
      success: true,
      message: "Password akun berhasil diperbarui.",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/customer/vehicles
 * Lists saved vehicles belonging to the authenticated customer.
 */
export async function getPublicCustomerVehicles(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const cust = queryPublicCustomerByIdentity(String(payload.userId || payload.id));
    if (!cust) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data pelanggan tidak ditemukan.");
    }

    const rows = dbVehicleRepository.listByCustomerId(cust.customer_id);

    const data = rows.map((v) => ({
      id: v.id,
      customerId: v.customer_id,
      plateNumber: v.nopol,
      vehicleType: v.r4_r2 === "R2" ? "Motor" : "Mobil",
      merk: v.merk || "",
      model: v.model || "",
      vehicleYear: v.tahun_pembuatan ? String(v.tahun_pembuatan) : "",
      warna: v.warna || "",
      ownerName: v.nama_pemilik_stnk || "",
      createdAt: v.created_at,
    }));

    res.status(200).json({
      success: true,
      message: "Daftar kendaraan pelanggan berhasil diambil.",
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/v1/public/customer/vehicles
 * Saves or updates a vehicle belonging to the authenticated customer.
 */
export async function upsertPublicCustomerVehicle(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const cust = queryPublicCustomerByIdentity(String(payload.userId || payload.id));
    if (!cust) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data pelanggan tidak ditemukan.");
    }

    const rawNopol = typeof req.body?.plateNumber === "string" ? req.body.plateNumber.trim() : (typeof req.body?.nopol === "string" ? req.body.nopol.trim() : "");
    const cleanNopol = rawNopol.toUpperCase().replace(/\s+/g, " ");
    if (!cleanNopol || !/^[A-Z]{1,2}\s?[0-9]{1,4}\s?[A-Z]{1,3}$/.test(cleanNopol)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Format nomor polisi tidak valid (contoh: B 1234 ABC).");
    }

    const tipeKendaraan = normalizePublicVehicleType(req.body?.vehicleType ?? req.body?.r4R2);
    const ownerName = sanitizeOptionalText(req.body?.ownerName ?? req.body?.namaPemilikStnk, 120) || cust.nama_lengkap;
    const merk = sanitizeOptionalText(req.body?.merk, 80);
    const model = sanitizeOptionalText(req.body?.model, 80);
    const warna = sanitizeOptionalText(req.body?.warna, 50);
    const rawYear = Number(req.body?.vehicleYear ?? req.body?.tahunPembuatan);
    const tahunPembuatan = !isNaN(rawYear) && rawYear >= 1950 ? rawYear : null;

    const vehicleId = dbVehicleRepository.upsertVehicleForCustomer({
      customerId: cust.customer_id,
      nopol: cleanNopol,
      tipeKendaraan,
      namaPemilikStnk: ownerName,
      merk,
      model,
      tahunPembuatan,
      warna,
    });

    if (!vehicleId) {
      throw new ApiError(409, "VEHICLE_EXISTS", "Nomor polisi tersebut sudah terdaftar pada akun pelanggan lain.");
    }

    const row = dbVehicleRepository.findById(vehicleId)!;

    res.status(201).json({
      success: true,
      message: "Data kendaraan berhasil disimpan.",
      data: {
        id: row.id,
        customerId: row.customer_id,
        plateNumber: row.nopol,
        vehicleType: row.r4_r2 === "R2" ? "Motor" : "Mobil",
        merk: row.merk || "",
        model: row.model || "",
        vehicleYear: row.tahun_pembuatan ? String(row.tahun_pembuatan) : "",
        warna: row.warna || "",
        ownerName: row.nama_pemilik_stnk || "",
        createdAt: row.created_at,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/v1/public/customer/vehicles/:vehicleId
 * Removes a saved vehicle owned by the authenticated customer.
 */
export async function deletePublicCustomerVehicle(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const cust = queryPublicCustomerByIdentity(String(payload.userId || payload.id));
    if (!cust) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data pelanggan tidak ditemukan.");
    }

    const vehicleId = typeof req.params.vehicleId === "string" ? req.params.vehicleId.trim() : "";
    const existing = dbVehicleRepository.findById(vehicleId);
    if (!existing) {
      throw new ApiError(404, "VEHICLE_NOT_FOUND", "Kendaraan tidak ditemukan.");
    }
    if (existing.customer_id !== cust.customer_id) {
      throw new ApiError(403, "FORBIDDEN", "Anda tidak memiliki akses ke kendaraan ini.");
    }

    dbVehicleRepository.deleteVehicleById(vehicleId);

    res.status(200).json({
      success: true,
      message: "Kendaraan berhasil dihapus dari daftar Anda.",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/public/customer/orders
 * Returns all orders associated with the authenticated customer.
 */
export async function getPublicCustomerOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractCustomerAuth(req);
    const cust = queryPublicCustomerByIdentity(String(payload.userId || payload.id));

    if (!cust) {
      throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Data pelanggan tidak ditemukan.");
    }

    const cleanHP = normalizePhoneIndonesia(cust.nomor_wa || "");

    const rows = dbOrderRepository.findPublicOrdersByCustomerIdentity(
      cust.customer_id,
      cleanHP,
      cust.nama_lengkap
    );

    const data = rows.map((r) => {
      let parsed: any = {};
      try {
        parsed = JSON.parse(r.data_json);
      } catch {}

      const historyRows = dbOrderRepository.getStatusHistoryByOrderNo(r.order_no);

      const enrichment = fetchSanitizedOrderEnrichment(r.order_no, { includeDocuments: true });
      const translation = mapInternalStageToPublicWorkflow(
        {
          currentStep: r.current_step,
          currentStageName: r.current_stage_name,
          isCancelled: parsed.isCancelled === true,
          isArchived: Boolean(r.is_archived),
          metodeLayanan: parsed.metodeLayanan,
          createdAt: r.created_at,
          serviceId: r.service_id || parsed.serviceId,
          layanan: r.layanan,
          tanggalProsesSamsat: parsed.tanggalProsesSamsat,
          samsatStartedAt: parsed.samsatStartedAt,
          samsatCompletedAt: parsed.samsatCompletedAt,
          samsatProcesses: enrichment.samsatProcesses,
          messengerComponentProgress: parsed.messengerComponentProgress,
        },
        historyRows
      );
      const totalBiaya = enrichment.totalTagihan ?? Number(r.total_biaya || parsed.totalEstimasi || parsed.payment?.totalBiaya || r.biaya_jasa || 0);
      const dibayar = enrichment.dibayar ?? Number(parsed.payment?.dibayar ?? 0);
      const sisa = enrichment.sisa ?? Math.max(0, totalBiaya - dibayar);

      return {
        orderNo: r.order_no,
        noInvoice: enrichment.noInvoice || parsed.noInvoice || parsed.payment?.invoiceNo || undefined,
        serviceId: r.service_id || parsed.serviceId || "",
        layanan: r.layanan,
        nopol: r.nopol,
        tipeKendaraan: parsed.jenisKendaraan || parsed.tipeKendaraan || "Mobil",
        samsatAsal: r.samsat_asal || parsed.wilayahSamsatAsal || "-",
        samsatTujuan: r.samsat_tujuan || parsed.wilayahSamsatTujuan || "-",
        metodeLayanan: parsed.metodeLayanan || "Antar Jemput",
        metodePembayaran: parsed.payment?.metodePembayaran || "Belum Ditentukan",
        currentStep: r.current_step,
        currentStageName: r.current_stage_name,
        publicStageName: translation.publicStageName,
        statusPengerjaan: translation.statusPengerjaan,
        paymentStatus: enrichment.paymentStatus || r.payment_status || "Belum Lunas",
        biayaJasa: Number(r.biaya_jasa || parsed.biayaJasa || 0),
        biayaAntarJemput: Number(r.biaya_antar_jemput || parsed.biayaAntarJemput || 0),
        biayaLainnya: enrichment.biayaLainnya ?? Number(parsed.biayaLainnya ?? parsed.biaya_lainnya ?? 0),
        totalBiaya,
        dibayar,
        sisa,
        kendalaCatatan: r.alasan_pending || parsed.alasanPending || parsed.alasan_pending || null,
        tanggalOrder: r.created_at,
        lastUpdated: r.updated_at,
        isCompleted: translation.isCompleted,
        isCancelled: translation.isCancelled,
        timeline: translation.timeline,
        samsatProcesses: enrichment.samsatProcesses,
        documents: enrichment.documents,
      };
    });

    res.status(200).json({
      success: true,
      message: "Riwayat pesanan pelanggan berhasil diambil.",
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}
