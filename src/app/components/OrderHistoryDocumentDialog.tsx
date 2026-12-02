import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { CheckCircle2, FileText, Printer } from "lucide-react";
import { LOGO_SUN89_BASE64 } from "../assets/logoSun89Base64";
import { formatDateDDMMYYYY, formatRupiah } from "../utils/financeFormatters";
import { printA5Document } from "../utils/printA5Iframe";
import { documentRepository } from "../../data/repositories/documentRepository";
import {
  computeOrderStage8FinalTotal,
  resolveOrderHistoryRealizedBreakdown,
} from "../../domain/order/generalCostVariables";
import { useSystemSettings } from "../data/systemSettingsStore";
import { usePaymentMethods } from "../data/paymentMethodStore";
import { toast } from "sonner";

interface OrderHistoryDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
}

interface NormalizedProofEntry {
  key: string;
  label: string;
  fileName: string;
  fileType: string;
  rawUrl: string;
  documentId?: string;
  nominal?: number;
  tanggal?: string;
  metode?: string;
}

export function OrderHistoryDocumentDialog({
  open,
  onOpenChange,
  order,
}: OrderHistoryDocumentDialogProps) {
  const printAreaRef = useRef<HTMLDivElement>(null);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const { resolveInvoiceBillingProfile } = useSystemSettings();
  const { methods: paymentMethods } = usePaymentMethods();
  const billingProfile = resolveInvoiceBillingProfile(paymentMethods);

  const rawOrder = order?.rawOrder || order;

  const proofEntries = useMemo<NormalizedProofEntry[]>(() => {
    if (!order && !rawOrder) return [];
    const list: NormalizedProofEntry[] = [];
    const seen = new Set<string>();

    const pushProof = (
      proof: any,
      label: string,
      extra?: { nominal?: number; tanggal?: string; metode?: string }
    ) => {
      if (!proof) return;
      const docId = typeof proof === "object" ? proof.documentId || proof.id : undefined;
      const rawUrl =
        typeof proof === "string"
          ? proof
          : proof.fileUrl || proof.url || "";
      const fileName =
        typeof proof === "object"
          ? proof.fileName || proof.name || "Bukti_Pembayaran"
          : "Bukti_Pembayaran";
      const fileType =
        typeof proof === "object"
          ? String(proof.fileType || "").toLowerCase()
          : "";
      if (!docId && !rawUrl) return;
      const dedupeKey = docId ? `doc:${docId}` : `url:${rawUrl}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      list.push({
        key: dedupeKey,
        label,
        fileName,
        fileType,
        rawUrl,
        documentId: docId,
        nominal: extra?.nominal,
        tanggal: extra?.tanggal,
        metode: extra?.metode,
      });
    };

    const records = Array.isArray(rawOrder?.payment?.paymentRecords)
      ? rawOrder.payment.paymentRecords
      : [];
    records.forEach((rec: any, idx: number) => {
      if (String(rec?.statusVerifikasi || "").toUpperCase() === "DITOLAK") return;
      const recProof =
        rec?.buktiPembayaran ||
        (rec?.documentId
          ? {
              documentId: rec.documentId,
              fileUrl: documentRepository.getPreviewUrl(rec.documentId),
              fileName: `Bukti_Setoran_${idx + 1}`,
            }
          : null);
      if (recProof) {
        pushProof(recProof, `Bukti Setoran #${idx + 1}`, {
          nominal: Number(rec.nominal || 0),
          tanggal: rec.tanggal,
          metode: rec.metodePembayaran,
        });
      }
    });

    if (rawOrder?.payment?.buktiPembayaran) {
      pushProof(rawOrder.payment.buktiPembayaran, "Bukti Pembayaran Utama", {
        nominal: Number(rawOrder?.payment?.nominalDibayarAwal || rawOrder?.payment?.dibayar || 0) || undefined,
        tanggal: rawOrder?.payment?.tanggalBayar,
        metode: rawOrder?.payment?.metodePembayaran,
      });
    }

    return list;
  }, [order, rawOrder]);

  useEffect(() => {
    let active = true;
    if (!open || proofEntries.length === 0) {
      setResolvedUrls({});
      return;
    }

    Promise.all(
      proofEntries.map(async (entry) => {
        if (entry.rawUrl.startsWith("data:") || entry.rawUrl.startsWith("blob:")) {
          return [entry.key, entry.rawUrl] as const;
        }
        if (entry.documentId) {
          try {
            const authUrl = await documentRepository.getAuthenticatedPreviewUrl(entry.documentId);
            return [entry.key, authUrl || entry.rawUrl] as const;
          } catch {
            return [entry.key, entry.rawUrl] as const;
          }
        }
        return [entry.key, entry.rawUrl] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, string> = {};
      pairs.forEach(([k, v]) => {
        if (v) next[k] = v;
      });
      setResolvedUrls(next);
    });

    return () => {
      active = false;
    };
  }, [open, proofEntries]);

  if (!order) return null;

  const orderNo = order.orderNo || rawOrder?.orderNo || "-";
  const invoiceNo =
    rawOrder?.payment?.invoiceNo ||
    `INV/${String(orderNo).replace(/^ORD-/, "")}`;
  const customerName = order.customer || rawOrder?.customer || "Pelanggan";
  const ownerName = rawOrder?.namaPemilik || customerName;
  const phone = order.nomorHP || rawOrder?.nomorHP || "-";
  const nopol = order.nopol || rawOrder?.nopol || "-";
  const vehicleParts = [
    rawOrder?.jenisKendaraan,
    rawOrder?.merk,
    rawOrder?.tipe,
    rawOrder?.tahunKendaraan ? `(${rawOrder.tahunKendaraan})` : "",
  ].filter(Boolean);
  const vehicleDesc = vehicleParts.length > 0 ? vehicleParts.join(" ") : "Kendaraan Bermotor";
  const layanan = order.layanan || rawOrder?.layanan || "-";
  const samsat = order.samsat || rawOrder?.wilayahSamsatAsal || "-";

  const toDateParam = (val: any): string | undefined =>
    val instanceof Date ? val.toISOString() : typeof val === "string" ? val : undefined;

  const createdDateStr = formatDateDDMMYYYY(toDateParam(order.tanggal || rawOrder?.createdAt));
  const completedDateStr = formatDateDDMMYYYY(toDateParam(order.completedAt || rawOrder?.completedAt || order.tanggal));
  const paidDateStr = order.tanggalBayar ? formatDateDDMMYYYY(toDateParam(order.tanggalBayar)) : "-";

  const totalEstimasiAwal = Number(order.totalEstimasiAwal ?? rawOrder?.totalEstimasi ?? 0);
  const canonicalFinalTotal = rawOrder ? computeOrderStage8FinalTotal(rawOrder) : 0;
  const totalBiayaFinal = Number(
    order.totalBiayaFinal ??
      rawOrder?.finalCost ??
      rawOrder?.payment?.totalBiaya ??
      (canonicalFinalTotal > 0 ? canonicalFinalTotal : totalEstimasiAwal)
  );
  const totalTerbayar = Number(order.dibayar ?? rawOrder?.payment?.uangMasuk ?? rawOrder?.payment?.dibayar ?? 0);
  const sisaTagihan = Number(order.kurang ?? Math.max(0, totalBiayaFinal - totalTerbayar));
  const kelebihanBayar = Number(order.refundAmount ?? Math.max(0, totalTerbayar - totalBiayaFinal));

  const breakdownItems = resolveOrderHistoryRealizedBreakdown(
    rawOrder,
    totalEstimasiAwal,
    totalBiayaFinal
  );

  const handlePrint = () => {
    if (!billingProfile.isCompanyApproved) {
      toast.error(
        "Profil biro jasa belum disetujui (PENDING APPROVAL SSOT). Lengkapi & setujui Profil Perusahaan di Pengaturan -> Konfigurasi Bisnis sebelum mencetak dokumen riwayat."
      );
      return;
    }
    const sanitizedOrderNo = String(orderNo).replace(/[/\\:*?"<>|]/g, "-");
    printA5Document(
      printAreaRef.current,
      `Dokumen_Riwayat_Order_${sanitizedOrderNo}`,
      "A4 portrait"
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-6 bg-background border-border">
        <DialogHeader className="no-print pb-2">
          <DialogTitle className="flex items-center justify-between text-base font-semibold">
            <span className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              Dokumen Riwayat Order — {orderNo}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Arsip resmi riwayat transaksi, operasional, dan bukti pembayaran untuk order selesai.
          </DialogDescription>
        </DialogHeader>

        {/* Printable Archive Container */}
        <div
          id="order-history-doc-print-area"
          ref={printAreaRef}
          className="bg-white text-slate-900 border border-slate-300 rounded-md p-6 text-xs leading-relaxed space-y-4 shadow-sm"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3 gap-4">
            <div className="flex items-center gap-3">
              <img
                src={LOGO_SUN89_BASE64}
                alt="Logo Perusahaan"
                className="w-12 h-12 object-contain shrink-0"
              />
              <div>
                <h2 className="text-base font-bold tracking-wide text-slate-900 uppercase">
                  {billingProfile.isCompanyApproved ? billingProfile.companyName.toUpperCase() : "BELUM DIKONFIGURASI"}
                </h2>
                <p className="text-[11px] text-slate-600">
                  {billingProfile.companyTagline}
                </p>
                <p className="text-[10px] text-slate-500">
                  Arsip Digital Riwayat Pengurusan &amp; Rekonsiliasi Pembayaran
                </p>
                {billingProfile.isPendingApproval && (
                  <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                    Profil Bisnis: PENDING APPROVAL SSOT (Belum Dikonfigurasi)
                  </p>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="inline-block px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold tracking-wide uppercase">
                DOKUMEN RIWAYAT ORDER
              </div>
              <p className="mt-1.5 font-mono text-[11px] font-semibold text-slate-900">
                {orderNo}
              </p>
              <p className="font-mono text-[10px] text-slate-600">
                Ref Invoice: {invoiceNo}
              </p>
            </div>
          </div>

          {/* Status & Tanggal Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px]">
            <div>
              <span className="text-slate-500 block text-[10px]">Tanggal Masuk</span>
              <span className="font-mono font-semibold text-slate-900">{createdDateStr}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Tanggal Selesai</span>
              <span className="font-mono font-semibold text-slate-900">{completedDateStr}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Status Order</span>
              <span className="font-semibold text-emerald-700">
                {order.isCancelled ? "Dibatalkan" : "Selesai (Arsip)"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Status Pembayaran</span>
              <span className="font-semibold text-slate-900">{order.statusPembayaran || "Lunas"}</span>
            </div>
          </div>

          {/* Customer & Kendaraan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded p-3 space-y-1">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-1.5">
                Data Customer
              </h3>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Nama Customer</span>
                <span className="font-medium text-slate-900 text-right">{customerName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pemilik STNK/BPKB</span>
                <span className="font-medium text-slate-900 text-right">{ownerName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">No. Telepon / WA</span>
                <span className="font-mono text-slate-900 text-right">{phone}</span>
              </div>
            </div>

            <div className="border border-slate-200 rounded p-3 space-y-1">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-1.5">
                Data Kendaraan &amp; Layanan
              </h3>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Nomor Polisi</span>
                <span className="font-mono font-semibold text-slate-900 text-right">{nopol}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Kendaraan</span>
                <span className="text-slate-900 text-right">{vehicleDesc}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Jenis Pengurusan</span>
                <span className="font-medium text-slate-900 text-right">{layanan}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Wilayah Samsat</span>
                <span className="text-slate-900 text-right">{samsat}</span>
              </div>
            </div>
          </div>

          {/* Rincian Biaya & Pembayaran */}
          <div className="border border-slate-200 rounded p-3 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
              Rincian Biaya &amp; Pembayaran
            </h3>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="text-left py-1.5 px-2 font-medium">Komponen Biaya</th>
                  <th className="text-right py-1.5 px-2 font-medium">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {breakdownItems.map((item, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="py-1.5 px-2 text-slate-800">{item.label}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-900">
                      {formatRupiah(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-[11px]">
              <div className="p-2 rounded bg-slate-50">
                <span className="text-[10px] text-slate-500 block">Estimasi Awal</span>
                <span className="font-mono font-medium text-slate-900">{formatRupiah(totalEstimasiAwal)}</span>
              </div>
              <div className="p-2 rounded bg-slate-50">
                <span className="text-[10px] text-slate-500 block">Total Biaya Final</span>
                <span className="font-mono font-semibold text-slate-900">{formatRupiah(totalBiayaFinal)}</span>
              </div>
              <div className="p-2 rounded bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] text-emerald-700 block">Total Terbayar</span>
                <span className="font-mono font-semibold text-emerald-800">{formatRupiah(totalTerbayar)}</span>
              </div>
              <div className="p-2 rounded bg-slate-50">
                <span className="text-[10px] text-slate-500 block">
                  {sisaTagihan > 0 ? "Sisa Tagihan" : kelebihanBayar > 0 ? "Kelebihan / Refund" : "Saldo Akhir"}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {sisaTagihan > 0
                    ? formatRupiah(sisaTagihan)
                    : kelebihanBayar > 0
                      ? formatRupiah(kelebihanBayar)
                      : "Rp 0 (Lunas)"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 text-[11px] pt-1 text-slate-700">
              <span>
                Metode Pembayaran:{" "}
                <strong className="font-medium text-slate-900">{order.metodePembayaran || "-"}</strong>
                {order.namaBank && order.namaBank !== "-" ? ` (${order.namaBank})` : ""}
              </span>
              <span>
                Tanggal Pembayaran: <strong className="font-mono font-medium text-slate-900">{paidDateStr}</strong>
              </span>
            </div>
          </div>

          {/* Riwayat Operasional & Kurir */}
          <div className="border border-slate-200 rounded p-3 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
              Riwayat Operasional &amp; Penyerahan
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2 rounded bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-500 block">Penjemputan Dokumen</span>
                <span className="font-medium text-slate-900 block">
                  Kurir: {order.jemputDokumen?.messenger || "-"}
                </span>
                <span className="font-mono text-[10px] text-slate-600">
                  {formatDateDDMMYYYY(toDateParam(order.jemputDokumen?.tanggal))}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-500 block">Proses Samsat</span>
                <span className="font-medium text-slate-900 block">
                  Kurir: {order.prosesSamsat?.messenger || "-"}
                </span>
                <span className="text-[10px] text-slate-600">{samsat}</span>
              </div>
              <div className="p-2 rounded bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-500 block">Pengantaran &amp; Serah Terima</span>
                <span className="font-medium text-slate-900 block">
                  Kurir: {order.pengantaranKembali?.messenger || "-"}
                </span>
                <span className="font-mono text-[10px] text-slate-600">
                  {formatDateDDMMYYYY(toDateParam(order.pengantaranKembali?.tanggal))}
                </span>
              </div>
            </div>
          </div>

          {/* Lampiran Bukti Pembayaran */}
          <div className="border border-slate-200 rounded p-3 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
              Lampiran Bukti Pembayaran
            </h3>
            {proofEntries.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {proofEntries.map((entry) => {
                  const previewSrc = resolvedUrls[entry.key] || "";
                  const isPdf =
                    entry.fileType.includes("pdf") ||
                    entry.fileName.toLowerCase().endsWith(".pdf") ||
                    entry.rawUrl.toLowerCase().includes(".pdf");
                  return (
                    <div
                      key={entry.key}
                      className="border border-slate-200 rounded p-2 bg-slate-50 space-y-1.5 break-inside-avoid"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-slate-800">{entry.label}</span>
                        {entry.nominal ? (
                          <span className="font-mono font-medium text-slate-900">
                            {formatRupiah(entry.nominal)}
                          </span>
                        ) : null}
                      </div>
                      {isPdf ? (
                        <div className="p-3 rounded border border-dashed border-slate-300 bg-white text-center text-[10px] text-slate-600">
                          Dokumen PDF terlampir: <span className="font-mono">{entry.fileName}</span>
                        </div>
                      ) : previewSrc ? (
                        <div className="rounded border border-slate-200 bg-white p-1 flex items-center justify-center max-h-52 overflow-hidden">
                          <img
                            src={previewSrc}
                            alt={entry.fileName}
                            className="max-h-48 w-auto object-contain"
                          />
                        </div>
                      ) : (
                        <div className="p-3 rounded border border-dashed border-slate-300 bg-white text-center text-[10px] text-slate-500">
                          Memuat pratinjau {entry.fileName}...
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500 flex justify-between gap-2">
                        <span className="truncate">{entry.fileName}</span>
                        {entry.metode && <span className="shrink-0">{entry.metode}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 italic">
                Tidak ada lampiran bukti pembayaran yang tersimpan pada order ini.
              </p>
            )}
          </div>

          {/* Arsip Footer */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[10px] text-slate-500">
            <span className="flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Arsip sah yang dihasilkan oleh Sistem Admin {billingProfile.companyName.toUpperCase()}
            </span>
            <span className="font-mono">Dicetak: {formatDateDDMMYYYY(new Date().toISOString())}</span>
          </div>
        </div>

        {/* Action Buttons — Hanya Tutup & Cetak (tanpa tombol Simpan PDF) */}
        <div className="no-print flex items-center justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
          <Button size="sm" onClick={handlePrint} className="gap-1.5">
            <Printer className="w-4 h-4" />
            Cetak Dokumen Riwayat
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
