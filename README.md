# Asset & Maintenance Management System (CMMS)

Sistem manajemen aset, alat berat, mesin, fasilitas, jadwal perawatan (*preventive & corrective*), *work order*, inventaris *spare parts*, dan analitik biaya perawatan.

## Tech Stack
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + Lucide Icons
- **Backend:** Go (`chi/v5`, `pgx/v5`, JWT Auth + RBAC, embedded SQL migrations)
- **Database:** PostgreSQL 15+ (MVP: Supabase / Local PostgreSQL → Production: VPS + Docker)

## Struktur Folder
```text
├── docs/
│   └── ARCHITECTURE.md          # Cetak biru arsitektur, ERD 10 tabel, RBAC, & kontrak REST API
├── backend/                     # Go REST API
│   ├── cmd/api/                 # Entrypoint server HTTP
│   ├── cmd/migrate/             # CLI runner migrasi SQL
│   ├── internal/                # config, database, auth, middleware, models, handlers, response
│   ├── migrations/              # Skema SQL PostgreSQL (embedded ke binary Go)
│   └── Dockerfile               # Multi-stage build untuk VPS
├── frontend/                    # Next.js App Router Web App
│   └── src/                     # App shell, Auth flow, UI primitives, API client
└── docker-compose.yml           # Template stack lokal & produksi VPS
```

## Cara Menjalankan (Local Development)

### 1. Siapkan Database PostgreSQL
Pilih salah satu:
- **Opsi A (Supabase Free Tier — direkomendasikan untuk MVP):** Buat project di Supabase → salin *Connection String (URI)* dari Project Settings → Database.
- **Opsi B (PostgreSQL Lokal):** Buat database bernama `cmms_db` di PostgreSQL lokalmu.

### 2. Jalankan Backend (Go)
```powershell
cd backend
Copy-Item .env.example .env
# Edit backend/.env dan isi DATABASE_URL

go run ./cmd/api
```
Saat server dijalankan dengan `AUTO_MIGRATE=true`, seluruh 10 tabel PostgreSQL otomatis dibuat. Kamu juga bisa menjalankan migrasi secara terpisah lewat:
```powershell
go run ./cmd/migrate
```

### 3. Jalankan Frontend (Next.js)
```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```
Buka `http://localhost:3000` di browser. User pertama yang mendaftar lewat `/register` otomatis mendapatkan role **`admin`**.
