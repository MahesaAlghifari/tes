/**
 * Pricing Repository Interface and Implementation
 * Admin SUN89 — Biro Jasa Management System
 */

import {
  SamsatCostItem,
  OrderCostSnapshot,
  IPricingDataProvider,
  WilayahAdministratif,
  ProvinceSummaryItem,
  WilayahMetadata,
  ServiceStandardPricing,
  RegionalBulkScopeFilter,
} from "../../domain/pricing/types";
import { ApiPricingProvider } from "../api/apiPricingProvider";

export interface IPricingRepository {
  getSamsatItems(): SamsatCostItem[];
  getSamsatItemById(id: string): SamsatCostItem | undefined;
  updateSamsatItem(id: string, updates: Partial<SamsatCostItem>): Promise<boolean> | boolean;
  addSamsatItem(item: Omit<SamsatCostItem, "id"> & { id?: string }): Promise<SamsatCostItem> | SamsatCostItem;
  getServiceConfigs?(): any[];
  getServiceStandards?(): ServiceStandardPricing[];
  updateServiceStandard?(
    serviceId: string,
    payload: Partial<ServiceStandardPricing>
  ): Promise<ServiceStandardPricing | null>;
  applyServiceStandard?(
    serviceId: string,
    payload: {
      target?: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: Partial<ServiceStandardPricing>;
      regionScope?: RegionalBulkScopeFilter;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
      serviceName?: string;
    }
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number; targetSamsatIds?: string[] } | null>;
  getSamsatOffices?(): any[];
  getWilayahList?(): WilayahAdministratif[];
  getProvinces?(): ProvinceSummaryItem[];
  getWilayahMetadata?(): WilayahMetadata | null;
  getWilayahError?(): Error | null;
  getAvailableServices?(): string[];
  updateServicePricing?(id: string, config: any): Promise<boolean> | boolean;
  createSamsatOffice?(office: any): Promise<any> | any;
  updateSamsatOffice?(id: string, updates: any): Promise<boolean> | boolean;
  updateSamsatItemStatus?(id: string, active: boolean): Promise<SamsatCostItem>;
  applySamsatComponentToAll?(
    id: string,
    payload?: { basePriceR4?: number; basePriceR2?: number }
  ): Promise<{ appliedCount: number; alreadyAppliedCount: number; totalOffices: number; r4Nominal: number; r2Nominal: number }>;
  deleteSamsatOffice?(id: string): Promise<boolean> | boolean;
  createServicePricing?(config: any): Promise<any> | any;
  deleteServicePricing?(id: string): Promise<boolean> | boolean;
  subscribe(listener: () => void): () => void;
  setProvider?(provider: IPricingDataProvider): void;
  getProvider?(): IPricingDataProvider;
  isLoading?(): boolean;
  getError?(): Error | null;
  hasSynced?(): boolean;
  initFromApi?(): Promise<void>;
  getSamsatOperationalTariffs?(samsatId?: string, tipeKendaraan?: "Mobil" | "Motor"): Promise<any[]>;
  updateSamsatOperationalTariff?(
    samsatId: string,
    itemKey: string,
    payload: any,
    tipeKendaraan?: "Mobil" | "Motor"
  ): Promise<any>;
  updateSamsatOperationalTariffsBatch?(
    samsatId: string,
    tariffs: any[],
    tipeKendaraan?: "Mobil" | "Motor"
  ): Promise<any>;
  deleteSamsatOperationalTariff?(
    idOrParams: string | { samsatId: string; pricingItemId: string; tipeKendaraan?: "Mobil" | "Motor" }
  ): Promise<boolean>;
  batchReplicateServicePricing?(params: any): Promise<any>;
}

export class PricingRepository implements IPricingRepository {
  private provider: IPricingDataProvider;

  constructor(provider?: IPricingDataProvider) {
    this.provider = provider || new ApiPricingProvider();
  }

  public setProvider(provider: IPricingDataProvider): void {
    this.provider = provider;
  }

  public getProvider(): IPricingDataProvider {
    return this.provider;
  }

  getSamsatItems(): SamsatCostItem[] {
    return this.provider.getSamsatItems();
  }

  getSamsatItemById(id: string): SamsatCostItem | undefined {
    return this.provider.getSamsatItemById(id);
  }

  updateSamsatItem(id: string, updates: Partial<SamsatCostItem>): Promise<boolean> | boolean {
    return this.provider.updateSamsatItem(id, updates);
  }

  addSamsatItem(item: Omit<SamsatCostItem, "id"> & { id?: string }): Promise<SamsatCostItem> | SamsatCostItem {
    return this.provider.addSamsatItem(item);
  }

  getServiceConfigs(): any[] {
    return this.provider.getServiceConfigs ? this.provider.getServiceConfigs() : [];
  }

  getServiceStandards(): ServiceStandardPricing[] {
    return this.provider.getServiceStandards ? this.provider.getServiceStandards() : [];
  }

  async updateServiceStandard(
    serviceId: string,
    payload: Partial<ServiceStandardPricing>
  ): Promise<ServiceStandardPricing | null> {
    if (this.provider.updateServiceStandard) {
      return await this.provider.updateServiceStandard(serviceId, payload);
    }
    return null;
  }

  async applyServiceStandard(
    serviceId: string,
    payload: {
      target?: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: Partial<ServiceStandardPricing>;
      regionScope?: RegionalBulkScopeFilter;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
      serviceName?: string;
    }
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number; targetSamsatIds?: string[] } | null> {
    if (this.provider.applyServiceStandard) {
      return await this.provider.applyServiceStandard(serviceId, payload);
    }
    return null;
  }

  getSamsatOffices(): any[] {
    return this.provider.getSamsatOffices ? this.provider.getSamsatOffices() : [];
  }

  getWilayahList(): WilayahAdministratif[] {
    return this.provider.getWilayahList ? this.provider.getWilayahList() : [];
  }

  getProvinces(): ProvinceSummaryItem[] {
    return this.provider.getProvinces ? this.provider.getProvinces() : [];
  }

  getWilayahMetadata(): WilayahMetadata | null {
    return this.provider.getWilayahMetadata ? this.provider.getWilayahMetadata() : null;
  }

  getWilayahError(): Error | null {
    return this.provider.getWilayahError ? this.provider.getWilayahError() : null;
  }

  async updateServicePricing(id: string, config: any): Promise<boolean> {
    if (this.provider.updateServicePricing) {
      return await this.provider.updateServicePricing(id, config);
    }
    return false;
  }

  async createServicePricing(config: any): Promise<any> {
    if (this.provider.createServicePricing) {
      return await this.provider.createServicePricing(config);
    }
    return null;
  }

  async deleteServicePricing(id: string): Promise<boolean> {
    if (this.provider.deleteServicePricing) {
      return await this.provider.deleteServicePricing(id);
    }
    return true;
  }

  async createSamsatOffice(office: any): Promise<any> {
    if (this.provider.createSamsatOffice) {
      return await this.provider.createSamsatOffice(office);
    }
    return office;
  }

  async updateSamsatOffice(id: string, updates: any): Promise<boolean> {
    if (this.provider.updateSamsatOffice) {
      return await this.provider.updateSamsatOffice(id, updates);
    }
    return true;
  }

  async updateSamsatItemStatus(id: string, active: boolean): Promise<SamsatCostItem> {
    if (this.provider.updateSamsatItemStatus) {
      return await this.provider.updateSamsatItemStatus(id, active);
    }
    await this.provider.updateSamsatItem(id, { active, isActive: active, activeR2: active, isActiveR2: active });
    return this.getSamsatItemById(id)!;
  }

  async applySamsatComponentToAll(
    id: string,
    payload?: { basePriceR4?: number; basePriceR2?: number; overwriteExisting?: boolean }
  ): Promise<{
    totalOffices: number;
    processedCount?: number;
    appliedCount: number;
    alreadyAppliedCount: number;
    skippedExistingCount?: number;
    failedCount?: number;
    r4Nominal: number;
    r2Nominal: number;
  }> {
    if (this.provider.applySamsatComponentToAll) {
      return await this.provider.applySamsatComponentToAll(id, payload);
    }
    return {
      totalOffices: 0,
      processedCount: 0,
      appliedCount: 0,
      alreadyAppliedCount: 0,
      skippedExistingCount: 0,
      failedCount: 0,
      r4Nominal: payload?.basePriceR4 ?? 0,
      r2Nominal: payload?.basePriceR2 ?? 0,
    };
  }

  async deleteSamsatOffice(id: string): Promise<boolean> {
    if (this.provider.deleteSamsatOffice) {
      return await this.provider.deleteSamsatOffice(id);
    }
    return true;
  }

  async batchReplicateServicePricing(params: any): Promise<any> {
    if (this.provider.batchReplicateServicePricing) {
      return await this.provider.batchReplicateServicePricing(params);
    }
    return null;
  }

  subscribe(listener: () => void): () => void {
    return this.provider.subscribe(listener);
  }

  public isLoading(): boolean {
    return this.provider.isLoading ? this.provider.isLoading() : false;
  }

  public getError(): Error | null {
    return this.provider.getError ? this.provider.getError() : null;
  }

  public hasSynced(): boolean {
    if (this.provider.hasSynced) {
      return this.provider.hasSynced();
    }
    return (
      this.getSamsatItems().length > 0 ||
      this.getServiceConfigs().length > 0 ||
      this.getSamsatOffices().length > 0
    );
  }

  public async initFromApi(): Promise<void> {
    if (this.provider && typeof (this.provider as any).initFromApi === "function") {
      await (this.provider as any).initFromApi();
    }
  }

  public async getSamsatOperationalTariffs(samsatId?: string, tipeKendaraan?: "Mobil" | "Motor"): Promise<any[]> {
    if (this.provider.getSamsatOperationalTariffs) {
      return await this.provider.getSamsatOperationalTariffs(samsatId, tipeKendaraan);
    }
    return [];
  }

  public async updateSamsatOperationalTariff(
    samsatId: string,
    itemKey: string,
    payload: any,
    tipeKendaraan: "Mobil" | "Motor" = "Mobil"
  ): Promise<any> {
    if (this.provider.updateSamsatOperationalTariff) {
      return await this.provider.updateSamsatOperationalTariff(samsatId, itemKey, payload, tipeKendaraan);
    }
    return null;
  }

  public async updateSamsatOperationalTariffsBatch(
    samsatId: string,
    tariffs: any[],
    tipeKendaraan: "Mobil" | "Motor" = "Mobil"
  ): Promise<any> {
    if (this.provider.updateSamsatOperationalTariffsBatch) {
      return await this.provider.updateSamsatOperationalTariffsBatch(samsatId, tariffs, tipeKendaraan);
    }
    return null;
  }

  public async deleteSamsatOperationalTariff(
    idOrParams: string | { samsatId: string; pricingItemId: string; tipeKendaraan?: "Mobil" | "Motor" }
  ): Promise<boolean> {
    if (this.provider.deleteSamsatOperationalTariff) {
      return await this.provider.deleteSamsatOperationalTariff(idOrParams);
    }
    return true;
  }
}

export const pricingRepository = new PricingRepository();
