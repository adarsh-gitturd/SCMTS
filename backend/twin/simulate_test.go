package twin

import "testing"

func TestSimulateBreakdownAndAddition(t *testing.T) {
	routes := []RouteInput{
		{ID: 1, Name: "Shuttle 1", LengthM: 3600, StopCount: 10, Trips30d: 400},
		{ID: 2, Name: "Shuttle 2", LengthM: 3200, StopCount: 8, Trips30d: 600},
	}
	buses := []BusInput{
		{ID: 1, RouteID: 1, Status: "on_route"},
		{ID: 2, RouteID: 1, Status: "on_route"},
		{ID: 3, RouteID: 2, Status: "on_route"},
		{ID: 4, RouteID: 2, Status: "delayed"},
	}

	t.Run("disabling a bus increases wait time on that route", func(t *testing.T) {
		res := Simulate(routes, buses, Scenario{DisabledBusIDs: []int64{1}})
		if res.Baseline.ActiveBuses != 4 || res.Scenario.ActiveBuses != 3 {
			t.Fatalf("active buses = %d -> %d, want 4 -> 3", res.Baseline.ActiveBuses, res.Scenario.ActiveBuses)
		}
		if res.Routes[0].ScenarioWaitMin <= res.Routes[0].BaselineWaitMin {
			t.Fatalf("route 1 wait did not increase: %.1f -> %.1f", res.Routes[0].BaselineWaitMin, res.Routes[0].ScenarioWaitMin)
		}
		if res.DeltaWaitMin <= 0 {
			t.Fatalf("campus delta wait = %.1f, want > 0", res.DeltaWaitMin)
		}
	})

	t.Run("adding extra shuttles reduces wait time", func(t *testing.T) {
		res := Simulate(routes, buses, Scenario{ExtraBusesByRoute: map[int64]int{2: 2}})
		if res.Scenario.ActiveBuses != 6 {
			t.Fatalf("scenario buses = %d, want 6", res.Scenario.ActiveBuses)
		}
		if res.Routes[1].ScenarioWaitMin >= res.Routes[1].BaselineWaitMin {
			t.Fatalf("route 2 wait did not decrease: %.1f -> %.1f", res.Routes[1].BaselineWaitMin, res.Routes[1].ScenarioWaitMin)
		}
		if res.DeltaWaitMin >= 0 {
			t.Fatalf("campus delta wait = %.1f, want < 0", res.DeltaWaitMin)
		}
	})

	t.Run("disabling all buses on a route marks it unserved", func(t *testing.T) {
		res := Simulate(routes, buses, Scenario{DisabledBusIDs: []int64{1, 2}})
		if res.Scenario.UnservedRoutes != 1 {
			t.Fatalf("unserved routes = %d, want 1", res.Scenario.UnservedRoutes)
		}
		if res.Routes[0].CrowdingRisk != "unserved" {
			t.Fatalf("route 1 risk = %q, want unserved", res.Routes[0].CrowdingRisk)
		}
	})
}
