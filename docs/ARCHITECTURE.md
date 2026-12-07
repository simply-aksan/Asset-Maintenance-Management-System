# Asset & Maintenance Management System (CMMS) — System Architecture & Blueprint

Dokumen ini adalah cetak biru teknis untuk membangun **CMMS (Computerized Maintenance Management System)** dengan stack **Go (Backend API)**, **PostgreSQL (Database)**, dan **Next.js + Tailwind CSS (Frontend)**.

---

## 1. Domain & Arsitektur High-Level

```mermaid
flowchart LR
    Client["Next.js Web App\n(Admin / Manager / Technician / Operator)"]
    API["Go REST API (chi + pgx)\nAuth JWT + RBAC + Business Logic"]
    DB[("PostgreSQL\n(MVP: Supabase / Prod: VPS)")]

    Client -->|"HTTP/JSON + Bearer JWT"| API
    API -->|"SQL Transactions (pgxpool)"| DB
```

### Pemisahan Tanggung Jawab (Clean Layering di Go)
- `cmd/api/` — Entry point server HTTP, baca config, buka pool DB, pasang router & graceful shutdown.
- `cmd/migrate/` — Runner migrasi SQL otomatis (melacak file `.sql` yang sudah dijalankan di tabel `schema_migrations`, sehingga tidak butuh `psql` CLI).
- `internal/config/` — Memuat environment variables (`.env`).
- `internal/database/` — Koneksi PostgreSQL (`pgxpool`) dan utilitas migrasi.
- `internal/models/` — Struct domain Go yang memetakan tabel PostgreSQL & payload JSON.
- `internal/middleware/` — CORS, Request Logger, JWT Authentication, dan RBAC (`RequireRoles`).
- `internal/handlers/` — HTTP handlers (validasi input, panggil logic/DB, format response JSON standar).
- `internal/auth/` — Password hashing (`bcrypt`) & pembuatan/verifikasi token JWT.

---

## 2. Role-Based Access Control (RBAC)

| Role | Hak Akses Utama |
| :--- | :--- |
| **`admin`** | Akses penuh: kelola user & role, master lokasi/aset, semua Work Order, inventaris spare part, dan analytics. |
| **`manager`** | Kelola aset, buat jadwal Preventive Maintenance, assign/verifikasi Work Order, kelola spare part, lihat Cost Analytics. |
| **`technician`** | Scan QR aset, lihat Work Order yang ditugaskan, ubah status WO (`in_progress` → `completed`), catat pemakaian spare part & durasi kerja. |
| **`operator`** | Scan QR aset, lihat status & riwayat singkat aset, buat laporan kerusakan lapangan (Corrective Maintenance request). |

---

## 3. Entity Relationship Diagram (ERD — 10 Tabel Inti)

```mermaid
erDiagram
    users ||--o{ work_orders : "requests / assigned_to"
    users ||--o{ work_order_logs : "performs"
    users ||--o{ part_transactions : "performs"
    users ||--o{ asset_meter_readings : "records"

    locations ||--o{ assets : "houses"
    assets ||--o{ asset_meter_readings : "has readings"
    assets ||--o{ maintenance_schedules : "has PM schedule"
    assets ||--o{ work_orders : "undergoes"

    maintenance_schedules ||--o{ work_orders : "generates"
    work_orders ||--o{ work_order_logs : "audit trail"
    work_orders ||--o{ work_order_parts : "consumes"
    spare_parts ||--o{ work_order_parts : "used in"
    spare_parts ||--o{ part_transactions : "stock ledger"
```

### Pemetaan 6 Fitur Utama ke Tabel Database

| Fitur CMMS | Tabel Terkait | Cara Kerja Teknis |
| :--- | :--- | :--- |
| **1. Asset Registry & QR** | `locations`, `assets`, `asset_meter_readings` | Setiap aset punya `asset_code` unik (mis. `EXC-001`) dan `qr_token` (UUID) yang dipetakan ke URL `/assets/qr/{qr_token}`. |
| **2. Preventive & Corrective** | `maintenance_schedules`, `work_orders` | PM berbasis interval hari (`interval_days`) atau jam kerja (`interval_meter`). CM dibuat dari laporan breakdown lapangan (`maintenance_type = 'corrective'`). |
| **3. Work Order Management** | `work_orders`, `work_order_logs` | Lifecycle status: `open` → `assigned` → `in_progress` → `on_hold` → `completed` / `cancelled`. Setiap perubahan status dicatat di `work_order_logs`. |
| **4. Maintenance History** | `work_orders`, `work_order_parts`, `work_order_logs` | Rekam medis aset otomatis terbentuk dari seluruh WO yang terkait `asset_id` beserta suku cadang yang pernah diganti. |
| **5. Spare Parts Tracking** | `spare_parts`, `work_order_parts`, `part_transactions` | Saat spare part dipakai di WO, backend menjalankan **PostgreSQL Transaction (`BEGIN ... COMMIT`)** untuk mencatat `work_order_parts`, memotong `quantity_on_hand`, dan menulis buku besar `part_transactions` secara atomik. |
| **6. Maintenance Cost Analytics** | Agregasi `work_orders` + `work_order_parts` | Total biaya WO = `labor_cost + external_vendor_cost + SUM(work_order_parts.total_cost)`. Dikelompokkan per bulan, per aset, dan PM vs CM. |

---

## 4. Kontrak REST API (`/api/v1`)

### Tahap 2 (Sudah Tersedia di Pondasi)
- `GET /health` — Status server & konektivitas PostgreSQL.
- `POST /api/v1/auth/register` — Registrasi akun baru (user pertama otomatis menjadi `admin`, selanjutnya default `operator`).
- `POST /api/v1/auth/login` — Login email + password, mengembalikan JWT token + profil user.
- `GET /api/v1/auth/me` — Mengambil profil user yang sedang login (Bearer JWT).
- `GET /api/v1/users` — Daftar user (khusus `admin` & `manager`, dipakai untuk assign teknisi).
- `PATCH /api/v1/users/{id}/role` — Ubah role user (khusus `admin`).

### Tahap 3 (Core MVP — Berikutnya)
- `GET/POST /api/v1/locations` — Master lokasi/site operasional.
- `GET/POST/PATCH/DELETE /api/v1/assets` — CRUD Asset Registry + filter status/kategori/lokasi.
- `GET /api/v1/assets/qr/{qrToken}` — Lookup aset cepat dari hasil scan QR.
- `GET /api/v1/assets/{id}/history` — Riwayat lengkap maintenance & spare part aset.
- `POST /api/v1/assets/{id}/meter-readings` — Catat pembacaan *hour meter* / kilometer.
- `GET/POST/PATCH /api/v1/work-orders` — Kelola Work Order (Preventive & Corrective).
- `PATCH /api/v1/work-orders/{id}/status` — Transisi status WO + pencatatan log otomatis.
- `GET/POST/PATCH /api/v1/pm-schedules` — Jadwal Preventive Maintenance & generate WO.

### Tahap 4 (Inventory & Cost Analytics)
- `GET/POST/PATCH /api/v1/spare-parts` — Master suku cadang & alert *low stock*.
- `POST /api/v1/spare-parts/{id}/stock-in` — Tambah stok masuk (*restock*).
- `POST /api/v1/work-orders/{id}/parts` — Catat pemakaian spare part di WO (transaksi atomik).
- `GET /api/v1/analytics/overview` — KPI bulanan (Total Biaya, Downtime, PM vs CM ratio, Top Cost Assets, Monthly Cost Trend).
