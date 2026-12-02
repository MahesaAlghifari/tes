/**
 * Pure Messenger Identity Resolution Helpers
 *
 * Ensures Messenger employee selection across Stage 2, 4A, 4B, and 7 always keys and
 * selects by unique canonical employee ID rather than ambiguous display names, while
 * safely resolving unambiguous legacy name-only records and surfacing explicit warnings
 * when a legacy name matches multiple active employees.
 */

export interface MessengerEmployeeOption {
  id: string;
  nama: string;
  wilayah?: string;
}

export interface MessengerSelectionResolution {
  selectedId: string;
  isAmbiguousLegacyName: boolean;
  ambiguousLegacyName?: string;
  ambiguousCandidateIds?: string[];
}

const IGNORED_PLACEHOLDERS = new Set(["", "-", "belum ditugaskan"]);

function cleanToken(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function isIgnoredPlaceholder(token: string): boolean {
  const lower = token.toLowerCase();
  return IGNORED_PLACEHOLDERS.has(lower) || lower.includes("datang langsung");
}

/**
 * Resolves the canonical employee ID to bind to a Messenger `<Select>` when opening
 * an order workspace, with safe backward-compatibility for legacy name-only records.
 *
 * Never guesses an employee ID when a legacy name matches more than one active employee.
 */
export function resolveMessengerSelectionFromOrder(
  activeMessengers: readonly MessengerEmployeeOption[],
  params: {
    id?: string | null;
    name?: string | null;
    fallbackFirstActive?: boolean;
  }
): MessengerSelectionResolution {
  const cleanId = cleanToken(params.id);
  if (cleanId && !isIgnoredPlaceholder(cleanId)) {
    const exactById = activeMessengers.find((m) => m.id === cleanId);
    if (exactById) {
      return {
        selectedId: exactById.id,
        isAmbiguousLegacyName: false,
      };
    }
    // Explicit employee ID stored on the order is no longer active; do not silently
    // substitute another employee who happens to share the display name.
    return {
      selectedId: "",
      isAmbiguousLegacyName: false,
    };
  }

  const cleanName = cleanToken(params.name);
  if (cleanName && !isIgnoredPlaceholder(cleanName)) {
    const nameLower = cleanName.toLowerCase();
    const matches = activeMessengers.filter(
      (m) => m.nama.trim().toLowerCase() === nameLower
    );
    if (matches.length === 1) {
      return {
        selectedId: matches[0].id,
        isAmbiguousLegacyName: false,
      };
    }
    if (matches.length > 1) {
      return {
        selectedId: "",
        isAmbiguousLegacyName: true,
        ambiguousLegacyName: cleanName,
        ambiguousCandidateIds: matches.map((m) => m.id),
      };
    }
    return {
      selectedId: "",
      isAmbiguousLegacyName: false,
    };
  }

  if (params.fallbackFirstActive && activeMessengers.length > 0) {
    return {
      selectedId: activeMessengers[0].id,
      isAmbiguousLegacyName: false,
    };
  }

  return {
    selectedId: "",
    isAmbiguousLegacyName: false,
  };
}

/**
 * Resolves an employee option strictly by canonical ID first.
 * Only falls back to display-name matching if the value is not an ID AND matches
 * strictly one active employee (never matching an ambiguous duplicate name).
 */
export function resolveMessengerBySelectionValue(
  activeMessengers: readonly MessengerEmployeeOption[],
  selectionValue?: string | null
): MessengerEmployeeOption | undefined {
  const cleanVal = cleanToken(selectionValue);
  if (!cleanVal || isIgnoredPlaceholder(cleanVal)) return undefined;

  const byId = activeMessengers.find((m) => m.id === cleanVal);
  if (byId) return byId;

  const valLower = cleanVal.toLowerCase();
  const byExactUniqueName = activeMessengers.filter(
    (m) => m.nama.trim().toLowerCase() === valLower
  );
  return byExactUniqueName.length === 1 ? byExactUniqueName[0] : undefined;
}

export function formatAmbiguousLegacyMessengerMessage(
  resolution: MessengerSelectionResolution
): string | null {
  if (!resolution.isAmbiguousLegacyName || !resolution.ambiguousLegacyName) {
    return null;
  }
  const idsText =
    resolution.ambiguousCandidateIds && resolution.ambiguousCandidateIds.length > 0
      ? ` (${resolution.ambiguousCandidateIds.join(", ")})`
      : "";
  return `Data penugasan lama hanya menyimpan nama "${resolution.ambiguousLegacyName}" tanpa ID karyawan dan cocok dengan lebih dari satu messenger aktif${idsText}. Harap pilih ulang messenger berdasarkan ID karyawan yang tepat.`;
}
