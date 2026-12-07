package demand

import (
	"math/rand"
	"testing"
)

func TestEvaluateAblationAndConversion(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	var buckets []Bucket
	for i := range 200 {
		hour := 8 + (i % 10)
		// Random campus surge spikes that historical hour averages cannot anticipate.
		base := 10 + (hour%3)*4
		surge := 0
		if i%7 == 0 {
			surge = 18
		}
		intent := base + surge + rng.Intn(5)
		waitETA := 2 + (i % 12)
		// Conversion drops as wait ETA grows (student balking).
		conv := 0.85
		if waitETA >= 7 {
			conv = 0.55
		}
		if waitETA >= 11 {
			conv = 0.30
		}
		boarded := int(float64(intent) * conv)
		buckets = append(buckets, Bucket{
			RouteID:      1,
			StartHour:    hour,
			IsWeekend:    false,
			IntentCount:  intent,
			BoardedCount: boarded,
			PredictedETA: waitETA,
		})
	}

	res, err := EvaluateAblation(buckets)
	if err != nil {
		t.Fatalf("EvaluateAblation: %v", err)
	}
	if res.WithIntentMAE >= res.HistOnlyMAE || res.ImprovementPct <= 10.0 {
		t.Fatalf("expected intent to cut demand MAE by >10%%, got %+v", res)
	}

	conv := ConversionByWait(buckets)
	if len(conv) != 4 || conv[0].ConversionRate <= conv[3].ConversionRate {
		t.Fatalf("expected conversion rate to decrease with wait ETA, got %+v", conv)
	}
}
