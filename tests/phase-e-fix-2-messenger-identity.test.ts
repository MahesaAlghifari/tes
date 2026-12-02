import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { db } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import {
  formatAmbiguousLegacyMessengerMessage,
  resolveMessengerBySelectionValue,
  resolveMessengerSelectionFromOrder,
  type MessengerEmployeeOption,
} from "../src/domain/order/messengerIdentity";

test("Phase E-Fix-2: Messenger Employee Identity Consistency across Stage 2/4/7 & Backend Persistence", async (t) => {
  const activeMessengers: MessengerEmployeeOption[] = [
    { id: "EMP-0004", nama: "Budi Santoso", wilayah: "Jakarta Pusat" },
    { id: "EMP-0005", nama: "Andi Pratama", wilayah: "Jakarta Barat" },
    { id: "EMP-0006", nama: "Budi Santoso", wilayah: "Jakarta Selatan" },
  ];

  await t.test("1. Dua karyawan dengan nama identik (EMP-0004 & EMP-0006) dipilih, diselesaikan, dan dibedakan strictly berdasarkan ID", () => {
    const sel1 = resolveMessengerBySelectionValue(activeMessengers, "EMP-0004");
    assert.strictEqual(sel1?.id, "EMP-0004");
    assert.strictEqual(sel1?.nama, "Budi Santoso");

    const sel2 = resolveMessengerBySelectionValue(activeMessengers, "EMP-0006");
    assert.strictEqual(sel2?.id, "EMP-0006");
    assert.strictEqual(sel2?.nama, "Budi Santoso");

    // Passing duplicate bare display name must NEVER guess a single employee
    const bareDup = resolveMessengerBySelectionValue(activeMessengers, "Budi Santoso");
    assert.strictEqual(bareDup, undefined, "Bare duplicate display name must return undefined");

    // Passing unique bare display name resolves safely when strictly 1 match exists
    const bareUnique = resolveMessengerBySelectionValue(activeMessengers, "Andi Pratama");
    assert.strictEqual(bareUnique?.id, "EMP-0005");
  });

  await t.test("2. Hidrasi order dan kompatibilitas legacy tanpa menebak ID jika nama ambigu", () => {
    // Explicit EMP-0006 hydrates to EMP-0006 (not EMP-0004)
    const resExplicit6 = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: "EMP-0006",
      name: "Budi Santoso",
    });
    assert.strictEqual(resExplicit6.selectedId, "EMP-0006");
    assert.strictEqual(resExplicit6.isAmbiguousLegacyName, false);

    // Explicit EMP-0004 hydrates to EMP-0004
    const resExplicit4 = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: "EMP-0004",
      name: "Budi Santoso",
    });
    assert.strictEqual(resExplicit4.selectedId, "EMP-0004");
    assert.strictEqual(resExplicit4.isAmbiguousLegacyName, false);

    // Legacy name-only with unambiguous unique name resolves safely
    const resLegacyUnique = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: "",
      name: "Andi Pratama",
    });
    assert.strictEqual(resLegacyUnique.selectedId, "EMP-0005");
    assert.strictEqual(resLegacyUnique.isAmbiguousLegacyName, false);

    // Legacy name-only with duplicate name MUST flag ambiguous & never guess ID
    const resLegacyAmbiguous = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: "",
      name: "Budi Santoso",
    });
    assert.strictEqual(resLegacyAmbiguous.selectedId, "");
    assert.strictEqual(resLegacyAmbiguous.isAmbiguousLegacyName, true);
    assert.deepStrictEqual(resLegacyAmbiguous.ambiguousCandidateIds, ["EMP-0004", "EMP-0006"]);
    const msg = formatAmbiguousLegacyMessengerMessage(resLegacyAmbiguous);
    assert.ok(msg && msg.includes("EMP-0004") && msg.includes("EMP-0006"));

    // Deactivated explicit ID must NOT fall back silently to same-named active employee
    const resInactiveId = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: "EMP-9999",
      name: "Budi Santoso",
    });
    assert.strictEqual(resInactiveId.selectedId, "");
    assert.strictEqual(resInactiveId.isAmbiguousLegacyName, false);
  });

  await t.test("3. Seluruh dropdown Messenger di OrderTracking.tsx (Stage 2, 4A, 4B, 7) menggunakan value & key berbasis ID unik", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/app/components/OrderTracking.tsx"),
      "utf-8"
    );

    // Never use value={m.nama} for any activeMessengers <SelectItem>
    assert.strictEqual(
      src.includes("value={m.nama}"),
      false,
      "OrderTracking.tsx must NOT use m.nama as SelectItem value anywhere"
    );

    // Verify all 4 activeMessengers dropdowns use key={m.id || m.nama} value={m.id || m.nama}
    const matches = src.match(/<SelectItem key=\{m\.id \|\| m\.nama\} value=\{m\.id \|\| m\.nama\}/g) || [];
    assert.strictEqual(
      matches.length,
      4,
      `Expected all 4 Messenger dropdowns (Stage 2, 4A, 4B, 7) to use ID value/key, found ${matches.length}`
    );

    // Verify Stage 2, Stage 4A, Stage 4B, and Stage 7 ambiguity notices are wired
    assert.match(src, /messengerAmbiguityNotice\.stage2/);
    assert.match(src, /messengerAmbiguityNotice\.stage4a/);
    assert.match(src, /messengerAmbiguityNotice\.stage4b/);
    assert.match(src, /messengerAmbiguityNotice\.stage7/);
  });

  await t.test("4. Simpan, reload, assignment ulang EMP-0004 <-> EMP-0006, dan perlindungan backend atas nama legacy ambigu", () => {
    const adminUser = {
      userId: "usr-admin-ef2",
      nama: "Admin E-Fix-2",
      role: "administrator",
      email: "admin.ef2@birojasa.com",
    };

    // Seed two active "Budi Santoso" employees in isolated SQLite
    db.prepare(
      `INSERT OR REPLACE INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan)
       VALUES (?, ?, ?, '081200000004', '1990-01-01', ?, 'Jl. Contoh No. 4', 'Messenger', 'Aktif')`
    ).run("EMP-0004", "3171000000000004", "Budi Santoso", "Jakarta Pusat");
    db.prepare(
      `INSERT OR REPLACE INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan)
       VALUES (?, ?, ?, '081200000006', '1991-02-02', ?, 'Jl. Contoh No. 6', 'Messenger', 'Aktif')`
    ).run("EMP-0006", "3171000000000006", "Budi Santoso", "Jakarta Selatan");

    const created = orderService.createOrder(
      {
        orderNo: `ORD-EF2-${Date.now()}`,
        customer: "Pelanggan Identitas Kurir",
        nomorHP: "081234569000",
        layanan: "Perpanjangan STNK Tahunan",
        nopol: "B 4006 EF2",
        metodeLayanan: "Antar Jemput",
        wilayahSamsatAsal: "Jakarta Selatan",
        biayaJasa: 150_000,
        biayaSamsat: 500_000,
        biayaAntarJemput: 50_000,
        payment: {
          totalBiaya: 700_000,
          dibayar: 0,
          kurang: 700_000,
          statusPembayaran: "Belum Lunas",
        },
      } as any,
      adminUser
    );
    const orderNo = created.orderNo;

    // Step A: Stage 2 assign EMP-0004 -> reload -> verifies EMP-0004
    orderService.updateOrder(
      orderNo,
      {
        tanggalJemput: "2026-11-29",
        messenger: "Budi Santoso",
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Budi Santoso",
        isScheduled: true,
        messengerTaskStatus: "Terjadwal Jemput",
      } as any,
      adminUser
    );
    let reloaded = orderService.getByOrderNo(orderNo)!;
    assert.strictEqual(reloaded.assignedMessengerId, "EMP-0004");
    assert.strictEqual(
      resolveMessengerSelectionFromOrder(activeMessengers, {
        id: reloaded.assignedMessengerId,
        name: reloaded.assignedMessengerName || reloaded.messenger,
      }).selectedId,
      "EMP-0004"
    );

    // Step B: Reassign Stage 2 to EMP-0006 -> reload -> verifies EMP-0006 (did NOT stay EMP-0004!)
    orderService.updateOrder(
      orderNo,
      {
        tanggalJemput: "2026-11-29",
        messenger: "Budi Santoso",
        assignedMessengerId: "EMP-0006",
        assignedMessengerName: "Budi Santoso",
        isScheduled: true,
        messengerTaskStatus: "Terjadwal Jemput",
      } as any,
      adminUser
    );
    reloaded = orderService.getByOrderNo(orderNo)!;
    assert.strictEqual(reloaded.assignedMessengerId, "EMP-0006");
    assert.strictEqual(
      resolveMessengerSelectionFromOrder(activeMessengers, {
        id: reloaded.assignedMessengerId,
        name: reloaded.assignedMessengerName || reloaded.messenger,
      }).selectedId,
      "EMP-0006"
    );

    // Step C: Stage 4A (EMP-0004) & Stage 4B (EMP-0006) remain independent after reload
    orderService.updateOrder(
      orderNo,
      {
        tanggalProsesSamsat: "2026-11-29",
        samsatMessengerId: "EMP-0004",
        samsatMessengerNama: "Budi Santoso",
        samsatMessenger: "Budi Santoso",
        samsatStatus: "Terjadwal Samsat",
        isSamsatScheduled: true,
        samsatPickupDate: "2026-11-29",
        samsatPickupMessengerId: "EMP-0006",
        samsatPickupMessengerNama: "Budi Santoso",
        samsatPickupStatus: "Terjadwal Jemput Samsat",
      } as any,
      adminUser
    );
    reloaded = orderService.getByOrderNo(orderNo)!;
    assert.strictEqual(reloaded.samsatMessengerId, "EMP-0004");
    assert.strictEqual(reloaded.samsatPickupMessengerId, "EMP-0006");

    // Step D: Legacy Stage 7 payload sending ambiguous name WITHOUT deliveryMessengerId must NOT guess EMP-0004
    const legacyDeliveryOrder = orderService.createOrder(
      {
        orderNo: `ORD-EF2-LEG-${Date.now()}`,
        customer: "Pelanggan Legacy Ambigu",
        nomorHP: "081234569001",
        layanan: "Perpanjangan STNK Tahunan",
        nopol: "B 4007 EF2",
        biayaJasa: 150_000,
        biayaSamsat: 500_000,
        payment: { totalBiaya: 650_000, dibayar: 0, kurang: 650_000, statusPembayaran: "Belum Lunas" },
      } as any,
      adminUser
    );
    orderService.updateOrder(
      legacyDeliveryOrder.orderNo,
      {
        tanggalPengantaran: "2026-11-29",
        messengerPengantar: "Budi Santoso",
        deliveryStatus: "Terjadwal Antar",
      } as any,
      adminUser
    );
    const reloadedLegacy = orderService.getByOrderNo(legacyDeliveryOrder.orderNo)! as any;
    assert.ok(
      !reloadedLegacy.deliveryMessengerId,
      `Backend must NOT guess deliveryMessengerId for ambiguous duplicate name, got '${reloadedLegacy.deliveryMessengerId}'`
    );
    const legacyHydration = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: reloadedLegacy.deliveryMessengerId,
      name: reloadedLegacy.messengerPengantar,
    });
    assert.strictEqual(legacyHydration.selectedId, "");
    assert.strictEqual(legacyHydration.isAmbiguousLegacyName, true);
  });
});
