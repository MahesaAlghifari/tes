import React from "react";
import { Check, Edit3, Loader2, RotateCcw, X } from "lucide-react";
import { cn } from "../ui/utils";
import { Button } from "../ui/button";

export interface CategoryModeBarProps {
  categoryId: string;
  title: React.ReactNode;
  description: string;
  isEditing: boolean;
  isDirty: boolean;
  isSaving: boolean;
  showEditButton?: boolean;
  readOnlyLabel?: string;
  editModeLabel?: string;
  onStartEdit: () => void;
  onReset: () => void;
  onCancel: () => void;
  onSave: () => void;
  resetTitle?: string;
}

export const CategoryModeBar: React.FC<CategoryModeBarProps> = ({
  categoryId,
  title,
  description,
  isEditing,
  isDirty,
  isSaving,
  showEditButton = true,
  readOnlyLabel = "Mode Baca",
  editModeLabel = "Mode Edit",
  onStartEdit,
  onReset,
  onCancel,
  onSave,
  resetTitle = "Kembalikan draft kategori ini ke nilai awal tersimpan",
}) => {
  return (
    <div
      data-category-header={categoryId}
      data-category-mode={isEditing ? "edit" : "read"}
      className={cn(
        "rounded-lg border px-3.5 py-2.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
        isEditing
          ? "border-primary/45 bg-primary/5"
          : "border-border/80 bg-card"
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <span
            data-category-mode-label={categoryId}
            className={cn(
              "text-[11px] font-medium px-1.5 py-0.5 rounded",
              isEditing
                ? "bg-primary/15 text-primary"
                : "bg-muted text-muted-foreground"
            )}
          >
            {isEditing ? editModeLabel : readOnlyLabel}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <Button
          type="button"
          size="sm"
          variant="outline"
          id={`btn-cat-reset-${categoryId}`}
          disabled={!isDirty || isSaving}
          title={resetTitle}
          onClick={onReset}
          className="h-8 px-2.5 text-xs gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </Button>

        {!isEditing ? (
          showEditButton ? (
            <Button
              type="button"
              size="sm"
              variant="default"
              id={`btn-cat-edit-${categoryId}`}
              disabled={isSaving}
              onClick={onStartEdit}
              className="h-8 px-3 text-xs gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </Button>
          ) : null
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              id={`btn-cat-cancel-${categoryId}`}
              disabled={isSaving}
              onClick={onCancel}
              className="h-8 px-2.5 text-xs gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Batal</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="default"
              id={`btn-cat-save-${categoryId}`}
              disabled={isSaving}
              onClick={onSave}
              className="h-8 px-3 text-xs gap-1.5"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? "Menyimpan..." : "Simpan Perubahan"}</span>
            </Button>
          </>
        )}
      </div>
    </div>
  );
};
