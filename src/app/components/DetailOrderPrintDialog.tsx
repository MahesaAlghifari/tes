import React, { useMemo, useRef } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { FileText, Printer } from "lucide-react";
import { LOGO_SUN89_BASE64 } from "../assets/logoSun89Base64";
import { formatDateDDMMYYYY, formatRupiah } from "../utils/financeFormatters";
import { printA5Document } from "../utils/printA5Iframe";
import { orderRepository } from "../../data/repositories/orderRepository";
import { formatPaymentChannelText } from "../../domain/finance/paymentMethodCanonical";
import { resolveInvoiceA5LineItems } from "./InvoiceA5Dialog";
import { useSystemSettings } from "../data/systemSettingsStore";
import { usePaymentMethods } from "../data/paymentMethodStore";
import { toast } from "sonner";

interface DetailOrderPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: any;
}

const isFilled = (val: unknown): val is string => {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return s !== "" && s !== "-" && s !== "undefined" && s !== "null";
};

const isPositiveNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function DetailOrderPrintDialog({
  open,
  onOpenChange,
  data,
}: DetailOrderPrintDialogProps) {
  const printAreaRef = useRef<HTMLDivElement>(null);
  const { resolveInvoiceBillingProfile } = useSystemSettings();
  const { methods: paymentMethods } = usePaymentMethods();
  const billingProfile = resolveInvoiceBillingProfile(paymentMethods);

  const resolved = useMemo(() => {
    if (!data) return null;

    const rawOrderNo =
      data.orderNo ||
      data["Nomor Order"] ||
      data["No Order"] ||
      data.order_no ||
      (typeof data.id === "string" && data.id.startsWith("ord:") ? data.id.slice(4) : "") ||
      "-";

    const canonicalOrder = isFilled(rawOrderNo)
      ? orderRepository.getByOrderNo(rawOrderNo)
      : null;

    const tanggalBerkasRaw =
      data["Tanggal Masuk Berkas"] ||
      data.tanggal ||
      canonicalOrder?.createdAt ||
      "";
    const tanggalBerkas = isFilled(tanggalBerkasRaw)
      ? formatDateDDMMYYYY(tanggalBerkasRaw)
      : "-";

    const customerName =
      (isFilled(data["Nama Customer"]) && data["Nama Customer"]) ||
      (isFilled(data.customer) && data.customer) ||
      canonicalOrder?.customer ||
      "-";

    const namaPemilik =
      (isFilled(data["Nama Pemilik (STNK/BPKB)"]) && data["Nama Pemilik (STNK/BPKB)"]) ||
      (isFilled(data.namaPemilik) && data.namaPemilik) ||
      canonicalOrder?.namaPemilik ||
      "";

    const phone =
      (isFilled(data["No HP"]) && data["No HP"]) ||
      (isFilled(data["Nomor HP"]) && data["Nomor HP"]) ||
      (isFilled(data.noHp) && data.noHp) ||
      (isFilled(data.phone) && data.phone) ||
      (isFilled(canonicalOrder?.nomorHP) && canonicalOrder?.nomorHP) ||
      "";

    const formatStructuredAddr = (addr: any): string => {
      if (!addr || typeof addr !== "object") return "";
      return [
        addr.detail,
        addr.nomor ? `No. ${addr.nomor}` : "",
        addr.rtRw ? `RT/RW ${addr.rtRw}` : "",
        addr.kelurahan ? `Kel. ${addr.kelurahan}` : "",
        addr.kecamatan ? `Kec. ${addr.kecamatan}` : "",
        addr.kota,
      ]
        .filter((x) => isFilled(x))
        .join(", ");
    };

    const alamat =
      (isFilled(data["Alamat"]) && data["Alamat"]) ||
      (isFilled(data.alamat) && data.alamat) ||
      formatStructuredAddr(canonicalOrder?.alamatPenjemputan) ||
      formatStructuredAddr(data.alamatPenjemputan) ||
      "";

    const nopol =
      (isFilled(data["Plat No"]) && data["Plat No"]) ||
      (isFilled(data.nopol) && data.nopol) ||
      canonicalOrder?.nopol ||
      "-";

    const rawVehicleType =
      (isFilled(data["R4 / R2"]) && data["R4 / R2"]) ||
      canonicalOrder?.jenisKendaraan ||
      data.jenisKendaraan ||
      "";
    const vehicleLabel =
      rawVehicleType === "R4"
        ? "Mobil (R4)"
        : rawVehicleType === "R2"
          ? "Motor (R2)"
          : rawVehicleType;

    const tahunKendaraan = canonicalOrder?.tahunKendaraan
      ? String(canonicalOrder.tahunKendaraan)
      : "";
    const kepemilikanKendaraan = canonicalOrder?.kepemilikanKendaraan || "";
    const pkbBerlakuSd = isFilled(canonicalOrder?.pkbBerlakuSd)
      ? formatDateDDMMYYYY(canonicalOrder!.pkbBerlakuSd)
      : "";
    const masaBerlakuStnk = isFilled(canonicalOrder?.masaBerlakuStnk)
      ? formatDateDDMMYYYY(canonicalOrder!.masaBerlakuStnk)
      : "";

    const layanan =
      (isFilled(data["Jenis Pengurusan"]) && data["Jenis Pengurusan"]) ||
      (isFilled(data.layanan) && data.layanan) ||
      canonicalOrder?.layanan ||
      "-";

    const samsatAsal =
      (isFilled(data["Samsat Asal"]) && data["Samsat Asal"]) ||
      (isFilled(data["Samsat"]) && data["Samsat"]) ||
      canonicalOrder?.wilayahSamsatAsal ||
      "";

    const samsatTujuan =
      (isFilled(data["Samsat Tujuan"]) && data["Samsat Tujuan"]) ||
      canonicalOrder?.wilayahSamsatTujuan ||
      "";

    const statusPengerjaan =
      (isFilled(data["Status Pengerjaan"]) && data["Status Pengerjaan"]) ||
      (isFilled(data.Status) && data.Status) ||
      canonicalOrder?.currentStageName ||
      "-";

    const statusPembayaran =
      (isFilled(data["Status Pembayaran"]) && data["Status Pembayaran"]) ||
      canonicalOrder?.payment?.statusPembayaran ||
      "-";

    const skemaPembayaran =
      (isFilled(data["Skema Pembayaran"]) && data["Skema Pembayaran"]) ||
      (isFilled(data["Jenis Bayar"]) && data["Jenis Bayar"]) ||
      canonicalOrder?.payment?.tipePembayaran ||
      "";

    const metodeMasuk =
      (isFilled(data["Metode Pembayaran Masuk"]) && data["Metode Pembayaran Masuk"]) ||
      (isFilled(data["Metode Pembayaran"]) && data["Metode Pembayaran"]) ||
      canonicalOrder?.payment?.metodePembayaran ||
      "";

    const bankMasuk =
      (isFilled(data["Bank Uang Masuk"]) && data["Bank Uang Masuk"]) ||
      canonicalOrder?.payment?.namaBank ||
      "";

    const tglUangMasuk = isFilled(data["Tanggal Uang Masuk"])
      ? formatDateDDMMYYYY(data["Tanggal Uang Masuk"])
      : isFilled(canonicalOrder?.payment?.tanggalBayar)
        ? formatDateDDMMYYYY(canonicalOrder!.payment.tanggalBayar)
        : "";

    const noInvoice =
      (isFilled(data["No Invoice"]) && data["No Invoice"]) ||
      canonicalOrder?.payment?.invoiceNo ||
      "";

    const nomorTandaTerima =
      (isFilled(data["Nomor Tanda Terima"]) && data["Nomor Tanda Terima"]) ||
      (isFilled(data["Tanda Terima"]) && data["Tanda Terima"]) ||
      "";

    const dokumenBpkb =
      (isFilled(data["Dokumen BPKB"]) && data["Dokumen BPKB"]) ||
      (isFilled(data["BPKB"]) && data["BPKB"]) ||
      "";
    const ketBpkb = isFilled(data["Keterangan Dokumen BPKB"])
      ? data["Keterangan Dokumen BPKB"]
      : "";
    const ttbBpkb = isFilled(data["TTB BPKB"]) ? data["TTB BPKB"] : "";

    const keterangan =
      (isFilled(data["Keterangan"]) && data["Keterangan"]) ||
      (isFilled(canonicalOrder?.catatanOrder) && canonicalOrder?.catatanOrder) ||
      (isFilled(canonicalOrder?.documentNotes) && canonicalOrder?.documentNotes) ||
      "";

    const totalTagihan = Number(
      data["Total Tagihan Konsumen"] ??
        data.totalTagihan ??
        canonicalOrder?.payment?.totalBiaya ??
        canonicalOrder?.totalBiaya ??
        0
    );
    const uangMasuk = Number(
      data["Uang Masuk dari Konsumen"] ??
        data.dibayar ??
        canonicalOrder?.payment?.dibayar ??
        0
    );
    const sisaTagihan = Math.max(
      0,
      Number(
        data["Sisa Tagihan"] ??
          (totalTagihan > 0 ? totalTagihan - uangMasuk : 0)
      )
    );

    const rawPokokOverride = data["Biaya Pokok Samsat"] ?? data.biayaSamsat ?? (canonicalOrder as any)?.biayaSamsat;
    const rawJasaOverride = data["Biaya Jasa"] ?? data.biayaJasa ?? canonicalOrder?.biayaJasa;
    const rawAntarOverride = data["Biaya Antar Jemput"] ?? data.biayaAntarJemput ?? canonicalOrder?.biayaAntarJemput;
    const rawLainOverride = data["Biaya Lainnya"] ?? data.biayaLainnya ?? (canonicalOrder as any)?.biayaLainnya;

    const biayaPokok = isPositiveNum(rawPokokOverride);
    const biayaJasa = isPositiveNum(rawJasaOverride);
    const biayaAntar = isPositiveNum(rawAntarOverride);
    const biayaLain = isPositiveNum(rawLainOverride);

    const hasExplicitScalar = (v: unknown) =>
      v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v));

    const a5Resolved = resolveInvoiceA5LineItems(
      {
        ...(canonicalOrder || {}),
        ...data,
        ...(hasExplicitScalar(rawPokokOverride) ? { biayaSamsat: Math.max(0, Number(rawPokokOverride)) } : {}),
        ...(hasExplicitScalar(rawJasaOverride) ? { biayaJasa: Math.max(0, Number(rawJasaOverride)) } : {}),
        ...(hasExplicitScalar(rawAntarOverride) ? { biayaAntarJemput: Math.max(0, Number(rawAntarOverride)) } : {}),
        ...(hasExplicitScalar(rawLainOverride) ? { biayaLainnya: Math.max(0, Number(rawLainOverride)) } : {}),
      },
      totalTagihan
    );

    const attachedDocsCount = Number(data.attachedDocsCount || 0);

    return {
      orderNo: rawOrderNo,
      tanggalBerkas,
      customerName,
      namaPemilik,
      phone,
      alamat,
      nopol,
      vehicleLabel,
      tahunKendaraan,
      kepemilikanKendaraan,
      pkbBerlakuSd,
      masaBerlakuStnk,
      layanan,
      samsatAsal,
      samsatTujuan,
      statusPengerjaan,
      statusPembayaran,
      skemaPembayaran,
      metodeMasuk,
      bankMasuk,
      tglUangMasuk,
      noInvoice,
      nomorTandaTerima,
      dokumenBpkb,
      ketBpkb,
      ttbBpkb,
      keterangan,
      totalTagihan,
      uangMasuk,
      sisaTagihan,
      biayaPokok,
      biayaJasa,
      biayaAntar,
      biayaLain,
      samsatLineItems: a5Resolved.samsatLineItems.filter((item) => item.amount > 0),
      attachedDocsCount,
    };
  }, [data]);

  if (!data || !resolved) return null;

  const handlePrint = () => {
    if (!billingProfile.isCompanyApproved) {
      toast.error(
        "Profil biro jasa belum disetujui (PENDING APPROVAL SSOT). Lengkapi & setujui Profil Perusahaan di Pengaturan -> Konfigurasi Bisnis sebelum mencetak dokumen."
      );
      return;
    }
    const safeOrderNo = String(resolved.orderNo || "ORDER").replace(/[/\\:*?"<>|]+/g, "-");
    printA5Document(printAreaRef.current, `Detail-Order-${safeOrderNo}`, "A4 portrait");
  };

  const printedAt = new Date().toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const costRows = [
    ...(resolved.samsatLineItems.length > 0
      ? resolved.samsatLineItems.map((it) => ({ label: it.label, value: it.amount }))
      : resolved.biayaPokok > 0
        ? [{ label: "Biaya Pokok Samsat", value: resolved.biayaPokok }]
        : []),
    ...(resolved.biayaJasa > 0 ? [{ label: "Biaya Jasa", value: resolved.biayaJasa }] : []),
    ...(resolved.biayaAntar > 0 ? [{ label: "Biaya Antar Jemput", value: resolved.biayaAntar }] : []),
    ...(resolved.biayaLain > 0 ? [{ label: "Biaya Lainnya", value: resolved.biayaLain }] : []),
  ] as { label: string; value: number }[];

  const hasExtraInfo =
    isFilled(resolved.keterangan) ||
    resolved.attachedDocsCount > 0 ||
    isFilled(resolved.dokumenBpkb) ||
    isFilled(resolved.ttbBpkb);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[820px] max-h-[92dvh] flex flex-col p-0 overflow-hidden bg-slate-100 dark:bg-slate-950 border-border">
        {/* Sticky Screen Toolbar (Non-printed) */}
        <DialogHeader className="flex flex-row items-center justify-between gap-3 px-5 py-3.5 bg-card border-b border-border shrink-0 space-y-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base font-semibold text-foreground truncate">
                Pratinjau Cetak Detail Order (A4) — {resolved.orderNo}
              </DialogTitle>
              <DialogDescription className="text-[11px] text-muted-foreground truncate">
                Dokumen ringkasan informasi order berbasis data aktual Data Penjualan
              </DialogDescription>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handlePrint}
            className="h-8 px-3.5 text-xs gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs shrink-0 mr-6"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Detail Order</span>
          </Button>
        </DialogHeader>

        {/* Scrollable A4 Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            id="detail-order-print-area"
            ref={printAreaRef}
            className="mx-auto w-full max-w-[730px] bg-white text-slate-900 border border-slate-200 shadow-sm rounded-lg p-6 sm:p-8 space-y-5 text-xs"
          >
            {/* 1. HEADER DOKUMEN */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-slate-800">
              <div className="flex items-center gap-3">
                <img
                  src={LOGO_SUN89_BASE64}
                  alt="Logo Perusahaan"
                  className="w-12 h-12 object-contain shrink-0"
                />
                <div>
                  <h1 className="text-base font-bold tracking-tight text-slate-900">
                    {billingProfile.isCompanyApproved ? billingProfile.companyName.toUpperCase() : "BELUM DIKONFIGURASI"}
                  </h1>
                  <p className="text-[11px] text-slate-600">
                    {billingProfile.companyTagline}
                  </p>
                  {billingProfile.isPendingApproval && (
                    <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                      Profil Bisnis: PENDING APPROVAL SSOT (Belum Dikonfigurasi)
                    </p>
                  )}
                </div>
              </div>

              <div className="text-right">
                <span className="inline-block px-2.5 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold tracking-wider uppercase">
                  DETAIL ORDER
                </span>
                <p className="font-mono font-semibold text-sm text-slate-900 mt-1">
                  {resolved.orderNo}
                </p>
                <p className="text-[11px] text-slate-500">
                  Masuk Berkas: {resolved.tanggalBerkas}
                </p>
              </div>
            </div>

            {/* 2. IDENTITAS ORDER & DATA CUSTOMER (2 KOLOM) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Identitas Order */}
              <div className="rounded-md border border-slate-200 p-3.5 space-y-2 break-inside-avoid">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                  Identitas Order
                </h2>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Nomor Order</span>
                    <span className="font-mono font-medium text-slate-900 text-right">
                      {resolved.orderNo}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Tanggal Masuk Berkas</span>
                    <span className="font-mono text-slate-900 text-right">
                      {resolved.tanggalBerkas}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Status Pengerjaan</span>
                    <span className="font-medium text-slate-900 text-right">
                      {resolved.statusPengerjaan}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Status Pembayaran</span>
                    <span className="font-medium text-slate-900 text-right">
                      {resolved.statusPembayaran}
                    </span>
                  </div>
                  {isFilled(resolved.noInvoice) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">No. Referensi Invoice</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.noInvoice}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.nomorTandaTerima) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Tanda Terima</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.nomorTandaTerima}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Data Customer */}
              <div className="rounded-md border border-slate-200 p-3.5 space-y-2 break-inside-avoid">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                  Data Customer
                </h2>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Nama Customer</span>
                    <span className="font-medium text-slate-900 text-right">
                      {resolved.customerName}
                    </span>
                  </div>
                  {isFilled(resolved.namaPemilik) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">Nama Pemilik (STNK/BPKB)</span>
                      <span className="font-medium text-slate-900 text-right">
                        {resolved.namaPemilik}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.phone) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">No. Telepon / WA</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.phone}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.alamat) && (
                    <div className="pt-1 border-t border-slate-100">
                      <span className="text-slate-500 block mb-0.5">Alamat</span>
                      <span className="text-slate-800 leading-relaxed block">
                        {resolved.alamat}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. DATA KENDARAAN & DETAIL PENGURUSAN */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Data Kendaraan */}
              <div className="rounded-md border border-slate-200 p-3.5 space-y-2 break-inside-avoid">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                  Data Kendaraan
                </h2>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Nomor Polisi</span>
                    <span className="font-mono font-semibold text-slate-900 uppercase text-right">
                      {resolved.nopol}
                    </span>
                  </div>
                  {isFilled(resolved.vehicleLabel) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Jenis Kendaraan</span>
                      <span className="text-slate-900 text-right">{resolved.vehicleLabel}</span>
                    </div>
                  )}
                  {isFilled(resolved.tahunKendaraan) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Tahun Kendaraan</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.tahunKendaraan}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.kepemilikanKendaraan) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Kepemilikan</span>
                      <span className="text-slate-900 text-right">
                        {resolved.kepemilikanKendaraan}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.pkbBerlakuSd) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Masa Berlaku PKB</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.pkbBerlakuSd}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.masaBerlakuStnk) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Masa Berlaku STNK</span>
                      <span className="font-mono text-slate-900 text-right">
                        {resolved.masaBerlakuStnk}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Pengurusan */}
              <div className="rounded-md border border-slate-200 p-3.5 space-y-2 break-inside-avoid">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                  Detail Pengurusan
                </h2>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Jenis Pengurusan</span>
                    <span className="font-medium text-slate-900 text-right">
                      {resolved.layanan}
                    </span>
                  </div>
                  {isFilled(resolved.samsatAsal) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">Samsat Asal</span>
                      <span className="text-slate-900 text-right">{resolved.samsatAsal}</span>
                    </div>
                  )}
                  {isFilled(resolved.samsatTujuan) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">Samsat Tujuan</span>
                      <span className="text-slate-900 text-right">{resolved.samsatTujuan}</span>
                    </div>
                  )}
                  {isFilled(resolved.skemaPembayaran) && (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">Skema Pembayaran</span>
                      <span className="text-slate-900 text-right">{resolved.skemaPembayaran}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4. DETAIL BIAYA & PEMBAYARAN */}
            <div className="rounded-md border border-slate-200 overflow-hidden break-inside-avoid">
              <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                  Ringkasan Biaya &amp; Pembayaran
                </h2>
                {isFilled(resolved.tglUangMasuk) && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    Pembayaran Masuk: {resolved.tglUangMasuk}
                  </span>
                )}
              </div>

              <div className="p-3.5 space-y-2.5 text-[11px]">
                {costRows.length > 0 && (
                  <div className="space-y-1 pb-2 border-b border-slate-100">
                    {costRows.map((row) => (
                      <div key={row.label} className="flex justify-between items-center">
                        <span className="text-slate-600">{row.label}</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatRupiah(row.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-700">Total Tagihan Konsumen</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(resolved.totalTagihan)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600">
                      Uang Masuk dari Konsumen
                      {(isFilled(resolved.metodeMasuk) || isFilled(resolved.bankMasuk)) && (() => {
                        const channelLabel = formatPaymentChannelText({
                          metode: resolved.metodeMasuk,
                          namaBank: resolved.bankMasuk,
                          ignoreCounterPlaceholder: true,
                        });
                        return channelLabel ? (
                          <span className="text-slate-400 ml-1">({channelLabel})</span>
                        ) : null;
                      })()}
                    </span>
                    <span className="font-mono font-medium text-emerald-700 tabular-nums">
                      {formatRupiah(resolved.uangMasuk)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                    <span className="font-semibold text-slate-900">Sisa Tagihan</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        resolved.sisaTagihan > 0 ? "text-amber-700" : "text-slate-900"
                      }`}
                    >
                      {formatRupiah(resolved.sisaTagihan)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. INFORMASI TAMBAHAN (hanya bila ada data aktual) */}
            {hasExtraInfo && (
              <div className="rounded-md border border-slate-200 p-3.5 space-y-2 break-inside-avoid">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                  Informasi Tambahan
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  {isFilled(resolved.dokumenBpkb) && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Dokumen BPKB:</span>
                      <span className="text-slate-900 font-medium">
                        {resolved.dokumenBpkb}
                        {isFilled(resolved.ketBpkb) ? ` (${resolved.ketBpkb})` : ""}
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.ttbBpkb) && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">TTB BPKB:</span>
                      <span className="font-mono text-slate-900">{resolved.ttbBpkb}</span>
                    </div>
                  )}
                  {resolved.attachedDocsCount > 0 && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Berkas Digital Terlampir:</span>
                      <span className="font-mono text-slate-900">
                        {resolved.attachedDocsCount} berkas
                      </span>
                    </div>
                  )}
                  {isFilled(resolved.keterangan) && (
                    <div className="sm:col-span-2 pt-1 border-t border-slate-100">
                      <span className="text-slate-500 block mb-0.5">Keterangan / Catatan:</span>
                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {resolved.keterangan}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* FOOTER DOKUMEN */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
              <span>Dokumen Detail Order — {billingProfile.companyName}</span>
              <span>Dicetak: {printedAt}</span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
