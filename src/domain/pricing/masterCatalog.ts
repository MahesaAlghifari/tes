/**
 * Canonical Master Pricing Catalog (Metadata Only — Zero Default/Dummy Prices)
 * Admin SUN89 — Biro Jasa Management System
 *
 * Shared by both backend master seeding and frontend catalog structure
 * without introducing hardcoded runtime prices or browser store coupling.
 */

import { PricingItem } from "./types";

export const MASTER_PRICING_CATALOG: readonly PricingItem[] = [
  // 18 Mutasi Keluar
  { id: "mutasi-legalisir", code: "MK-01", name: "Legalisir", category: "Mutasi Keluar", active: true },
  { id: "mutasi-hadir", code: "MK-02", name: "Hadir", category: "Mutasi Keluar", active: true },
  { id: "mutasi-legalisir-cf", code: "MK-03", name: "Legalisir CF", category: "Mutasi Keluar", active: true },
  { id: "mutasi-cf", code: "MK-04", name: "Cek Fisik", category: "Mutasi Keluar", active: true },
  { id: "mutasi-bantuan", code: "MK-05", name: "Bantuan", category: "Mutasi Keluar", active: true },
  { id: "mutasi-hadir2", code: "MK-06", name: "Hadir 2", category: "Mutasi Keluar", active: true },
  { id: "mutasi-cek-blokir", code: "MK-07", name: "Cek Blokir", category: "Mutasi Keluar", active: true },
  { id: "mutasi-lok-pembukuan", code: "MK-08", name: "Lok. Pembukuan", category: "Mutasi Keluar", active: true },
  { id: "mutasi-lok-tu", code: "MK-09", name: "Lok. TU", category: "Mutasi Keluar", active: true },
  { id: "mutasi-lok-tu-nopil", code: "MK-10", name: "Lok. TU Nopil", category: "Mutasi Keluar", active: true },
  { id: "mutasi-loksus", code: "MK-11", name: "Loksus", category: "Mutasi Keluar", active: true },
  { id: "mutasi-cetak-skp", code: "MK-12", name: "Cetak SKP", category: "Mutasi Keluar", active: true },
  { id: "mutasi-cetak-fiskal", code: "MK-13", name: "Cetak Fiskal", category: "Mutasi Keluar", active: true },
  { id: "mutasi-lok-arsip", code: "MK-14", name: "Lok. Arsip", category: "Mutasi Keluar", active: true },
  { id: "mutasi-cek-progresif", code: "MK-15", name: "Cek Progresif", category: "Mutasi Keluar", active: true },
  { id: "mutasi-matiin-nopil", code: "MK-16", name: "Matiin Nopil", category: "Mutasi Keluar", active: true },
  { id: "mutasi-daftar-mutmas-normal", code: "MK-17", name: "Daftar Mutmas Normal", category: "Mutasi Keluar", active: true },
  { id: "mutasi-daftar-mutmas-kilat", code: "MK-18", name: "Daftar Mutmas Kilat", category: "Mutasi Keluar", active: true },

  // 11 Mutasi Masuk
  { id: "mutasi-legalisir-mutmas", code: "MM-01", name: "Legalisir Mutmas", category: "Mutasi Masuk", active: true },
  { id: "mutasi-mutmas-pendaftaran", code: "MM-02", name: "Mutmas By Pendaftaran", category: "Mutasi Masuk", active: true },
  { id: "mutasi-req-ganjil-genap", code: "MM-03", name: "Req Ganjil Genap", category: "Mutasi Masuk", active: true },
  { id: "mutasi-acak", code: "MM-04", name: "Nopol Acak", category: "Mutasi Masuk", active: true },
  { id: "mutasi-lok-tu-masuk", code: "MM-05", name: "Lok. TU Masuk", category: "Mutasi Masuk", active: true },
  { id: "mutasi-lok-pembukuan-masuk", code: "MM-06", name: "Lok. Pembukuan Masuk", category: "Mutasi Masuk", active: true },
  { id: "mutasi-daftar-bpkb", code: "MM-07", name: "Daftar BPKB", category: "Mutasi Masuk", active: true },
  { id: "mutasi-penulisan-bpkb", code: "MM-08", name: "Penulisan BPKB", category: "Mutasi Masuk", active: true },
  { id: "mutasi-cetak-notice", code: "MM-09", name: "Cetak Notice", category: "Mutasi Masuk", active: true },
  { id: "mutasi-cetak-stnk", code: "MM-10", name: "Cetak STNK", category: "Mutasi Masuk", active: true },
  { id: "mutasi-cetak-plat", code: "MM-11", name: "Cetak Plat", category: "Mutasi Masuk", active: true },
];
