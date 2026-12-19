// Structured Phase 9 Research Gaps, Implemented Novelties & Measured Benchmarks
// for the temporary /research showcase page (all numbers verified from backend/cmd/phase9bench).

export const RESEARCH_GAPS = [
  {
    id: 'G1',
    title: 'Hardware-vs-Intelligence Chasm in Smart Campus Transit',
    papers: 'P01, P11, P17, P18, P21, P23, P24, P25 (8 IEEE campus papers)',
    problem:
      'Existing campus bus papers either bolt costly per-bus hardware (Raspberry Pi + camera, ESP32 + RFID, 4G/LoRa boxes) onto buses or ship basic Android prototypes using straight-line Haversine d/v_avg with zero ML and zero ETA metrics.',
    solution:
      'Zero-hardware driver smartphones (PWA + Capacitor Android/iOS background service), automatic 35m/50m geofence stop-arrival/dwell capture, road-snapped 3D MapLibre vector tiles, polyline ETA |s_board - s_bus|, and 24/7 Azure cloud deployment.',
    status: 'Filled',
  },
  {
    id: 'G2',
    title: 'Evaluation Rigor & Data-Leakage Crisis in Bus ETA ML',
    papers: 'P02, P03, P04, P05, P07, P08, P09, P12, P14, P20, P25',
    problem:
      'Published 2024–2026 IEEE papers omit physics/historical baselines, use random shuffling or non-causal future features (RT(j+1), pre-split jittering), or skip dwell-time benchmarking.',
    solution:
      'Strict chronological baseline-first protocol (B0 Physics, B1 Historical Mean, M1 Ridge, M2 Weighted k-NN), 5-split expanding Time Series Split (TSS) with scale-free MASE, Log-MAD outlier filtering, and small-fleet learning curves.',
    status: 'Filled',
  },
  {
    id: 'G3',
    title: 'Uncalibrated Point ETAs & Non-Exchangeable Shift Collapse',
    papers: 'P03, P05, P07, P10, P12, P13 (IEEE T-ITS), P15 (IEEE TPAMI), P16',
    problem:
      'Transit ETA & Digital Twin papers output point guesses only. Xu & Xie (IEEE TPAMI 2023) further prove static Split Conformal Prediction collapses under shifting traffic, and bus delays are right-skewed (early arrivals cause missed buses).',
    solution:
      'Pure-Go Asymmetric Sliding-Window Adaptive Conformal Prediction (ASW-ACI) with online alpha_t updates and tighter early-arrival bounds, evaluated on PICP, MPIW, Winkler Score, and Early-Miss Rate.',
    status: 'Filled',
  },
  {
    id: 'G4',
    title: 'Static Offline Models Failing Silently During Disruptions',
    papers: 'P04, P07, P10 (IEEE IoT J. 2026), P13, P14, P19, P29 (IEEE CAI 2026)',
    problem:
      'Alvi et al. (IEEE IoT J. 2026) show Bi-LSTM MAE spikes +61.79% under +20% flow perturbation with zero mitigation; P29 discusses EU AI Act guardrails only conceptually.',
    solution:
      'Live per-route online EWMA Trust Gate with hysteresis auto-fallback to rule physics B0, capping disruption MAE by +30.3% (VIT) and +55.9% to +77.4% (real Zenodo AVL).',
    status: 'Filled',
  },
  {
    id: 'G5',
    title: 'Smart-Card-Free & APC-Free Passenger Demand / Intent Sensing',
    papers: 'P04, P08 & P09 (IEEE T-ITS 2026), P17, P20, P26 (IEEE ITS Mag 2026)',
    problem:
      'City-scale flow GNNs require 3M+ APC smart-card records (and P09 deletes real event surges as "Noise 2"); RFID breaks on exit tap-off; P20 defers intent prediction; P26 shows ~10% human label noise degrades supervised models.',
    solution:
      'Smart-card-free live pre-trip app intent + 1-tap "I boarded" balking conversion + chronological 15-min demand ablation (+35.25% MAE gain), verified under 0–30% Monte Carlo missed-tap noise (+21.93% gain even at 30% drop).',
    status: 'Filled',
  },
  {
    id: 'G6',
    title: 'Descriptive-Only, GPU-Heavy, or Manually Tuned Campus Digital Twins',
    papers: 'P06 (CSTE 2026), P10, P27 (ISCC 2026), P28 (ITSC 2025), P29 (CAI 2026)',
    problem:
      'Existing campus twins need RTX 4090 GPU clusters (P06), 50,000 SUMO hours + loop detectors (P28), municipal V2X RSUs with manual arrival-time tuning (P29), or defer What-If simulation to future work.',
    solution:
      'Live 24/7 client-side 3D vector Digital Twin on a single CPU VM (/admin/twin) with interactive What-If simulation (breakdowns, extra buses, corridor delays, demand surge) auto-calibrated from geofenced stop_arrivals.',
    status: 'Filled',
  },
  {
    id: 'G7',
    title: 'External Real-World AVL Validation Beyond Synthetic Campus Data',
    papers: 'P03, P05 (IEEE ITSC 2025 Zenodo 15839004), P08, P09, P10, P14, P18, P26',
    problem:
      'Evaluating exclusively on synthetic campus trips invites IEEE reviewer skepticism about generalization to noisy, right-skewed operational bus telemetry.',
    solution:
      'Validated SCMTS’s exact pure-Go ETA, 5-Split TSS, ASW-Adaptive CP, Trust Gate, and Learning Curve on 1,492 real Dutch public bus trips from Horn et al.’s CC BY 4.0 Zenodo 15839004 archive (1,392 after Log-MAD cleaning).',
    status: 'Validated',
  },
]

export const IMPLEMENTED_NOVELTIES = [
  {
    num: 'N1',
    tag: 'Core AI',
    title: 'Baseline-First Chronological Evaluation Protocol',
    detail: 'Benchmarks B0 (rule physics), B1 (historical mean), M1 (Ridge), and M2 (weighted k-NN) on strict time-ordered splits with zero future leakage.',
    code: 'backend/eta/eval.go',
  },
  {
    num: 'N2',
    tag: 'Core AI · Unique across 29 papers',
    title: 'Self-Evaluating Online EWMA Trust Gate with Auto-Fallback',
    detail: 'Tracks per-route EWMA errors of ML vs rule physics with hysteresis; automatically reverts to physics during campus disruptions (+77.4% error cap on real AVL).',
    code: 'backend/eta/trustgate.go',
  },
  {
    num: 'N3',
    tag: 'Core AI · Upgraded (P15)',
    title: 'Asymmetric Sliding-Window Adaptive Conformal ETA (ASW-ACI)',
    detail: 'Distribution-free 90% arrival intervals with online alpha_t adaptation and tighter early-arrival protection; holds ~89% coverage under +3m corridor shift (vs 35.8–58.3% static split CP).',
    code: 'backend/eta/conformal.go',
  },
  {
    num: 'N4',
    tag: 'Core AI',
    title: 'Small-Fleet Data-Efficiency Learning Curve',
    detail: 'Maps MAE from N=25 to N=1500 trips, proving lightweight pure-Go Ridge works for small university fleets and pinpointing the exact cold-start crossover (~500 real trips) where Trust Gate protects riders.',
    code: 'backend/eta/eval.go',
  },
  {
    num: 'N5',
    tag: 'Core AI · Audited (P26)',
    title: 'Smart-Card-Free Intent-to-Boarding & Balking Demand Ablation',
    detail: 'Live pre-trip app requests cut 15-min stop-demand MAE by 35.25%, capture wait-time balking (86.5% → 42.5%), and retain +21.93% gain even under 30% missed boarding taps.',
    code: 'backend/demand/demand.go',
  },
  {
    num: 'N6',
    tag: 'Phase 6 Telemetry',
    title: 'Zero-Hardware 35m/50m Hysteresis Geofence Ground-Truthing',
    detail: 'Captures objective stop arrivals, segment run times, and stop dwell times directly from driver smartphone GPS without OBUs, RFID, or cameras.',
    code: 'backend/geofence/geofence.go',
  },
  {
    num: 'N7',
    tag: 'Phase 8 · Upgraded (P29)',
    title: 'Auto-Calibrating Client-Side 3D What-If Digital Twin',
    detail: 'Interactive 3D Mission Control workbench simulating breakdowns, extra buses, corridor delays, and demand surges—auto-calibrated from geofenced stop_arrivals on a single CPU VM.',
    code: 'backend/twin/simulate.go',
  },
  {
    num: 'N8',
    tag: 'Phase 9 · P05 Protocol',
    title: '5-Split Expanding TSS, Scale-Free MASE & Log-MAD Cleaning',
    detail: 'Multi-fold chronological validation (MASE 0.371 VIT / 0.797 Zenodo) with 3×1.4826 MAD outlier filtering on log-durations, preventing single-split bias.',
    code: 'backend/eta/eval.go',
  },
  {
    num: 'N9',
    tag: 'Phase 9 · External Proof',
    title: 'Cross-Continent Real-World AVL Validation (Zenodo 15839004)',
    detail: 'Zero-hardware external validation of the exact pure-Go SCMTS AI engine on 1,392 real European public bus trips (QBUZZ, Netherlands, IEEE ITSC 2025).',
    code: 'backend/cmd/phase9bench/main.go',
  },
  {
    num: 'N10',
    tag: 'Systems & Mobile',
    title: 'Door-to-Door Polyline Ranking & Unified Cross-Platform App',
    detail: 'Ranks shuttles by total walk + directed along-route polyline ETA in one codebase (PWA + Capacitor Android/iOS with background GPS) running 24/7 on Azure.',
    code: 'backend/ranking/ranking.go',
  },
]

export const BENCHMARKS = {
  protocol: [
    { dataset: 'VIT Vellore (6 Routes)', model: 'B0 Rule Physics', mae: '3.044 m', rmse: '3.859 m', p90: '6.419 m', tssMase: '—' },
    { dataset: 'VIT Vellore (6 Routes)', model: 'B1 Historical Mean', mae: '1.535 m', rmse: '1.922 m', p90: '3.176 m', tssMase: '—' },
    { dataset: 'VIT Vellore (6 Routes)', model: 'M1 Ridge + Conformal', mae: '1.203 m', rmse: '1.501 m', p90: '2.483 m', tssMase: '0.371', highlight: true },
    { dataset: 'VIT Vellore (6 Routes)', model: 'M2 Weighted k-NN', mae: '1.389 m', rmse: '1.758 m', p90: '2.860 m', tssMase: '—' },
    { dataset: 'Zenodo Real AVL (GM0059)', model: 'B0 Rule Physics', mae: '0.814 m', rmse: '1.023 m', p90: '1.670 m', tssMase: '—' },
    { dataset: 'Zenodo Real AVL (GM0059)', model: 'B1 Historical Mean', mae: '0.779 m', rmse: '1.003 m', p90: '1.630 m', tssMase: '—' },
    { dataset: 'Zenodo Real AVL (GM0059)', model: 'M1 Ridge + Conformal', mae: '0.782 m', rmse: '1.004 m', p90: '1.642 m', tssMase: '0.797', highlight: true },
    { dataset: 'Zenodo Real AVL (GM0059)', model: 'M2 Weighted k-NN', mae: '0.815 m', rmse: '1.041 m', p90: '1.739 m', tssMase: '—' },
  ],
  conformal: [
    { dataset: 'VIT Vellore', regime: 'Stationary', method: 'Static Split CP', picp: '91.8%', mpiw: '5.21 m', winkler: '6.25', earlyMiss: '4.8%' },
    { dataset: 'VIT Vellore', regime: 'Stationary', method: 'ASW-Adaptive CP', picp: '89.5%', mpiw: '5.31 m', winkler: '6.82', earlyMiss: '4.0%' },
    { dataset: 'VIT Vellore', regime: 'Corridor Shift (+3m)', method: 'Static Split CP', picp: '58.3%', mpiw: '5.21 m', winkler: '16.67', earlyMiss: '1.5%', warn: true },
    { dataset: 'VIT Vellore', regime: 'Corridor Shift (+3m)', method: 'ASW-Adaptive CP', picp: '89.0%', mpiw: '6.00 m', winkler: '7.56', earlyMiss: '3.5%', highlight: true },
    { dataset: 'Zenodo Real AVL', regime: 'Stationary', method: 'Static Split CP', picp: '92.5%', mpiw: '3.70 m', winkler: '4.39', earlyMiss: '0.7%' },
    { dataset: 'Zenodo Real AVL', regime: 'Stationary', method: 'ASW-Adaptive CP', picp: '90.3%', mpiw: '3.22 m', winkler: '4.28', earlyMiss: '3.6%', highlight: true },
    { dataset: 'Zenodo Real AVL', regime: 'Corridor Shift (+3m)', method: 'Static Split CP', picp: '35.8%', mpiw: '3.70 m', winkler: '20.40', earlyMiss: '0.4%', warn: true },
    { dataset: 'Zenodo Real AVL', regime: 'Corridor Shift (+3m)', method: 'ASW-Adaptive CP', picp: '89.2%', mpiw: '4.05 m', winkler: '5.38', earlyMiss: '2.2%', highlight: true },
  ],
  trustGate: [
    { dataset: 'VIT Vellore', scenario: 'Nominal (0% shift)', rule: '3.044 m', ungated: '1.203 m', gated: '1.210 m', fallback: '0.8%', gain: '−0.6%' },
    { dataset: 'VIT Vellore', scenario: 'Severe Disruption (+4.5m)', rule: '3.044 m', ungated: '3.681 m', gated: '2.567 m', fallback: '61.5%', gain: '+30.3%', highlight: true },
    { dataset: 'Zenodo Real AVL', scenario: 'Traffic Surge (+20%)', rule: '0.936 m', ungated: '2.135 m', gated: '0.941 m', fallback: '89.2%', gain: '+55.9%', highlight: true },
    { dataset: 'Zenodo Real AVL', scenario: 'Severe Disruption (+4.5m)', rule: '0.814 m', ungated: '3.653 m', gated: '0.827 m', fallback: '89.2%', gain: '+77.4%', highlight: true },
  ],
  labelNoise: [
    { drop: '0% (Clean)', hist: '2.608', intent: '1.689', gain: '+35.25%' },
    { drop: '5% Missed', hist: '2.542', intent: '1.674', gain: '+34.16%' },
    { drop: '10% Missed', hist: '2.511', intent: '1.702', gain: '+32.20%' },
    { drop: '20% Missed', hist: '2.561', intent: '1.876', gain: '+26.76%' },
    { drop: '30% Missed', hist: '2.755', intent: '2.151', gain: '+21.93%' },
  ],
  balking: [
    { bucket: '0–3 min wait', conv: '86.5%', ratio: '677 / 783' },
    { bucket: '4–6 min wait', conv: '75.7%', ratio: '1,179 / 1,558' },
    { bucket: '7–10 min wait', conv: '61.5%', ratio: '1,174 / 1,910' },
    { bucket: '11+ min wait', conv: '42.5%', ratio: '713 / 1,676' },
  ],
}
