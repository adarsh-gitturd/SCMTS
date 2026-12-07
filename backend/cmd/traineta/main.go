// Command traineta trains the Phase 5 Ridge regression ETA model (task 5.2)
// from a CSV exported by cmd/exporttrips and saves it as JSON for the Go
// backend to serve (task 5.3).
//
// Usage:
//
//	cd backend
//	go run ./cmd/traineta -in /tmp/trips.csv -out eta_model.json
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
	outPath := flag.String("out", "eta_model.json", "output JSON model path")
	lambda := flag.Float64("lambda", 1.0, "Ridge L2 regularization strength")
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

	model, err := eta.Train(samples, *lambda)
	if err != nil {
		log.Fatalf("train: %v", err)
	}

	if err := model.SaveFile(*outPath); err != nil {
		log.Fatalf("save %s: %v", *outPath, err)
	}

	fmt.Printf("trained ETA model v%d on %d samples (%d routes)\n", model.Version, model.SampleCount, len(model.RouteIDs))
	fmt.Printf("  train MAE: %.3f min | val MAE: %.3f min | val RMSE: %.3f min\n", model.TrainMAE, model.ValMAE, model.ValRMSE)
	fmt.Printf("  saved to %s\n", *outPath)
}
