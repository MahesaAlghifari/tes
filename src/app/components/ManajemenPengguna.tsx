import { useState, useMemo, useEffect, useCallback } from "react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Badge } from "./ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "./ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { TablePagination } from "./ui/TablePagination";
import { DataTableShell, DataTableToolbar, DataTableEmptyRow } from "./ui/data-table";
import { Eye, KeyRound, CheckCircle2, UserCheck, UserX, Shield, Copy, Check, AlertTriangle, RefreshCw, Loader2, Trash2, Users, Globe, MapPin, Phone, ExternalLink } from "lucide-react";
import { PermanentErasureDialog } from "./PermanentErasureDialog";
import { toast } from "sonner";
import { useKaryawanPengguna, PenggunaRecord, karyawanPenggunaAdapter } from "../data/karyawanPenggunaAdapter";
import { APP_CONFIG } from "../config/appConfig";
import { cn } from "./ui/utils";

interface CustomerWebRecord {
  id: string;
  accountId: string | null;
  customerType: "PERORANGAN" | "PERUSAHAAN_PT";
  fullName: string;
  phone: string;
  email: string;
  provinsi: string;
  kotaKabupaten: string;
  kecamatan: string;
  desaKelurahan: string;
  rtRw: string;
  noRumah: string;
  patokan: string;
  detailAlamat: string;
  linkGoogleMaps: string;
  statusAkun: "AKTIF" | "NONAKTIF" | "BELUM_ADA_AKUN";
  lastLoginAt: string | null;
  createdAt: string;
  orderCount: number;
  vehicleCount: number;
}

export function ManajemenPengguna() {
  const { pengguna, isPenggunaLoading: isLoading, penggunaError: error, isPenggunaStale: isStale, refresh: refreshUsers, activateAccount, deactivateAccount, resetPassword } = useKaryawanPengguna();
  const refresh = () => refreshUsers({ target: "users" });

  const [activeTab, setActiveTab] = useState<"staff" | "customers">("staff");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterJabatan, setFilterJabatan] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  // Customer Web Accounts State
  const [customerList, setCustomerList] = useState<CustomerWebRecord[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [custSearch, setCustSearch] = useState("");
  const [custStatusFilter, setCustStatusFilter] = useState("all");
  const [custTypeFilter, setCustTypeFilter] = useState("all");
  const [custPage, setCustPage] = useState(1);
  const [custPageSize, setCustPageSize] = useState(25);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerWebRecord | null>(null);

  const fetchCustomers = useCallback(async () => {
    setCustomerLoading(true);
    setCustomerError(null);
    try {
      const token = typeof window !== "undefined" ? window.localStorage?.getItem("auth_token") : null;
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/users/customers`, {
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || json?.message || `Gagal memuat akun pelanggan (HTTP ${res.status})`);
      }
      setCustomerList(Array.isArray(json.data) ? json.data : []);
    } catch (err: any) {
      setCustomerError(err?.message || "Gagal memuat data akun pelanggan.");
    } finally {
      setCustomerLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const handleToggleCustomerStatus = async (cust: CustomerWebRecord) => {
    if (!cust.accountId) return;
    const nextStatus = cust.statusAkun === "AKTIF" ? "NONAKTIF" : "AKTIF";
    try {
      const token = typeof window !== "undefined" ? window.localStorage?.getItem("auth_token") : null;
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/users/customers/${encodeURIComponent(cust.id)}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ statusAkun: nextStatus }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || json?.message || "Gagal memperbarui status akun pelanggan.");
      }
      setCustomerList((prev) =>
        prev.map((item) => (item.id === cust.id ? { ...item, statusAkun: nextStatus } : item))
      );
      toast.success(`Akun web ${cust.fullName} diubah menjadi ${nextStatus}.`);
    } catch (err: any) {
      toast.error(err?.message || "Gagal mengubah status akun pelanggan.");
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return customerList.filter((item) => {
      const matchQ =
        !q ||
        item.fullName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.kotaKabupaten.toLowerCase().includes(q);
      const matchStatus = custStatusFilter === "all" || item.statusAkun === custStatusFilter;
      const matchType = custTypeFilter === "all" || item.customerType === custTypeFilter;
      return matchQ && matchStatus && matchType;
    });
  }, [customerList, custSearch, custStatusFilter, custTypeFilter]);

  const custStartIndex = (custPage - 1) * custPageSize;
  const paginatedCustomers = filteredCustomers.slice(custStartIndex, custStartIndex + custPageSize);

  // Dialog States
  const [selectedUser, setSelectedUser] = useState<PenggunaRecord | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [isDeactivateDialogOpen, setIsDeactivateDialogOpen] = useState(false);
  const [isResetPasswordDialogOpen, setIsResetPasswordDialogOpen] = useState(false);
  const [isErasureDialogOpen, setIsErasureDialogOpen] = useState(false);
  const [selectedUserForErasure, setSelectedUserForErasure] = useState<PenggunaRecord | null>(null);
  const [resetSuccessData, setResetSuccessData] = useState<{ user: PenggunaRecord; newPassword: string } | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);

  const isAdministrator = useMemo(() => {
    try {
      const stored = localStorage.getItem("auth_user");
      const authUser = stored ? JSON.parse(stored) : null;
      const role = (authUser?.role || authUser?.jabatan || "").toLowerCase();
      return role === "administrator" || role === "admin" || !stored;
    } catch {
      return true;
    }
  }, []);

  const handleOpenErasureDialog = (user: PenggunaRecord) => {
    setSelectedUserForErasure(user);
    setIsErasureDialogOpen(true);
  };

  // DATA PIPELINE: Raw -> Filter & Search -> Pagination -> Render
  const filteredData = useMemo(() => {
    return pengguna.filter((item) => {
      const matchSearch =
        searchTerm === "" ||
        item.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.employeeId ? item.employeeId.toLowerCase().includes(searchTerm.toLowerCase()) : false);

      const matchStatus = filterStatus === "all" || item.statusAkun === filterStatus;
      const matchJabatan = filterJabatan === "all" || item.jabatan === filterJabatan;

      return matchSearch && matchStatus && matchJabatan;
    });
  }, [pengguna, searchTerm, filterStatus, filterJabatan]);

  const handleResetFilters = () => {
    setSearchTerm("");
    setFilterStatus("all");
    setFilterJabatan("all");
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(searchTerm || filterStatus !== "all" || filterJabatan !== "all");

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredData.length / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedData = filteredData.slice(startIndex, startIndex + itemsPerPage);

  // Handlers
  const handleSearchChange = (val: string) => {
    setSearchTerm(val);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (val: string) => {
    setFilterStatus(val);
    setCurrentPage(1);
  };

  const handleJabatanFilterChange = (val: string) => {
    setFilterJabatan(val);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (newSize: number) => {
    setItemsPerPage(newSize);
    setCurrentPage(1);
  };

  const handleActivateClick = (user: PenggunaRecord) => {
    activateAccount(user.id);
    toast.success(`Akun ${user.nama} berhasil diaktifkan.`);
  };

  const handleOpenDeactivateDialog = (user: PenggunaRecord) => {
    setSelectedUser(user);
    setIsDeactivateDialogOpen(true);
  };

  const handleConfirmDeactivate = () => {
    if (selectedUser) {
      deactivateAccount(selectedUser.id);
      toast.info(`Akun ${selectedUser.nama} dinonaktifkan.`);
      setIsDeactivateDialogOpen(false);
      setSelectedUser(null);
    }
  };

  const handleOpenResetDialog = (user: PenggunaRecord) => {
    setSelectedUser(user);
    setIsResetPasswordDialogOpen(true);
  };

  const handleConfirmResetPassword = async () => {
    if (selectedUser) {
      const res = await resetPassword(selectedUser.id);
      setIsResetPasswordDialogOpen(false);

      if (res.success && res.newPassword) {
        setResetSuccessData({
          user: selectedUser,
          newPassword: res.newPassword,
        });
        toast.success(`Kata sandi akun ${selectedUser.nama} berhasil direset.`);
      } else {
        toast.error(res.error || "Gagal mereset kata sandi.");
      }
      setSelectedUser(null);
    }
  };

  const handleCopyPassword = () => {
    if (resetSuccessData) {
      navigator.clipboard.writeText(resetSuccessData.newPassword);
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
      toast.success("Password tersalin ke clipboard!");
    }
  };

  const handleViewUser = (user: PenggunaRecord) => {
    setSelectedUser(user);
    setIsViewDialogOpen(true);
  };

  const getStatusBadge = (status: PenggunaRecord["statusAkun"]) => {
    return <Badge status={status}>{status}</Badge>;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4 w-full min-w-0 text-left content-fluid">
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "staff" | "customers")} className="flex-1 flex flex-col min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <TabsList>
            <TabsTrigger value="staff" className="gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>Pengguna Internal ({pengguna.length})</span>
            </TabsTrigger>
            <TabsTrigger value="customers" className="gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>Pelanggan Web ({customerList.length})</span>
            </TabsTrigger>
          </TabsList>
          {activeTab === "customers" && (
            <Button
              variant="outline"
              size="sm"
              onClick={fetchCustomers}
              disabled={customerLoading}
              className="h-8 text-xs gap-1.5"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", customerLoading && "animate-spin")} />
              Refresh Pelanggan
            </Button>
          )}
        </div>

        <TabsContent value="staff" className="flex-1 flex flex-col min-h-0 mt-3">
          {isLoading && pengguna.length === 0 ? (
            <Card className="p-8 border border-border/80 bg-card shadow-xs flex-1 flex flex-col items-center justify-center text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
              <p className="text-sm font-medium text-foreground">Memuat data pengguna dari database...</p>
              <p className="text-xs text-muted-foreground mt-1">Menghubungkan ke API server...</p>
            </Card>
          ) : error && pengguna.length === 0 ? (
            <Card className="p-8 border border-red-500/20 bg-red-500/5 shadow-xs flex-1 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-500 mb-3">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-foreground">Gagal Memuat Data Pengguna</h3>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refresh()}
                className="mt-4 gap-2 border-border text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba Lagi</span>
              </Button>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5 border border-border/80 bg-card shadow-xs flex-1 flex flex-col min-h-0 space-y-3 w-full">
        {isStale && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs text-amber-700 dark:text-amber-400">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Peringatan Sinkronisasi:</strong> Gagal memperbarui data dari server ({error}). Menampilkan data cache lokal terakhir.
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => refresh()}
              className="h-7 text-xs gap-1 hover:bg-amber-500/20"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Coba Sinkron Ulang
            </Button>
          </div>
        )}
        {/* COMPACT TOOLBAR (Unified with Manajemen > Karyawan DataTableToolbar) */}
        <DataTableToolbar
          searchValue={searchTerm}
          onSearchChange={handleSearchChange}
          searchPlaceholder="Cari nama, email, atau NIK/ID karyawan..."
          showReset={hasActiveFilters}
          onReset={handleResetFilters}
          left={
            <>
              <Select value={filterStatus} onValueChange={handleStatusFilterChange}>
                <SelectTrigger size="sm" className="w-[140px] bg-background border-border h-8 text-xs">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Status</SelectItem>
                  <SelectItem value="Aktif" className="text-xs">Aktif</SelectItem>
                  <SelectItem value="Nonaktif" className="text-xs">Nonaktif</SelectItem>
                  <SelectItem value="Belum Aktif" className="text-xs">Belum Aktif</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterJabatan} onValueChange={handleJabatanFilterChange}>
                <SelectTrigger size="sm" className="w-[140px] bg-background border-border h-8 text-xs">
                  <SelectValue placeholder="Semua Jabatan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Jabatan</SelectItem>
                  <SelectItem value="ADMIN" className="text-xs">ADMIN</SelectItem>
                  <SelectItem value="FINANCE" className="text-xs">FINANCE</SelectItem>
                  <SelectItem value="SVP" className="text-xs">SVP</SelectItem>
                  <SelectItem value="MESSENGER" className="text-xs">MESSENGER</SelectItem>
                </SelectContent>
              </Select>
            </>
          }
        />

        {/* RESPONSIVE TABLE WRAPPER (Fill Width, horizontal scrollable if needed) */}
        <DataTableShell
          className="w-full"
          footer={
            <TablePagination
              currentPage={currentPage}
              totalItems={filteredData.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={handlePageSizeChange}
              pageSizeOptions={[10, 25, 50, 100]}
            />
          }
        >
          <Table 
            containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-270px)] sm:max-h-[calc(100vh-280px)] min-h-[160px]"
            className={cn("w-full min-w-[700px]", paginatedData.length === 0 && "h-full")}
          >
            <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[50px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-2">No</TableHead>
                <TableHead className="min-w-[160px] text-left text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Nama</TableHead>
                <TableHead className="w-[110px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Jabatan</TableHead>
                <TableHead className="min-w-[180px] text-left text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Username / Email</TableHead>
                <TableHead className="w-[100px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Role</TableHead>
                <TableHead className="w-[110px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Status Akun</TableHead>
                <TableHead className="w-[130px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Terakhir Login</TableHead>
                <TableHead className="w-[140px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-2">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedData.length > 0 ? (
                paginatedData.map((item, index) => {
                  const globalIndex = startIndex + index + 1;
                  return (
                    <TableRow
                      key={item.id}
                      className="hover:bg-muted/30 transition-colors border-b border-border/60 last:border-0 h-10"
                    >
                      <TableCell className="w-[50px] text-center text-xs text-muted-foreground font-mono px-2 py-2 align-middle">
                        {globalIndex}
                      </TableCell>
                      <TableCell className="px-3.5 py-2 text-xs align-middle text-left">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-normal text-foreground/90 truncate">{item.nama}</span>
                          {item.employeeId ? (
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                              ({item.employeeId})
                            </span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground/60 italic shrink-0">
                              (Non-Pegawai)
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="w-[110px] px-3.5 py-2 text-xs text-center align-middle">
                        <Badge status={item.jabatan}>
                          {item.jabatan}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-3.5 py-2 text-xs text-foreground/90 align-middle text-left">
                        {item.email}
                      </TableCell>
                      <TableCell className="w-[100px] px-3.5 py-2 text-xs capitalize text-foreground/80 text-center align-middle">
                        {item.role}
                      </TableCell>
                      <TableCell className="w-[110px] px-3.5 py-2 text-center text-xs align-middle">
                        {getStatusBadge(item.statusAkun)}
                      </TableCell>
                      <TableCell className="w-[130px] px-3.5 py-2 text-xs text-muted-foreground text-center align-middle">
                        {item.terakhirLogin}
                      </TableCell>
                      <TableCell className="w-[140px] px-2 py-1.5 text-center text-xs align-middle">
                        <div className="flex items-center justify-center gap-1">
                          {/* Toggle Status Button */}
                          {item.statusAkun === "Aktif" ? (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => handleOpenDeactivateDialog(item)}
                              className="finance-action-btn h-7 w-7 text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10"
                              aria-label={`Nonaktifkan akun ${item.nama}`}
                              title="Nonaktifkan akun pengguna"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </Button>
                          ) : (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => handleActivateClick(item)}
                              className="finance-action-btn h-7 w-7 text-muted-foreground hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10"
                              aria-label={`Aktifkan akun ${item.nama}`}
                              title="Aktifkan akun pengguna"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                            </Button>
                          )}

                          {/* Reset Password Button */}
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => handleOpenResetDialog(item)}
                            className="finance-action-btn h-7 w-7 text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-500/10"
                            aria-label={`Reset password ${item.nama}`}
                            title="Reset kata sandi menggunakan tanggal lahir (DDMMYYYY)"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </Button>

                          {/* View Detail Button */}
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => handleViewUser(item)}
                            className="finance-action-btn h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted"
                            aria-label={`Lihat rincian akun ${item.nama || item.email || ""}`.trim()}
                            title="Lihat rincian akun"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>

                          {/* Permanent Erasure Button (Administrator Only) */}
                          {isAdministrator && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => handleOpenErasureDialog(item)}
                              className="finance-action-btn h-7 w-7 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                              aria-label={`Hapus permanen akun ${item.nama}`}
                              title="Hapus permanen akun pengguna dan data master"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <DataTableEmptyRow
                  colSpan={8}
                  icon={UserX}
                  title="Data Pengguna Tidak Ditemukan"
                  description={
                    searchTerm
                      ? `Tidak ditemukan akun pengguna yang cocok dengan "${searchTerm}".`
                      : "Belum ada akun pengguna yang terdaftar atau sesuai dengan filter yang dipilih."
                  }
                />
              )}
            </TableBody>
          </Table>
        </DataTableShell>
      </Card>
          )}
        </TabsContent>

        <TabsContent value="customers" className="flex-1 flex flex-col min-h-0 mt-3">
          {customerLoading && customerList.length === 0 ? (
            <Card className="p-8 border border-border/80 bg-card shadow-xs flex-1 flex flex-col items-center justify-center text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
              <p className="text-sm font-medium text-foreground">Memuat daftar pelanggan web...</p>
            </Card>
          ) : customerError && customerList.length === 0 ? (
            <Card className="p-8 border border-red-500/20 bg-red-500/5 shadow-xs flex-1 flex flex-col items-center justify-center text-center">
              <AlertTriangle className="w-8 h-8 text-red-500 mb-2" />
              <p className="text-sm font-semibold">{customerError}</p>
              <Button variant="outline" size="sm" onClick={fetchCustomers} className="mt-3 text-xs h-8">
                Coba Lagi
              </Button>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5 border border-border/80 bg-card shadow-xs flex-1 flex flex-col min-h-0 space-y-3 w-full">
              <DataTableToolbar
                searchValue={custSearch}
                onSearchChange={(val) => {
                  setCustSearch(val);
                  setCustPage(1);
                }}
                searchPlaceholder="Cari ID customer, nama, email, nomor WA, atau kota..."
                showReset={Boolean(custSearch || custTypeFilter !== "all" || custStatusFilter !== "all")}
                onReset={() => {
                  setCustSearch("");
                  setCustTypeFilter("all");
                  setCustStatusFilter("all");
                  setCustPage(1);
                }}
                left={
                  <>
                    <Select
                      value={custTypeFilter}
                      onValueChange={(v) => {
                        setCustTypeFilter(v);
                        setCustPage(1);
                      }}
                    >
                      <SelectTrigger size="sm" className="w-[155px] bg-background border-border h-8 text-xs">
                        <SelectValue placeholder="Semua Tipe" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs">Semua Tipe</SelectItem>
                        <SelectItem value="PERORANGAN" className="text-xs">Perorangan</SelectItem>
                        <SelectItem value="PERUSAHAAN_PT" className="text-xs">Perusahaan / PT</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={custStatusFilter}
                      onValueChange={(v) => {
                        setCustStatusFilter(v);
                        setCustPage(1);
                      }}
                    >
                      <SelectTrigger size="sm" className="w-[150px] bg-background border-border h-8 text-xs">
                        <SelectValue placeholder="Semua Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs">Semua Status</SelectItem>
                        <SelectItem value="AKTIF" className="text-xs">Aktif (Login Web)</SelectItem>
                        <SelectItem value="NONAKTIF" className="text-xs">Nonaktif</SelectItem>
                        <SelectItem value="BELUM_ADA_AKUN" className="text-xs">Belum Punya Akun Web</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                }
              />

              <DataTableShell
                className="w-full"
                footer={
                  <TablePagination
                    currentPage={custPage}
                    totalItems={filteredCustomers.length}
                    itemsPerPage={custPageSize}
                    onPageChange={setCustPage}
                    onItemsPerPageChange={(s) => {
                      setCustPageSize(s);
                      setCustPage(1);
                    }}
                    pageSizeOptions={[10, 25, 50, 100]}
                  />
                }
              >
                <Table
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-270px)] sm:max-h-[calc(100vh-280px)] min-h-[160px]"
                  className={cn("w-full min-w-[760px]", paginatedCustomers.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-[50px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-2">No</TableHead>
                      <TableHead className="min-w-[180px] text-left text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Pelanggan</TableHead>
                      <TableHead className="w-[125px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3">Tipe</TableHead>
                      <TableHead className="min-w-[180px] text-left text-xs h-9 font-medium text-foreground/80 bg-card px-3.5">Email &amp; WhatsApp</TableHead>
                      <TableHead className="min-w-[150px] text-left text-xs h-9 font-medium text-foreground/80 bg-card px-3">Domisili</TableHead>
                      <TableHead className="w-[110px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3">Order / Unit</TableHead>
                      <TableHead className="w-[120px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-3">Status Web</TableHead>
                      <TableHead className="w-[100px] text-center text-xs h-9 font-medium text-foreground/80 bg-card px-2">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedCustomers.length > 0 ? (
                      paginatedCustomers.map((c, idx) => (
                        <TableRow key={c.id} className="hover:bg-muted/30 transition-colors border-b border-border/60 last:border-0 h-10">
                          <TableCell className="w-[50px] text-center text-xs text-muted-foreground font-mono px-2 py-2 align-middle">
                            {custStartIndex + idx + 1}
                          </TableCell>
                          <TableCell className="px-3.5 py-2 text-xs text-left align-middle">
                            <p className="font-normal text-foreground/90">{c.fullName}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">{c.id}</p>
                          </TableCell>
                          <TableCell className="text-center text-xs px-3">
                            <Badge variant={c.customerType === "PERUSAHAAN_PT" ? "info" : "neutral"}>
                              {c.customerType === "PERUSAHAAN_PT" ? "Perusahaan" : "Perorangan"}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-3.5 py-2 text-xs text-left">
                            <p className="font-mono text-[11px] text-foreground">{c.email || "-"}</p>
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3" /> {c.phone || "-"}
                            </p>
                          </TableCell>
                          <TableCell className="px-3 py-2 text-xs text-left text-muted-foreground">
                            {c.kotaKabupaten || c.provinsi ? (
                              <span>{[c.kotaKabupaten, c.provinsi].filter(Boolean).join(", ")}</span>
                            ) : (
                              <span className="italic text-muted-foreground/60">Belum dilengkapi</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center text-xs px-3 font-mono">
                            {c.orderCount} / {c.vehicleCount}
                          </TableCell>
                          <TableCell className="text-center text-xs px-3">
                            <Badge status={c.statusAkun === "AKTIF" ? "Aktif" : c.statusAkun === "NONAKTIF" ? "Nonaktif" : "Pending"}>
                              {c.statusAkun === "BELUM_ADA_AKUN" ? "Offline" : c.statusAkun}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-2 py-1.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              {c.accountId && (
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => handleToggleCustomerStatus(c)}
                                  className={cn(
                                    "h-7 w-7",
                                    c.statusAkun === "AKTIF"
                                      ? "text-muted-foreground hover:text-amber-600 hover:bg-amber-500/10"
                                      : "text-muted-foreground hover:text-emerald-600 hover:bg-emerald-500/10"
                                  )}
                                  title={c.statusAkun === "AKTIF" ? "Nonaktifkan akun web" : "Aktifkan akun web"}
                                >
                                  {c.statusAkun === "AKTIF" ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                                </Button>
                              )}
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                onClick={() => setSelectedCustomer(c)}
                                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted"
                                title="Lihat rincian pelanggan"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <DataTableEmptyRow
                        colSpan={8}
                        icon={Users}
                        title="Belum Ada Pelanggan Cocok"
                        description="Belum ada data pelanggan atau tidak ada hasil sesuai filter pencarian."
                      />
                    )}
                  </TableBody>
                </Table>
              </DataTableShell>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* CONFIRMATION DIALOG: DEACTIVATE ACCOUNT */}
      <AlertDialog open={isDeactivateDialogOpen} onOpenChange={setIsDeactivateDialogOpen}>
        <AlertDialogContent className="border-border sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">Nonaktifkan Akun Pengguna?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Apakah Anda yakin ingin menonaktifkan akun untuk{" "}
              <span className="font-medium text-foreground">{selectedUser?.nama}</span>? Pengguna ini tidak akan dapat login atau
              mengakses sistem sampai diaktifkan kembali. Data karyawan tetap aman dan tidak terhapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel className="h-8 text-xs font-normal">Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeactivate}
              className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white shadow-xs font-medium"
            >
              Nonaktifkan Akun
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* CONFIRMATION DIALOG: RESET PASSWORD (DDMMYYYY Requirement) */}
      <AlertDialog open={isResetPasswordDialogOpen} onOpenChange={setIsResetPasswordDialogOpen}>
        <AlertDialogContent className="border-border sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">Reset Kata Sandi</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground space-y-2">
              <p>
                Apakah Anda yakin ingin mereset kata sandi akun{" "}
                <span className="font-medium text-foreground">{selectedUser?.nama}</span>?
              </p>
              <p className="p-2.5 rounded-lg bg-muted/40 border border-border/60 text-[11px] text-foreground">
                Password akan direset menggunakan tanggal lahir karyawan dengan format{" "}
                <span className="font-mono font-medium text-primary">DDMMYYYY</span>.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel className="h-8 text-xs font-normal">Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmResetPassword}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs font-medium"
            >
              Reset Kata Sandi
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* SUCCESS MODAL: RESET PASSWORD RESULT */}
      <Dialog open={!!resetSuccessData} onOpenChange={(open) => !open && setResetSuccessData(null)}>
        <DialogContent className="border-border sm:max-w-md p-5 bg-card">
          <DialogHeader className="text-center sm:text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <DialogTitle className="text-base font-semibold">Kata Sandi Berhasil Direset</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Kata sandi akun {resetSuccessData?.user.nama} telah direset menggunakan format tanggal lahir karyawan.
            </DialogDescription>
          </DialogHeader>

          {resetSuccessData && (
            <div className="my-3 p-3.5 rounded-lg border border-border/70 bg-muted/20 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-border/50">
                <span className="text-muted-foreground">Nama Pengguna</span>
                <span className="font-medium text-foreground">{resetSuccessData.user.nama}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-border/50">
                <span className="text-muted-foreground">ID Karyawan</span>
                <span className="font-mono text-foreground">{resetSuccessData.user.employeeId || "-"}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-muted-foreground font-medium">Password Baru (DDMMYYYY)</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-sm text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                    {resetSuccessData.newPassword}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCopyPassword}
                    className="h-7 w-7 p-0"
                    title="Salin password"
                  >
                    {copiedPassword ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="sm:justify-center">
            <Button
              size="sm"
              className="w-full h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs font-medium"
              onClick={() => setResetSuccessData(null)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DETAIL MODAL */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="border-border sm:max-w-md p-5 bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Rincian Akun Pengguna</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Informasi data akun dan keterkaitan dengan master Karyawan
            </DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <div className="my-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-border/70 bg-muted/20">
                <div>
                  <p className="text-[11px] text-muted-foreground">ID Akun</p>
                  <p className="font-mono font-medium text-foreground">{selectedUser.id}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">ID Karyawan</p>
                  <p className="font-mono font-medium text-foreground">
                    {selectedUser.employeeId || <span className="text-muted-foreground font-normal italic">Tidak Terhubung (Non-Pegawai)</span>}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Nama Lengkap</p>
                  <p className="font-medium text-foreground">{selectedUser.nama}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Jabatan</p>
                  <p className="text-foreground">{selectedUser.jabatan}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] text-muted-foreground">Username / Email</p>
                  <p className="font-mono text-foreground">{selectedUser.email}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Role Akses</p>
                  <p className="capitalize text-foreground">{selectedUser.role}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Status Akun</p>
                  <div className="mt-0.5">{getStatusBadge(selectedUser.statusAkun)}</div>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] text-muted-foreground">Terakhir Login</p>
                  <p className="font-mono text-foreground">{selectedUser.terakhirLogin}</p>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="w-full h-8 text-xs font-normal"
              onClick={() => setIsViewDialogOpen(false)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CUSTOMER DETAIL MODAL */}
      <Dialog open={!!selectedCustomer} onOpenChange={(open) => !open && setSelectedCustomer(null)}>
        <DialogContent className="border-border sm:max-w-lg p-5 bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Rincian Pelanggan Website</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Data terstruktur dari tabel customers &amp; customer_accounts
            </DialogDescription>
          </DialogHeader>
          {selectedCustomer && (
            <div className="my-2 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg border border-border/70 bg-muted/20">
                <div>
                  <p className="text-[11px] text-muted-foreground">ID Pelanggan / Akun</p>
                  <p className="font-mono font-medium">{selectedCustomer.id} {selectedCustomer.accountId ? `(${selectedCustomer.accountId})` : ""}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Tipe Pelanggan</p>
                  <p className="font-medium">{selectedCustomer.customerType === "PERUSAHAAN_PT" ? "Perusahaan / PT" : "Perorangan"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Nama Lengkap</p>
                  <p className="font-medium">{selectedCustomer.fullName}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Nomor WhatsApp</p>
                  <p className="font-mono">{selectedCustomer.phone}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Email Akun</p>
                  <p className="font-mono">{selectedCustomer.email || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Order / Kendaraan</p>
                  <p className="font-medium">{selectedCustomer.orderCount} order · {selectedCustomer.vehicleCount} kendaraan</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Provinsi</p>
                  <p>{selectedCustomer.provinsi || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Kota / Kabupaten</p>
                  <p>{selectedCustomer.kotaKabupaten || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Kecamatan</p>
                  <p>{selectedCustomer.kecamatan || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Desa / Kelurahan</p>
                  <p>{selectedCustomer.desaKelurahan || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">RT / RW</p>
                  <p>{selectedCustomer.rtRw || "-"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">No. Rumah / Blok</p>
                  <p>{selectedCustomer.noRumah || "-"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] text-muted-foreground">Patokan / Landmark</p>
                  <p>{selectedCustomer.patokan || "-"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] text-muted-foreground">Detail Alamat</p>
                  <p>{selectedCustomer.detailAlamat || "-"}</p>
                </div>
                {selectedCustomer.linkGoogleMaps && (
                  <div className="col-span-2">
                    <a
                      href={selectedCustomer.linkGoogleMaps}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                    >
                      <MapPin className="w-3.5 h-3.5" /> Buka Lokasi Google Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" variant="outline" className="w-full h-8 text-xs" onClick={() => setSelectedCustomer(null)}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PERMANENT ERASURE DIALOG FOR PENGGUNA */}
      <PermanentErasureDialog
        open={isErasureDialogOpen}
        onOpenChange={setIsErasureDialogOpen}
        targetId={selectedUserForErasure?.id || selectedUserForErasure?.employeeId || null}
        targetName={selectedUserForErasure?.nama}
        onErasureSuccess={() => {
          refresh();
        }}
      />
    </div>
  );
}
