import { useState } from 'react'
import { Link } from 'react-router-dom'
import { hapticTap } from '../mobile/nativeBridge.js'
import ThemeDotPicker from '../mobile/ThemeDotPicker.jsx'
import { BENCHMARKS, IMPLEMENTED_NOVELTIES, RESEARCH_GAPS } from '../research/benchmarkData.js'

export default function ResearchPage() {
  const [tab, setTab] = useState('gaps') // 'gaps' | 'novelties' | 'benchmarks'

  return (
    <main className="app research-page">
      <header className="app-header app-header--admin app-header--safe-top">
        <div className="brand">
          <Link to="/login" className="research-back" aria-label="Back to landing page">
            ←
          </Link>
          <div className="admin-header__titles">
            <h1>Research &amp; Phase 9</h1>
            <p className="admin-header__hello">29 IEEE Papers · 7 Gaps · 10 Novelties</p>
          </div>
        </div>
        <div className="app-header__actions">
          <ThemeDotPicker />
        </div>
      </header>

      <div className="research-body">
        {/* Summary KPI Strip */}
        <section className="research-stats" aria-label="Research summary">
          <div className="research-stat">
            <span className="research-stat__val">29</span>
            <span className="research-stat__lbl">IEEE Papers Audited</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__val">7 / 7</span>
            <span className="research-stat__lbl">Gaps Addressed</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__val">89.2%</span>
            <span className="research-stat__lbl">ASW-CP Shift Cov</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__val">+77.4%</span>
            <span className="research-stat__lbl">Trust Gate Cap</span>
          </div>
        </section>

        {/* Segmented Tab Bar */}
        <div className="research-tabs" role="tablist" aria-label="Research sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'gaps'}
            className={`research-tab${tab === 'gaps' ? ' research-tab--active' : ''}`}
            onClick={() => {
              hapticTap('light')
              setTab('gaps')
            }}
          >
            Research Gaps (7)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'novelties'}
            className={`research-tab${tab === 'novelties' ? ' research-tab--active' : ''}`}
            onClick={() => {
              hapticTap('light')
              setTab('novelties')
            }}
          >
            Novelties (10)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'benchmarks'}
            className={`research-tab${tab === 'benchmarks' ? ' research-tab--active' : ''}`}
            onClick={() => {
              hapticTap('light')
              setTab('benchmarks')
            }}
          >
            Phase 9 Benchmarks
          </button>
        </div>

        {/* Tab 1: 7 Research Gaps */}
        {tab === 'gaps' && (
          <section className="research-grid" aria-label="Research gaps">
            {RESEARCH_GAPS.map((g) => (
              <article key={g.id} className="research-card">
                <div className="research-card__top">
                  <span className="research-id">{g.id}</span>
                  <span className="research-status">{g.status}</span>
                </div>
                <h2>{g.title}</h2>
                <p className="research-papers">{g.papers}</p>
                <div className="research-pair">
                  <div>
                    <span className="research-pair__lbl">Gap in Literature</span>
                    <p>{g.problem}</p>
                  </div>
                  <div>
                    <span className="research-pair__lbl">SCMTS Solution</span>
                    <p>{g.solution}</p>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Tab 2: 10 Implemented Novelties */}
        {tab === 'novelties' && (
          <section className="research-grid" aria-label="Implemented novelties">
            {IMPLEMENTED_NOVELTIES.map((n) => (
              <article key={n.num} className="research-card">
                <div className="research-card__top">
                  <span className="research-id">{n.num}</span>
                  <span className="research-tag">{n.tag}</span>
                </div>
                <h2>{n.title}</h2>
                <p className="research-detail">{n.detail}</p>
                <code className="research-code">{n.code}</code>
              </article>
            ))}
          </section>
        )}

        {/* Tab 3: Phase 9 Measured Benchmarks */}
        {tab === 'benchmarks' && (
          <section className="research-bench" aria-label="Phase 9 experimental benchmarks">
            <div className="research-table-card">
              <h2>1. Baseline-First Chronological Protocol &amp; 5-Split TSS MASE</h2>
              <p className="research-sub">
                VIT Vellore 6-Route (n=2,000) &amp; Real Dutch AVL from Horn et al., IEEE ITSC 2025 (Zenodo 15839004, GM0059, n=1,392 clean)
              </p>
              <div className="research-table-scroll">
                <table className="research-table">
                  <thead>
                    <tr>
                      <th>Dataset</th>
                      <th>Model</th>
                      <th>MAE</th>
                      <th>RMSE</th>
                      <th>P90</th>
                      <th>5-Fold MASE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {BENCHMARKS.protocol.map((r) => (
                      <tr key={`${r.dataset}-${r.model}`} className={r.highlight ? 'research-tr--hl' : ''}>
                        <td>{r.dataset}</td>
                        <td><strong>{r.model}</strong></td>
                        <td>{r.mae}</td>
                        <td>{r.rmse}</td>
                        <td>{r.p90}</td>
                        <td>{r.tssMase}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="research-table-card">
              <h2>2. Static Split CP vs. Asymmetric Sliding-Window Adaptive CP (P15 IEEE TPAMI)</h2>
              <p className="research-sub">
                Static Split CP collapses to 35.8%–58.3% under a +3.0m corridor shift; SCMTS ASW-Adaptive CP maintains ~89% coverage and cuts Winkler penalty by up to 73.6%.
              </p>
              <div className="research-table-scroll">
                <table className="research-table">
                  <thead>
                    <tr>
                      <th>Dataset</th>
                      <th>Regime</th>
                      <th>Method</th>
                      <th>PICP (90%)</th>
                      <th>MPIW</th>
                      <th>Winkler ↓</th>
                      <th>Early Miss ↓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {BENCHMARKS.conformal.map((r, idx) => (
                      <tr
                        key={`${r.dataset}-${r.regime}-${r.method}-${idx}`}
                        className={r.highlight ? 'research-tr--hl' : r.warn ? 'research-tr--warn' : ''}
                      >
                        <td>{r.dataset}</td>
                        <td>{r.regime}</td>
                        <td><strong>{r.method}</strong></td>
                        <td>{r.picp}</td>
                        <td>{r.mpiw}</td>
                        <td>{r.winkler}</td>
                        <td>{r.earlyMiss}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="research-table-card">
              <h2>3. Online EWMA Trust Gate Disruption Stress-Test (P10 IEEE IoT J.)</h2>
              <p className="research-sub">
                Automatic per-route fallback to live physics rule B0 caps disruption MAE spikes by +30.3% (VIT) and +55.9% to +77.4% (Real Zenodo AVL).
              </p>
              <div className="research-table-scroll">
                <table className="research-table">
                  <thead>
                    <tr>
                      <th>Dataset</th>
                      <th>Scenario</th>
                      <th>Rule B0</th>
                      <th>Ungated ML</th>
                      <th>Trust-Gated</th>
                      <th>Fallback</th>
                      <th>Error Cap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {BENCHMARKS.trustGate.map((r) => (
                      <tr key={`${r.dataset}-${r.scenario}`} className={r.highlight ? 'research-tr--hl' : ''}>
                        <td>{r.dataset}</td>
                        <td>{r.scenario}</td>
                        <td>{r.rule}</td>
                        <td>{r.ungated}</td>
                        <td><strong>{r.gated}</strong></td>
                        <td>{r.fallback}</td>
                        <td><strong>{r.gain}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="research-two-col">
              <div className="research-table-card">
                <h2>4. Monte Carlo Label-Noise Audit (P26)</h2>
                <p className="research-sub">20 trials per drop rate — live intent still wins by +21.93% even when 30% of students forget to tap “I boarded”.</p>
                <div className="research-table-scroll">
                  <table className="research-table">
                    <thead>
                      <tr>
                        <th>Missed Taps</th>
                        <th>Hist MAE</th>
                        <th>Intent MAE</th>
                        <th>Gain</th>
                      </tr>
                    </thead>
                    <tbody>
                      {BENCHMARKS.labelNoise.map((r) => (
                        <tr key={r.drop}>
                          <td>{r.drop}</td>
                          <td>{r.hist}</td>
                          <td><strong>{r.intent}</strong></td>
                          <td><strong>{r.gain}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="research-table-card">
                <h2>5. Wait-Bucket Balking Curve (Novelty 5)</h2>
                <p className="research-sub">Request-to-boarding conversion drops sharply as predicted shuttle wait exceeds 7 minutes.</p>
                <div className="research-table-scroll">
                  <table className="research-table">
                    <thead>
                      <tr>
                        <th>Predicted Wait</th>
                        <th>Conversion</th>
                        <th>Boarded / Req</th>
                      </tr>
                    </thead>
                    <tbody>
                      {BENCHMARKS.balking.map((r) => (
                        <tr key={r.bucket}>
                          <td>{r.bucket}</td>
                          <td><strong>{r.conv}</strong></td>
                          <td>{r.ratio}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
