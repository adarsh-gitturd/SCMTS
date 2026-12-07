// Command evaleta runs the Phase 7 research evaluation suite (Novelties 1–4):
//   - N1: Baseline-First Evaluation Protocol (B0 Rule, B1 Historical, M1 Ridge+Conformal, M2 k-NN)
//   - N2: Online Trust Gate disruption stress test
//   - N3: Split Conformal 90% empirical coverage & interval width
//   - N4: Small-fleet data-efficiency learning curve
//
// Usage:
//
//	cd backend
//	go run ./cmd/evaleta -in /tmp/trips.csv
package main

import (
	"flag"
	"fmt"
	"log"
	"os"

	"scmts/backend/eta"
)

func main() {
	inPath := flag.String("in", "", "input CSV path from cmd/exporttrips (required)")
	lambda := flag.Float64("lambda", 1.0, "Ridge regularization strength")
	flag.Parse()

	if *inPath == "" {
		log.Fatal("-in is required (path to trips CSV)")
	}
	f, err := os.Open(*inPath)
	if err != nil {
		log.Fatalf("open %s: %v", *inPath, err)
	}
	defer f.Close()

	samples, err := eta.ReadCSV(f)
	if err != nil {
		log.Fatalf("read csv: %v", err)
	}

	fmt.Printf("=== Novelty 1 & 3: Baseline-First Protocol & Conformal Calibration (n=%d) ===\n", len(samples))
	metrics, err := eta.EvaluateProtocol(samples, *lambda)
	if err != nil {
		log.Fatalf("evaluate: %v", err)
	}
	fmt.Printf("%-20s | %7s | %7s | %7s | %8s | %8s\n", "Model", "MAE", "RMSE", "P90", "Cov90", "Width90")
	fmt.Println("---------------------+---------+---------+---------+----------+---------")
	for _, m := range metrics {
		cov := "-"
		wid := "-"
		if m.MeanWidth90 > 0 {
			cov = fmt.Sprintf("%.1f%%", m.Coverage90*100)
			wid = fmt.Sprintf("%.2fm", m.MeanWidth90)
		}
		fmt.Printf("%-20s | %6.3fm | %6.3fm | %6.3fm | %8s | %8s\n", m.Name, m.MAE, m.RMSE, m.P90, cov, wid)
	}

	fmt.Println("\n=== Novelty 4: Small-Fleet Data-Efficiency Learning Curve ===")
	curve, err := eta.LearningCurve(samples, []int{25, 50, 100, 250, 500, 1000, 2500, 5000}, *lambda)
	if err != nil {
		log.Fatalf("learning curve: %v", err)
	}
	fmt.Printf("%8s | %8s | %8s | %8s | %8s\n", "Train N", "B0 Rule", "B1 Hist", "M1 Ridge", "M2 k-NN")
	fmt.Println("---------+----------+----------+----------+---------")
	for _, p := range curve {
		fmt.Printf("%8d | %7.3fm | %7.3fm | %7.3fm | %7.3fm\n", p.TrainSize, p.RuleMAE, p.HistMAE, p.RidgeMAE, p.KNNMAE)
	}
}
