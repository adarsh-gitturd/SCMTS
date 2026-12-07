package geofence

import (
	"testing"
	"time"

	"scmts/backend/ranking"
)

func TestTrackerArriveDwellAndRunSec(t *testing.T) {
	stops := []ranking.Stop{
		{ID: 1, Pos: ranking.Point{Lat: 12.968355, Lng: 79.155678}}, // Main Gate
		{ID: 2, Pos: ranking.Point{Lat: 12.970874, Lng: 79.160199}}, // TT
	}
	tr := NewTracker()
	t0 := time.Date(2026, 12, 7, 8, 0, 0, 0, time.UTC)

	// 1. Arrive at Stop 1 (10 m away)
	evs := tr.Step(BusFix{BusID: 1, RouteID: 1, Pos: ranking.Point{Lat: 12.968400, Lng: 79.155678}, Status: "on_route", UpdatedAt: t0}, stops)
	if len(evs) != 1 || evs[0].Kind != "arrive" || evs[0].StopID != 1 || evs[0].RunSec != nil {
		t.Fatalf("step 1 = %+v, want arrive stop 1 with nil RunSec", evs)
	}
	tr.SetArrivalRowID(1, 101)

	// 2. Hysteresis check: 42 m away (between 35 m and 50 m) must NOT depart yet
	evs = tr.Step(BusFix{BusID: 1, RouteID: 1, Pos: ranking.Point{Lat: 12.968735, Lng: 79.155678}, Status: "on_route", UpdatedAt: t0.Add(15 * time.Second)}, stops)
	if len(evs) != 0 {
		t.Fatalf("step 2 (inside hysteresis) = %+v, want none", evs)
	}

	// 3. Depart Stop 1 (> 50 m away) after 25s dwell
	evs = tr.Step(BusFix{BusID: 1, RouteID: 1, Pos: ranking.Point{Lat: 12.969000, Lng: 79.155678}, Status: "on_route", UpdatedAt: t0.Add(25 * time.Second)}, stops)
	if len(evs) != 1 || evs[0].Kind != "depart" || evs[0].RowID != 101 || evs[0].DwellSec == nil || *evs[0].DwellSec != 25 {
		t.Fatalf("step 3 = %+v, want depart row 101 dwell 25s", evs)
	}

	// 4. Duplicate timestamp ignored
	evs = tr.Step(BusFix{BusID: 1, RouteID: 1, Pos: stops[1].Pos, Status: "on_route", UpdatedAt: t0.Add(25 * time.Second)}, stops)
	if len(evs) != 0 {
		t.Fatalf("step 4 (duplicate ts) = %+v, want none", evs)
	}

	// 5. Arrive at Stop 2 110s after departing Stop 1 -> run_sec = 110
	evs = tr.Step(BusFix{BusID: 1, RouteID: 1, Pos: stops[1].Pos, Status: "on_route", UpdatedAt: t0.Add(135 * time.Second)}, stops)
	if len(evs) != 1 || evs[0].Kind != "arrive" || evs[0].StopID != 2 || evs[0].RunSec == nil || *evs[0].RunSec != 110 {
		t.Fatalf("step 5 = %+v, want arrive stop 2 with run_sec=110", evs)
	}
}
