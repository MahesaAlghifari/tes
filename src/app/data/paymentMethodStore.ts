/**
 * Payment Method Store
 * Admin SUN89 — Biro Jasa Management System
 */

import { useState, useEffect } from "react";
import { APP_CONFIG } from "../config/appConfig";
import { permissionStore } from "./permissionStore";

export interface PaymentMethod {
  id: string;
  nama_metode: string;
  bank: string;
  nama_rekening?: string;
  nomor_rekening?: string;
  status: "Aktif" | "Nonaktif";
  created_at?: string;
  updated_at?: string;
}

class PaymentMethodStore {
  private methods: PaymentMethod[] = [];
  private activeMethodsCache: PaymentMethod[] = [];
  private listeners: Set<() => void> = new Set();
  private isInitialized = false;
  private isLoadingState = false;
  private lastError: string | null = null;
  private isDataStale = false;
  private hasSuccessfullyLoaded = false;
  private lastFetchedAuthKey: string | null = null;
  private activeFetchPromise: Promise<void> | null = null;
  private permissionUnsubscribe: (() => void) | null = null;

  constructor() {
    this.permissionUnsubscribe = permissionStore.subscribe(() => {
      this.handlePermissionStateChange();
    });
    if (typeof window !== "undefined" && this.canFetchFromApi()) {
      void this.initFromApi();
    }
  }

  private getAuthHeader(): Record<string, string> {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const token = window.localStorage.getItem("auth_token");
        if (token) return { Authorization: `Bearer ${token}` };
      }
      if (typeof process !== "undefined" && process.env?.AUTH_TOKEN) {
        return { Authorization: `Bearer ${process.env.AUTH_TOKEN}` };
      }
    } catch {
      // ignore
    }
    return {};
  }

  private buildAuthKey(): string {
    const authHeader = this.getAuthHeader().Authorization || "";
    const role = permissionStore.getSessionRole() || "";
    return `${authHeader}::${role}`;
  }

  private canFetchFromApi(): boolean {
    if (!this.getAuthHeader().Authorization) return false;
    return permissionStore.getSessionAuthStatus() === "authenticated";
  }

  private handlePermissionStateChange(): void {
    const authStatus = permissionStore.getSessionAuthStatus();
    if (authStatus === "unauthenticated" || authStatus === "forbidden") {
      this.methods = [];
      this.isInitialized = false;
      this.hasSuccessfullyLoaded = false;
      this.isLoadingState = false;
      this.isDataStale = false;
      this.lastFetchedAuthKey = null;
      this.lastError = null;
      this.notify();
      return;
    }
    if (authStatus === "hydrating") {
      return;
    }
    if (typeof window !== "undefined" && this.canFetchFromApi()) {
      const nextKey = this.buildAuthKey();
      if (!this.hasSuccessfullyLoaded || this.lastFetchedAuthKey !== nextKey) {
        void this.initFromApi();
      }
    }
  }

  public async initFromApi(): Promise<void> {
    if (!this.canFetchFromApi()) {
      this.isLoadingState = false;
      return;
    }
    if (this.activeFetchPromise) return this.activeFetchPromise;

    const authHeaders = this.getAuthHeader();
    const capturedKey = this.buildAuthKey();
    this.isLoadingState = true;

    this.activeFetchPromise = (async () => {
      try {
        const res = await fetch(`${APP_CONFIG.apiBaseUrl}/payment-methods`, {
          headers: { "Content-Type": "application/json", ...authHeaders },
        });
        if (!this.canFetchFromApi()) return;
        if (!res.ok) {
          if (res.status === 401 && typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("sun89_auth_unauthorized"));
          }
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson?.message || `Gagal memuat metode pembayaran dari server (HTTP ${res.status})`);
        }
        const payload = await res.json();
        if (!this.canFetchFromApi()) return;
        if (payload.success && Array.isArray(payload.data)) {
          this.methods = payload.data;
          this.isInitialized = true;
          this.hasSuccessfullyLoaded = true;
          this.lastFetchedAuthKey = capturedKey;
          this.lastError = null;
          this.isDataStale = false;
          this.isLoadingState = false;
          this.notify();
        } else {
          throw new Error(payload.message || "Format data metode pembayaran tidak valid");
        }
      } catch (err: any) {
        if (!this.hasSuccessfullyLoaded) {
          this.methods = [];
        }
        this.isLoadingState = false;
        this.lastError = err?.message || "Gagal menghubungkan ke backend metode pembayaran";
        if (this.methods.length > 0 || this.hasSuccessfullyLoaded) {
          this.isDataStale = true;
        }
        this.notify();
        // In API mode, do not keep silent defaults on failure
      } finally {
        this.activeFetchPromise = null;
      }
    })();

    return this.activeFetchPromise;
  }

  public async ensureLoaded(): Promise<void> {
    if (!this.canFetchFromApi()) {
      return;
    }
    if (this.hasSuccessfullyLoaded && !this.isDataStale && this.lastFetchedAuthKey === this.buildAuthKey()) {
      return;
    }
    return this.initFromApi();
  }

  public isLoading(): boolean {
    return this.isLoadingState && !this.hasSuccessfullyLoaded;
  }

  public hasSynced(): boolean {
    return this.hasSuccessfullyLoaded;
  }

  public getError(): string | null {
    return this.lastError;
  }

  public isStale(): boolean {
    return this.isDataStale;
  }

  public getAll(): PaymentMethod[] {
    return this.methods;
  }

  public getActive(): PaymentMethod[] {
    return this.activeMethodsCache;
  }

  public getById(id: string): PaymentMethod | undefined {
    return this.methods.find((m) => m.id === id);
  }

  public getByNama(nama: string): PaymentMethod | undefined {
    return this.methods.find((m) => m.nama_metode.toLowerCase() === nama.toLowerCase());
  }

  public async addPaymentMethod(data: {
    nama_metode: string;
    bank: string;
    nama_rekening?: string;
    nomor_rekening?: string;
    status?: "Aktif" | "Nonaktif";
  }): Promise<PaymentMethod> {
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/payment-methods`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
        body: JSON.stringify(data),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal menambahkan metode pembayaran");
      }
      const newMethod: PaymentMethod = payload.data;
      this.methods.push(newMethod);
      this.notify();
      return newMethod;
    } catch (err: any) {
      console.error("PaymentMethodStore.addPaymentMethod error:", err);
      throw err;
    }
  }

  public async updatePaymentMethod(id: string, updates: Partial<PaymentMethod>): Promise<PaymentMethod> {
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/payment-methods/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
        body: JSON.stringify(updates),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal memperbarui metode pembayaran");
      }
      const updated: PaymentMethod = payload.data;
      const idx = this.methods.findIndex((m) => m.id === id);
      if (idx !== -1) {
        this.methods[idx] = updated;
        this.notify();
      }
      return updated;
    } catch (err: any) {
      console.error("PaymentMethodStore.updatePaymentMethod error:", err);
      throw err;
    }
  }

  public async deletePaymentMethod(id: string): Promise<{ success: boolean; deactivated?: boolean; message?: string }> {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/payment-methods/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", ...this.getAuthHeader() },
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload.success) {
      const errMsg = payload?.error?.message || payload?.message || `Gagal menghapus metode pembayaran (HTTP ${res.status})`;
      const err = new Error(errMsg) as Error & { statusCode?: number; code?: string };
      err.statusCode = res.status;
      err.code = payload?.error?.code;
      throw err;
    }
    if (payload.deactivated) {
      const idx = this.methods.findIndex((m) => m.id === id);
      if (idx !== -1) {
        this.methods[idx] = { ...this.methods[idx], status: "Nonaktif" };
      }
    } else {
      this.methods = this.methods.filter((m) => m.id !== id);
    }
    this.notify();
    return payload;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.activeMethodsCache = this.methods.filter((m) => m.status === "Aktif");
    this.listeners.forEach((fn) => fn());
  }
}

export const paymentMethodStore = new PaymentMethodStore();

const stableAddMethod = paymentMethodStore.addPaymentMethod.bind(paymentMethodStore);
const stableUpdateMethod = paymentMethodStore.updatePaymentMethod.bind(paymentMethodStore);
const stableDeleteMethod = paymentMethodStore.deletePaymentMethod.bind(paymentMethodStore);
const stableRefreshMethods = paymentMethodStore.initFromApi.bind(paymentMethodStore);
const stableEnsureLoadedMethods = paymentMethodStore.ensureLoaded.bind(paymentMethodStore);

export function usePaymentMethods() {
  const [, setTick] = useState(0);

  useEffect(() => {
    return paymentMethodStore.subscribe(() => setTick((t) => t + 1));
  }, []);

  const methods = paymentMethodStore.getAll();
  const activeMethods = paymentMethodStore.getActive();

  return {
    methods,
    paymentMethods: methods,
    activeMethods,
    activePaymentMethods: activeMethods,
    isLoading: paymentMethodStore.isLoading(),
    hasSynced: paymentMethodStore.hasSynced(),
    error: paymentMethodStore.getError(),
    isStale: paymentMethodStore.isStale(),
    addMethod: stableAddMethod,
    updateMethod: stableUpdateMethod,
    deleteMethod: stableDeleteMethod,
    refresh: stableRefreshMethods,
    ensureLoaded: stableEnsureLoadedMethods,
  };
}
