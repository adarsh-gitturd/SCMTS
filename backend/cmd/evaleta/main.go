// Command evaleta runs the complete Phase 9 IEEE Research Evaluation Suite:
//   - N1: Baseline-First Evaluation Protocol (B0 Rule, B1 Historical, M1 Ridge+Conformal, M2 k-NN)
//   - N2: Online Trust Gate Disruption Stress-Test (Alvi et al., IEEE IoT J. 2026)
//   - N3: Static Split CP vs Asymmetric Sliding-Window Adaptive CP (Xu & Xie, IEEE TPAMI 2023)
//   - N4: Small-Fleet Data-Efficiency Learning Curve
//   - P05: 5-Split Expanding Time Series Split (TSS) with scale-free MASE & Log-MAD outlier check
//
// Usage:
//
//	cd backend
//	go run ./cmd/evaleta -in /tmp/trips.csv -json /tmp/eval.json
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"

	"scmts/backend/eta"
)

type evalReport struct {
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

func main() {
	inPath := flag.String("in", "", "input CSV path from cmd/exporttrips (required)")
	label := flag.String("label", "VIT Vellore", "dataset label for report")
	lambda := flag.Float64("lambda", 1.0, "Ridge regularization strength")
	shift := flag.Float64("shift", 3.0, "injected corridor shift in minutes for conformal stress test")
	clean := flag.Bool("logmad", false, "apply 3*1.4826 Log-MAD outlier filter before evaluation")
	jsonOut := flag.String("json", "", "optional JSON report output path")
	flag.Parse()

	if *inPath == "" {
		log.Fatal("-in is required (path to trips CSV)")
	}
	f, err := os.Open(*inPath)
	if err != nil {
		log.Fatalf("open %s: %v", *inPath, err)
	}
	defer f.Close()

	rawSamples, err := eta.ReadCSV(f)
	if err != nil {
		log.Fatalf("read csv: %v", err)
	}

	samples := rawSamples
	removed := 0
	if *clean {
		samples, removed = eta.LogMADFilter(rawSamples)
	}

	fmt.Printf("=== [%s] N1 & N3: Baseline-First Protocol (n=%d, log-MAD removed=%d) ===\n", *label, len(samples), removed)
	metrics, err := eta.EvaluateProtocol(samples, *lambda)
	if err != nil {
		log.Fatalf("evaluate: %v", err)
	}
	fmt.Printf("%-20s | %7s | %7s | %7s | %8s | %8s\n", "Model", "MAE", "RMSE", "P90", "Cov90", "Width90")
	fmt.Println("---------------------+---------+---------+---------+----------+---------")
	for _, m := range metrics {
		cov, wid := "-", "-"
		if m.MeanWidth90 > 0 {
			cov = fmt.Sprintf("%.1f%%", m.Coverage90*100)
			wid = fmt.Sprintf("%.2fm", m.MeanWidth90)
		}
		fmt.Printf("%-20s | %6.3fm | %6.3fm | %6.3fm | %8s | %8s\n", m.Name, m.MAE, m.RMSE, m.P90, cov, wid)
	}

	fmt.Println("\n=== P05: 5-Split Expanding Time Series Split (TSS) & MASE ===")
	tss, err := eta.EvaluateExpandingTSS(samples, *lambda, 5)
	if err != nil {
		log.Fatalf("tss: %v", err)
	}
	fmt.Printf("Mean across 5 folds: B0 Rule=%.3fm | B1 Hist=%.3fm | M1 Ridge=%.3fm (RMSE=%.3fm, MASE=%.3f)\n",
		tss.MeanRuleMAE, tss.MeanHistMAE, tss.MeanRidgeMAE, tss.MeanRidgeRMSE, tss.MeanRidgeMASE)

	fmt.Printf("\n=== P15/P12/P16: Static Split CP vs Asymmetric Sliding-Window Adaptive CP (shift=+%.1fm) ===\n", *shift)
	conf, err := eta.EvaluateConformalComparison(samples, *lambda, *shift)
	if err != nil {
		log.Fatalf("conformal: %v", err)
	}
	fmt.Printf("%-18s | %-20s | %7s | %7s | %8s | %9s\n", "Method", "Regime", "PICP", "MPIW", "Winkler", "EarlyMiss")
	fmt.Println("-------------------+----------------------+---------+---------+----------+----------")
	for _, c := range conf {
		fmt.Printf("%-18s | %-20s | %6.1f%% | %6.2fm | %8.3f | %8.1f%%\n",
			c.Method, c.Regime, c.PICP*100, c.MPIW, c.WinklerScore, c.EarlyMissRate*100)
	}

	fmt.Println("\n=== P10/N2: Online Trust Gate Disruption Stress-Test ===")
	stress, err := eta.EvaluateDisruptionStressTest(samples, *lambda)
	if err != nil {
		log.Fatalf("stress: %v", err)
	}
	fmt.Printf("%-34s | %7s | %8s | %8s | %8s | %8s\n", "Scenario", "Rule", "Ungated", "Gated", "Fallback", "CapGain")
	fmt.Println("-----------------------------------+---------+----------+----------+----------+---------")
	for _, s := range stress {
		fmt.Printf("%-34s | %6.3fm | %7.3fm | %7.3fm | %7.1f%% | %7.1f%%\n",
			s.Scenario, s.RuleMAE, s.UngatedMLMAE, s.TrustGatedMAE, s.FallbackRatePct, s.ErrorCapGainPct)
	}

	fmt.Println("\n=== N4: Small-Fleet Data-Efficiency Learning Curve ===")
	curve, err := eta.LearningCurve(samples, []int{25, 50, 100, 250, 500, 1000, 2500, 5000}, *lambda)
	if err != nil {
		log.Fatalf("learning curve: %v", err)
	}
	fmt.Printf("%8s | %8s | %8s | %8s | %8s\n", "Train N", "B0 Rule", "B1 Hist", "M1 Ridge", "M2 k-NN")
	fmt.Println("---------+----------+----------+----------+---------")
	for _, p := range curve {
		fmt.Printf("%8d | %7.3fm | %7.3fm | %7.3fm | %7.3fm\n", p.TrainSize, p.RuleMAE, p.HistMAE, p.RidgeMAE, p.KNNMAE)
	}

	if *jsonOut != "" {
		rep := evalReport{
			Dataset:       *label,
			RawCount:      len(rawSamples),
			CleanedCount:  len(samples),
			Outliers:      removed,
			Protocol:      metrics,
			ExpandingTSS:  tss,
			Conformal:     conf,
			StressTest:    stress,
			LearningCurve: curve,
		}
		b, err := json.MarshalIndent(rep, "", "  ")
		if err != nil {
			log.Fatalf("marshal json: %v", err)
		}
		if err := os.WriteFile(*jsonOut, b, 0o644); err != nil {
			log.Fatalf("write %s: %v", *jsonOut, err)
		}
		fmt.Printf("\nSaved JSON report to %s\n", *jsonOut)
	}
}
