/**
 * Authoritative Pricing Reference connected to Master Pricing Store (SSoT)
 * Admin SUN89 — Biro Jasa Management System
 *
 * All nominal lookups query pricingStore (backed by SQLite / API).
 * No hardcoded dummy rupiah prices are returned when tariffs are unconfigured.
 */

import { pricingStore, resolveSamsatId } from "./pricingStore";
import { systemSettingsStore } from "./systemSettingsStore";

export interface MutasiTariffItem {
  key: string;
  name: string;
  category: "Mutasi Keluar" | "Mutasi Masuk";
  basePrice: number;
  description?: string;
}

// Structural key shapes (zero dummy fallback prices)
const MUTASI_KELUAR_KEYS: Record<string, number> = {
  mutasiKeluarLegalisir: 0,
  mutasiKeluarHadir: 0,
  mutasiKeluarLegalisirCf: 0,
  mutasiKeluarCf: 0,
  mutasiKeluarBantuanHadir: 0,
  mutasiKeluarCekBlokir: 0,
  mutasiKeluarLokPembukuan: 0,
  mutasiKeluarLokTu: 0,
  mutasiKeluarLokTuNopil: 0,
  mutasiKeluarLoksus: 0,
  mutasiKeluarCetakSkp: 0,
  mutasiKeluarCetakFiskal: 0,
  mutasiKeluarLokArsip: 0,
  mutasiKeluarCekProgresif: 0,
  mutasiKeluarMatiinNopil: 0,
  mutasiKeluarDaftarMutmasNormal: 0,
  mutasiKeluarDaftarMutmasKilat: 0,
};

const MUTASI_MASUK_KEYS: Record<string, number> = {
  mutasiMasukLegalisir: 0,
  mutasiMasukMutmas: 0,
  mutasiMasukBy: 0,
  mutasiMasukPendaftaran: 0,
  mutasiMasukReqGanjilGenap: 0,
  mutasiMasukAcak: 0,
  mutasiMasukLokTu: 0,
  mutasiMasukLokPembukuan: 0,
  mutasiMasukDaftarBpkb: 0,
  mutasiMasukPenulisanBpkb: 0,
  mutasiMasukCetakNotice: 0,
  mutasiMasukCetakStnk: 0,
  mutasiMasukCetakPlat: 0,
};

// Canonical mapping between camelCase keys and pricingStore item IDs
export const MUTASI_KEY_TO_PRICING_ITEM_ID: Record<string, string> = {
  mutasiKeluarLegalisir: "mutasi-legalisir",
  mutasiKeluarHadir: "mutasi-hadir",
  mutasiKeluarLegalisirCf: "mutasi-legalisir-cf",
  mutasiKeluarCf: "mutasi-cf",
  mutasiKeluarBantuanHadir: "mutasi-bantuan",
  mutasiKeluarCekBlokir: "mutasi-cek-blokir",
  mutasiKeluarLokPembukuan: "mutasi-lok-pembukuan",
  mutasiKeluarLokTu: "mutasi-lok-tu",
  mutasiKeluarLokTuNopil: "mutasi-lok-tu-nopil",
  mutasiKeluarLoksus: "mutasi-loksus",
  mutasiKeluarCetakSkp: "mutasi-cetak-skp",
  mutasiKeluarCetakFiskal: "mutasi-cetak-fiskal",
  mutasiKeluarLokArsip: "mutasi-lok-arsip",
  mutasiKeluarCekProgresif: "mutasi-cek-progresif",
  mutasiKeluarMatiinNopil: "mutasi-matiin-nopil",
  mutasiKeluarDaftarMutmasNormal: "mutasi-daftar-mutmas-normal",
  mutasiKeluarDaftarMutmasKilat: "mutasi-daftar-mutmas-kilat",

  mutasiMasukLegalisir: "mutasi-legalisir-mutmas",
  mutasiMasukMutmas: "mutasi-mutmas-pendaftaran",
  mutasiMasukBy: "mutasi-mutmas-pendaftaran",
  mutasiMasukPendaftaran: "mutasi-mutmas-pendaftaran",
  mutasiMasukReqGanjilGenap: "mutasi-req-ganjil-genap",
  mutasiMasukAcak: "mutasi-acak",
  mutasiMasukLokTu: "mutasi-lok-tu-masuk",
  mutasiMasukLokPembukuan: "mutasi-lok-pembukuan-masuk",
  mutasiMasukDaftarBpkb: "mutasi-daftar-bpkb",
  mutasiMasukPenulisanBpkb: "mutasi-penulisan-bpkb",
  mutasiMasukCetakNotice: "mutasi-cetak-notice",
  mutasiMasukCetakStnk: "mutasi-cetak-stnk",
  mutasiMasukCetakPlat: "mutasi-cetak-plat",
};

/**
 * Get the effective price for a mutasi item key from pricingStore SSoT.
 * Returns 0 if not yet configured (never falls back to dummy hardcoded prices).
 */
export function getHargaDasarItem(key: string, samsatWilayah?: string): number {
  const pricingItemId = MUTASI_KEY_TO_PRICING_ITEM_ID[key];
  if (pricingItemId) {
    const samsatId = samsatWilayah
      ? resolveSamsatId(samsatWilayah)
      : systemSettingsStore.getOperationalDefaults().defaultSamsatId;
    const storePrice = pricingStore.getSamsatPrice(samsatId, pricingItemId);
    if (storePrice !== null && storePrice !== undefined && typeof storePrice === "number" && !isNaN(storePrice) && storePrice >= 0) {
      return storePrice;
    }
  }
  return 0;
}

// Proxied dictionaries that dynamically resolve from pricingStore (SSoT)
export const HARGA_DASAR_MUTASI_KELUAR: Record<string, number> = new Proxy(
  MUTASI_KELUAR_KEYS,
  {
    get(target, prop: string) {
      if (typeof prop === "string" && prop in target) {
        return getHargaDasarItem(prop);
      }
      return (target as any)[prop];
    },
  }
);

export const HARGA_DASAR_MUTASI_MASUK: Record<string, number> = new Proxy(
  MUTASI_MASUK_KEYS,
  {
    get(target, prop: string) {
      if (typeof prop === "string" && prop in target) {
        return getHargaDasarItem(prop);
      }
      return (target as any)[prop];
    },
  }
);

// Aliases for drop-in backward compatibility
export const hargaDasarMutasiKeluar = HARGA_DASAR_MUTASI_KELUAR;
export const hargaDasarMutasiMasuk = HARGA_DASAR_MUTASI_MASUK;

export type MutasiKeluarKey = keyof typeof MUTASI_KELUAR_KEYS;
export type MutasiMasukKey = keyof typeof MUTASI_MASUK_KEYS;

/**
 * Format a mutasi key into a human-readable title
 * e.g. "mutasiKeluarCekBlokir" -> "Cek Blokir"
 */
export function formatMutasiLabel(key: string): string {
  return key
    .replace(/^mutasi(Keluar|Masuk)/, "")
    .replace(/([A-Z])/g, " $1")
    .trim();
}
