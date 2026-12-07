-- 001_initial_schema.sql
-- Full relational schema for Asset & Maintenance Management System (CMMS)
-- Compatible with PostgreSQL 15+ (Supabase & self-hosted VPS PostgreSQL)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. USERS & RBAC
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'operator'
        CHECK (role IN ('admin', 'manager', 'technician', 'operator')),
    department VARCHAR(100) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ============================================================================
-- 2. LOCATIONS / SITES
-- ============================================================================
CREATE TABLE IF NOT EXISTS locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(140) NOT NULL,
    site_area VARCHAR(140) NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. ASSETS (REGISTRY & QR IDENTIFICATION)
-- ============================================================================
CREATE TABLE IF NOT EXISTS assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_code VARCHAR(50) NOT NULL UNIQUE,
    qr_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    name VARCHAR(160) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'machinery'
        CHECK (category IN ('heavy_equipment', 'machinery', 'vehicle', 'facility', 'electrical', 'other')),
    manufacturer VARCHAR(100) NOT NULL DEFAULT '',
    model VARCHAR(100) NOT NULL DEFAULT '',
    serial_number VARCHAR(100) NOT NULL DEFAULT '',
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'operational'
        CHECK (status IN ('operational', 'under_maintenance', 'down', 'retired')),
    criticality VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (criticality IN ('low', 'medium', 'high', 'critical')),
    purchase_date DATE,
    purchase_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (purchase_cost >= 0),
    meter_unit VARCHAR(20) NOT NULL DEFAULT 'hours'
        CHECK (meter_unit IN ('hours', 'km', 'cycles', 'none')),
    current_meter NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (current_meter >= 0),
    specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assets_location_id ON assets(location_id);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category);
CREATE INDEX IF NOT EXISTS idx_assets_qr_token ON assets(qr_token);

-- ============================================================================
-- 4. ASSET METER READINGS (HOUR METER / KM LOGS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS asset_meter_readings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    reading_value NUMERIC(12, 2) NOT NULL CHECK (reading_value >= 0),
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_meter_readings_asset_id ON asset_meter_readings(asset_id, recorded_at DESC);

-- ============================================================================
-- 5. PREVENTIVE MAINTENANCE SCHEDULES
-- ============================================================================
CREATE TABLE IF NOT EXISTS maintenance_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    title VARCHAR(180) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    trigger_type VARCHAR(20) NOT NULL DEFAULT 'time_based'
        CHECK (trigger_type IN ('time_based', 'meter_based', 'both')),
    interval_days INT CHECK (interval_days IS NULL OR interval_days > 0),
    interval_meter NUMERIC(12, 2) CHECK (interval_meter IS NULL OR interval_meter > 0),
    last_completed_at TIMESTAMPTZ,
    next_due_at TIMESTAMPTZ,
    last_meter_value NUMERIC(12, 2),
    next_due_meter NUMERIC(12, 2),
    default_priority VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (default_priority IN ('low', 'medium', 'high', 'critical')),
    estimated_duration_minutes INT NOT NULL DEFAULT 60 CHECK (estimated_duration_minutes > 0),
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pm_schedules_asset_id ON maintenance_schedules(asset_id);
CREATE INDEX IF NOT EXISTS idx_pm_schedules_next_due_at ON maintenance_schedules(next_due_at) WHERE is_active = TRUE;

-- ============================================================================
-- 6. WORK ORDERS (PREVENTIVE & CORRECTIVE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS work_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wo_number VARCHAR(40) NOT NULL UNIQUE,
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
    schedule_id UUID REFERENCES maintenance_schedules(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    maintenance_type VARCHAR(20) NOT NULL DEFAULT 'corrective'
        CHECK (maintenance_type IN ('preventive', 'corrective', 'inspection')),
    priority VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status VARCHAR(20) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'assigned', 'in_progress', 'on_hold', 'completed', 'cancelled')),
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    scheduled_date TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    downtime_minutes INT NOT NULL DEFAULT 0 CHECK (downtime_minutes >= 0),
    labor_hours NUMERIC(8, 2) NOT NULL DEFAULT 0 CHECK (labor_hours >= 0),
    labor_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (labor_cost >= 0),
    external_vendor_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (external_vendor_cost >= 0),
    failure_code VARCHAR(60) NOT NULL DEFAULT '',
    root_cause TEXT NOT NULL DEFAULT '',
    resolution_notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_orders_asset_id ON work_orders(asset_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_status ON work_orders(status);
CREATE INDEX IF NOT EXISTS idx_work_orders_assigned_to ON work_orders(assigned_to);
CREATE INDEX IF NOT EXISTS idx_work_orders_type_created ON work_orders(maintenance_type, created_at DESC);

-- ============================================================================
-- 7. WORK ORDER AUDIT LOGS (MAINTENANCE HISTORY TIMELINE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS work_order_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(40) NOT NULL,
    old_status VARCHAR(20) NOT NULL DEFAULT '',
    new_status VARCHAR(20) NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wo_logs_wo_id ON work_order_logs(work_order_id, created_at ASC);

-- ============================================================================
-- 8. SPARE PARTS INVENTORY MASTER
-- ============================================================================
CREATE TABLE IF NOT EXISTS spare_parts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    part_number VARCHAR(60) NOT NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'general',
    unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
    quantity_on_hand NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    min_stock_level NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (min_stock_level >= 0),
    unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    storage_location VARCHAR(120) NOT NULL DEFAULT '',
    supplier_name VARCHAR(140) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spare_parts_low_stock ON spare_parts(quantity_on_hand, min_stock_level);

-- ============================================================================
-- 9. WORK ORDER PARTS (PARTS CONSUMED PER WORK ORDER)
-- ============================================================================
CREATE TABLE IF NOT EXISTS work_order_parts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
    spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
    quantity_used NUMERIC(12, 2) NOT NULL CHECK (quantity_used > 0),
    unit_cost_snapshot NUMERIC(14, 2) NOT NULL CHECK (unit_cost_snapshot >= 0),
    total_cost NUMERIC(14, 2) GENERATED ALWAYS AS (quantity_used * unit_cost_snapshot) STORED,
    added_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wo_parts_wo_id ON work_order_parts(work_order_id);
CREATE INDEX IF NOT EXISTS idx_wo_parts_spare_part_id ON work_order_parts(spare_part_id);

-- ============================================================================
-- 10. PART TRANSACTIONS (INVENTORY LEDGER)
-- ============================================================================
CREATE TABLE IF NOT EXISTS part_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
    work_order_id UUID REFERENCES work_orders(id) ON DELETE SET NULL,
    transaction_type VARCHAR(20) NOT NULL
        CHECK (transaction_type IN ('stock_in', 'stock_out', 'adjustment')),
    quantity_delta NUMERIC(12, 2) NOT NULL,
    unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    notes TEXT NOT NULL DEFAULT '',
    performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_part_tx_part_id ON part_transactions(spare_part_id, created_at DESC);

-- ============================================================================
-- HELPER TRIGGER FOR AUTOMATIC updated_at TIMESTAMPS
-- ============================================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_locations_updated_at ON locations;
CREATE TRIGGER trg_locations_updated_at BEFORE UPDATE ON locations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_assets_updated_at ON assets;
CREATE TRIGGER trg_assets_updated_at BEFORE UPDATE ON assets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_pm_schedules_updated_at ON maintenance_schedules;
CREATE TRIGGER trg_pm_schedules_updated_at BEFORE UPDATE ON maintenance_schedules FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_work_orders_updated_at ON work_orders;
CREATE TRIGGER trg_work_orders_updated_at BEFORE UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_spare_parts_updated_at ON spare_parts;
CREATE TRIGGER trg_spare_parts_updated_at BEFORE UPDATE ON spare_parts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
