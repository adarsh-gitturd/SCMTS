// Package eta implements a lightweight Ridge linear regression model for
// campus bus delay/ETA prediction (Phase 5). It has zero external dependencies
// and is designed to refine the rule-based ETA from package ranking while
// always allowing a clean fallback to rule-based values.
package eta

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"slices"
	"strconv"
	"time"
)

const (
	modelVersion   = 1
	defaultMinDel  = -5.0
	defaultMaxDel  = 30.0
	minTrainRows   = 20
	passengerScale = 50.0
)

// CSVHeader is the column order written by cmd/exporttrips and read by cmd/traineta.
var CSVHeader = []string{
	"route_id",
	"board_stop_id",
	"dest_stop_id",
	"start_hour",
	"start_weekday",
	"bus_status_at_start",
	"passengers_logged",
	"predicted_eta_min",
	"actual_duration_min",
	"delay_min",
}

// Sample is one completed, timed trip row used for training/evaluation.
type Sample struct {
	RouteID           int64
	BoardStopID       int64
	DestStopID        int64
	StartHour         int
	StartWeekday      int
	BusStatus         string
	Passengers        int // -1 when NULL / unknown
	PredictedETAMin   float64
	ActualDurationMin float64
	DelayMin          float64
}

// Features are the runtime inputs available when ranking a candidate bus.
type Features struct {
	RouteID      int64
	StartHour    int
	StartWeekday int
	BusStatus    string
	Passengers   int // -1 when unknown
	BaseETAMin   float64
}

// Model holds trained Ridge regression weights, Split Conformal Prediction
// quantiles for uncertainty intervals, and evaluation metadata.
type Model struct {
	Version       int       `json:"version"`
	TrainedAt     string    `json:"trained_at"`
	SampleCount   int       `json:"sample_count"`
	TrainMAE      float64   `json:"train_mae"`
	ValMAE        float64   `json:"val_mae"`
	ValRMSE       float64   `json:"val_rmse"`
	ConformalQ80  float64   `json:"conformal_q80"`
	ConformalQ90  float64   `json:"conformal_q90"`
	CalCoverage90 float64   `json:"cal_coverage_90"`
	RouteIDs      []int64   `json:"route_ids"`
	FeatureNames  []string  `json:"feature_names"`
	Weights       []float64 `json:"weights"`
	MinDelayMin   float64   `json:"min_delay_min"`
	MaxDelayMin   float64   `json:"max_delay_min"`
}

// Train fits a Ridge regression model predicting DelayMin from route, hour,
// weekend, bus status, and passenger count. Uses an 80/20 deterministic split
// for validation metrics.
func Train(samples []Sample, lambda float64) (*Model, error) {
	if len(samples) < minTrainRows {
		return nil, fmt.Errorf("need at least %d samples to train, got %d", minTrainRows, len(samples))
	}
	if lambda <= 0 || math.IsNaN(lambda) || math.IsInf(lambda, 0) {
		lambda = 1.0
	}

	routeSet := make(map[int64]struct{})
	for _, s := range samples {
		if s.RouteID > 0 {
			routeSet[s.RouteID] = struct{}{}
		}
	}
	routeIDs := make([]int64, 0, len(routeSet))
	for id := range routeSet {
		routeIDs = append(routeIDs, id)
	}
	slices.Sort(routeIDs)

	names := featureNames(routeIDs)
	d := len(names)

	// Chronological split: first 75% train, last 25% calibration/validation (no leakage).
	splitIdx := (len(samples) * 3) / 4
	if splitIdx < 10 {
		splitIdx = len(samples) - 5
	}
	trainSamples := samples[:splitIdx]
	valSamples := samples[splitIdx:]

	// Build normal equations: (X^T X + lambda*I) w = X^T y (do not penalize bias w[0]).
	xtx := make([][]float64, d)
	for i := range xtx {
		xtx[i] = make([]float64, d)
	}
	xty := make([]float64, d)

	for _, s := range trainSamples {
		x := encodeFeatures(Features{
			RouteID:      s.RouteID,
			StartHour:    s.StartHour,
			StartWeekday: s.StartWeekday,
			BusStatus:    s.BusStatus,
			Passengers:   s.Passengers,
			BaseETAMin:   s.PredictedETAMin,
		}, routeIDs)
		y := s.DelayMin
		for i := range d {
			if x[i] == 0 {
				continue
			}
			xty[i] += x[i] * y
			for j := i; j < d; j++ {
				if x[j] != 0 {
					xtx[i][j] += x[i] * x[j]
				}
			}
		}
	}
	for i := range d {
		for j := 0; j < i; j++ {
			xtx[i][j] = xtx[j][i]
		}
		if i > 0 {
			xtx[i][i] += lambda
		} else {
			xtx[i][i] += 1e-6
		}
	}

	weights, err := solveLinear(xtx, xty)
	if err != nil {
		return nil, fmt.Errorf("solve normal equations: %w", err)
	}

	m := &Model{
		Version:      modelVersion,
		TrainedAt:    time.Now().UTC().Format(time.RFC3339),
		SampleCount:  len(samples),
		RouteIDs:     routeIDs,
		FeatureNames: names,
		Weights:      weights,
		MinDelayMin:  defaultMinDel,
		MaxDelayMin:  defaultMaxDel,
	}

	m.TrainMAE, _ = evalMetrics(m, trainSamples)
	m.ValMAE, m.ValRMSE = evalMetrics(m, valSamples)
	m.ConformalQ80, m.ConformalQ90, m.CalCoverage90 = calibrateConformal(m, valSamples)
	return m, nil
}

// calibrateConformal computes finite-sample Split Conformal Prediction half-widths
// (q80, q90) from absolute residuals on the held-out calibration split.
func calibrateConformal(m *Model, cal []Sample) (q80, q90, cov90 float64) {
	residuals := make([]float64, 0, len(cal))
	for _, s := range cal {
		pred, ok := m.PredictDelay(Features{
			RouteID:      s.RouteID,
			StartHour:    s.StartHour,
			StartWeekday: s.StartWeekday,
			BusStatus:    s.BusStatus,
			Passengers:   s.Passengers,
			BaseETAMin:   s.PredictedETAMin,
		})
		if !ok {
			continue
		}
		residuals = append(residuals, math.Abs(s.DelayMin-pred))
	}
	if len(residuals) == 0 {
		return 0, 0, 0
	}
	slices.Sort(residuals)
	quantile := func(alpha float64) float64 {
		n := len(residuals)
		idx := int(math.Ceil(float64(n+1)*(1-alpha))) - 1
		if idx < 0 {
			idx = 0
		}
		if idx >= n {
			idx = n - 1
		}
		return math.Round(residuals[idx]*1000) / 1000
	}
	q80 = quantile(0.20)
	q90 = quantile(0.10)
	var inside int
	for _, r := range residuals {
		if r <= q90 {
			inside++
		}
	}
	cov90 = math.Round((float64(inside)/float64(len(residuals)))*1000) / 1000
	return q80, q90, cov90
}

// PredictInterval returns the ML-refined point ETA and its 90% Split Conformal
// Prediction interval [lowMin, highMin] (Novelty 3).
func (m *Model) PredictInterval(f Features) (etaMin, lowMin, highMin int, ok bool) {
	delay, ok := m.PredictDelay(f)
	if !ok {
		return 0, 0, 0, false
	}
	center := f.BaseETAMin + delay
	etaMin = max(0, int(math.Round(center)))
	q := m.ConformalQ90
	if q <= 0 {
		return etaMin, etaMin, etaMin, true
	}
	lowMin = max(0, int(math.Floor(center-q)))
	highMin = max(etaMin, int(math.Ceil(center+q)))
	return etaMin, lowMin, highMin, true
}

// PredictDelay returns the predicted delay in minutes and true if the model
// can score f. Returns (0, false) if the model is nil, invalid, or the route
// was never seen during training (signalling caller to use rule-based fallback).
func (m *Model) PredictDelay(f Features) (float64, bool) {
	if m == nil || len(m.Weights) == 0 || len(m.Weights) != len(featureNames(m.RouteIDs)) {
		return 0, false
	}
	if !slices.Contains(m.RouteIDs, f.RouteID) {
		return 0, false
	}
	if f.StartHour < 0 || f.StartHour > 23 || f.StartWeekday < 1 || f.StartWeekday > 7 {
		return 0, false
	}
	x := encodeFeatures(f, m.RouteIDs)
	var sum float64
	for i, w := range m.Weights {
		sum += w * x[i]
	}
	if math.IsNaN(sum) || math.IsInf(sum, 0) {
		return 0, false
	}
	if sum < m.MinDelayMin {
		sum = m.MinDelayMin
	}
	if sum > m.MaxDelayMin {
		sum = m.MaxDelayMin
	}
	return sum, true
}

// PredictETA returns the ML-refined whole-minute ETA (>= 0) and true, or
// (0, false) if fallback to rule-based ETA should be used.
func (m *Model) PredictETA(f Features) (int, bool) {
	delay, ok := m.PredictDelay(f)
	if !ok {
		return 0, false
	}
	refined := math.Round(f.BaseETAMin + delay)
	if refined < 0 {
		refined = 0
	}
	return int(refined), true
}

// SaveFile writes the model to path as indented JSON.
func (m *Model) SaveFile(path string) error {
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0o644)
}

// LoadFile reads and validates a saved JSON model from path.
func LoadFile(path string) (*Model, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var m Model
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, fmt.Errorf("parse model: %w", err)
	}
	if m.Version != modelVersion {
		return nil, fmt.Errorf("unsupported model version %d", m.Version)
	}
	want := len(featureNames(m.RouteIDs))
	if len(m.Weights) != want {
		return nil, fmt.Errorf("model weight length %d does not match expected %d", len(m.Weights), want)
	}
	if m.MaxDelayMin <= m.MinDelayMin {
		m.MinDelayMin = defaultMinDel
		m.MaxDelayMin = defaultMaxDel
	}
	return &m, nil
}

// ReadCSV parses samples from a CSV produced by cmd/exporttrips.
func ReadCSV(r io.Reader) ([]Sample, error) {
	cr := csv.NewReader(r)
	cr.FieldsPerRecord = -1
	header, err := cr.Read()
	if err != nil {
		return nil, fmt.Errorf("read csv header: %w", err)
	}
	if !slices.Equal(header, CSVHeader) {
		return nil, errors.New("unexpected CSV header")
	}

	var samples []Sample
	for {
		rec, err := cr.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("read csv row: %w", err)
		}
		s, err := parseCSVRow(rec)
		if err != nil {
			continue // skip malformed rows cleanly
		}
		samples = append(samples, s)
	}
	return samples, nil
}

func parseCSVRow(rec []string) (Sample, error) {
	if len(rec) != len(CSVHeader) {
		return Sample{}, errors.New("wrong column count")
	}
	routeID, err := strconv.ParseInt(rec[0], 10, 64)
	if err != nil || routeID <= 0 {
		return Sample{}, errors.New("bad route_id")
	}
	boardID, _ := strconv.ParseInt(rec[1], 10, 64)
	destID, _ := strconv.ParseInt(rec[2], 10, 64)
	hour, err := strconv.Atoi(rec[3])
	if err != nil || hour < 0 || hour > 23 {
		return Sample{}, errors.New("bad start_hour")
	}
	weekday, err := strconv.Atoi(rec[4])
	if err != nil || weekday < 1 || weekday > 7 {
		return Sample{}, errors.New("bad start_weekday")
	}
	passengers := -1
	if rec[6] != "" {
		if p, err := strconv.Atoi(rec[6]); err == nil && p >= 0 {
			passengers = p
		}
	}
	predETA, err := strconv.ParseFloat(rec[7], 64)
	if err != nil || math.IsNaN(predETA) || math.IsInf(predETA, 0) {
		return Sample{}, errors.New("bad predicted_eta_min")
	}
	actualDur, err := strconv.ParseFloat(rec[8], 64)
	if err != nil || math.IsNaN(actualDur) || math.IsInf(actualDur, 0) {
		return Sample{}, errors.New("bad actual_duration_min")
	}
	delayMin, err := strconv.ParseFloat(rec[9], 64)
	if err != nil || math.IsNaN(delayMin) || math.IsInf(delayMin, 0) {
		return Sample{}, errors.New("bad delay_min")
	}
	return Sample{
		RouteID:           routeID,
		BoardStopID:       boardID,
		DestStopID:        destID,
		StartHour:         hour,
		StartWeekday:      weekday,
		BusStatus:         rec[5],
		Passengers:        passengers,
		PredictedETAMin:   predETA,
		ActualDurationMin: actualDur,
		DelayMin:          delayMin,
	}, nil
}

func featureNames(routeIDs []int64) []string {
	names := make([]string, 0, 5+24+len(routeIDs))
	names = append(names, "bias", "is_delayed", "is_weekend", "passengers_norm", "passengers_known")
	for h := range 24 {
		names = append(names, fmt.Sprintf("hour_%02d", h))
	}
	for _, id := range routeIDs {
		names = append(names, fmt.Sprintf("route_%d", id))
	}
	return names
}

func encodeFeatures(f Features, routeIDs []int64) []float64 {
	x := make([]float64, 5+24+len(routeIDs))
	x[0] = 1.0
	if f.BusStatus == "delayed" {
		x[1] = 1.0
	}
	if f.StartWeekday >= 6 {
		x[2] = 1.0
	}
	if f.Passengers >= 0 {
		x[3] = float64(f.Passengers) / passengerScale
		x[4] = 1.0
	}
	if f.StartHour >= 0 && f.StartHour < 24 {
		x[5+f.StartHour] = 1.0
	}
	if idx, ok := slices.BinarySearch(routeIDs, f.RouteID); ok {
		x[5+24+idx] = 1.0
	}
	return x
}

func evalMetrics(m *Model, samples []Sample) (mae, rmse float64) {
	if len(samples) == 0 {
		return 0, 0
	}
	var absSum, sqSum float64
	var n int
	for _, s := range samples {
		pred, ok := m.PredictDelay(Features{
			RouteID:      s.RouteID,
			StartHour:    s.StartHour,
			StartWeekday: s.StartWeekday,
			BusStatus:    s.BusStatus,
			Passengers:   s.Passengers,
			BaseETAMin:   s.PredictedETAMin,
		})
		if !ok {
			continue
		}
		err := pred - s.DelayMin
		absSum += math.Abs(err)
		sqSum += err * err
		n++
	}
	if n == 0 {
		return 0, 0
	}
	mae = math.Round((absSum/float64(n))*1000) / 1000
	rmse = math.Round(math.Sqrt(sqSum/float64(n))*1000) / 1000
	return mae, rmse
}

// solveLinear solves Ax = b via Gaussian elimination with partial pivoting.
func solveLinear(a [][]float64, b []float64) ([]float64, error) {
	n := len(b)
	aug := make([][]float64, n)
	for i := range n {
		aug[i] = make([]float64, n+1)
		copy(aug[i], a[i])
		aug[i][n] = b[i]
	}

	for col := range n {
		pivot := col
		maxVal := math.Abs(aug[col][col])
		for row := col + 1; row < n; row++ {
			if v := math.Abs(aug[row][col]); v > maxVal {
				maxVal = v
				pivot = row
			}
		}
		if maxVal < 1e-12 {
			return nil, errors.New("singular matrix")
		}
		aug[col], aug[pivot] = aug[pivot], aug[col]

		div := aug[col][col]
		for j := col; j <= n; j++ {
			aug[col][j] /= div
		}
		for row := range n {
			if row == col {
				continue
			}
			factor := aug[row][col]
			if factor == 0 {
				continue
			}
			for j := col; j <= n; j++ {
				aug[row][j] -= factor * aug[col][j]
			}
		}
	}

	x := make([]float64, n)
	for i := range n {
		x[i] = aug[i][n]
	}
	return x, nil
}
