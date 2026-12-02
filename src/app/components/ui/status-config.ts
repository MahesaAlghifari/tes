/**
 * Shared Semantic Status Configuration for Badges
 * Single source of truth for badge status colors and soft badge styling.
 * 
 * Rules (Phase 3 Final Badge Standardization):
 * 1. Semantic color only for status (Success=Green, Info=Blue, Warning=Amber, Error=Red, Neutral=Gray).
 * 2. Jabatan is always Gray.
 * 3. Text color is ALWAYS #333333.
 * 4. Text presentation uses Sentence Case.
 * 5. Non-status items (Jenis layanan, Jenis kas, Status kas kantor, Wilayah Samsat, Aksi, Keterangan Tugas)
 *    are NOT badges and must NOT be in this configuration.
 */

export type StatusSemantic =
  | 'success'
  | 'info'
  | 'warning'
  | 'error'
  | 'neutral'
  | 'role'
  | 'purple';

/**
 * Standardized soft background, foreground & border tokens (Light & Dark AA contrast):
 */
export const STATUS_STYLES: Record<StatusSemantic, string> = {
  success: 'bg-status-success-bg text-status-success-fg border-status-success-border',
  info: 'bg-status-info-bg text-status-info-fg border-status-info-border',
  warning: 'bg-status-warning-bg text-status-warning-fg border-status-warning-border',
  error: 'bg-status-error-bg text-status-error-fg border-status-error-border',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border',
  role: 'bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border',
  purple: 'bg-status-purple-bg text-status-purple-fg border-status-purple-border',
};

/**
 * Backward compatibility alias mapping for legacy color tokens
 */
export const LEGACY_COLOR_MAP: Record<string, StatusSemantic> = {
  emerald: 'success',
  green: 'success',
  yellow: 'warning',
  orange: 'warning',
  amber: 'warning',
  blue: 'info',
  cyan: 'info',
  purple: 'purple',
  indigo: 'purple',
  red: 'error',
  slate: 'neutral',
  gray: 'role',
};

/**
 * Business status to semantic key mapping
 * Only includes valid statuses and jabatans.
 */
export const BUSINESS_STATUS_MAP: Record<string, StatusSemantic> = {
  // === 1. SUCCESS (soft green) ===
  'Selesai': 'success',
  'selesai': 'success',
  'Sukses': 'success',
  'sukses': 'success',
  'Lengkap': 'success',
  'lengkap': 'success',
  'Sudah Diverifikasi': 'success',
  'sudah diverifikasi': 'success',
  'Terverifikasi': 'success',
  'terverifikasi': 'success',
  'Sah': 'success',
  'sah': 'success',
  'Disetujui': 'success',
  'disetujui': 'success',
  'Surplus Usaha': 'success',
  'surplus usaha': 'success',
  'Snapshot Terkunci': 'success',
  'snapshot terkunci': 'success',
  'Lunas': 'success',
  'lunas': 'success',
  'Dokumen Telah Diterima': 'success',
  'dokumen telah diterima': 'success',
  'Aktif': 'success',
  'aktif': 'success',

  // === 2. INFO / PROCESSING (soft blue) ===
  'Dalam Proses': 'info',
  'dalam proses': 'info',
  'Proses': 'info',
  'proses': 'info',
  'Diajukan': 'info',
  'diajukan': 'info',
  'Kelebihan Bayar': 'info',
  'kelebihan bayar': 'info',
  'Terjadwal': 'info',
  'terjadwal': 'info',
  'Normal': 'info',
  'normal': 'info',
  'low': 'info',
  'Low': 'info',

  // === 3. WARNING / PENDING (soft amber) ===
  'Pending': 'warning',
  'pending': 'warning',
  'Sedang Ditinjau': 'warning',
  'sedang ditinjau': 'warning',
  'Ditinjau': 'warning',
  'ditinjau': 'warning',
  'Menunggu Verifikasi': 'warning',
  'menunggu verifikasi': 'warning',
  'MENUNGGU_VERIFIKASI': 'warning',
  'Menunggu Bukti': 'warning',
  'menunggu bukti': 'warning',
  'MENUNGGU_BUKTI': 'warning',
  'Menunggu Supervisi': 'warning',
  'menunggu supervisi': 'warning',
  'Biaya Final Belum Ada': 'warning',
  'biaya final belum ada': 'warning',
  'Menunggu Arsip': 'warning',
  'menunggu arsip': 'warning',
  'Belum Diambil': 'warning',
  'belum diambil': 'warning',
  'Profit Pending': 'warning',
  'profit pending': 'warning',
  'Profit Terpending': 'warning',
  'profit terpending': 'warning',
  'HOLD_COST_PENDING': 'warning',
  'hold_cost_pending': 'warning',
  'HOLD_ANOMALY': 'error',
  'Cashback Pending': 'warning',
  'cashback pending': 'warning',
  'Cashback Terpending': 'warning',
  'cashback terpending': 'warning',
  'Profit Realized': 'success',
  'profit realized': 'success',
  'Realized': 'success',
  'realized': 'success',
  'Direalisasikan': 'success',
  'direalisasikan': 'success',
  'TERVERIFIKASI': 'success',
  'TERCATAT': 'info',
  'VOID': 'error',
  'TIDAK_TERVERIFIKASI': 'error',
  'Belum Terhubung': 'neutral',
  'belum terhubung': 'neutral',
  'Kurang': 'warning',
  'kurang': 'warning',
  'Kurang Bayar': 'warning',
  'kurang bayar': 'warning',
  'medium': 'warning',
  'Medium': 'warning',
  'Siap Diantar': 'warning',
  'siap diantar': 'warning',
  'Belum Diverifikasi': 'warning',
  'Belum Verifikasi': 'warning',
  'belum verifikasi': 'warning',
  'Belum Aktif': 'warning',
  'belum aktif': 'warning',
  'Belum Dijadwalkan': 'warning',
  'belum dijadwalkan': 'warning',
  'Belum Dijadwal': 'warning',
  'belum dijadwal': 'warning',
  'Melebihi Harga Dasar': 'warning',
  'melebihi harga dasar': 'warning',

  // === 4. ERROR / CANCELLED / INACTIVE (soft red) ===
  'Dibatalkan': 'error',
  'dibatalkan': 'error',
  'Batal': 'error',
  'batal': 'error',
  'Belum Bayar': 'error',
  'belum bayar': 'error',
  'Belum Lunas': 'error',
  'belum lunas': 'error',
  'Ditolak': 'error',
  'ditolak': 'error',
  'Defisit Operasional': 'error',
  'defisit operasional': 'error',
  'Nonaktif': 'error',
  'nonaktif': 'error',
  'Urgent': 'error',
  'urgent': 'error',
  'high': 'error',
  'High': 'error',

  // === 5. JABATAN (ALWAYS GRAY / NEUTRAL) ===
  'ADMIN': 'role',
  'admin': 'role',
  'Admin': 'role',
  'Admin (SVP)': 'role',
  'admin (svp)': 'role',
  'SVP': 'role',
  'svp': 'role',
  'administrator': 'role',
  'Administrator': 'role',
  'FINANCE': 'role',
  'finance': 'role',
  'Finance': 'role',
  'CLIENT': 'role',
  'client': 'role',
  'Client': 'role',
  'CLILEN': 'role',
  'clilen': 'role',
  'Clilen': 'role',
  'MESSENGER': 'role',
  'messenger': 'role',
  'Messenger': 'role',
  'role': 'role',
  'jabatan': 'role',
};

/**
 * Presentation helper: formats text to Sentence Case (Title Case for compound words).
 * Does not mutate underlying data, purely for presentation.
 */
export function formatBadgeText(str: string): string {
  if (!str || typeof str !== 'string') return str;

  return str
    .split(' ')
    .map(word => {
      if (!word) return word;
      if (word.startsWith('(') && word.endsWith(')')) {
        const inner = word.slice(1, -1);
        if (inner.toLowerCase() === 'svp') return '(SVP)';
        return `(${inner.charAt(0).toUpperCase()}${inner.slice(1).toLowerCase()})`;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Resolver function to get the standardized soft status badge class.
 * Supports business status strings, semantic keys, step numbers, or fuzzy matches.
 */
export function getStatusBadgeClass(status: string | number | undefined | null): string {
  if (status === undefined || status === null) {
    return STATUS_STYLES.neutral;
  }

  // Handle OrderTracking workflow step numbers (1 to 8)
  if (typeof status === 'number') {
    switch (status) {
      case 1:
      case 2:
      case 3:
      case 4:
      case 5:
      case 6:
        return STATUS_STYLES.info; // Processing steps -> blue
      case 7:
      case 8:
        return STATUS_STYLES.success; // Completed / Archive -> green
      default:
        return STATUS_STYLES.neutral;
    }
  }

  const str = String(status).trim();

  // 1. Direct match in business map
  if (BUSINESS_STATUS_MAP[str]) {
    return STATUS_STYLES[BUSINESS_STATUS_MAP[str]];
  }

  // 2. Case-insensitive lookup in business map
  const lower = str.toLowerCase();
  for (const [key, semantic] of Object.entries(BUSINESS_STATUS_MAP)) {
    if (key.toLowerCase() === lower) {
      return STATUS_STYLES[semantic];
    }
  }

  // 3. Direct semantic token match (e.g. "success", "error", "warning", "info", "role", "neutral")
  if (str in STATUS_STYLES) {
    return STATUS_STYLES[str as StatusSemantic];
  }

  // 4. Legacy color token alias match (e.g. "orange", "yellow", "purple")
  if (lower in LEGACY_COLOR_MAP) {
    return STATUS_STYLES[LEGACY_COLOR_MAP[lower]];
  }

  // 5. Fallback pattern matching for compound status texts
  if (lower.includes('selesai') || lower.includes('lunas') || lower.includes('sukses') || lower.includes('lengkap') || lower.includes('terverifikasi') || lower.includes('disetujui') || lower.includes('surplus') || lower === 'sah') {
    return STATUS_STYLES.success;
  }
  if (lower.includes('kurang') || lower.includes('pending') || lower.includes('ditinjau') || lower.includes('menunggu') || lower.includes('biaya final') || lower.includes('belum diverifikasi') || lower.includes('belum verifikasi') || lower.includes('belum dijadwalkan') || lower.includes('belum dijadwal') || lower.includes('melebihi')) {
    return STATUS_STYLES.warning;
  }
  if (lower.includes('batal') || lower.includes('gagal') || lower.includes('ditolak') || lower.includes('defisit') || lower.includes('nonaktif') || lower.includes('belum bayar') || lower.includes('belum lunas') || lower.includes('urgent')) {
    return STATUS_STYLES.error;
  }
  if (lower.includes('admin') || lower.includes('finance') || lower.includes('messenger') || lower.includes('svp') || lower.includes('client') || lower.includes('clilen') || lower.includes('jabatan') || lower.includes('role')) {
    return STATUS_STYLES.role;
  }
  if (lower.includes('proses') || lower.includes('terjadwal') || lower.includes('diajukan') || lower.includes('kelebihan bayar') || lower.includes('normal')) {
    return STATUS_STYLES.info;
  }

  return STATUS_STYLES.neutral;
}

export type FinanceStatusVariant =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'purple'
  | 'neutral'
  | 'primary';

export type FinanceStatusDomain =
  | 'payment'
  | 'work'
  | 'reimbursement'
  | 'cashback'
  | 'ledger'
  | 'general';

/**
 * Shared semantic variant resolver for Finance module status badges.
 * Maps domain-specific statuses to consistent UI `<Badge variant>` tokens
 * while allowing callers to render exact canonical labels unchanged.
 */
export function getFinanceStatusVariant(
  status: string | number | undefined | null,
  domain: FinanceStatusDomain = 'general',
  options?: { completed?: boolean; isDeficit?: boolean }
): FinanceStatusVariant {
  if (options?.isDeficit === true) return 'danger';
  if (options?.isDeficit === false) return 'success';

  const raw = String(status ?? '').trim();
  if (!raw || raw === '-') return 'neutral';
  const lower = raw.toLowerCase();

  if (domain === 'reimbursement') {
    if (lower === 'diajukan') return 'info';
    if (lower === 'sedang ditinjau' || lower === 'ditinjau') return 'warning';
    if (lower === 'disetujui') return 'success';
    if (lower === 'dibayar') return 'purple';
    if (lower === 'ditolak' || lower.includes('tolak')) return 'danger';
  }

  if (domain === 'cashback') {
    if (lower === 'dibayar' || lower === 'selesai') return 'success';
    if (
      lower === 'pending' ||
      lower.includes('menunggu') ||
      lower.includes('biaya final')
    ) {
      return 'warning';
    }
  }

  if (domain === 'work') {
    if (options?.completed) return 'success';
    if (lower === 'selesai' || lower === 'lengkap') return 'success';
    if (lower.includes('batal') || lower.includes('tolak')) return 'danger';
    if (lower.includes('pending') || lower === 'menunggu arsip') return 'warning';
    return 'info';
  }

  if (domain === 'payment') {
    if (
      lower === 'lunas' ||
      lower === 'sah' ||
      lower === 'terverifikasi' ||
      lower === 'sudah diverifikasi'
    ) {
      return 'success';
    }
    if (
      lower === 'kurang bayar' ||
      lower.includes('menunggu') ||
      lower.includes('belum diverifikasi') ||
      lower.includes('belum verifikasi')
    ) {
      return 'warning';
    }
    if (
      lower === 'belum bayar' ||
      lower === 'belum lunas' ||
      lower === 'void' ||
      lower === 'tidak_terverifikasi' ||
      lower.includes('batal') ||
      lower.includes('tolak')
    ) {
      return 'danger';
    }
    if (lower === 'kelebihan bayar' || lower === 'tercatat') return 'info';
  }

  if (domain === 'ledger') {
    if (
      lower.includes('masuk') ||
      lower.includes('debit') ||
      lower.includes('terkunci') ||
      lower.includes('surplus')
    ) {
      return 'success';
    }
    if (
      lower.includes('keluar') ||
      lower.includes('kredit') ||
      lower.includes('defisit')
    ) {
      return 'danger';
    }
  }

  if (
    lower === 'lunas' ||
    lower === 'selesai' ||
    lower === 'disetujui' ||
    lower === 'dibayar' ||
    lower === 'sah' ||
    lower === 'terverifikasi' ||
    lower === 'sudah diverifikasi' ||
    lower === 'surplus usaha' ||
    lower === 'snapshot terkunci' ||
    lower === 'realized' ||
    lower === 'profit realized' ||
    lower === 'direalisasikan'
  ) {
    return 'success';
  }

  if (
    lower === 'kurang bayar' ||
    lower === 'pending' ||
    lower === 'sedang ditinjau' ||
    lower === 'ditinjau' ||
    lower === 'profit pending' ||
    lower === 'profit terpending' ||
    lower === 'cashback pending' ||
    lower === 'cashback terpending' ||
    lower.includes('menunggu') ||
    lower.includes('biaya final') ||
    lower.includes('belum diverifikasi') ||
    lower.includes('belum verifikasi')
  ) {
    return 'warning';
  }

  if (
    lower === 'belum bayar' ||
    lower === 'belum lunas' ||
    lower === 'ditolak' ||
    lower === 'void' ||
    lower === 'tidak_terverifikasi' ||
    lower.includes('batal') ||
    lower.includes('defisit')
  ) {
    return 'danger';
  }

  if (
    lower === 'diajukan' ||
    lower === 'kelebihan bayar' ||
    lower === 'tercatat' ||
    lower.includes('proses') ||
    lower.includes('tahap')
  ) {
    return 'info';
  }

  return 'neutral';
}
