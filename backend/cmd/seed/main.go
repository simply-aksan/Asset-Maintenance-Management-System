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

	log.Println("[seed] CMMS realistic industrial seed data (Tahap 3 + Tahap 4) is ready!")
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

	now := time.Now().UTC()

	// Seed PM schedules if empty
	var existingSched int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM maintenance_schedules`).Scan(&existingSched)
	if existingSched == 0 {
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
	}

	// Seed Spare Parts Inventory (idempotent by part_number)
	partsData := []struct {
		pn, name, cat, unit, bin, supplier string
		qty, minQty, unitCost              float64
	}{
		{"HYD-4SP-100", "Hydraulic Hose Assembly 1\" 4SP", "hydraulic", "pcs", "Rack A-02", "Parker Hannifin ID", 3, 5, 1850000},
		{"CAT-1R1808", "CAT 1R-1808 Heavy Duty Oil Filter", "filters", "pcs", "Rack B-01", "Trakindo Utama", 18, 8, 420000},
		{"KMT-SEAL-FD85", "Final Drive Duo-Cone Seal Kit D85", "hydraulic", "set", "Rack A-05", "United Tractors", 2, 3, 6750000},
		{"CONV-IDL-120", "Heavy-Duty Return Idler Roller", "mechanical", "pcs", "Yard C-11", "Metso Parts Center", 14, 6, 1250000},
		{"OIL-15W40-DR", "SAE 15W-40 Diesel Engine Oil", "lubricants", "liter", "Lube Bay 01", "Pertamina Lubricants", 240, 100, 68000},
		{"FLT-FS19765", "Cummins Fuel Water Separator", "filters", "pcs", "Rack B-04", "Cummins Indonesia", 4, 5, 510000},
	}

	partIDs := map[string]string{}
	partCosts := map[string]float64{}
	var existingPartTx int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM part_transactions`).Scan(&existingPartTx)

	for _, p := range partsData {
		var id string
		err := pool.QueryRow(ctx, `
			INSERT INTO spare_parts (
				part_number, name, category, unit,
				quantity_on_hand, min_stock_level, unit_cost,
				storage_location, supplier_name
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (part_number) DO UPDATE SET name = EXCLUDED.name
			RETURNING id
		`, p.pn, p.name, p.cat, p.unit, p.qty, p.minQty, p.unitCost, p.bin, p.supplier).Scan(&id)
		if err != nil {
			return err
		}
		partIDs[p.pn] = id
		partCosts[p.pn] = p.unitCost

		if existingPartTx == 0 {
			_, _ = pool.Exec(ctx, `
				INSERT INTO part_transactions (spare_part_id, transaction_type, quantity_delta, unit_cost, notes, performed_by, created_at)
				VALUES ($1, 'stock_in', $2, $3, 'Initial warehouse stock count', $4, $5)
			`, id, p.qty, p.unitCost, userIDs["manager"], now.AddDate(0, -3, 0))
		}
	}

	// Seed current & historical Work Orders (idempotent by wo_number)
	workOrders := []struct {
		woNum, assetCode, title, desc, mType, prio, status, failCode, rootCause, resNotes string
		downtime                                                                          int
		laborHrs, laborCost, vendorCost                                                   float64
		monthsAgo                                                                         int
		completed                                                                         bool
	}{
		{"WO-2026-0001", "BDZ-007", "Final Drive Hydraulic Seal Blowout", "Heavy oil leak reported near right track final drive during pit grading.", "corrective", "critical", "open", "HYD-SEAL", "", "", 180, 0, 0, 0, 0, false},
		{"WO-2026-0002", "EXC-001", "Boom Cylinder Hose Replacement", "High-pressure hydraulic hose weeping at main boom elbow joint.", "corrective", "high", "in_progress", "HYD-HOSE", "Fatigue crack on crimped fitting", "", 95, 3.5, 875000, 0, 0, false},
		{"WO-2026-0003", "GEN-003", "[PM] Monthly 500kVA Load Bank & Coolant Test", "Scheduled preventive load test and oil sampling.", "preventive", "high", "assigned", "", "", "", 0, 0, 0, 0, 0, false},
		{"WO-2026-0004", "PMP-021", "Suction Strainer Cleaning & Impeller Check", "Flow rate dropped 15% after heavy rainfall silt buildup.", "inspection", "medium", "open", "FLOW-LOW", "", "", 0, 0, 0, 0, 0, false},
		{"WO-2026-0005", "HTK-014", "PM 500-Hour Transmission Oil & Filter Service", "Completed 500-hour scheduled PM service; oil sample sent to lab.", "preventive", "high", "completed", "", "Scheduled interval reached", "Replaced transmission oil, dual filters, and verified zero leaks.", 120, 4.0, 1100000, 0, 0, true},
		{"WO-2026-0006", "CRU-002", "Conveyor Belt Alignment & Roller Swap", "Replaced 2 seized return idlers on discharge conveyor.", "corrective", "medium", "completed", "MECH-BRG", "Bearing dust ingress", "Installed sealed heavy-duty idlers and re-tracked belt.", 65, 2.5, 625000, 450000, 0, true},
		// Historical completed work orders for rich 6-month cost analytics trend
		{"WO-2026-H001", "HTK-014", "Hydraulic Steering Pump Overhaul", "Pressure drop on steering circuit during full payload haul.", "corrective", "critical", "completed", "HYD-PUMP", "Worn vane cartridge", "Overhauled steering pump with OEM seal kit and flushed circuit.", 320, 8.0, 2400000, 3500000, 1, true},
		{"WO-2026-H002", "EXC-001", "[PM] 250-Hour Engine Oil & Filter Service", "Routine preventive oil and dual filter replacement.", "preventive", "medium", "completed", "", "Scheduled 250h PM", "Changed 40L 15W-40 oil and 2 oil filters.", 90, 3.0, 750000, 0, 1, true},
		{"WO-2026-H003", "CRU-002", "Manganese Jaw Liner & Idler Refresh", "Scheduled quarterly wear liner inspection and roller swap.", "preventive", "high", "completed", "", "Planned wear threshold", "Replaced 4 worn rollers and re-shimmed jaw plate.", 210, 6.5, 1950000, 2200000, 2, true},
		{"WO-2026-H004", "GEN-003", "Fuel Injector & Water Separator Replacement", "Engine hunting under 70% generator load.", "corrective", "high", "completed", "FUEL-SYS", "Contaminated diesel tank batch", "Replaced dual fuel separators and recalibrated governor.", 150, 4.5, 1350000, 1400000, 3, true},
		{"WO-2026-H005", "BDZ-007", "Track Tensioner & Ripper Hose Rebuild", "Replaced weeping high-pressure hoses on rear ripper manifold.", "corrective", "high", "completed", "HYD-HOSE", "Abrasion wear from rock debris", "Installed 2 new 4SP hoses with spiral guards.", 195, 5.0, 1500000, 950000, 4, true},
	}

	woIDs := map[string]string{}
	for _, wo := range workOrders {
		refTime := now.AddDate(0, -wo.monthsAgo, 0)
		var startedAt, completedAt *time.Time
		if wo.completed {
			s := refTime.Add(-6 * time.Hour)
			c := refTime.Add(-2 * time.Hour)
			startedAt = &s
			completedAt = &c
		} else if wo.status == "in_progress" {
			s := now.Add(-2 * time.Hour)
			startedAt = &s
		}

		var id string
		err := pool.QueryRow(ctx, `
			INSERT INTO work_orders (
				wo_number, asset_id, title, description, maintenance_type, priority, status,
				requested_by, assigned_to, reported_at, scheduled_date, started_at, completed_at,
				downtime_minutes, labor_hours, labor_cost, external_vendor_cost,
				failure_code, root_cause, resolution_notes, created_at
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $10)
			ON CONFLICT (wo_number) DO UPDATE SET external_vendor_cost = EXCLUDED.external_vendor_cost
			RETURNING id
		`,
			wo.woNum, assetIDs[wo.assetCode], wo.title, wo.desc, wo.mType, wo.prio, wo.status,
			userIDs["operator"], userIDs["technician"], refTime, startedAt, completedAt,
			wo.downtime, wo.laborHrs, wo.laborCost, wo.vendorCost,
			wo.failCode, wo.rootCause, wo.resNotes,
		).Scan(&id)
		if err != nil {
			return err
		}
		woIDs[wo.woNum] = id

		var logCount int
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM work_order_logs WHERE work_order_id = $1`, id).Scan(&logCount)
		if logCount == 0 {
			_, _ = pool.Exec(ctx, `
				INSERT INTO work_order_logs (work_order_id, actor_id, action, old_status, new_status, notes, created_at)
				VALUES ($1, $2, 'created', '', $3, $4, $5)
			`, id, userIDs["manager"], wo.status, "Work order "+wo.woNum+" initialized", refTime)
		}
	}

	// Seed work_order_parts & stock_out ledger if work_order_parts is empty
	var existingWOParts int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM work_order_parts`).Scan(&existingWOParts)
	if existingWOParts == 0 {
		consumptions := []struct {
			woNum, partNum string
			qty            float64
			monthsAgo      int
		}{
			{"WO-2026-0002", "HYD-4SP-100", 2, 0},
			{"WO-2026-0005", "CAT-1R1808", 2, 0},
			{"WO-2026-0005", "OIL-15W40-DR", 45, 0},
			{"WO-2026-0006", "CONV-IDL-120", 2, 0},
			{"WO-2026-H001", "KMT-SEAL-FD85", 1, 1},
			{"WO-2026-H001", "OIL-15W40-DR", 30, 1},
			{"WO-2026-H002", "CAT-1R1808", 2, 1},
			{"WO-2026-H002", "OIL-15W40-DR", 40, 1},
			{"WO-2026-H003", "CONV-IDL-120", 4, 2},
			{"WO-2026-H004", "FLT-FS19765", 2, 3},
			{"WO-2026-H005", "HYD-4SP-100", 2, 4},
		}

		for _, c := range consumptions {
			ts := now.AddDate(0, -c.monthsAgo, 0)
			cost := partCosts[c.partNum]
			_, err := pool.Exec(ctx, `
				INSERT INTO work_order_parts (work_order_id, spare_part_id, quantity_used, unit_cost_snapshot, added_by, created_at)
				VALUES ($1, $2, $3, $4, $5, $6)
			`, woIDs[c.woNum], partIDs[c.partNum], c.qty, cost, userIDs["technician"], ts)
			if err != nil {
				return err
			}
			_, err = pool.Exec(ctx, `
				INSERT INTO part_transactions (spare_part_id, work_order_id, transaction_type, quantity_delta, unit_cost, notes, performed_by, created_at)
				VALUES ($1, $2, 'stock_out', $3, $4, $5, $6, $7)
			`, partIDs[c.partNum], woIDs[c.woNum], -c.qty, cost, "Consumed on "+c.woNum, userIDs["technician"], ts)
			if err != nil {
				return err
			}
		}
	}

	return nil
}
