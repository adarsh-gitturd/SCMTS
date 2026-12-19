# SCMTS IEEE Conference Paper & Publication Figures

This folder contains the complete, Overleaf-ready IEEE two-column conference manuscript (`IEEEtran`) and 4 vector/300-DPI publication figures generated directly from our reproducible Phase 9 benchmark suite (`backend/cmd/phase9bench`).

## Contents

- `scmts_ieee_paper.tex` — Complete 6–8 page IEEE conference paper (`\documentclass[conference]{IEEEtran}`) covering all 7 research gaps, 10 implemented novelties, mathematical formulations (Ridge, Log-MAD, ASW-ACI, EWMA Trust Gate, OLS Intent Demand), 5 benchmark tables, and honest limitations/future work.
- `references.bib` — **29 verified IEEE Xplore references (2023–2026)** extracted directly from our deep-read PDF audit (zero unverified citations).
- `figures/` — 4 publication-grade figures (both vector `.pdf` for crisp LaTeX rendering and 300-DPI `.png` for slides/reports):
  1. `fig1_conformal_shift.{pdf,png}` — 90% Coverage (PICP) & Winkler Penalty under stationary vs. `+3.0 min` corridor shift (VIT + Zenodo 15839004).
  2. `fig2_trust_gate.{pdf,png}` — Online EWMA Trust Gate disruption stress-test across Nominal, `+20%` Traffic Surge, and `+4.5 min` Severe Shift.
  3. `fig3_learning_curve.{pdf,png}` — Cold-start sample-efficiency learning curves ($N = 25 \dots 1{,}500$ trips).
  4. `fig4_demand_noise_balking.{pdf,png}` — 20-trial Monte Carlo missed-tap label-noise audit & empirical wait-induced balking curve.

## How to Compile to PDF on Overleaf (30 Seconds)

1. Go to [overleaf.com](https://www.overleaf.com) → **New Project** → **Upload Project** (or create a Blank Project and upload the files).
2. Upload `scmts_ieee_paper.tex`, `references.bib`, and the `figures/` folder (containing the four `.pdf` files).
3. Click **Recompile** (with compiler set to `pdfLaTeX`, the Overleaf default). Overleaf includes `IEEEtran.cls` and `IEEEtran.bst` out of the box.

## How to Compile Locally (if TeX Live is installed)

```bash
cd paper
pdflatex scmts_ieee_paper.tex
bibtex scmts_ieee_paper
pdflatex scmts_ieee_paper.tex
pdflatex scmts_ieee_paper.tex
```

## Reproducing All Benchmark Numbers

All metrics in Tables II–V and Figures 1–4 are produced directly by:

```bash
cd backend
go run ./cmd/phase9bench -zenodo ../path/to/zenodo_eta.csv -out phase9_results.json
```
