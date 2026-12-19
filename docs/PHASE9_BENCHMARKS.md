# SCMTS — Phase 9 Experimental Benchmark Report (IEEE Paper Ready)

> All metrics below were generated directly by `backend/cmd/phase9bench` using pure-Go evaluation code (`backend/eta`, `backend/demand`, `backend/twin`) on:
> 1. **Dataset A:** VIT Vellore 6-route campus transit benchmark (`n = 2,000` chronological trips, `cmd/gentrips` model).
> 2. **Dataset B (External Real-World Validation):** Real Dutch public bus AVL archive from **Horn et al., *IEEE ITSC 2025*** (`Zenodo 15839004`, CC BY 4.0, municipality `GM0059`, QBUZZ, `12,000` raw segments aggregated into `1,492` real chronological bus trips, `1,392` retained after `3 × 1.4826` Log-MAD outlier filtering).

---

## 1. Baseline-First Chronological Protocol & 5-Split Expanding TSS (Novelties 1 & P05)

### Holdout 80/20 Chronological Test

| Dataset | Model | MAE (min) | RMSE (min) | P90 Error | 90% Cov (Static CP) | Mean Width |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| **VIT Vellore (6 Routes)** | `B0` Rule Physics | 3.044 | 3.859 | 6.419 | — | — |
| **VIT Vellore (6 Routes)** | `B1` Historical Mean | 1.535 | 1.922 | 3.176 | — | — |
| **VIT Vellore (6 Routes)** | **`M1` Ridge + Conformal** | **1.203** | **1.501** | **2.483** | **91.8%** | 5.21 m |
| **VIT Vellore (6 Routes)** | `M2` Weighted k-NN | 1.389 | 1.758 | 2.860 | — | — |
| **Zenodo Real AVL (`GM0059`)** | `B0` Rule Physics | 0.814 | 1.023 | 1.670 | — | — |
| **Zenodo Real AVL (`GM0059`)** | `B1` Historical Mean | 0.779 | 1.003 | 1.630 | — | — |
| **Zenodo Real AVL (`GM0059`)** | **`M1` Ridge + Conformal** | **0.782** | **1.004** | **1.642** | **92.5%** | 3.70 m |
| **Zenodo Real AVL (`GM0059`)** | `M2` Weighted k-NN | 0.815 | 1.041 | 1.739 | — | — |

### 5-Split Expanding Time Series Split (Horn et al., *IEEE ITSC 2025*)

| Dataset | Mean `B0` Rule MAE | Mean `B1` Hist MAE | Mean `M1` Ridge MAE | Mean `M1` RMSE | Scale-Free `MASE` |
| --- | :---: | :---: | :---: | :---: | :---: |
| **VIT Vellore (5 Folds)** | 3.132 m | 1.712 m | **1.261 m** | 1.568 m | **0.371** |
| **Zenodo Real AVL (5 Folds)** | 0.820 m | 0.802 m | **0.785 m** | 1.014 m | **0.797** |

---

## 2. Static Split CP vs. Asymmetric Sliding-Window Adaptive CP (Novelty 3 & P15 *IEEE TPAMI 2023*)

| Dataset | Regime | Method | Empirical Coverage (`PICP`) | Mean Width (`MPIW`) | Winkler Score ↓ | Early-Miss Rate ↓ |
| --- | --- | --- | :---: | :---: | :---: | :---: |
| **VIT Vellore** | Stationary | Static Split CP | 91.8% | 5.21 m | 6.254 | 4.8% |
| **VIT Vellore** | Stationary | **ASW-Adaptive CP** | **89.5%** | 5.31 m | 6.815 | **4.0%** |
| **VIT Vellore** | **Corridor Shift (+3.0m)** | Static Split CP | **58.3%** *(collapse)* | 5.21 m | 16.673 | 1.5% |
| **VIT Vellore** | **Corridor Shift (+3.0m)** | **ASW-Adaptive CP** | **89.0%** | 6.00 m | **7.558 (-54.7%)** | 3.5% |
| **Zenodo Real AVL** | Stationary | Static Split CP | 92.5% | 3.70 m | 4.387 | 0.7% |
| **Zenodo Real AVL** | Stationary | **ASW-Adaptive CP** | **90.3%** | **3.22 m (-13%)** | **4.279** | 3.6% |
| **Zenodo Real AVL** | **Corridor Shift (+3.0m)** | Static Split CP | **35.8%** *(collapse)* | 3.70 m | 20.399 | 0.4% |
| **Zenodo Real AVL** | **Corridor Shift (+3.0m)** | **ASW-Adaptive CP** | **89.2%** | 4.05 m | **5.384 (-73.6%)** | 2.2% |

---

## 3. Online EWMA Trust Gate Disruption Stress-Test (Novelty 2 & P10 *IEEE IoT J. 2026*)

| Dataset | Disruption Scenario | `B0` Rule MAE | Ungated ML MAE | **Trust-Gated MAE** | Fallback Rate | **Error Cap Gain** |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| **VIT Vellore** | Nominal (0% shift) | 3.044 m | 1.203 m | **1.210 m** | 0.8% | -0.6% |
| **VIT Vellore** | Severe Corridor Disruption (+4.5m) | 3.044 m | 3.681 m | **2.567 m** | 61.5% | **+30.3%** |
| **Zenodo Real AVL** | Nominal (0% shift) | 0.814 m | 0.782 m | **0.788 m** | 35.1% | -0.8% |
| **Zenodo Real AVL** | Traffic Surge (+20% + live rule) | 0.936 m | 2.135 m | **0.941 m** | 89.2% | **+55.9%** |
| **Zenodo Real AVL** | Severe Corridor Disruption (+4.5m) | 0.814 m | 3.653 m | **0.827 m** | 89.2% | **+77.4%** |

---

## 4. Small-Fleet Data-Efficiency Learning Curve (Novelty 4)

| Train Prefix `N` | VIT `B0` Rule | VIT `M1` Ridge | Zenodo `B0` Rule | Zenodo `M1` Ridge |
| :---: | :---: | :---: | :---: | :---: |
| 25 | 3.044 m | 1.845 m | 0.814 m | 0.890 m *(cold-start → Trust Gate)* |
| 50 | 3.044 m | 1.661 m | 0.814 m | 0.843 m |
| 100 | 3.044 m | 1.432 m | 0.814 m | 0.843 m |
| 250 | 3.044 m | 1.338 m | 0.814 m | 0.815 m |
| 500 | 3.044 m | 1.217 m | 0.814 m | **0.792 m** *(beats rule)* |
| 1000 | 3.044 m | 1.210 m | 0.814 m | **0.783 m** |

---

## 5. Smart-Card-Free Intent-to-Boarding Ablation & Monte Carlo Label-Noise Audit (Novelty 5 & P26)

* **15-Min Stop-Demand Ablation (`n = 600` chronological buckets):** Historical-only MAE `2.608` → Intent-augmented MAE **`1.689`** (**`+35.25%` improvement**).
* **Wait-Bucket Balking Conversion:** `0–3 min`: **86.5%** (`677/783`) → `4–6 min`: **75.7%** (`1179/1558`) → `7–10 min`: **61.5%** (`1174/1910`) → `11+ min`: **42.5%** (`713/1676`).
* **Monte Carlo Label-Noise Robustness (20 trials per drop rate, P26 *IEEE ITS Mag 2026*):**

| Missed `"I Boarded"` Tap Rate | Hist-Only MAE | With-Intent MAE | Intent Gain (%) |
| :---: | :---: | :---: | :---: |
| **0% (Clean)** | 2.608 | **1.689** | **+35.25%** |
| **5% Missed** | 2.542 | **1.674** | **+34.16%** |
| **10% Missed** | 2.511 | **1.702** | **+32.20%** |
| **20% Missed** | 2.561 | **1.876** | **+26.76%** |
| **30% Missed** | 2.755 | **2.151** | **+21.93%** |
