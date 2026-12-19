// Package twin implements deterministic What-If transit scenario simulation for
// the Phase 8 Admin Digital Twin Workbench. Given the campus route network,
// live fleet status, and historical trip demand, it compares baseline service
// (headway, expected student wait time, load ratio) against admin scenarios
// (bus breakdowns, extra shuttles, corridor delays, or demand surges).
package twin

import (
	"math"
	"slices"
)

const (
	defaultSpeedKmh = 22.0
	delayedSpeedKmh = 12.0
	dwellPerStopMin = 0.45
	busCapacity     = 40.0
	activeHoursDay  = 14.0 // 07:00 - 21:00 campus operating window
	daysWindow      = 30.0
)

// RouteInput describes one campus route's geometry, baseline 30-day demand,
// and optional geofence-calibrated speed/dwell telemetry from stop_arrivals.
type RouteInput struct {
	ID               int64
	Name             string
	LengthM          float64 // one-way road-snapped polyline length in metres
	StopCount        int
	Trips30d         int64
	ActiveBus        int
	DelayedBus       int
	ObservedSpeedKmh float64 // >0 when auto-calibrated from geofenced stop_arrivals
	ObservedDwellMin float64 // >0 when auto-calibrated from geofenced stop_arrivals
}

// BusInput describes one bus in the fleet for breakdown simulation.
type BusInput struct {
	ID      int64
	RouteID int64
	Status  string // on_route | delayed | break | out_of_service
}

// Scenario specifies hypothetical admin interventions.
type Scenario struct {
	DisabledBusIDs    []int64       `json:"disabled_bus_ids"`
	ExtraBusesByRoute map[int64]int `json:"extra_buses_by_route"`
	DelayRouteID      int64         `json:"delay_route_id"`
	ExtraDelayMin     float64       `json:"extra_delay_min"`
	DemandMultiplier  float64       `json:"demand_multiplier"`
}

// SummaryKPIs captures campus-wide wait and fleet health metrics.
type SummaryKPIs struct {
	ActiveBuses    int     `json:"active_buses"`
	AvgWaitMin     float64 `json:"avg_wait_min"`
	CrowdedRoutes  int     `json:"crowded_routes"`
	UnservedRoutes int     `json:"unserved_routes"`
}

// RouteComparison compares baseline vs scenario performance for one route.
type RouteComparison struct {
	RouteID         int64   `json:"route_id"`
	RouteName       string  `json:"route_name"`
	LengthKm        float64 `json:"length_km"`
	Trips30d        int64   `json:"trips_30d"`
	BaselineBuses   int     `json:"baseline_buses"`
	ScenarioBuses   int     `json:"scenario_buses"`
	BaselineWaitMin float64 `json:"baseline_wait_min"`
	ScenarioWaitMin float64 `json:"scenario_wait_min"`
	DeltaWaitMin    float64 `json:"delta_wait_min"`
	LoadRatio       float64 `json:"load_ratio"`
	CrowdingRisk    string  `json:"crowding_risk"` // low | moderate | high | unserved
	AutoCalibrated  bool    `json:"auto_calibrated"`
}

// Result is the complete baseline-vs-scenario What-If simulation output.
type Result struct {
	Baseline     SummaryKPIs       `json:"baseline"`
	Scenario     SummaryKPIs       `json:"scenario"`
	DeltaWaitMin float64           `json:"delta_wait_min"`
	Routes       []RouteComparison `json:"routes"`
}

// Simulate runs a deterministic baseline vs scenario comparison.
func Simulate(routes []RouteInput, buses []BusInput, sc Scenario) Result {
	demandMult := sc.DemandMultiplier
	if demandMult <= 0 {
		demandMult = 1.0
	}
	if demandMult > 5.0 {
		demandMult = 5.0
	}
	extraDelay := math.Max(0, math.Min(30, sc.ExtraDelayMin))

	disabled := make(map[int64]bool, len(sc.DisabledBusIDs))
	for _, id := range sc.DisabledBusIDs {
		disabled[id] = true
	}

	// Count baseline and scenario active/delayed buses per route from live fleet.
	baseOn := make(map[int64]int)
	baseDel := make(map[int64]int)
	scenOn := make(map[int64]int)
	scenDel := make(map[int64]int)
	for _, b := range buses {
		if b.RouteID <= 0 {
			continue
		}
		switch b.Status {
		case "on_route":
			baseOn[b.RouteID]++
			if !disabled[b.ID] {
				scenOn[b.RouteID]++
			}
		case "delayed":
			baseDel[b.RouteID]++
			if !disabled[b.ID] {
				scenDel[b.RouteID]++
			}
		}
	}

	out := Result{Routes: make([]RouteComparison, 0, len(routes))}
	var baseWeightSum, baseWaitWeighted float64
	var scenWeightSum, scenWaitWeighted float64

	for _, r := range routes {
		bOn := baseOn[r.ID]
		bDel := baseDel[r.ID]
		if bOn+bDel == 0 && (r.ActiveBus+r.DelayedBus > 0) {
			bOn = r.ActiveBus
			bDel = r.DelayedBus
		}
		bTotal := bOn + bDel

		sOn := scenOn[r.ID]
		sDel := scenDel[r.ID]
		if bTotal > 0 && len(buses) == 0 {
			sOn = bOn
			sDel = bDel
		}
		extra := sc.ExtraBusesByRoute[r.ID]
		sTotal := max(0, sOn+sDel+extra)
		sOnAdj := max(0, sOn+extra)

		baseWait := expectedWaitMin(r, bOn, bDel, 0)
		routeExtraDelay := 0.0
		if sc.DelayRouteID == r.ID {
			routeExtraDelay = extraDelay
		}
		scenWait := expectedWaitMin(r, sOnAdj, sDel, routeExtraDelay)

		baseLoad := routeLoadRatio(r, 1.0, bOn, bDel, 0)
		scenLoad := routeLoadRatio(r, demandMult, sOnAdj, sDel, routeExtraDelay)

		baseRisk := crowdingLabel(bTotal, baseLoad)
		scenRisk := crowdingLabel(sTotal, scenLoad)

		out.Baseline.ActiveBuses += bTotal
		out.Scenario.ActiveBuses += sTotal
		if baseRisk == "high" {
			out.Baseline.CrowdedRoutes++
		}
		if baseRisk == "unserved" {
			out.Baseline.UnservedRoutes++
		}
		if scenRisk == "high" {
			out.Scenario.CrowdedRoutes++
		}
		if scenRisk == "unserved" {
			out.Scenario.UnservedRoutes++
		}

		// Demand weight (at least 1 so low-traffic routes still count).
		w := math.Max(1.0, float64(r.Trips30d))
		if bTotal > 0 {
			baseWeightSum += w
			baseWaitWeighted += w * baseWait
		}
		if sTotal > 0 {
			scenWeightSum += w
			scenWaitWeighted += w * scenWait
		}

		delta := 0.0
		if bTotal > 0 && sTotal > 0 {
			delta = round1(scenWait - baseWait)
		}

		out.Routes = append(out.Routes, RouteComparison{
			RouteID:         r.ID,
			RouteName:       r.Name,
			LengthKm:        round2(r.LengthM / 1000.0),
			Trips30d:        r.Trips30d,
			BaselineBuses:   bTotal,
			ScenarioBuses:   sTotal,
			BaselineWaitMin: round1(baseWait),
			ScenarioWaitMin: round1(scenWait),
			DeltaWaitMin:    delta,
			LoadRatio:       round2(scenLoad),
			CrowdingRisk:    scenRisk,
			AutoCalibrated:  r.ObservedSpeedKmh > 0 || r.ObservedDwellMin > 0,
		})
	}

	slices.SortFunc(out.Routes, func(a, b RouteComparison) int {
		if a.RouteID < b.RouteID {
			return -1
		}
		if a.RouteID > b.RouteID {
			return 1
		}
		return 0
	})

	if baseWeightSum > 0 {
		out.Baseline.AvgWaitMin = round1(baseWaitWeighted / baseWeightSum)
	}
	if scenWeightSum > 0 {
		out.Scenario.AvgWaitMin = round1(scenWaitWeighted / scenWeightSum)
	}
	out.DeltaWaitMin = round1(out.Scenario.AvgWaitMin - out.Baseline.AvgWaitMin)
	return out
}

// cycleTimeMin estimates a full ping-pong round trip time (2 * length / speed + dwell + delay),
// automatically using geofence-calibrated speed and dwell when available.
func cycleTimeMin(r RouteInput, onRoute, delayed int, extraDelayMin float64) float64 {
	lengthM := r.LengthM
	if lengthM <= 0 {
		lengthM = 3000
	}
	baseSpeed := defaultSpeedKmh
	if r.ObservedSpeedKmh >= 8 && r.ObservedSpeedKmh <= 45 {
		baseSpeed = r.ObservedSpeedKmh
	}
	dwellPerStop := dwellPerStopMin
	if r.ObservedDwellMin >= 0.1 && r.ObservedDwellMin <= 5.0 {
		dwellPerStop = r.ObservedDwellMin
	}
	total := onRoute + delayed
	speedKmh := baseSpeed
	if total > 0 {
		speedKmh = (float64(onRoute)*baseSpeed + float64(delayed)*math.Min(delayedSpeedKmh, baseSpeed*0.65)) / float64(total)
	}
	travelMin := (2.0 * lengthM / 1000.0) / speedKmh * 60.0
	dwellMin := float64(max(2, r.StopCount)) * dwellPerStop * 2.0
	return travelMin + dwellMin + extraDelayMin
}

func expectedWaitMin(r RouteInput, onRoute, delayed int, extraDelayMin float64) float64 {
	total := onRoute + delayed
	if total <= 0 {
		return 0
	}
	cycle := cycleTimeMin(r, onRoute, delayed, extraDelayMin)
	headway := cycle / float64(total)
	return headway / 2.0
}

func routeLoadRatio(r RouteInput, demandMult float64, onRoute, delayed int, extraDelayMin float64) float64 {
	total := onRoute + delayed
	if total <= 0 {
		return 9.99
	}
	// Peak-hour trips ~2.5x daily hourly average.
	hourlyDemand := (float64(r.Trips30d) / (daysWindow * activeHoursDay)) * 2.5 * demandMult
	cycle := cycleTimeMin(r, onRoute, delayed, extraDelayMin)
	departuresPerHour := (60.0 / cycle) * float64(total)
	hourlyCapacity := departuresPerHour * busCapacity
	if hourlyCapacity <= 0 {
		return 9.99
	}
	return hourlyDemand / hourlyCapacity
}

func crowdingLabel(activeBuses int, loadRatio float64) string {
	if activeBuses <= 0 {
		return "unserved"
	}
	if loadRatio >= 0.85 {
		return "high"
	}
	if loadRatio >= 0.45 {
		return "moderate"
	}
	return "low"
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }
func round2(v float64) float64 { return math.Round(v*100) / 100 }
