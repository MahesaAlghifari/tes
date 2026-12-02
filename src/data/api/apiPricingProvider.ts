/**
 * Real API Pricing Data Provider
 * Admin SUN89 — Biro Jasa Management System
 * 
 * Implements IPricingDataProvider connecting to the Express REST API (/api/pricing/samsat).
 * Manages cache synchronized with the backend and handles optimistic updates with rollback.
 */

import {
  SamsatCostItem,
  IPricingDataProvider,
  WilayahAdministratif,
  ProvinceSummaryItem,
  WilayahMetadata,
  ServiceStandardPricing,
  RegionalBulkScopeFilter,
} from "../../domain/pricing/types";
import { APP_CONFIG } from "../../app/config/appConfig";
import { permissionStore } from "../../app/data/permissionStore";

export class ApiPricingProvider implements IPricingDataProvider {
  private baseUrl: string;
  private samsatItems: SamsatCostItem[] = [];
  private serviceConfigs: any[] = [];
  private serviceStandards: ServiceStandardPricing[] = [];
  private samsatOffices: any[] = [];
  private wilayahList: WilayahAdministratif[] = [];
  private provinces: ProvinceSummaryItem[] = [];
  private wilayahMetadata: WilayahMetadata | null = null;
  private wilayahError: Error | null = null;
  private listeners: Set<() => void> = new Set();
  private isInitialized = false;
  private isLoadingState = false;
  private lastError: Error | null = null;
  private lastFetchedAuthKey: string | null = null;
  private activeFetchPromise: Promise<void> | null = null;
  private permissionUnsubscribe: (() => void) | null = null;
  private servicePricingMutationSeq = 0;
  private lastBatchMutationSeq = 0;
  private pendingServiceMutations: Set<string> = new Set();
  private recentServiceOverrides: Map<string, { seq: number; data: any }> = new Map();

  private findServiceConfigIndex(id: string, config?: any): number {
    const byId = this.serviceConfigs.findIndex((c) => c.id === id);
    if (byId !== -1) return byId;
    if (config?.serviceId && config?.samsatId) {
      return this.serviceConfigs.findIndex(
        (c) => c.serviceId === config.serviceId && c.samsatId === config.samsatId
      );
    }
    return -1;
  }

  constructor(baseUrl = APP_CONFIG.apiBaseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.permissionUnsubscribe = permissionStore.subscribe(() => {
      const authStatus = permissionStore.getSessionAuthStatus();
      if (authStatus === "unauthenticated" || authStatus === "forbidden") {
        this.samsatItems = [];
        this.serviceConfigs = [];
        this.serviceStandards = [];
        this.samsatOffices = [];
        this.wilayahList = [];
        this.provinces = [];
        this.wilayahMetadata = null;
        this.wilayahError = null;
        this.isInitialized = false;
        this.lastError = null;
        this.lastFetchedAuthKey = null;
        this.notify();
        return;
      }
      if (authStatus === "authenticated" && typeof window !== "undefined" && this.canFetchFromApi()) {
        const key = `${this.getAuthHeader().Authorization || ""}::${permissionStore.getSessionRole() || ""}`;
        if (!this.isInitialized || this.lastFetchedAuthKey !== key) {
          void this.initFromApi();
        }
      }
    });
    if (typeof window !== "undefined" && this.canFetchFromApi()) {
      void this.initFromApi();
    }
  }

  private canFetchFromApi(): boolean {
    if (!this.getAuthHeader().Authorization) return false;
    return permissionStore.getSessionAuthStatus() === "authenticated";
  }

  private getAuthHeader(): Record<string, string> {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const token = window.localStorage.getItem("auth_token");
        if (token) {
          return { Authorization: `Bearer ${token}` };
        }
      }
      if (typeof process !== "undefined" && process.env?.AUTH_TOKEN) {
        return { Authorization: `Bearer ${process.env.AUTH_TOKEN}` };
      }
    } catch {
      // ignore
    }
    return {};
  }

  public async initFromApi(): Promise<void> {
    const authHeaders = this.getAuthHeader();
    if (!authHeaders.Authorization || (typeof window !== "undefined" && permissionStore.getSessionAuthStatus() !== "authenticated")) {
      this.isLoadingState = false;
      return;
    }
    if (this.activeFetchPromise) return this.activeFetchPromise;

    const capturedKey = `${authHeaders.Authorization || ""}::${permissionStore.getSessionRole() || ""}`;
    this.isLoadingState = true;
    this.lastError = null;
    this.wilayahError = null;
    this.activeFetchPromise = (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/pricing/samsat`, {
          headers: { "Content-Type": "application/json", ...authHeaders },
        });
        if (!this.canFetchFromApi()) return;
        if (!res.ok) {
          if (res.status === 401 && typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("sun89_auth_unauthorized"));
          }
          throw new Error(`Gagal memuat master pricing dari server (HTTP ${res.status})`);
        }
        const payload = await res.json();
        if (!this.canFetchFromApi()) return;
        if (payload.success && Array.isArray(payload.data)) {
          this.samsatItems = payload.data;
        }

        // Load Service Standard Pricing (Set Tarif Standar)
        try {
          const stdRes = await fetch(`${this.baseUrl}/pricing/service-standards`, {
            headers: { "Content-Type": "application/json", ...authHeaders },
          });
          if (stdRes.ok && this.canFetchFromApi()) {
            const stdPayload = await stdRes.json();
            if (stdPayload?.success && Array.isArray(stdPayload.data)) {
              this.serviceStandards = stdPayload.data;
            }
          }
        } catch {
          // Graceful fallback to static defaults when endpoint unavailable
        }

        // Load Service Pricing configs (guard against overwriting newer in-flight or post-GET edits)
        const preFetchSeq = this.servicePricingMutationSeq;
        const serviceRes = await fetch(`${this.baseUrl}/pricing/services`, {
          headers: { "Content-Type": "application/json", ...authHeaders },
        });
        if (!this.canFetchFromApi()) return;
        if (!serviceRes.ok) {
          throw new Error(`Gagal memuat konfigurasi biaya layanan dari server (HTTP ${serviceRes.status})`);
        }
        const servicePayload = await serviceRes.json();
        if (!this.canFetchFromApi()) return;
        if (servicePayload.success && Array.isArray(servicePayload.data)) {
          const hasBatchAfterFetchStart = this.lastBatchMutationSeq > preFetchSeq;
          if (this.servicePricingMutationSeq === preFetchSeq && this.pendingServiceMutations.size === 0) {
            this.serviceConfigs = servicePayload.data;
            this.recentServiceOverrides.clear();
          } else if (!hasBatchAfterFetchStart) {
            const merged = [...servicePayload.data];
            for (const [mutId, entry] of this.recentServiceOverrides.entries()) {
              if (entry.seq > preFetchSeq || this.pendingServiceMutations.has(mutId)) {
                const mIdx = merged.findIndex(
                  (c) =>
                    c.id === mutId ||
                    (entry.data?.serviceId &&
                      entry.data?.samsatId &&
                      c.serviceId === entry.data.serviceId &&
                      c.samsatId === entry.data.samsatId)
                );
                if (mIdx !== -1) {
                  merged[mIdx] = entry.data;
                } else {
                  merged.push(entry.data);
                }
              }
            }
            this.serviceConfigs = merged;
          }
        }

        // Load Samsat offices from backend
        const officeRes = await fetch(`${this.baseUrl}/samsat/offices`, {
          headers: { "Content-Type": "application/json", ...authHeaders },
        });
        if (!this.canFetchFromApi()) return;
        if (!officeRes.ok) {
          throw new Error(`Gagal memuat daftar kantor Samsat dari server (HTTP ${officeRes.status})`);
        }
        const officePayload = await officeRes.json();
        if (!this.canFetchFromApi()) return;
        if (officePayload.success && Array.isArray(officePayload.data)) {
          this.samsatOffices = officePayload.data;
        }

        // Load Wilayah Administratif (514 Kab/Kota & 38 Provinsi) from /api/wilayah
        try {
          const [wilayahRes, provRes] = await Promise.all([
            fetch(`${this.baseUrl}/wilayah`, {
              headers: { "Content-Type": "application/json", ...authHeaders },
            }),
            fetch(`${this.baseUrl}/wilayah/provinces`, {
              headers: { "Content-Type": "application/json", ...authHeaders },
            }),
          ]);
          if (!this.canFetchFromApi()) return;

          if (!wilayahRes.ok) {
            if (wilayahRes.status === 401 && typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("sun89_auth_unauthorized"));
            }
            const errJson = await wilayahRes.json().catch(() => ({}));
            throw new Error(
              errJson.message || `Gagal memuat data wilayah administratif dari server (HTTP ${wilayahRes.status})`
            );
          }

          if (!provRes.ok) {
            if (provRes.status === 401 && typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("sun89_auth_unauthorized"));
            }
            const errJson = await provRes.json().catch(() => ({}));
            throw new Error(
              errJson.message || `Gagal memuat data provinsi dari server (HTTP ${provRes.status})`
            );
          }

          const [wilayahPayload, provPayload] = await Promise.all([
            wilayahRes.json(),
            provRes.json(),
          ]);
          if (!this.canFetchFromApi()) return;

          if (!wilayahPayload?.success || !Array.isArray(wilayahPayload.data)) {
            throw new Error("Respons server untuk data wilayah administratif tidak valid.");
          }
          if (!provPayload?.success || !Array.isArray(provPayload.data)) {
            throw new Error("Respons server untuk data provinsi tidak valid.");
          }

          this.wilayahList = wilayahPayload.data;
          this.wilayahMetadata = wilayahPayload.meta || null;
          this.provinces = provPayload.data;
          this.wilayahError = null;
        } catch (wilErr: any) {
          this.wilayahList = [];
          this.provinces = [];
          this.wilayahMetadata = null;
          this.wilayahError = wilErr instanceof Error ? wilErr : new Error(String(wilErr));
        }

        this.isInitialized = true;
        this.lastFetchedAuthKey = capturedKey;
        this.isLoadingState = false;
        this.notify();
      } catch (err: any) {
        this.isInitialized = false;
        this.isLoadingState = false;
        const resolvedErr = err instanceof Error ? err : new Error(String(err));
        this.lastError = resolvedErr;
        this.wilayahError = resolvedErr;
        this.notify();
        // In API mode, do not inject mock items silently on failure
      } finally {
        this.activeFetchPromise = null;
      }
    })();

    return this.activeFetchPromise;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error("ApiPricingProvider listener error:", err);
      }
    });
  }

  public isLoading(): boolean {
    return this.isLoadingState;
  }

  public getError(): Error | null {
    return this.lastError;
  }

  public hasSynced(): boolean {
    return this.isInitialized;
  }

  public getSamsatItems(): SamsatCostItem[] {
    return this.samsatItems;
  }

  public getSamsatItemById(id: string): SamsatCostItem | undefined {
    return this.samsatItems.find((item) => item.id === id);
  }

  public async updateSamsatItem(id: string, updates: Partial<SamsatCostItem>): Promise<boolean> {
    const idx = this.samsatItems.findIndex((item) => item.id === id);
    if (idx === -1) {
      throw new Error(`Item harga Samsat '${id}' tidak ditemukan di katalog data.`);
    }

    const previousItem = { ...this.samsatItems[idx] };
    this.samsatItems[idx] = { ...this.samsatItems[idx], ...updates };
    this.notify();

    try {
      const res = await fetch(`${this.baseUrl}/pricing/samsat/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.message || `Gagal menyimpan ke server (HTTP ${res.status})`);
      }

      const payload = await res.json();
      if (payload?.success && payload.data) {
        const currentIdx = this.samsatItems.findIndex((item) => item.id === id);
        if (currentIdx !== -1) {
          this.samsatItems[currentIdx] = payload.data;
          this.notify();
        }
      }
      return true;
    } catch (err: any) {
      console.error("Failed to persist pricing item, rolling back:", err);
      const currentIdx = this.samsatItems.findIndex((item) => item.id === id);
      if (currentIdx !== -1) {
        this.samsatItems[currentIdx] = previousItem;
        this.notify();
      }
      throw err;
    }
  }

  public async addSamsatItem(item: Omit<SamsatCostItem, "id"> & { id?: string }): Promise<SamsatCostItem> {
    const res = await fetch(`${this.baseUrl}/pricing/samsat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(item),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal menambah komponen Samsat (HTTP ${res.status})`);
    }

    const payload = await res.json();
    if (!payload?.success || !payload.data) {
      throw new Error(payload?.message || "Respons server saat menambah komponen Samsat tidak valid.");
    }

    const created = payload.data as SamsatCostItem;
    const existingIdx = this.samsatItems.findIndex((it) => it.id === created.id);
    if (existingIdx !== -1) {
      this.samsatItems[existingIdx] = created;
    } else {
      this.samsatItems.push(created);
    }
    this.notify();
    return created;
  }

  public getServiceConfigs(): any[] {
    return this.serviceConfigs;
  }

  public getServiceStandards(): ServiceStandardPricing[] {
    return this.serviceStandards;
  }

  public async updateServiceStandard(
    serviceId: string,
    payloadData: Partial<ServiceStandardPricing>
  ): Promise<ServiceStandardPricing> {
    const res = await fetch(`${this.baseUrl}/pricing/service-standards/${encodeURIComponent(serviceId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(payloadData),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal menyimpan tarif standar (HTTP ${res.status})`);
    }
    const payload = await res.json();
    const updated = (payload?.data || payload) as ServiceStandardPricing;
    const idx = this.serviceStandards.findIndex((s) => s.serviceId === updated.serviceId);
    if (idx !== -1) {
      this.serviceStandards[idx] = updated;
    } else {
      this.serviceStandards.push(updated);
    }
    this.notify();
    return updated;
  }

  public async applyServiceStandard(
    serviceId: string,
    applyPayload: {
      target?: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: Partial<ServiceStandardPricing>;
      regionScope?: RegionalBulkScopeFilter;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
      serviceName?: string;
    }
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number; targetSamsatIds?: string[] }> {
    this.servicePricingMutationSeq++;
    const res = await fetch(`${this.baseUrl}/pricing/service-standards/${encodeURIComponent(serviceId)}/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(applyPayload),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal menerapkan tarif standar (HTTP ${res.status})`);
    }
    const payload = await res.json();
    this.lastBatchMutationSeq = ++this.servicePricingMutationSeq;
    return payload?.data || payload;
  }

  public getSamsatOffices(): any[] {
    return this.samsatOffices;
  }

  public getWilayahList(): WilayahAdministratif[] {
    return this.wilayahList;
  }

  public getProvinces(): ProvinceSummaryItem[] {
    return this.provinces;
  }

  public getWilayahMetadata(): WilayahMetadata | null {
    return this.wilayahMetadata;
  }

  public getWilayahError(): Error | null {
    return this.wilayahError || this.lastError;
  }

  public async updateServicePricing(id: string, config: any): Promise<boolean> {
    const seq = ++this.servicePricingMutationSeq;
    this.pendingServiceMutations.add(id);

    const rawCfg = (config || {}) as Record<string, any>;
    const cleanBody: Record<string, any> = { ...rawCfg };
    if (cleanBody.biayaJasa === undefined && (rawCfg.biayaJasaLengkap !== undefined || rawCfg.biaya_jasa !== undefined)) {
      cleanBody.biayaJasa = rawCfg.biayaJasaLengkap ?? rawCfg.biaya_jasa;
    }
    if (cleanBody.biayaAntarJemput === undefined && rawCfg.biaya_antar_jemput !== undefined) {
      cleanBody.biayaAntarJemput = rawCfg.biaya_antar_jemput;
    }
    if (cleanBody.serviceName === undefined && (rawCfg.layanan !== undefined || rawCfg.service_name !== undefined)) {
      cleanBody.serviceName = rawCfg.layanan ?? rawCfg.service_name;
    }
    if (cleanBody.wilayah === undefined && rawCfg.namaSamsat !== undefined) {
      cleanBody.wilayah = rawCfg.namaSamsat;
    }
    if (cleanBody.serviceId === undefined && rawCfg.service_id !== undefined) {
      cleanBody.serviceId = rawCfg.service_id;
    }
    if (cleanBody.samsatId === undefined && rawCfg.samsat_id !== undefined) {
      cleanBody.samsatId = rawCfg.samsat_id;
    }
    delete cleanBody.biayaJasaLengkap;
    delete cleanBody.biaya_jasa;
    delete cleanBody.biaya_antar_jemput;
    delete cleanBody.layanan;
    delete cleanBody.service_name;
    delete cleanBody.namaSamsat;
    delete cleanBody.service_id;
    delete cleanBody.samsat_id;

    const idx = this.findServiceConfigIndex(id, cleanBody);
    const prev = idx !== -1 ? { ...this.serviceConfigs[idx] } : null;
    const optimisticRecord = idx !== -1 ? { ...this.serviceConfigs[idx], ...cleanBody, id } : { id, ...cleanBody };

    if (idx !== -1) {
      this.serviceConfigs[idx] = optimisticRecord;
    } else {
      this.serviceConfigs.push(optimisticRecord);
    }
    this.recentServiceOverrides.set(id, { seq, data: optimisticRecord });

    try {
      const res = await fetch(`${this.baseUrl}/pricing/services/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
        body: JSON.stringify(cleanBody),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          payload?.error?.message || payload?.message || `Server returned HTTP ${res.status}`
        );
      }

      const authoritativeRecord = payload?.data
        ? { ...optimisticRecord, ...payload.data, id: payload.data.id || id }
        : optimisticRecord;
      const curIdx = this.findServiceConfigIndex(id, authoritativeRecord);
      if (curIdx !== -1) {
        this.serviceConfigs[curIdx] = authoritativeRecord;
      } else {
        this.serviceConfigs.push(authoritativeRecord);
      }
      this.recentServiceOverrides.set(id, {
        seq: ++this.servicePricingMutationSeq,
        data: authoritativeRecord,
      });
      this.notify();
      return true;
    } catch (err) {
      console.error("Failed to persist service pricing, rolling back:", err);
      this.recentServiceOverrides.delete(id);
      if (prev && idx !== -1) {
        this.serviceConfigs[idx] = prev;
      } else {
        const curIdx = this.serviceConfigs.findIndex((c) => c === optimisticRecord || c.id === id);
        if (curIdx !== -1) {
          this.serviceConfigs.splice(curIdx, 1);
        }
      }
      this.notify();
      throw err;
    } finally {
      this.pendingServiceMutations.delete(id);
    }
  }

  public async batchReplicateServicePricing(params: any): Promise<any> {
    this.servicePricingMutationSeq++;
    const res = await fetch(`${this.baseUrl}/pricing/services/batch-replicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal mereplikasi biaya layanan (HTTP ${res.status})`);
    }
    const payload = await res.json();
    const batchSeq = ++this.servicePricingMutationSeq;
    this.lastBatchMutationSeq = batchSeq;
    return payload?.data || payload;
  }

  public async createServicePricing(config: any): Promise<any> {
    const seq = ++this.servicePricingMutationSeq;
    const res = await fetch(`${this.baseUrl}/pricing/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal menambahkan biaya layanan (HTTP ${res.status})`);
    }
    const payload = await res.json();
    if (payload?.success && payload.data) {
      const newConfig = payload.data;
      const existingIdx = this.findServiceConfigIndex(newConfig.id, newConfig);
      if (existingIdx !== -1) {
        this.serviceConfigs[existingIdx] = newConfig;
      } else {
        this.serviceConfigs.push(newConfig);
      }
      if (newConfig.id) {
        this.recentServiceOverrides.set(newConfig.id, {
          seq: Math.max(seq, ++this.servicePricingMutationSeq),
          data: newConfig,
        });
      }
      this.notify();
      return newConfig;
    }
    return payload.data;
  }

  public async deleteServicePricing(id: string): Promise<boolean> {
    ++this.servicePricingMutationSeq;
    const res = await fetch(`${this.baseUrl}/pricing/services/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || errJson.message || `Gagal menghapus biaya layanan (HTTP ${res.status})`);
    }
    this.recentServiceOverrides.delete(id);
    const idx = this.serviceConfigs.findIndex((c) => c.id === id);
    if (idx !== -1) {
      this.serviceConfigs.splice(idx, 1);
      this.notify();
    }
    return true;
  }

  public async createSamsatOffice(office: any): Promise<any> {
    const res = await fetch(`${this.baseUrl}/samsat/offices`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(office),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal menambahkan kantor Samsat (HTTP ${res.status})`);
    }
    const payload = await res.json();
    if (payload?.success && payload.data) {
      this.samsatOffices.push(payload.data);
      this.notify();
      return payload.data;
    }
    return payload.data;
  }

  public async updateSamsatOffice(id: string, updates: any): Promise<boolean> {
    const res = await fetch(`${this.baseUrl}/samsat/offices/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal memperbarui kantor Samsat (HTTP ${res.status})`);
    }
    const payload = await res.json();
    const idx = this.samsatOffices.findIndex((o) => o.id === id);
    if (idx !== -1 && payload?.data) {
      this.samsatOffices[idx] = payload.data;
      this.notify();
    }
    return true;
  }

  public async updateSamsatItemStatus(id: string, active: boolean): Promise<SamsatCostItem> {
    const res = await fetch(`${this.baseUrl}/pricing/samsat/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify({ active }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(
        errJson.error?.message ||
          errJson.message ||
          `Gagal memperbarui status komponen (HTTP ${res.status})`
      );
    }
    const payload = await res.json();
    if (!payload?.success || !payload.data) {
      throw new Error(payload?.message || "Respons server saat memperbarui status komponen tidak valid.");
    }
    const updated = payload.data as SamsatCostItem;
    const idx = this.samsatItems.findIndex((item) => item.id === id);
    if (idx !== -1) {
      this.samsatItems[idx] = updated;
    } else {
      this.samsatItems.push(updated);
    }
    this.notify();
    return updated;
  }

  public async applySamsatComponentToAll(
    id: string,
    body?: { basePriceR4?: number; basePriceR2?: number; overwriteExisting?: boolean }
  ): Promise<{
    totalOffices: number;
    processedCount: number;
    appliedCount: number;
    alreadyAppliedCount: number;
    skippedExistingCount: number;
    failedCount: number;
    r4Nominal: number;
    r2Nominal: number;
  }> {
    const res = await fetch(`${this.baseUrl}/pricing/samsat/${encodeURIComponent(id)}/apply-all`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify(body || {}),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(
        errJson.error?.message ||
          errJson.message ||
          `Gagal menerapkan komponen ke seluruh Samsat (HTTP ${res.status})`
      );
    }
    const payload = await res.json();
    if (!payload?.success || !payload.data) {
      throw new Error(payload?.message || "Respons server saat menerapkan komponen tidak valid.");
    }
    this.notify();
    return payload.data;
  }

  public async deleteSamsatOffice(id: string): Promise<boolean> {
    const res = await fetch(`${this.baseUrl}/samsat/offices/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { ...this.getAuthHeader() },
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal menghapus kantor Samsat (HTTP ${res.status})`);
    }
    const idx = this.samsatOffices.findIndex((o) => o.id === id);
    if (idx !== -1) {
      this.samsatOffices.splice(idx, 1);
      this.notify();
    }
    return true;
  }

  // ─── SAMSAT OPERATIONAL TARIFFS (PER-SAMSAT PRICING) ─────────────────────────

  public async getSamsatOperationalTariffs(samsatId?: string, tipeKendaraan?: "Mobil" | "Motor"): Promise<any[]> {
    const authHeaders = this.getAuthHeader();
    if (!authHeaders.Authorization) {
      return [];
    }
    const qs = new URLSearchParams();
    if (samsatId) qs.set("samsatId", samsatId);
    if (tipeKendaraan) qs.set("tipeKendaraan", tipeKendaraan);
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await fetch(`${this.baseUrl}/pricing/samsat-tariffs${query}`, {
      headers: { "Content-Type": "application/json", ...authHeaders },
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal memuat tarif operasional Samsat (HTTP ${res.status})`);
    }
    const payload = await res.json();
    return payload.data || [];
  }

  public async updateSamsatOperationalTariff(
    samsatId: string,
    pricingItemId: string,
    nominal: number,
    tipeKendaraan: "Mobil" | "Motor" = "Mobil"
  ): Promise<any> {
    const res = await fetch(`${this.baseUrl}/pricing/samsat-tariffs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify({ samsatId, pricingItemId, nominal, tipeKendaraan }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal menyimpan tarif operasional Samsat (HTTP ${res.status})`);
    }
    const payload = await res.json();
    this.notify();
    return payload.data;
  }

  public async updateSamsatOperationalTariffsBatch(
    samsatId: string,
    tariffs: Array<{ pricingItemId: string; nominal: number; tipeKendaraan?: "Mobil" | "Motor" }>,
    tipeKendaraan: "Mobil" | "Motor" = "Mobil"
  ): Promise<any[]> {
    const res = await fetch(`${this.baseUrl}/pricing/samsat-tariffs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
      body: JSON.stringify({ samsatId, tariffs, tipeKendaraan }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal menyimpan batch tarif operasional Samsat (HTTP ${res.status})`);
    }
    const payload = await res.json();
    this.notify();
    return payload.data || [];
  }

  public async deleteSamsatOperationalTariff(
    idOrParams: string | { samsatId: string; pricingItemId: string; tipeKendaraan?: "Mobil" | "Motor" }
  ): Promise<boolean> {
    let url: string;
    if (typeof idOrParams === "string") {
      url = `${this.baseUrl}/pricing/samsat-tariffs/${encodeURIComponent(idOrParams)}`;
    } else {
      const qs = new URLSearchParams({
        samsatId: idOrParams.samsatId,
        pricingItemId: idOrParams.pricingItemId,
      });
      if (idOrParams.tipeKendaraan) qs.set("tipeKendaraan", idOrParams.tipeKendaraan);
      url = `${this.baseUrl}/pricing/samsat-tariffs?${qs.toString()}`;
    }

    const res = await fetch(url, {
      method: "DELETE",
      headers: { ...this.getAuthHeader() },
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `Gagal menghapus tarif operasional Samsat (HTTP ${res.status})`);
    }
    this.notify();
    return true;
  }
}
