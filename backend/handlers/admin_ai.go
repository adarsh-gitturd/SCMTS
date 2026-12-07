package handlers

import (
	"net/http"

	"scmts/backend/eta"
)

type adminAIStatusResponse struct {
	ModelLoaded   bool                  `json:"model_loaded"`
	SampleCount   int                   `json:"sample_count,omitempty"`
	TrainMAE      float64               `json:"train_mae,omitempty"`
	ValMAE        float64               `json:"val_mae,omitempty"`
	ValRMSE       float64               `json:"val_rmse,omitempty"`
	ConformalQ80  float64               `json:"conformal_q80,omitempty"`
	ConformalQ90  float64               `json:"conformal_q90,omitempty"`
	CalCoverage90 float64               `json:"cal_coverage_90,omitempty"`
	TrustGate     []eta.RouteGateStatus `json:"trust_gate"`
}

// AdminAIStatus returns live Phase 7 AI diagnostics: loaded ETA model metrics,
// Split Conformal quantiles, and per-route online Trust Gate state.
// GET /api/admin/ai/status
func AdminAIStatus(model *eta.Model, gate *eta.TrustGate) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		resp := adminAIStatusResponse{
			ModelLoaded: model != nil,
			TrustGate:   gate.Snapshot(),
		}
		if model != nil {
			resp.SampleCount = model.SampleCount
			resp.TrainMAE = model.TrainMAE
			resp.ValMAE = model.ValMAE
			resp.ValRMSE = model.ValRMSE
			resp.ConformalQ80 = model.ConformalQ80
			resp.ConformalQ90 = model.ConformalQ90
			resp.CalCoverage90 = model.CalCoverage90
		}
		writeJSON(w, http.StatusOK, resp)
	}
}
