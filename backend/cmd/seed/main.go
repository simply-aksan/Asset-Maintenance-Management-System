package main

import (
	"context"
	"log"
	"time"

	"github.com/cmms/backend/internal/auth"
	"github.com/cmms/backend/internal/config"
	"github.com/cmms/backend/internal/database"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	ctx := context.Background()
	pool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()

	if err := database.RunMigrations(ctx, pool); err != nil {
		log.Fatalf("run migrations: %v", err)
	}

	if err := seedData(ctx, pool); err != nil {
		log.Fatalf("seed failed: %v", err)
	}

	log.Println("[seed] CMMS realistic industrial seed data is ready!")
	log.Println("[seed] Demo accounts (password: password123):")
	log.Println("       - admin@corecmms.local     (Admin)")
	log.Println("       - manager@corecmms.local   (Manager)")
	log.Println("       - tech@corecmms.local      (Technician)")
	log.Println("       - operator@corecmms.local  (Operator)")
}

func seedData(ctx context.Context, pool *pgxpool.Pool) error {
	passHash, err := auth.HashPassword("password123")
	if err != nil {
		return err
	}

	users := []struct {
		name, email, role, dept string
	}{
		{"Hendra Wijaya", "admin@corecmms.local", "admin", "Plant Operations"},
		{"Budi Santoso", "manager@corecmms.local", "manager", "Heavy Maintenance"},
		{"Rizky Pratama", "tech@corecmms.local", "technician", "Hydraulic & Engine"},
		{"Agus Saputra", "operator@corecmms.local", "operator", "Pit North Fleet"},
	}

	userIDs := map[string]string{}
	for _, u := range users {
		var id string
		err := pool.QueryRow(ctx, `
			INSERT INTO users (full_name, email, password_hash, role, department)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
			RETURNING id
		`, u.name, u.email, passHash, u.role, u.dept).Scan(&id)
		if err != nil {
			return err
		}
		userIDs[u.role] = id
	}

	locations := []struct {
		code, name, area, desc string
	}{
		{"PIT-N", "Pit North Extraction", "Zone A — Mining Pit", "Active coal extraction benches and haul road access"},
		{"WKS-01", "Central Heavy Workshop", "Zone B — Maintenance Bay", "Main overhaul bays for excavators, dozers, and haul trucks"},
		{"CRU-02", "Crusher Plant Line 2", "Zone C — Processing", "Primary jaw crusher and conveyor transfer station"},
		{"PWR-01", "Main Power House", "Zone D — Utilities", "Primary diesel generator sets and switchgear"},
	}

	locIDs := map[string]string{}
	for _, l := range locations {
		var id string
		err := pool.QueryRow(ctx, `
			INSERT INTO locations (code, name, site_area, description)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
			RETURNING id
		`, l.code, l.name, l.area, l.desc).Scan(&id)
		if err != nil {
			return err
		}
		locIDs[l.code] = id
	}

	assets := []struct {
		code, name, category, mfr, model, sn, locCode, status, crit, unit string
		meter, cost                                                       float64
	}{
		{"EXC-001", "Excavator CAT 320D2", "heavy_equipment", "Caterpillar", "320D2 GC", "CAT320D-88421", "PIT-N", "under_maintenance", "critical", "hours", 4820, 2150000000},
		{"HTK-014", "Haul Truck Komatsu HD785", "heavy_equipment", "Komatsu", "HD785-7", "KMT785-30914", "PIT-N", "operational", "critical", "hours", 6140, 8400000000},
		{"BDZ-007", "Bulldozer Komatsu D85ESS", "heavy_equipment", "Komatsu", "D85ESS-2", "KMT85-11407", "WKS-01", "down", "high", "hours", 5390, 3200000000},
		{"GEN-003", "Generator Cummins 500kVA", "electrical", "Cummins", "C550D5", "CMN500-99103", "PWR-01", "operational", "critical", "hours", 2910, 980000000},
		{"PMP-021", "Dewatering Pump Multiflo", "machinery", "Weir Multiflo", "MF-420EX", "WIR420-5521", "PIT-N", "operational", "high", "hours", 3475, 640000000},
		{"CRU-002", "Primary Jaw Crusher C120", "facility", "Metso Outotec", "Nordberg C120", "MTS120-7742", "CRU-02", "operational", "critical", "hours", 7890, 4750000000},
	}

	assetIDs := map[string]string{}
	for _, a := range assets {
		var id string
		err := pool.QueryRow(ctx, `
			INSERT INTO assets (
				asset_code, name, category, manufacturer, model, serial_number,
				location_id, status, criticality, purchase_cost, meter_unit, current_meter
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (asset_code) DO UPDATE SET name = EXCLUDED.name
			RETURNING id
		`, a.code, a.name, a.category, a.mfr, a.model, a.sn, locIDs[a.locCode], a.status, a.crit, a.cost, a.unit, a.meter).Scan(&id)
		if err != nil {
			return err
		}
		assetIDs[a.code] = id
	}

	// Only seed schedules & work orders if work_orders is empty (idempotent)
	var existingWO int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM work_orders`).Scan(&existingWO); err != nil {
		return err
	}
	if existingWO > 0 {
		return nil
	}

	now := time.Now().UTC()
	schedules := []struct {
		assetCode, title, desc, trigger, prio string
		days                                  int
		meterInt, nextMeter                   float64
		dueOffsetDays                         int
	}{
		{"EXC-001", "PM 250-Hour Engine & Hydraulic Filter", "Replace engine oil, primary fuel filter, and inspect boom cylinder seals.", "both", "high", 14, 250, 5000, 2},
		{"HTK-014", "PM 500-Hour Transmission & Brake Check", "Inspect wet disc brakes, differential oil sample, and wheel lug torque.", "meter_based", "critical", 30, 500, 6250, 5},
		{"GEN-003", "Monthly 500kVA Load Bank & Coolant Test", "Run 1-hour load test at 75%, verify AVR voltage and coolant inhibitor.", "time_based", "high", 30, 0, 0, -1},
		{"CRU-002", "Weekly Jaw Plate & Belt Tension Audit", "Measure manganese jaw liner wear and check V-belt alignment.", "time_based", "medium", 7, 0, 0, 1},
	}

	for _, s := range schedules {
		dueAt := now.AddDate(0, 0, s.dueOffsetDays)
		var intervalMeter *float64
		var nextDueMeter *float64
		if s.meterInt > 0 {
			m := s.meterInt
			nm := s.nextMeter
			intervalMeter = &m
			nextDueMeter = &nm
		}
		_, err := pool.Exec(ctx, `
			INSERT INTO maintenance_schedules (
				asset_id, title, description, trigger_type,
				interval_days, interval_meter, next_due_at, next_due_meter,
				default_priority, estimated_duration_minutes, assigned_to
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 120, $10)
		`, assetIDs[s.assetCode], s.title, s.desc, s.trigger, s.days, intervalMeter, dueAt, nextDueMeter, s.prio, userIDs["technician"])
		if err != nil {
			return err
		}
	}

	workOrders := []struct {
		woNum, assetCode, title, desc, mType, prio, status, failCode, rootCause, resNotes string
		downtime                                                                          int
		laborHrs, laborCost                                                               float64
		completed                                                                         bool
	}{
		{"WO-2026-0001", "BDZ-007", "Final Drive Hydraulic Seal Blowout", "Heavy oil leak reported near right track final drive during pit grading.", "corrective", "critical", "open", "HYD-SEAL", "", "", 180, 0, 0, false},
		{"WO-2026-0002", "EXC-001", "Boom Cylinder Hose Replacement", "High-pressure hydraulic hose weeping at main boom elbow joint.", "corrective", "high", "in_progress", "HYD-HOSE", "Fatigue crack on crimped fitting", "", 95, 3.5, 875000, false},
		{"WO-2026-0003", "GEN-003", "[PM] Monthly 500kVA Load Bank & Coolant Test", "Scheduled preventive load test and oil sampling.", "preventive", "high", "assigned", "", "", "", 0, 0, 0, false},
		{"WO-2026-0004", "PMP-021", "Suction Strainer Cleaning & Impeller Check", "Flow rate dropped 15% after heavy rainfall silt buildup.", "inspection", "medium", "open", "FLOW-LOW", "", "", 0, 0, 0, false},
		{"WO-2026-0005", "HTK-014", "PM 500-Hour Transmission Oil & Filter Service", "Completed 500-hour scheduled PM service; oil sample sent to lab.", "preventive", "high", "completed", "", "Scheduled interval reached", "Replaced transmission oil, dual filters, and verified zero leaks.", 120, 4.0, 1100000, true},
		{"WO-2026-0006", "CRU-002", "Conveyor Belt Alignment & Roller Swap", "Replaced 2 seized return idlers on discharge conveyor.", "corrective", "medium", "completed", "MECH-BRG", "Bearing dust ingress", "Installed sealed heavy-duty idlers and re-tracked belt.", 65, 2.5, 625000, true},
	}

	for _, wo := range workOrders {
		var completedAt *time.Time
		var startedAt *time.Time
		if wo.completed {
			s := now.Add(-48 * time.Hour)
			c := now.Add(-44 * time.Hour)
			startedAt = &s
			completedAt = &c
		} else if wo.status == "in_progress" {
			s := now.Add(-2 * time.Hour)
			startedAt = &s
		}

		var woID string
		err := pool.QueryRow(ctx, `
			INSERT INTO work_orders (
				wo_number, asset_id, title, description, maintenance_type, priority, status,
				requested_by, assigned_to, scheduled_date, started_at, completed_at,
				downtime_minutes, labor_hours, labor_cost, failure_code, root_cause, resolution_notes
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
			RETURNING id
		`,
			wo.woNum, assetIDs[wo.assetCode], wo.title, wo.desc, wo.mType, wo.prio, wo.status,
			userIDs["operator"], userIDs["technician"], now, startedAt, completedAt,
			wo.downtime, wo.laborHrs, wo.laborCost, wo.failCode, wo.rootCause, wo.resNotes,
		).Scan(&woID)
		if err != nil {
			return err
		}

		_, err = pool.Exec(ctx, `
			INSERT INTO work_order_logs (work_order_id, actor_id, action, old_status, new_status, notes)
			VALUES ($1, $2, 'created', '', $3, $4)
		`, woID, userIDs["manager"], wo.status, "Seeded work order "+wo.woNum)
		if err != nil {
			return err
		}
	}

	return nil
}
