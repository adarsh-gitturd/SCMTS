package eta

import (
	"fmt"
	"math"
	"slices"
)

// ConformalMetrics reports formal uncertainty quantification metrics (filling
// the UQ evaluation gap flagged in Filom & Razavi, IEEE SM 2024):
//   - PICP: Prediction Interval Coverage Probability (target >= 0.90)
//   - MPIW: Mean Prediction Interval Width (minutes; narrower is sharper)
//   - WinklerScore: Proper scoring rule penalizing both width and miscoverage
//   - EarlyMissRate: Share of arrivals earlier than the lower bound (missed-bus risk)
type ConformalMetrics struct {
	Method        string  `json:"method"`
	Regime        string  `json:"regime"`
	Count         int     `json:"count"`
	PICP          float64 `json:"picp"`
	MPIW          float64 `json:"mpiw"`
	WinklerScore  float64 `json:"winkler_score"`
	EarlyMissRate float64 `json:"early_miss_rate"`
}

// AdaptiveConformal implements Asymmetric Sliding-Window Adaptive Conformal
// Inference (ASW-ACI), combining Xu & Xie (IEEE TPAMI 2023) sliding-window
// non-exchangeable residual tracking, Gibbs & Candes online alpha_t updates,
// and asymmetric early/late quantile allocation for right-skewed bus delays
// (Kumar et al., IEEE T-ITS 2025; Wang et al., IEEE ICTLE 2026).
type AdaptiveConformal struct {
	targetAlpha float64
	alphaT      float64
	gamma       float64
	earlyShare  float64 // fraction of miscoverage budget on the early-arrival side
	window      int
	residuals   []float64 // signed residuals: y_actual - y_pred
}

// NewAdaptiveConformal creates an ASW-ACI calibrator seeded with initial signed residuals.
func NewAdaptiveConformal(targetAlpha, gamma, earlyShare float64, window int, seed []float64) *AdaptiveConformal {
	if targetAlpha <= 0 || targetAlpha >= 1 {
		targetAlpha = 0.10
	}
	if gamma <= 0 {
		gamma = 0.04
	}
	if earlyShare <= 0 || earlyShare >= 1 {
		earlyShare = 0.35 // tighter lower bound to reduce missed-bus risk
	}
	if window < 20 {
		window = 100
	}
	buf := make([]float64, 0, window)
	if len(seed) > window {
		seed = seed[len(seed)-window:]
	}
	buf = append(buf, seed...)
	return &AdaptiveConformal{
		targetAlpha: targetAlpha,
		alphaT:      targetAlpha,
		gamma:       gamma,
		earlyShare:  earlyShare,
		window:      window,
		residuals:   buf,
	}
}

// Bounds returns the asymmetric signed offsets [qLow, qHigh] around a point prediction.
func (a *AdaptiveConformal) Bounds() (qLow, qHigh float64) {
	if len(a.residuals) == 0 {
		return -2.0, 2.5
	}
	sorted := make([]float64, len(a.residuals))
	copy(sorted, a.residuals)
	slices.Sort(sorted)

	effAlpha := math.Max(0.01, math.Min(0.45, a.alphaT))
	pLow := effAlpha * a.earlyShare
	pHigh := 1.0 - effAlpha*(1.0-a.earlyShare)

	n := float64(len(sorted))
	iLow := max(0, min(len(sorted)-1, int(math.Floor(pLow*n))))
	iHigh := max(0, min(len(sorted)-1, int(math.Ceil(pHigh*n))-1))
	return sorted[iLow], sorted[iHigh]
}

// Update records an observed signed residual (actual - predicted) and adapts alphaT online.
func (a *AdaptiveConformal) Update(signedResidual float64, missed bool) {
	errVal := 0.0
	if missed {
		errVal = 1.0
	}
	a.alphaT = math.Max(0.01, math.Min(0.45, a.alphaT+a.gamma*(a.targetAlpha-errVal)))
	a.residuals = append(a.residuals, signedResidual)
	if len(a.residuals) > a.window {
		a.residuals = a.residuals[len(a.residuals)-a.window:]
	}
}

// EvaluateConformalComparison benchmarks Static Symmetric Split CP against
// Asymmetric Sliding-Window Adaptive CP (ASW-ACI) under both stationary test
// data and an injected mid-test corridor shift (mirroring Xu & Xie, IEEE TPAMI 2023).
func EvaluateConformalComparison(samples []Sample, lambda, shiftMin float64) ([]ConformalMetrics, error) {
	if len(samples) < 60 {
		return nil, fmt.Errorf("need at least 60 samples for conformal comparison, got %d", len(samples))
	}
	if shiftMin <= 0 {
		shiftMin = 3.0
	}
	split := (len(samples) * 4) / 5
	trainCal := samples[:split]
	test := samples[split:]

	model, err := Train(trainCal, lambda)
	if err != nil {
		return nil, err
	}

	// Collect calibration signed residuals from the tail 20% of trainCal.
	calStart := (len(trainCal) * 4) / 5
	seedRes := make([]float64, 0, len(trainCal)-calStart)
	for _, s := range trainCal[calStart:] {
		p, ok := model.PredictDelay(Features{
			RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
			BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
		})
		if !ok {
			p = 0
		}
		seedRes = append(seedRes, s.DelayMin-p)
	}

	run := func(regime string, applyShift bool) []ConformalMetrics {
		const alpha = 0.10
		asw := NewAdaptiveConformal(alpha, 0.05, 0.35, 100, seedRes)
		shiftIdx := len(test) / 3

		var stCov, stEarly int
		var stWidth, stWink float64
		var adCov, adEarly int
		var adWidth, adWink float64

		for i, s := range test {
			actual := s.DelayMin
			if applyShift && i >= shiftIdx {
				actual += shiftMin
			}
			p, ok := model.PredictDelay(Features{
				RouteID: s.RouteID, StartHour: s.StartHour, StartWeekday: s.StartWeekday,
				BusStatus: s.BusStatus, Passengers: s.Passengers, BaseETAMin: s.PredictedETAMin,
			})
			if !ok {
				p = 0
			}

			// 1. Static Symmetric Split CP
			sLow := p - model.ConformalQ90
			sHigh := p + model.ConformalQ90
			sW := sHigh - sLow
			stWidth += sW
			if actual >= sLow && actual <= sHigh {
				stCov++
				stWink += sW
			} else if actual < sLow {
				stEarly++
				stWink += sW + (2.0/alpha)*(sLow-actual)
			} else {
				stWink += sW + (2.0/alpha)*(actual-sHigh)
			}

			// 2. Asymmetric Sliding-Window Adaptive CP (ASW-ACI)
			qLo, qHi := asw.Bounds()
			aLow := p + qLo
			aHigh := p + qHi
			aW := math.Max(0.1, aHigh-aLow)
			adWidth += aW
			missed := false
			if actual >= aLow && actual <= aHigh {
				adCov++
				adWink += aW
			} else {
				missed = true
				if actual < aLow {
					adEarly++
					adWink += aW + (2.0/alpha)*(aLow-actual)
				} else {
					adWink += aW + (2.0/alpha)*(actual-aHigh)
				}
			}
			asw.Update(actual-p, missed)
		}

		n := float64(len(test))
		return []ConformalMetrics{
			{
				Method:        "Static_SplitCP",
				Regime:        regime,
				Count:         len(test),
				PICP:          round3(float64(stCov) / n),
				MPIW:          round3(stWidth / n),
				WinklerScore:  round3(stWink / n),
				EarlyMissRate: round3(float64(stEarly) / n),
			},
			{
				Method:        "ASW_AdaptiveCP",
				Regime:        regime,
				Count:         len(test),
				PICP:          round3(float64(adCov) / n),
				MPIW:          round3(adWidth / n),
				WinklerScore:  round3(adWink / n),
				EarlyMissRate: round3(float64(adEarly) / n),
			},
		}
	}

	out := make([]ConformalMetrics, 0, 4)
	out = append(out, run("Stationary", false)...)
	out = append(out, run(fmt.Sprintf("CorridorShift_+%.1fm", shiftMin), true)...)
	return out, nil
}
