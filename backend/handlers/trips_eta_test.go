package handlers

import (
	"testing"

	"scmts/backend/eta"
	"scmts/backend/ranking"
)

func TestRefineRecommendationsAndFallback(t *testing.T) {
	// Train a tiny model where route 1 has +5 min delay and route 2 is unseen (fallback).
	var samples []eta.Sample
	for i := range 30 {
		samples = append(samples, eta.Sample{
			RouteID:           1,
			StartHour:         8,
			StartWeekday:      1,
			BusStatus:         "delayed",
			Passengers:        -1,
			PredictedETAMin:   5,
			ActualDurationMin: 10 + float64(i%2)*0.1,
			DelayMin:          5 + float64(i%2)*0.1,
		})
	}
	model, err := eta.Train(samples, 0.1)
	if err != nil {
		t.Fatalf("Train: %v", err)
	}

	recs := []ranking.Recommendation{
		{BusID: 1, RouteID: 1, BoardStopID: 1, DistanceM: 500, EtaMinutes: 4, EtaSource: "rule", Rank: 1},
		{BusID: 2, RouteID: 2, BoardStopID: 1, DistanceM: 800, EtaMinutes: 6, EtaSource: "rule", Rank: 2},
	}
	buses := []ranking.Bus{
		{ID: 1, RouteID: 1, Status: "delayed"},
		{ID: 2, RouteID: 2, Status: "on_route"},
	}

	got := refineRecommendations(model, nil, recs, buses, 8, 1)

	// Bus 1 gets ML ETA ~9 min (4 + ~5), Bus 2 falls back to rule ETA 6 min -> Bus 2 becomes rank 1.
	if got[0].BusID != 2 || got[0].EtaSource != "rule" || got[0].EtaMinutes != 6 || got[0].Rank != 1 {
		t.Fatalf("rank 1 = %+v, want Bus 2 rule ETA 6", got[0])
	}
	if got[1].BusID != 1 || got[1].EtaSource != "ml" || got[1].EtaMinutes < 7 || got[1].Rank != 2 {
		t.Fatalf("rank 2 = %+v, want Bus 1 ml ETA >= 7", got[1])
	}
}
