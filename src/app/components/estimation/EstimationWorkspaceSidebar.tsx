import React from "react";
import { cn } from "../ui/utils";
import { WORKSPACE_NAV_ITEMS, WorkspaceNavId } from "./workspaceHelpers";

export interface EstimationWorkspaceSidebarProps {
  activeNav: WorkspaceNavId;
  onSelectNav: (nav: WorkspaceNavId) => void;
  counts?: Partial<Record<WorkspaceNavId, string>>;
  dirtyNavs?: Partial<Record<WorkspaceNavId, boolean>>;
  editingNavs?: Partial<Record<WorkspaceNavId, boolean>>;
}

export const EstimationWorkspaceSidebar: React.FC<EstimationWorkspaceSidebarProps> = ({
  activeNav,
  onSelectNav,
  counts,
  dirtyNavs,
  editingNavs,
}) => {
  return (
    <aside
      id="workspace-left-sidebar"
      aria-label="Navigasi Workspace Estimasi"
      className="w-full lg:w-[234px] xl:w-[244px] lg:h-full lg:overflow-y-auto shrink-0 border-b lg:border-b-0 lg:border-r border-border/80 bg-card px-2.5 py-2 lg:p-2.5"
    >
      <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-0.5 lg:pb-0">
        {WORKSPACE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          const badgeText = counts?.[item.id];
          const isDirty = Boolean(dirtyNavs?.[item.id]);
          const isEdit = Boolean(editingNavs?.[item.id]);
          const hasDivider = item.id === "TJOP" || item.id === "SIM";
          return (
            <React.Fragment key={item.id}>
              {hasDivider && (
                <div className="hidden lg:block border-t border-border/60 my-1.5 mx-1" aria-hidden="true" />
              )}
              <button
                type="button"
                data-workspace-nav={item.id}
                data-dirty={isDirty ? "true" : undefined}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelectNav(item.id)}
                title={item.description}
                className={cn(
                  "shrink-0 lg:w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium text-left cursor-pointer border whitespace-nowrap",
                  isActive
                    ? "bg-primary text-primary-foreground border-primary shadow-2xs font-semibold"
                    : item.accent
                      ? "border-border/80 bg-secondary/40 text-foreground/90 hover:bg-secondary/80"
                      : "border-transparent text-foreground/85 hover:text-foreground hover:bg-secondary/75"
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      isActive ? "text-primary-foreground" : "text-muted-foreground"
                    )}
                  />
                  <span className="lg:hidden whitespace-nowrap">{item.shortLabel}</span>
                  <span className="hidden lg:inline truncate">{item.label}</span>
                  {(isDirty || isEdit) && (
                    <span
                      title={isDirty ? "Perubahan belum disimpan" : "Dalam mode edit"}
                      className={cn(
                        "w-1.5 h-1.5 rounded-full shrink-0",
                        isActive
                          ? "bg-amber-300"
                          : isDirty
                            ? "bg-amber-500"
                            : "bg-primary"
                      )}
                    />
                  )}
                </span>
                {badgeText && (
                  <span
                    className={cn(
                      "hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] tabular-nums shrink-0",
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-secondary text-muted-foreground"
                    )}
                  >
                    {badgeText}
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </nav>
    </aside>
  );
};
