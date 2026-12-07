package eta

import (
	"math/rand"
	"path/filepath"
	"strings"
	"testing"
)

func TestTrainPredictAndRoundTrip(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	rushExtra := map[int]float64{8: 4.0, 9: 2.0, 13: 2.0, 17: 5.0, 18: 3.0}

	var samples []Sample
	for i := range 600 {
		routeID := int64((i % 3) + 1)
		hour := 7 + (i % 13)
		weekday := (i % 7) + 1
		status := "on_route"
		if rng.Float64() < 0.2 {
			status = "delayed"
		}
		passengers := 10 + rng.Intn(30)

		delay := rushExtra[hour]
		if routeID == 2 {
			delay += 4.0
		}
		if status == "delayed" {
			delay += 3.0
		}
		delay += rng.NormFloat64() * 0.8

		baseETA := 6.0
		samples = append(samples, Sample{
			RouteID:           routeID,
			StartHour:         hour,
			StartWeekday:      weekday,
			BusStatus:         status,
			Passengers:        passengers,
			PredictedETAMin:   baseETA,
			ActualDurationMin: baseETA + delay,
			DelayMin:          delay,
		})
	}

	m, err := Train(samples, 1.0)
	if err != nil {
		t.Fatalf("Train: %v", err)
	}
	if m.ValMAE >= 1.2 {
		t.Fatalf("ValMAE = %.3f, want < 1.2", m.ValMAE)
	}

	// Rush hour + worse route + delayed should predict much higher ETA than off-peak on_route.
	rushETA, ok := m.PredictETA(Features{
		RouteID: 2, StartHour: 17, StartWeekday: 2, BusStatus: "delayed", Passengers: 35, BaseETAMin: 5,
	})
	if !ok {
		t.Fatal("PredictETA rush returned ok=false")
	}
	calmETA, ok := m.PredictETA(Features{
		RouteID: 1, StartHour: 11, StartWeekday: 2, BusStatus: "on_route", Passengers: 10, BaseETAMin: 5,
	})
	if !ok {
		t.Fatal("PredictETA calm returned ok=false")
	}
	if rushETA <= calmETA+6 {
		t.Errorf("expected rushETA (%d) >> calmETA (%d)", rushETA, calmETA)
	}

	// Unknown route must signal fallback (ok = false).
	if _, ok := m.PredictETA(Features{RouteID: 99, StartHour: 8, StartWeekday: 1, BusStatus: "on_route", Passengers: -1, BaseETAMin: 5}); ok {
		t.Error("expected ok=false for unseen route")
	}

	// Save & load round-trip.
	path := filepath.Join(t.TempDir(), "eta_model.json")
	if err := m.SaveFile(path); err != nil {
		t.Fatalf("SaveFile: %v", err)
	}
	loaded, err := LoadFile(path)
	if err != nil {
		t.Fatalf("LoadFile: %v", err)
	}
	got, ok := loaded.PredictETA(Features{
		RouteID: 2, StartHour: 17, StartWeekday: 2, BusStatus: "delayed", Passengers: 35, BaseETAMin: 5,
	})
	if !ok || got != rushETA {
		t.Errorf("loaded model predicted (%d, %v), want (%d, true)", got, ok, rushETA)
	}
}

func TestReadCSV(t *testing.T) {
	raw := strings.Join([]string{
		strings.Join(CSVHeader, ","),
		"1,1,5,8,1,on_route,22,6,10.5,4.5",
		"2,6,8,17,5,delayed,,8,15.0,7.0",
		"bad,row",
	}, "\n")

	samples, err := ReadCSV(strings.NewReader(raw))
	if err != nil {
		t.Fatalf("ReadCSV: %v", err)
	}
	if len(samples) != 2 {
		t.Fatalf("got %d samples, want 2", len(samples))
	}
	if samples[0].Passengers != 22 || samples[1].Passengers != -1 {
		t.Errorf("unexpected passengers: %+v", samples)
	}
}
