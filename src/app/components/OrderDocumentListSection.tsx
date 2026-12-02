import React from "react";
import { Eye, File as FileIcon, FileCheck, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { ActionInlineError } from "./ui/ActionInlineError";
import { cn } from "./ui/utils";
import type { ResolvedOldDocumentSlot } from "../../domain/document/documentSlots";

export interface OrderDocumentListSectionProps {
  items: ResolvedOldDocumentSlot[];
  mode: "view" | "upload";
  allowUpload?: boolean;
  allowRemove?: boolean;
  orderNo?: string;
  actionKeyPrefix?: string;
  actionFeedback?: {
    isLoading: (key: string) => boolean;
    getError: (key: string) => any;
    clearError: (key: string) => void;
  };
  onPreview: (item: ResolvedOldDocumentSlot) => void;
  onUploadFile?: (key: string, label: string, file: File) => void;
  onRemoveItem?: (item: ResolvedOldDocumentSlot) => void;
  emptyText?: string;
  emptyHint?: string;
  accent?: "default" | "success";
  compact?: boolean;
}

/**
 * Shared consistent document list UI for Dokumen Lama (Stage 1, Stage 3, Stage 5, Stage 6)
 * and Dokumen Baru / Hasil Samsat (Stage 5 upload/view, Stage 6 view-only).
 */
export function OrderDocumentListSection({
  items,
  mode,
  allowUpload,
  allowRemove,
  orderNo = "none",
  actionKeyPrefix = "doc",
  actionFeedback,
  onPreview,
  onUploadFile,
  onRemoveItem,
  emptyText = "Belum ada dokumen yang tersedia.",
  emptyHint,
  accent = "default",
  compact = false,
}: OrderDocumentListSectionProps) {
  const showUpload = allowUpload ?? mode === "upload";
  const showRemove = allowRemove ?? mode === "upload";
  if (!items || items.length === 0) {
    return (
      <div className="p-4 text-center text-muted-foreground text-xs border border-dashed rounded-lg bg-muted/10 space-y-1">
        <p className="text-xs">{emptyText}</p>
        {emptyHint && <p className="text-[11px] opacity-80">{emptyHint}</p>}
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-2.5"}>
      {items.map((item) => {
        const docActionKey = `${actionKeyPrefix}:${item.key}:${orderNo}`;
        const isLoadingItem = actionFeedback ? actionFeedback.isLoading(docActionKey) : false;
        const itemError = actionFeedback ? actionFeedback.getError(docActionKey) : null;
        const canPreview = Boolean(item.isAvailable && (item.fileUrl || item.documentId));

        return (
          <div
            key={item.key}
            className={cn(
              "rounded-lg border bg-card space-y-2 transition-colors",
              compact ? "p-2.5" : "p-3",
              item.isAvailable && accent === "success"
                ? "border-emerald-500/25 bg-emerald-500/5"
                : "border-border"
            )}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    "w-8 h-8 rounded-md flex items-center justify-center shrink-0 mt-0.5 sm:mt-0",
                    item.isAvailable
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {item.isAvailable ? (
                    item.fileType === "pdf" ? (
                      <FileIcon className="w-4 h-4" />
                    ) : accent === "success" ? (
                      <FileCheck className="w-4 h-4" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-semibold text-foreground text-xs">{item.label}</p>
                    <Badge
                      status={item.isAvailable ? "success" : showUpload && !item.isOptional ? "warning" : "neutral"}
                      className="text-[11px] px-1.5 py-0"
                    >
                      {item.isAvailable ? item.status || "Sudah Diunggah" : "Belum Diunggah"}
                    </Badge>
                    {item.isAvailable && item.fileType && (
                      <Badge
                        variant="outline"
                        className="text-[11px] px-1.5 py-0 border-border text-muted-foreground uppercase"
                      >
                        {item.fileType}
                      </Badge>
                    )}
                    {item.source === "CUSTOMER_WEB" && (
                      <Badge
                        variant="outline"
                        className="text-[11px] px-1.5 py-0 border-primary/30 text-primary bg-primary/5"
                      >
                        Customer Web
                      </Badge>
                    )}
                    {!item.isAvailable && item.isOptional && (
                      <Badge
                        variant="outline"
                        className="text-[11px] px-1.5 py-0 border-border text-muted-foreground"
                      >
                        Opsional
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {item.isAvailable && item.name
                      ? `${item.name}${item.fileSize ? ` (${item.fileSize})` : ""}`
                      : showUpload
                      ? "Berkas belum diunggah — pilih file JPG, PNG, atau PDF"
                      : "Berkas belum diunggah"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 pl-10 sm:pl-0">
                {canPreview && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1"
                    onClick={() => onPreview(item)}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </Button>
                )}

                {showUpload && onUploadFile && (
                  <label className={cn(isLoadingItem ? "pointer-events-none opacity-60" : "cursor-pointer")}>
                    <span className="inline-flex items-center justify-center h-7 px-2.5 rounded-md text-xs font-medium border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors gap-1">
                      {isLoadingItem ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Mengunggah...
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          {item.isAvailable ? "Ganti File" : "Upload File"}
                        </>
                      )}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                      disabled={isLoadingItem}
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          onUploadFile(item.key, item.label, e.target.files[0]);
                          e.target.value = "";
                        }
                      }}
                    />
                  </label>
                )}

                {showRemove && onRemoveItem && item.isAvailable && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isLoadingItem}
                    className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                    onClick={() => onRemoveItem(item)}
                    title="Hapus Dokumen"
                  >
                    {isLoadingItem ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </Button>
                )}
              </div>
            </div>

            {actionFeedback && itemError && (
              <ActionInlineError
                compact
                actionKey={docActionKey}
                error={itemError}
                onDismiss={() => actionFeedback.clearError(docActionKey)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
