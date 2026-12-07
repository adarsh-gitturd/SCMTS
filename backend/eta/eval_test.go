package eta

import (
	"math/rand"
	"testing"
)

func makeSyntheticSamples(n int) []Sample {
	rng := rand.New(rand.NewSource(99))
	rush := map[int]float64{8: 4.5, 9: 2.5, 13: 2.0, 17: 5.0, 18: 3.0}
	out := make([]Sample, 0, n)
	for i := range n {
		r := int64((i % 3) + 1)
		h := 7 + (i % 13)
		w := (i % 7) + 1
		st := "on_route"
		if rng.Float64() < 0.2 {
			st = "delayed"
		}
		pax := 8 + rng.Intn(32)
		delay := rush[h]
		if r == 2 {
			delay += 3.5
		}
		if st == "delayed" {
			delay += 3.0
		}
		delay += rng.NormFloat64() * 1.0
		out = append(out, Sample{
			RouteID:           r,
			StartHour:         h,
			StartWeekday:      w,
			BusStatus:         st,
			Passengers:        pax,
			PredictedETAMin:   5.0,
			ActualDurationMin: 5.0 + delay,
			DelayMin:          delay,
		})
	}
	return out
}

func TestEvaluateProtocolAndLearningCurve(t *testing.T) {
	samples := makeSyntheticSamples(600)
	metrics, err := EvaluateProtocol(samples, 1.0)
	if err != nil {
		t.Fatalf("EvaluateProtocol: %v", err)
	}
	if len(metrics) != 4 {
		t.Fatalf("got %d metrics, want 4", len(metrics))
	}
	// M1 Ridge must clearly beat B0 Rule-based and achieve ~90% conformal coverage.
	b0, m1 := metrics[0], metrics[2]
	if m1.MAE >= b0.MAE*0.5 {
		t.Errorf("expected Ridge MAE (%.3f) < 0.5 * Rule MAE (%.3f)", m1.MAE, b0.MAE)
	}
	if m1.Coverage90 < 0.80 {
		t.Errorf("expected Conformal 90%% coverage >= 0.80, got %.3f", m1.Coverage90)
	}

	curve, err := LearningCurve(samples, []int{30, 100, 300}, 1.0)
	if err != nil {
		t.Fatalf("LearningCurve: %v", err)
	}
	if len(curve) != 3 || curve[2].RidgeMAE > curve[0].RidgeMAE {
		t.Errorf("expected Ridge MAE to improve with more data, got %+v", curve)
	}
}

func TestTrustGateDisruptionFallbackAndRecovery(t *testing.T) {
	g := NewTrustGate(0.25, 0.05, 5)

	// Normal phase: ML error ~0.5 min, Rule error ~3.0 min -> gate stays open (true).
	for range 10 {
		g.Record(1, 3.0, 2.5, 0.0)
	}
	if !g.AllowML(1) {
		t.Fatal("expected TrustGate to allow ML during normal operation")
	}

	// Campus disruption: ML drifts badly (error 7.0 min) while Rule is closer (error 1.5 min).
	for range 12 {
		g.Record(1, 1.5, 8.5, 0.0)
	}
	if g.AllowML(1) {
		t.Fatal("expected TrustGate to trip to rule fallback during disruption")
	}

	// Recovery: ML error drops back below Rule -> gate re-opens.
	for range 20 {
		g.Record(1, 3.0, 2.8, 0.0)
	}
	if !g.AllowML(1) {
		t.Fatal("expected TrustGate to recover and re-enable ML")
	}

	snap := g.Snapshot()
	if len(snap) != 1 || snap[0].FallbackEvents < 1 {
		t.Fatalf("unexpected snapshot: %+v", snap)
	}
}
