package eta

import (
	"math"
	"testing"
)

func syntheticShiftSamples(n int) []Sample {
	out := make([]Sample, n)
	for i := range n {
		h := 8 + (i % 12)
		wd := 1 + (i % 7)
		route := int64(1 + (i % 3))
		delayed := i%7 == 0
		status := "on_route"
		delay := 0.8 + 0.25*float64(route) + 0.15*float64(h-8)
		if delayed {
			status = "delayed"
			delay += 2.2
		}
		// deterministic zero-mean ripple
		delay += 0.45 * math.Sin(float64(i)*1.3)
		out[i] = Sample{
			RouteID:           route,
			BoardStopID:       1,
			DestStopID:        4,
			StartHour:         h,
			StartWeekday:      wd,
			BusStatus:         status,
			Passengers:        10 + (i % 25),
			PredictedETAMin:   6.0,
			ActualDurationMin: 6.0 + delay,
			DelayMin:          delay,
		}
	}
	return out
}

func TestPhase9EvaluationSuite(t *testing.T) {
	samples := syntheticShiftSamples(240)

	tss, err := EvaluateExpandingTSS(samples, 1.0, 5)
	if err != nil {
		t.Fatalf("EvaluateExpandingTSS: %v", err)
	}
	if len(tss.Folds) != 5 {
		t.Fatalf("expected 5 TSS folds, got %d", len(tss.Folds))
	}
	if tss.MeanRidgeMAE >= tss.MeanRuleMAE {
		t.Fatalf("expected Ridge MAE (%.3f) < Rule MAE (%.3f)", tss.MeanRidgeMAE, tss.MeanRuleMAE)
	}

	conf, err := EvaluateConformalComparison(samples, 1.0, 3.0)
	if err != nil {
		t.Fatalf("EvaluateConformalComparison: %v", err)
	}
	if len(conf) != 4 {
		t.Fatalf("expected 4 conformal rows, got %d", len(conf))
	}
	// Under +3.0m corridor shift, Adaptive CP must achieve strictly higher coverage than Static Split CP
	staticShift := conf[2]
	adaptiveShift := conf[3]
	if adaptiveShift.PICP <= staticShift.PICP {
		t.Fatalf("expected ASW_AdaptiveCP PICP (%.3f) > Static_SplitCP PICP (%.3f) under shift",
			adaptiveShift.PICP, staticShift.PICP)
	}

	stress, err := EvaluateDisruptionStressTest(samples, 1.0)
	if err != nil {
		t.Fatalf("EvaluateDisruptionStressTest: %v", err)
	}
	if len(stress) != 3 {
		t.Fatalf("expected 3 stress scenarios, got %d", len(stress))
	}
	severe := stress[2]
	if severe.TrustGatedMAE >= severe.UngatedMLMAE {
		t.Fatalf("expected Trust-Gated MAE (%.3f) < Ungated ML MAE (%.3f) under severe disruption",
			severe.TrustGatedMAE, severe.UngatedMLMAE)
	}

	kept, _ := LogMADFilter(samples)
	if len(kept) < 200 {
		t.Fatalf("unexpectedly aggressive LogMADFilter: kept %d of %d", len(kept), len(samples))
	}
}
