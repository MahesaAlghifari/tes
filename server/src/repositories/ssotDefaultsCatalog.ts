/**
 * Canonical Baseline SLA & Template ID Backfill Catalog for `services` Table.
 *
 * Used strictly once per missing NULL column during isolated DB initialization / migration
 * so runtime `publicController`, `publicPricingEstimator`, and `BuatOrder` read exclusively
 * from the `services` table instead of duplicating hardcoded substring conditionals.
 */

export interface ServiceSsotDefaultSpec {
  estimasiHariMin: number;
  estimasiHariMax: number;
  estimasiDurasiLabel: string;
  templateR4Id: string | null;
  templateR2Id: string | null;
}

export const DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID: Record<string, ServiceSsotDefaultSpec> = {
  "svc-perp-1th": {
    estimasiHariMin: 1,
    estimasiHariMax: 1,
    estimasiDurasiLabel: "Estimasi pengerjaan: 1 Hari Kerja",
    templateR4Id: "template-pajak-tahunan-r4",
    templateR2Id: "template-pajak-tahunan-r2",
  },
  "svc-perp-5th": {
    estimasiHariMin: 1,
    estimasiHariMax: 2,
    estimasiDurasiLabel: "Estimasi pengerjaan: 1–2 Hari Kerja",
    templateR4Id: "template-pajak-5-tahun-r4",
    templateR2Id: "template-pajak-5-tahun-r2",
  },
  "svc-mut-asal": {
    estimasiHariMin: 5,
    estimasiHariMax: 7,
    estimasiDurasiLabel: "Estimasi pengerjaan: 5–7 Hari Kerja",
    templateR4Id: "template-mutasi-as-r4",
    templateR2Id: "template-mutasi-as-r2",
  },
  "svc-mut-antar": {
    estimasiHariMin: 7,
    estimasiHariMax: 14,
    estimasiDurasiLabel: "Estimasi pengerjaan: 7–14 Hari Kerja",
    templateR4Id: "template-mutasi-ld-r4",
    templateR2Id: "template-mutasi-ld-r2",
  },
  "svc-balik-nama": {
    estimasiHariMin: 3,
    estimasiHariMax: 5,
    estimasiDurasiLabel: "Estimasi pengerjaan: 3–5 Hari Kerja",
    templateR4Id: "template-bbn-r4",
    templateR2Id: "template-bbn-r2",
  },
  "svc-tarik-berkas": {
    estimasiHariMin: 3,
    estimasiHariMax: 7,
    estimasiDurasiLabel: "Estimasi pengerjaan: 3–7 Hari Kerja",
    templateR4Id: null,
    templateR2Id: null,
  },
  "svc-duplikat-stnk": {
    estimasiHariMin: 2,
    estimasiHariMax: 3,
    estimasiDurasiLabel: "Estimasi pengerjaan: 2–3 Hari Kerja",
    templateR4Id: null,
    templateR2Id: null,
  },
  "svc-lainnya": {
    estimasiHariMin: 1,
    estimasiHariMax: 3,
    estimasiDurasiLabel: "Estimasi pengerjaan: 1–3 Hari Kerja",
    templateR4Id: null,
    templateR2Id: null,
  },
};

export function getDefaultServiceSla(serviceId: string, namaLayanan?: string): ServiceSsotDefaultSpec | null {
  if (DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID[serviceId]) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID[serviceId];
  }
  const key = `${serviceId} ${namaLayanan || ""}`.toLowerCase();
  if (key.includes("5 tahun") || key.includes("perp-5th") || key.includes("perp_5th")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-perp-5th"];
  }
  if (key.includes("1 tahun") || key.includes("tahunan") || key.includes("perp-1th") || key.includes("perp_1th")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-perp-1th"];
  }
  if (key.includes("duplikat") || key.includes("hilang")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-duplikat-stnk"];
  }
  if (key.includes("balik nama") || key.includes("balik-nama") || key.includes("bbn")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-balik-nama"];
  }
  if (key.includes("tarik berkas") || key.includes("tarik-berkas") || key.includes("cabut")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-tarik-berkas"];
  }
  if (key.includes("luar daerah") || key.includes("mut-antar") || key.includes("mut_antar")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-mut-antar"];
  }
  if (key.includes("mutasi") || key.includes("mut-asal") || key.includes("mut_asal")) {
    return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-mut-asal"];
  }
  return DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID["svc-lainnya"];
}
