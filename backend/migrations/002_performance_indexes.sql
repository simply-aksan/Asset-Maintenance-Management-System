-- 002_performance_indexes.sql
-- Composite indexes tuned for sub-5ms CMMS dashboard, filtering, and cost analytics queries

CREATE INDEX IF NOT EXISTS idx_assets_status_updated
    ON assets (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_wo_status_priority_created
    ON work_orders (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wo_active_asset
    ON work_orders (asset_id)
    WHERE status IN ('open', 'assigned', 'in_progress', 'on_hold');

CREATE INDEX IF NOT EXISTS idx_wo_not_cancelled_dates
    ON work_orders (completed_at, reported_at)
    WHERE status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_pm_active_due
    ON maintenance_schedules (is_active, next_due_at ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_part_tx_created_desc
    ON part_transactions (created_at DESC);
