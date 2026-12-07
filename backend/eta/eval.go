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
