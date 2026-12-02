import { Suspense } from "react";
import { MasterDataContent } from "./MasterDataContent";

export function MasterData({ defaultTab = "samsat" }: { defaultTab?: string }) {
  return (
    <div className="flex-1 flex flex-col min-h-full space-y-5 w-full min-w-0 text-left content-fluid">
      <Suspense
        fallback={
          <div className="flex items-center justify-center min-h-[45vh] w-full" role="status" aria-live="polite">
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <div className="w-7 h-7 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
              <span className="text-xs font-medium">Memuat modul Master Data...</span>
            </div>
          </div>
        }
      >
        <MasterDataContent tab={defaultTab} />
      </Suspense>
    </div>
  );
}

