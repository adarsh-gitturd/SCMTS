// Package demand implements Phase 7 / Task 5.4 short-term stop demand
// forecasting and Novelty 5 (Intent-to-Boarding Validation), comparing demand
// prediction WITHOUT vs WITH live pre-trip app intent counts (following
// Wang, Pel & Verma, TU Delft, 2022) in a smart-card-free campus setting.
package demand

import (
	"fmt"
	"math"
)

// Bucket is one 15-minute observation window for a stop/route.
type Bucket struct {
	RouteID       int64
	StartHour     int
	IsWeekend     bool
	IntentCount   int // trailing 15-min app trip requests
	BoardedCount  int // confirmed boardings (or ground-truth demand)
	PredictedETA  int // average predicted wait ETA in this bucket
}

// ConversionBucket reports request-to-boarding conversion rate by ETA wait bucket.
type ConversionBucket struct {
	Label          string  `json:"label"`
	Requests       int     `json:"requests"`
	Boarded        int     `json:"boarded"`
	ConversionRate float64 `json:"conversion_rate"`
}

// AblationResult compares historical-only demand prediction vs intent-augmented
// demand prediction on a chronological holdout split.
type AblationResult struct {
	TestBuckets     int     `json:"test_buckets"`
	HistOnlyMAE     float64 `json:"hist_only_mae"`
	WithIntentMAE   float64 `json:"with_intent_mae"`
	ImprovementPct  float64 `json:"improvement_pct"`
	OverallConvRate float64 `json:"overall_conversion_rate"`
}

// EvaluateAblation runs a chronological 80/20 ablation study comparing:
//   - Baseline: historical mean demand for (route_id, is_weekend, start_hour)
//   - Intent-Augmented: linear blend w0*hist + w1*trailing_intent fit by OLS on train
func EvaluateAblation(buckets []Bucket) (AblationResult, error) {
	if len(buckets) < 20 {
		return AblationResult{}, fmt.Errorf("need at least 20 demand buckets, got %d", len(buckets))
	}
	split := (len(buckets) * 4) / 5
	train := buckets[:split]
	test := buckets[split:]

	// 1. Fit historical mean per (route, weekend, hour).
	sum := make(map[string]float64)
	cnt := make(map[string]int)
	var totBoarded, totIntent float64
	for _, b := range train {
		k := bucketKey(b.RouteID, b.IsWeekend, b.StartHour)
		sum[k] += float64(b.BoardedCount)
		cnt[k]++
		totBoarded += float64(b.BoardedCount)
		totIntent += float64(b.IntentCount)
	}
	globalMean := totBoarded / float64(len(train))
	histMean := func(b Bucket) float64 {
		if c := cnt[bucketKey(b.RouteID, b.IsWeekend, b.StartHour)]; c > 0 {
			return sum[bucketKey(b.RouteID, b.IsWeekend, b.StartHour)] / float64(c)
		}
		return globalMean
	}

	// 2. Fit 2-parameter OLS: y = w0*hist + w1*intent on train.
	var s11, s12, s22, t1, t2 float64
	for _, b := range train {
		x1 := histMean(b)
		x2 := float64(b.IntentCount)
		y := float64(b.BoardedCount)
		s11 += x1 * x1
		s12 += x1 * x2
		s22 += x2 * x2
		t1 += x1 * y
		t2 += x2 * y
	}
	s11 += 1e-4
	s22 += 1e-4
	det := s11*s22 - s12*s12
	w0 := (s22*t1 - s12*t2) / det
	w1 := (-s12*t1 + s11*t2) / det

	// 3. Evaluate on chronological test set.
	var histErr, intentErr float64
	var testReq, testBoard int
	for _, b := range test {
		h := histMean(b)
		pIntent := math.Max(0, w0*h+w1*float64(b.IntentCount))
		y := float64(b.BoardedCount)
		histErr += math.Abs(y - h)
		intentErr += math.Abs(y - pIntent)
		testReq += b.IntentCount
		testBoard += b.BoardedCount
	}

	n := float64(len(test))
	histMAE := histErr / n
	intentMAE := intentErr / n
	improv := 0.0
	if histMAE > 0 {
		improv = (histMAE - intentMAE) / histMAE * 100.0
	}
	conv := 0.0
	if testReq > 0 {
		conv = float64(testBoard) / float64(testReq)
	}
	return AblationResult{
		TestBuckets:     len(test),
		HistOnlyMAE:     round3(histMAE),
		WithIntentMAE:   round3(intentMAE),
		ImprovementPct:  round2(improv),
		OverallConvRate: round3(conv),
	}, nil
}

// ConversionByWait groups request-to-boarding conversion by predicted wait time
// to reveal student balking behavior (Novelty 5).
func ConversionByWait(buckets []Bucket) []ConversionBucket {
	ranges := []struct {
		label    string
		min, max int
	}{
		{"0-3 min", 0, 3},
		{"4-6 min", 4, 6},
		{"7-10 min", 7, 10},
		{"11+ min", 11, 999},
	}
	out := make([]ConversionBucket, len(ranges))
	for i, r := range ranges {
		out[i].Label = r.label
		for _, b := range buckets {
			if b.PredictedETA >= r.min && b.PredictedETA <= r.max {
				out[i].Requests += b.IntentCount
				out[i].Boarded += b.BoardedCount
			}
		}
		if out[i].Requests > 0 {
			out[i].ConversionRate = round3(float64(out[i].Boarded) / float64(out[i].Requests))
		}
	}
	return out
}

func bucketKey(routeID int64, weekend bool, hour int) string {
	return fmt.Sprintf("%d|%t|%d", routeID, weekend, hour)
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }
func round3(v float64) float64 { return math.Round(v*1000) / 1000 }

// LabelNoisePoint records demand ablation accuracy when a fraction of explicit
// student "I boarded" confirmations are missed (mirroring Servizi et al., IEEE ITS Mag 2026).
type LabelNoisePoint struct {
	DropRatePct    int     `json:"drop_rate_pct"`
	HistOnlyMAE    float64 `json:"hist_only_mae"`
	WithIntentMAE  float64 `json:"with_intent_mae"`
	ImprovementPct float64 `json:"improvement_pct"`
}

// EvaluateLabelNoise runs a deterministic Monte Carlo audit across missed-tap
// rates (e.g., 0%, 5%, 10%, 20%, 30%), dropping that share of observed boardings
// in training while evaluating against true ground-truth demand on chronological test.
func EvaluateLabelNoise(buckets []Bucket, dropRatesPct []int, trials int) ([]LabelNoisePoint, error) {
	if len(buckets) < 20 {
		return nil, fmt.Errorf("need at least 20 buckets, got %d", len(buckets))
	}
	if trials < 1 {
		trials = 10
	}
	split := (len(buckets) * 4) / 5
	out := make([]LabelNoisePoint, 0, len(dropRatesPct))

	for _, pct := range dropRatesPct {
		p := float64(pct) / 100.0
		var sumHist, sumIntent, sumImp float64

		for tr := 0; tr < trials; tr++ {
			noisy := make([]Bucket, len(buckets))
			copy(noisy, buckets)
			// Deterministic LCG per trial so results are 100% reproducible
			seed := uint64(42 + pct*97 + tr*131)
			nextU := func() float64 {
				seed = seed*6364136223846793005 + 1442695040888963407
				return float64((seed>>33)&0x7fffffff) / float64(0x7fffffff)
			}
			// Inject missed "I boarded" taps on training observations
			for i := 0; i < split; i++ {
				kept := 0
				for k := 0; k < noisy[i].BoardedCount; k++ {
					if nextU() >= p {
						kept++
					}
				}
				noisy[i].BoardedCount = kept
			}
			res, err := EvaluateAblation(noisy)
			if err != nil {
				return nil, err
			}
			sumHist += res.HistOnlyMAE
			sumIntent += res.WithIntentMAE
			sumImp += res.ImprovementPct
		}
		d := float64(trials)
		out = append(out, LabelNoisePoint{
			DropRatePct:    pct,
			HistOnlyMAE:    round3(sumHist / d),
			WithIntentMAE:  round3(sumIntent / d),
			ImprovementPct: round2(sumImp / d),
		})
	}
	return out, nil
}
