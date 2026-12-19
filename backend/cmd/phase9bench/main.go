// Command phase9bench runs the complete, reproducible Phase 9 IEEE Experimental
// Benchmark Suite for SCMTS on:
//   - Dataset A: VIT Vellore 6-route campus transit benchmark (2,000 trips)
//   - Dataset B: Optional external real-world AVL CSV (e.g., Horn et al., IEEE ITSC 2025, Zenodo 15839004)
//   - Novelty 5: Smart-card-free intent-to-boarding ablation, balking curve & Monte Carlo label-noise audit (0-30%)
//
// Usage:
//
//	cd backend
//	go run ./cmd/phase9bench -zenodo /path/to/zenodo_eta.csv -out /tmp/phase9.json
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"math"
	"math/rand"
	"os"

	"scmts/backend/demand"
	"scmts/backend/eta"
)

type etaSuite struct {
	Dataset       string                    `json:"dataset"`
	RawCount      int                       `json:"raw_count"`
	CleanedCount  int                       `json:"cleaned_count"`
	Outliers      int                       `json:"outliers_removed"`
	Protocol      []eta.EvalMetrics         `json:"protocol"`
	ExpandingTSS  eta.TSSSummary            `json:"expanding_tss"`
	Conformal     []eta.ConformalMetrics    `json:"conformal"`
	StressTest    []eta.DisruptionStressRow `json:"stress_test"`
	LearningCurve []eta.LearningCurvePoint  `json:"learning_curve"`
}

type demandSuite struct {
	Buckets    int                       `json:"buckets"`
	Ablation   demand.AblationResult     `json:"ablation"`
	Conversion []demand.ConversionBucket `json:"conversion"`
	LabelNoise []demand.LabelNoisePoint  `json:"label_noise"`
}

type fullReport struct {
	VIT    etaSuite    `json:"vit"`
	Zenodo *etaSuite   `json:"zenodo,omitempty"`
	Demand demandSuite `json:"demand"`
}

func generateVITTrips(n int) []eta.Sample {
	rng := rand.New(rand.NewSource(20261212))
	rushExtra := [24]float64{8: 4.0, 9: 2.0, 13: 2.0, 17: 5.0, 18: 3.0}
	hourW := [24]float64{
		6: 2, 7: 6, 8: 10, 9: 8, 10: 4, 11: 4, 12: 6, 13: 8,
		14: 5, 15: 5, 16: 7, 17: 10, 18: 8, 19: 4, 20: 2, 21: 1,
	}
	routeBaseETA := [7]float64{0, 7.5, 6.5, 6.0, 8.0, 5.5, 7.0}

	out := make([]eta.Sample, 0, n)
	for i := range n {
		day := i / 65
		wd := (day % 7) + 1
		// Pick weighted campus hour 7..21
		h := 7 + (i*3+rng.Intn(5))%15
		if rng.Float64() < 0.35 {
			peaks := []int{8, 9, 13, 17, 18}
			h = peaks[rng.Intn(len(peaks))]
		}
		routeID := int64(1 + rng.Intn(6))
		isRush := rushExtra[h] > 0
		delayedProb := 0.07
		if isRush {
			delayedProb = 0.22
		}
		status := "on_route"
		delayedExtra := 0.0
		if rng.Float64() < delayedProb {
			status = "delayed"
			delayedExtra = 3.0
		}
		worseExtra := 0.0
		if routeID == 2 {
			worseExtra = 3.5 // busy Men's Hostels -> PRP corridor
		}
		wkndAdj := 0.0
		if wd >= 6 {
			wkndAdj = -1.2
		}
		pax := -1
		if rng.Float64() >= 0.25 {
			p := 8.0 + 30.0*(hourW[h]/10.0) + rng.NormFloat64()*5.0
			pax = int(math.Max(0, math.Min(45, math.Round(p))))
		}
		noise := math.Max(-6.0, math.Min(6.0, rng.NormFloat64()*1.5))
		delay := rushExtra[h] + worseExtra + delayedExtra + wkndAdj + noise
		baseETA := routeBaseETA[routeID]
		actual := math.Max(1.0, baseETA+delay)

		out = append(out, eta.Sample{
			RouteID:           routeID,
			BoardStopID:       1,
			DestStopID:        4,
			StartHour:         h,
			StartWeekday:      wd,
			BusStatus:         status,
			Passengers:        pax,
			PredictedETAMin:   baseETA,
			ActualDurationMin: actual,
			DelayMin:          actual - baseETA,
		})
	}
	return out
}

func generateVITDemandBuckets(n int) []demand.Bucket {
	rng := rand.New(rand.NewSource(20261219))
	out := make([]demand.Bucket, 0, n)
	for i := range n {
		wd := ((i / 24) % 7) + 1
		isWknd := wd >= 6
		h := 7 + (i % 15)
		routeID := int64(1 + (i % 6))

		base := 6.0
		if h == 8 || h == 9 || h == 13 || h == 17 || h == 18 {
			base = 18.0
		}
		if isWknd {
			base *= 0.4
		}
		// Realistic sudden campus surge (class dispersal / rain / fest) in ~15% of windows
		if rng.Float64() < 0.15 {
			base *= 1.85
		}
		intent := max(1, int(math.Round(base+rng.NormFloat64()*3.0)))
		etaMin := 2 + rng.Intn(13) // 2..14 min predicted wait
		// Balking curve: higher predicted wait -> lower conversion
		convProb := 0.88
		if etaMin >= 11 {
			convProb = 0.42
		} else if etaMin >= 7 {
			convProb = 0.64
		} else if etaMin >= 4 {
			convProb = 0.78
		}
		boarded := 0
		for range intent {
			if rng.Float64() < convProb {
				boarded++
			}
		}
		out = append(out, demand.Bucket{
			RouteID:      routeID,
			StartHour:    h,
			IsWeekend:    isWknd,
			IntentCount:  intent,
			BoardedCount: boarded,
			PredictedETA: etaMin,
		})
	}
	return out
}

func runETASuite(label string, raw []eta.Sample, applyLogMAD bool) etaSuite {
	samples := raw
	removed := 0
	if applyLogMAD {
		samples, removed = eta.LogMADFilter(raw)
	}
	proto, err := eta.EvaluateProtocol(samples, 1.0)
	if err != nil {
		log.Fatalf("%s protocol: %v", label, err)
	}
	tss, err := eta.EvaluateExpandingTSS(samples, 1.0, 5)
	if err != nil {
		log.Fatalf("%s tss: %v", label, err)
	}
	conf, err := eta.EvaluateConformalComparison(samples, 1.0, 3.0)
	if err != nil {
		log.Fatalf("%s conformal: %v", label, err)
	}
	stress, err := eta.EvaluateDisruptionStressTest(samples, 1.0)
	if err != nil {
		log.Fatalf("%s stress: %v", label, err)
	}
	curve, err := eta.LearningCurve(samples, []int{25, 50, 100, 250, 500, 1000, 1500}, 1.0)
	if err != nil {
		log.Fatalf("%s curve: %v", label, err)
	}
	return etaSuite{
		Dataset:       label,
		RawCount:      len(raw),
		CleanedCount:  len(samples),
		Outliers:      removed,
		Protocol:      proto,
		ExpandingTSS:  tss,
		Conformal:     conf,
		StressTest:    stress,
		LearningCurve: curve,
	}
}

func main() {
	zenodoPath := flag.String("zenodo", "", "optional real-world AVL CSV in eta.CSVHeader format")
	outPath := flag.String("out", "", "JSON report output path")
	flag.Parse()

	vitSamples := generateVITTrips(2000)
	vitRes := runETASuite("VIT Vellore 6-Route Campus Benchmark", vitSamples, false)

	var zenRes *etaSuite
	if *zenodoPath != "" {
		f, err := os.Open(*zenodoPath)
		if err != nil {
			log.Fatalf("open zenodo csv: %v", err)
		}
		defer f.Close()
		zSamples, err := eta.ReadCSV(f)
		if err != nil {
			log.Fatalf("read zenodo csv: %v", err)
		}
		r := runETASuite("Zenodo 15839004 Real Dutch AVL (GM0059)", zSamples, true)
		zenRes = &r
	}

	buckets := generateVITDemandBuckets(600)
	abl, err := demand.EvaluateAblation(buckets)
	if err != nil {
		log.Fatalf("demand ablation: %v", err)
	}
	conv := demand.ConversionByWait(buckets)
	noise, err := demand.EvaluateLabelNoise(buckets, []int{0, 5, 10, 20, 30}, 20)
	if err != nil {
		log.Fatalf("label noise: %v", err)
	}

	rep := fullReport{
		VIT:    vitRes,
		Zenodo: zenRes,
		Demand: demandSuite{
			Buckets:    len(buckets),
			Ablation:   abl,
			Conversion: conv,
			LabelNoise: noise,
		},
	}

	b, err := json.MarshalIndent(rep, "", "  ")
	if err != nil {
		log.Fatalf("marshal: %v", err)
	}
	if *outPath != "" {
		if err := os.WriteFile(*outPath, b, 0o644); err != nil {
			log.Fatalf("write %s: %v", *outPath, err)
		}
		fmt.Printf("Wrote full Phase 9 benchmark report to %s\n", *outPath)
	} else {
		fmt.Println(string(b))
	}
}
