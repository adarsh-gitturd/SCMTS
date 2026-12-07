package eta

import (
	"math"
	"sort"
	"sync"
)

// TrustGate implements Novelty 2 (Self-Evaluating Online ETA with a Trust Gate).
// For each route, it tracks exponentially weighted moving averages (EWMA) of
// absolute errors for both the learned ML model and the rule-based baseline.
// The gate serves ML only while its recent error beats (or stays within margin
// of) the rule baseline, automatically falling back during campus disruptions.
type TrustGate struct {
	mu         sync.RWMutex
	alpha      float64 // EWMA smoothing factor (e.g. 0.15)
	margin     float64 // hysteresis margin (e.g. 0.05 = 5%)
	minSamples int
	routes     map[int64]*routeGate
}

type routeGate struct {
	samples        int
	ewmaML         float64
	ewmaRule       float64
	useML          bool
	decisions      int
	oracleCorrect  int
	fallbackEvents int
}

// RouteGateStatus is the JSON snapshot exposed to /api/admin/ai/status.
type RouteGateStatus struct {
	RouteID        int64   `json:"route_id"`
	Samples        int     `json:"samples"`
	UseML          bool    `json:"use_ml"`
	EwmaMLMin      float64 `json:"ewma_ml_min"`
	EwmaRuleMin    float64 `json:"ewma_rule_min"`
	OracleAccuracy float64 `json:"oracle_accuracy"`
	FallbackEvents int     `json:"fallback_events"`
}

// NewTrustGate creates a TrustGate with sensible online defaults.
func NewTrustGate(alpha, margin float64, minSamples int) *TrustGate {
	if alpha <= 0 || alpha > 1 {
		alpha = 0.15
	}
	if margin < 0 {
		margin = 0.05
	}
	if minSamples < 1 {
		minSamples = 5
	}
	return &TrustGate{
		alpha:      alpha,
		margin:     margin,
		minSamples: minSamples,
		routes:     make(map[int64]*routeGate),
	}
}

// AllowML reports whether routeID is currently trusted to serve ML predictions.
// Before minSamples observations arrive, the gate defaults to true (allowing
// the model to be evaluated in service).
func (g *TrustGate) AllowML(routeID int64) bool {
	if g == nil {
		return true
	}
	g.mu.RLock()
	defer g.mu.RUnlock()
	rg, ok := g.routes[routeID]
	if !ok {
		return true
	}
	return rg.useML
}

// Record updates the gate for routeID with one verified arrival outcome.
// It returns whether the gate's choice BEFORE this observation matched the
// oracle (the lower-error predictor on this sample).
func (g *TrustGate) Record(routeID int64, actualDelay, mlDelay, ruleDelay float64) bool {
	errML := math.Abs(actualDelay - mlDelay)
	errRule := math.Abs(actualDelay - ruleDelay)

	g.mu.Lock()
	defer g.mu.Unlock()

	rg, ok := g.routes[routeID]
	if !ok {
		rg = &routeGate{useML: true}
		g.routes[routeID] = rg
	}

	// Score whether current gate decision matched the oracle on this sample.
	chosenML := rg.useML
	oracleML := errML <= errRule
	correct := chosenML == oracleML
	rg.decisions++
	if correct {
		rg.oracleCorrect++
	}

	if rg.samples == 0 {
		rg.ewmaML = errML
		rg.ewmaRule = errRule
	} else {
		rg.ewmaML = g.alpha*errML + (1-g.alpha)*rg.ewmaML
		rg.ewmaRule = g.alpha*errRule + (1-g.alpha)*rg.ewmaRule
	}
	rg.samples++

	if rg.samples >= g.minSamples {
		if rg.useML && rg.ewmaML > rg.ewmaRule*(1+g.margin) {
			rg.useML = false
			rg.fallbackEvents++
		} else if !rg.useML && rg.ewmaML < rg.ewmaRule*(1-g.margin) {
			rg.useML = true
		}
	}
	return correct
}

// Snapshot returns per-route gate diagnostics sorted by route_id.
func (g *TrustGate) Snapshot() []RouteGateStatus {
	if g == nil {
		return []RouteGateStatus{}
	}
	g.mu.RLock()
	defer g.mu.RUnlock()

	out := make([]RouteGateStatus, 0, len(g.routes))
	for id, rg := range g.routes {
		acc := 0.0
		if rg.decisions > 0 {
			acc = math.Round((float64(rg.oracleCorrect)/float64(rg.decisions))*1000) / 1000
		}
		out = append(out, RouteGateStatus{
			RouteID:        id,
			Samples:        rg.samples,
			UseML:          rg.useML,
			EwmaMLMin:      math.Round(rg.ewmaML*100) / 100,
			EwmaRuleMin:    math.Round(rg.ewmaRule*100) / 100,
			OracleAccuracy: acc,
			FallbackEvents: rg.fallbackEvents,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].RouteID < out[j].RouteID })
	return out
}
