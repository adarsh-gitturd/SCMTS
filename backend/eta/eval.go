package eta

import (
	"fmt"
	"math"
	"slices"
)

// EvalMetrics summarizes accuracy and conformal calibration on a chronological test set.
type EvalMetrics struct {
	Name          string  `json:"name"`
	Count         int     `json:"count"`
	MAE           float64 `json:"mae"`
	RMSE          float64 `json:"rmse"`
	P90           float64 `json:"p90"`
	Coverage90    float64 `json:"coverage_90,omitempty"`
	MeanWidth90   float64 `json:"mean_width_90,omitempty"`
}

// LearningCurvePoint records test MAE when trained on the first N trips (Novelty 4).
type LearningCurvePoint struct {
	TrainSize int     `json:"train_size"`
	RuleMAE   float64 `json:"rule_mae"`
	HistMAE   float64 `json:"hist_mae"`
	RidgeMAE  float64 `json:"ridge_mae"`
	KNNMAE    float64 `json:"knn_mae"`
}

// HistBaseline is B1: historical mean delay per (route_id, is_weekend, start_hour).
type HistBaseline struct {
	byCell  map[string]float64
	byRoute map[int64]float64
	global  float64
}

func TrainHistBaseline(samples []Sample) *HistBaseline {
	cellSum := make(map[string]float64)
	cellCnt := make(map[string]int)
	routeSum := make(map[int64]float64)
	routeCnt := make(map[int64]int)
	var tot float64

	for _, s := range samples {
		k := histKey(s.RouteID, s.StartWeekday >= 6, s.StartHour)
		cellSum[k] += s.DelayMin
		cellCnt[k]++
		routeSum[s.RouteID] += s.DelayMin
		routeCnt[s.RouteID]++
		tot += s.DelayMin
	}
	h := &HistBaseline{
		byCell:  make(map[string]float64, len(cellSum)),
		byRoute: make(map[int64]float64, len(routeSum)),
	}
	if len(samples) > 0 {
		h.global = tot / float64(len(samples))
	}
	for k, sum := range cellSum {
		h.byCell[k] = sum / float64(cellCnt[k])
	}
	for r, sum := range routeSum {
		h.byRoute[r] = sum / float64(routeCnt[r])
	}
	return h
}

func (h *HistBaseline) PredictDelay(s Sample) float64 {
	if v, ok := h.byCell[histKey(s.RouteID, s.StartWeekday >= 6, s.StartHour)]; ok {
		return v
	}
	if v, ok := h.byRoute[s.RouteID]; ok {
		return v
	}
	return h.global
}

func histKey(routeID int64, weekend bool, hour int) string {
	return fmt.Sprintf("%d|%t|%d", routeID, weekend, hour)
}

// KNNModel is M2: non-linear distance-weighted k-NN regressor over contextual features.
type KNNModel struct {
	k       int
	samples []Sample
}

func TrainKNN(samples []Sample, k int) *KNNModel {
	if k < 1 {
		k = 15
	}
	cp := make([]Sample, len(samples))
	copy(cp, samples)
	return &KNNModel{k: k, samples: cp}
}

func (m *KNNModel) PredictDelay(q Sample) float64 {
	if len(m.samples) == 0 {
		return 0
	}
	type nb struct {
		d float64
		y float64
	}
	nbs := make([]nb, 0, len(m.samples))
	for _, s := range m.samples {
		var d float64
		if s.RouteID != q.RouteID {
			d += 9.0
		}
		dh := float64(s.StartHour - q.StartHour)
		d += (dh * dh) / 4.0
		if (s.StartWeekday >= 6) != (q.StartWeekday >= 6) {
			d += 2.0
		}
		if s.BusStatus != q.BusStatus {
			d += 4.0
		}
		if s.Passengers >= 0 && q.Passengers >= 0 {
			dp := float64(s.Passengers-q.Passengers) / 25.0
			d += dp * dp
		}
		nbs = append(nbs, nb{d: d, y: s.DelayMin})
	}
	slices.SortFunc(nbs, func(a, b nb) int {
		if a.d < b.d {
			return -1
		}
		if a.d > b.d {
			return 1
		}
		return 0
	})
	limit := min(m.k, len(nbs))
	var num, den float64
	for i := range limit {
		w := 1.0 / (nbs[i].d + 0.1)
		num += w * nbs[i].y
		den += w
	}
	if den == 0 {
		return 0
	}
	return num / den
}

// EvaluateProtocol runs Novelty 1 (Baseline-First Evaluation Protocol) on
// chronologically ordered samples: first 80% train/cal, last 20% strictly held-out test.
func EvaluateProtocol(samples []Sample, lambda float64) ([]EvalMetrics, error) {
	if len(samples) < 40 {
		return nil, fmt.Errorf("need at least 40 samples for evaluation, got %d", len(samples))
	}
	split := (len(samples) * 4) / 5
	trainCal := samples[:split]
	test := samples[split:]

	hist := TrainHistBaseline(trainCal)
	ridge, err := Train(trainCal, lambda)
	if err != nil {
		return nil, err
	}
	knn := TrainKNN(trainCal, 15)

	score := func(name string, predFn func(Sample) (float64, float64)) EvalMetrics {
		errs := make([]float64, 0, len(test))
		var sqSum, widthSum float64
		var covered int
		hasInterval := false

		for _, s := range test {
			p, halfWidth := predFn(s)
			e := math.Abs(s.DelayMin - p)
			errs = append(errs, e)
			sqSum += e * e
			if halfWidth > 0 {
				hasInterval = true
				widthSum += 2 * halfWidth
				if e <= halfWidth {
					covered++
				}
			}
		}
		slices.Sort(errs)
		var absSum float64
		for _, e := range errs {
			absSum += e
		}
		n := float64(len(errs))
		p90Idx := min(len(errs)-1, int(math.Floor(0.90*n)))
		em := EvalMetrics{
			Name:  name,
			Count: len(errs),
			MAE:   round3(absSum / n),
			RMSE:  round3(math.Sqrt(sqSum / n)),
			P90:   round3(errs[p90Idx]),
		}
		if hasInterval {
			em.Coverage90 = round3(float64(covered) / n)
			em.MeanWidth90 = round3(widthSum / n)
		}
		return em
	}

	return []EvalMetrics{
		score("B0_RuleBased", func(s Sample) (float64, float64) { return 0, 0 }),
		score("B1_HistMean", func(s Sample) (float64, float64) { return hist.PredictDelay(s), 0 }),
		score("M1_RidgeConformal", func(s Sample) (float64, float64) {
			p, ok := ridge.PredictDelay(Features{
				RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
				BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
			})
			if !ok {
				return 0, 0
			}
			return p, ridge.ConformalQ90
		}),
		score("M2_WeightedKNN", func(s Sample) (float64, float64) { return knn.PredictDelay(s), 0 }),
	}, nil
}

// LearningCurve runs Novelty 4 (Data-Efficiency Curve) across growing training
// prefix sizes against a fixed held-out tail test set.
func LearningCurve(samples []Sample, sizes []int, lambda float64) ([]LearningCurvePoint, error) {
	if len(samples) < 50 {
		return nil, fmt.Errorf("need at least 50 samples for learning curve, got %d", len(samples))
	}
	split := (len(samples) * 4) / 5
	pool := samples[:split]
	test := samples[split:]

	var pts []LearningCurvePoint
	for _, n := range sizes {
		if n < minTrainRows || n > len(pool) {
			continue
		}
		sub := pool[:n]
		hist := TrainHistBaseline(sub)
		ridge, err := Train(sub, lambda)
		if err != nil {
			continue
		}
		knn := TrainKNN(sub, min(15, n/2))

		var rErr, hErr, m1Err, m2Err float64
		for _, s := range test {
			rErr += math.Abs(s.DelayMin)
			hErr += math.Abs(s.DelayMin - hist.PredictDelay(s))
			p1, ok := ridge.PredictDelay(Features{
				RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
				BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
			})
			if !ok {
				p1 = 0
			}
			m1Err += math.Abs(s.DelayMin - p1)
			m2Err += math.Abs(s.DelayMin - knn.PredictDelay(s))
		}
		denom := float64(len(test))
		pts = append(pts, LearningCurvePoint{
			TrainSize: n,
			RuleMAE:   round3(rErr / denom),
			HistMAE:   round3(hErr / denom),
			RidgeMAE:  round3(m1Err / denom),
			KNNMAE:    round3(m2Err / denom),
		})
	}
	return pts, nil
}

func round3(v float64) float64 {
	return math.Round(v*1000) / 1000
}

// TSSFoldMetrics summarizes one fold of an expanding-window Time Series Split
// (following Horn et al., IEEE ITSC 2025), including scale-free MASE vs persistence.
type TSSFoldMetrics struct {
	Fold      int     `json:"fold"`
	TrainSize int     `json:"train_size"`
	TestSize  int     `json:"test_size"`
	RuleMAE   float64 `json:"rule_mae"`
	HistMAE   float64 `json:"hist_mae"`
	RidgeMAE  float64 `json:"ridge_mae"`
	RidgeRMSE float64 `json:"ridge_rmse"`
	RidgeMASE float64 `json:"ridge_mase"`
}

// TSSSummary aggregates a K-split expanding-window Time Series Split.
type TSSSummary struct {
	Folds         []TSSFoldMetrics `json:"folds"`
	MeanRuleMAE   float64          `json:"mean_rule_mae"`
	MeanHistMAE   float64          `json:"mean_hist_mae"`
	MeanRidgeMAE  float64          `json:"mean_ridge_mae"`
	MeanRidgeRMSE float64          `json:"mean_ridge_rmse"`
	MeanRidgeMASE float64          `json:"mean_ridge_mase"`
}

// EvaluateExpandingTSS runs a K-fold expanding-window chronological Time Series Split
// (e.g., K=5 splits across 6 equal chronological blocks, zero future leakage).
func EvaluateExpandingTSS(samples []Sample, lambda float64, folds int) (TSSSummary, error) {
	if folds < 2 {
		folds = 5
	}
	block := len(samples) / (folds + 1)
	if block < 20 {
		return TSSSummary{}, fmt.Errorf("need at least %d samples for %d-split TSS, got %d", (folds+1)*20, folds, len(samples))
	}

	out := TSSSummary{Folds: make([]TSSFoldMetrics, 0, folds)}
	var sumRule, sumHist, sumRidge, sumRMSE, sumMASE float64

	for f := 1; f <= folds; f++ {
		trainEnd := f * block
		testEnd := (f + 1) * block
		if f == folds {
			testEnd = len(samples)
		}
		train := samples[:trainEnd]
		test := samples[trainEnd:testEnd]

		hist := TrainHistBaseline(train)
		ridge, err := Train(train, lambda)
		if err != nil {
			return TSSSummary{}, err
		}

		// Persistence MAE on train for scale-free MASE denominator
		var naiveSum float64
		for i := 1; i < len(train); i++ {
			naiveSum += math.Abs(train[i].DelayMin - train[i-1].DelayMin)
		}
		naiveMAE := naiveSum / float64(max(1, len(train)-1))
		if naiveMAE < 1e-6 {
			naiveMAE = 1.0
		}

		var rErr, hErr, mErr, mSq float64
		for _, s := range test {
			rErr += math.Abs(s.DelayMin)
			hErr += math.Abs(s.DelayMin - hist.PredictDelay(s))
			p, ok := ridge.PredictDelay(Features{
				RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
				BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
			})
			if !ok {
				p = 0
			}
			e := math.Abs(s.DelayMin - p)
			mErr += e
			mSq += e * e
		}
		n := float64(len(test))
		fRule := rErr / n
		fHist := hErr / n
		fRidge := mErr / n
		fRMSE := math.Sqrt(mSq / n)
		fMASE := fRidge / naiveMAE

		out.Folds = append(out.Folds, TSSFoldMetrics{
			Fold:      f,
			TrainSize: len(train),
			TestSize:  len(test),
			RuleMAE:   round3(fRule),
			HistMAE:   round3(fHist),
			RidgeMAE:  round3(fRidge),
			RidgeRMSE: round3(fRMSE),
			RidgeMASE: round3(fMASE),
		})
		sumRule += fRule
		sumHist += fHist
		sumRidge += fRidge
		sumRMSE += fRMSE
		sumMASE += fMASE
	}

	k := float64(len(out.Folds))
	out.MeanRuleMAE = round3(sumRule / k)
	out.MeanHistMAE = round3(sumHist / k)
	out.MeanRidgeMAE = round3(sumRidge / k)
	out.MeanRidgeRMSE = round3(sumRMSE / k)
	out.MeanRidgeMASE = round3(sumMASE / k)
	return out, nil
}

// LogMADFilter removes extreme travel-time outliers using 3 * 1.4826 * MAD on
// log-transformed durations (Horn et al., IEEE ITSC 2025).
func LogMADFilter(samples []Sample) (kept []Sample, removed int) {
	if len(samples) < 10 {
		return samples, 0
	}
	logs := make([]float64, len(samples))
	for i, s := range samples {
		d := s.ActualDurationMin
		if d <= 0.1 {
			d = math.Max(0.5, s.PredictedETAMin+s.DelayMin)
		}
		logs[i] = math.Log(math.Max(0.1, d))
	}
	sorted := make([]float64, len(logs))
	copy(sorted, logs)
	slices.Sort(sorted)
	med := sorted[len(sorted)/2]

	devs := make([]float64, len(logs))
	for i, v := range logs {
		devs[i] = math.Abs(v - med)
	}
	slices.Sort(devs)
	mad := devs[len(devs)/2]
	thresh := 3.0 * 1.4826 * mad
	if thresh < 1e-6 {
		return samples, 0
	}

	kept = make([]Sample, 0, len(samples))
	for i, s := range samples {
		if math.Abs(logs[i]-med) <= thresh {
			kept = append(kept, s)
		} else {
			removed++
		}
	}
	return kept, removed
}

// DisruptionStressRow compares ungated ML vs online Trust-Gated ML under an
// injected campus disruption (mirroring Alvi et al., IEEE IoT J. 2026).
type DisruptionStressRow struct {
	Scenario        string  `json:"scenario"`
	RuleMAE         float64 `json:"rule_mae"`
	UngatedMLMAE    float64 `json:"ungated_ml_mae"`
	TrustGatedMAE   float64 `json:"trust_gated_mae"`
	FallbackRatePct float64 `json:"fallback_rate_pct"`
	ErrorCapGainPct float64 `json:"error_cap_gain_pct"`
}

// EvaluateDisruptionStressTest stresses the online per-route EWMA Trust Gate
// against sudden distribution shifts (+10%, +20%, and inverted/disrupted corridor
// shock where historical ML bias becomes stale).
func EvaluateDisruptionStressTest(samples []Sample, lambda float64) ([]DisruptionStressRow, error) {
	if len(samples) < 60 {
		return nil, fmt.Errorf("need at least 60 samples for stress test, got %d", len(samples))
	}
	split := (len(samples) * 4) / 5
	trainCal := samples[:split]
	test := samples[split:]

	ridge, err := Train(trainCal, lambda)
	if err != nil {
		return nil, err
	}

	scenarios := []struct {
		name string
		fn   func(i int, s Sample, mlPred float64) (actual, rulePred float64)
	}{
		{
			name: "Nominal (0% shift)",
			fn: func(_ int, s Sample, _ float64) (float64, float64) {
				return s.DelayMin, 0
			},
		},
		{
			name: "Traffic Surge (+20% + live rule)",
			fn: func(i int, s Sample, _ float64) (float64, float64) {
				if i < len(test)/4 {
					return s.DelayMin, 0
				}
				// Live GPS rule physics observes the slowdown (+2.5m), while stale offline ML misses it
				return s.DelayMin*1.20 + 2.5, 2.5
			},
		},
		{
			name: "Severe Corridor Disruption (+4.5m)",
			fn: func(i int, s Sample, _ float64) (float64, float64) {
				if i < len(test)/4 {
					return s.DelayMin, 0
				}
				// Live GPS speed observes the blockage (+4.5m); static ML underpredicts by 4.5m
				return s.DelayMin + 4.5, 4.5
			},
		},
	}

	rows := make([]DisruptionStressRow, 0, len(scenarios))
	for _, sc := range scenarios {
		gate := NewTrustGate(0.25, 0.03, 4)
		var ruleErr, mlErr, gatedErr float64
		var fallbacks int

		for i, s := range test {
			mlPred, ok := ridge.PredictDelay(Features{
				RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
				BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
			})
			if !ok {
				mlPred = 0
			}
			actual, rulePred := sc.fn(i, s, mlPred)

			useML := gate.AllowML(s.RouteID)
			chosen := mlPred
			if !useML {
				chosen = rulePred
				fallbacks++
			}
			ruleErr += math.Abs(actual - rulePred)
			mlErr += math.Abs(actual - mlPred)
			gatedErr += math.Abs(actual - chosen)
			gate.Record(s.RouteID, actual, mlPred, rulePred)
		}
		n := float64(len(test))
		uMAE := mlErr / n
		gMAE := gatedErr / n
		capGain := 0.0
		if uMAE > 0 {
			capGain = (uMAE - gMAE) / uMAE * 100.0
		}
		rows = append(rows, DisruptionStressRow{
			Scenario:        sc.name,
			RuleMAE:         round3(ruleErr / n),
			UngatedMLMAE:    round3(uMAE),
			TrustGatedMAE:   round3(gMAE),
			FallbackRatePct: round3(float64(fallbacks) / n * 100.0),
			ErrorCapGainPct: round3(capGain),
		})
	}
	return rows, nil
}
