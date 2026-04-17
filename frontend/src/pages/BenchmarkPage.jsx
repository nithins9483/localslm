import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Gauge, Play, CheckSquare, Square, Loader,
  Zap, Award, Scale, Cpu, Clock
} from 'lucide-react'
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, Cell
} from 'recharts'
import { listModels, getBenchmarkCategories, runBenchmarkStream } from '../utils/api.js'
import styles from './BenchmarkPage.module.css'

const COLORS = ['#7c6af7', '#3ecf8e', '#fbbf24', '#f87171', '#60a5fa']

const ALL_CATEGORIES = [
  'summarization', 'coding', 'reasoning', 'classification', 'writing', 'instruction_following'
]

export default function BenchmarkPage() {
  const navigate = useNavigate()
  const [installedModels, setInstalledModels] = useState([])
  const [selectedModels, setSelectedModels] = useState([])
  const [selectedCats, setSelectedCats] = useState(ALL_CATEGORIES)
  const [runsPerPrompt, setRunsPerPrompt] = useState(1)
  const [runName, setRunName] = useState('Benchmark Run')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    listModels().then(d => {
      const installed = (d.models || []).filter(m => m.installed)
      setInstalledModels(installed)
      // Pre-select first 3
      setSelectedModels(installed.slice(0, 3).map(m => m.name))
    }).catch(() => {})
  }, [])

  const toggleModel = (name) => {
    setSelectedModels(prev =>
      prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]
    )
  }

  const toggleCat = (cat) => {
    setSelectedCats(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    )
  }

  const handleRun = async () => {
    if (selectedModels.length === 0) { setError('Select at least one model'); return }
    if (selectedCats.length === 0) { setError('Select at least one category'); return }

    setRunning(true)
    setError(null)
    setResult(null)
    setProgress({ percent: 0, status: 'Initializing...' })

    await runBenchmarkStream(
      {
        models: selectedModels,
        categories: selectedCats,
        runs_per_prompt: runsPerPrompt,
        name: runName,
      },
      (p) => setProgress(p),
      (done) => {
        setRunning(false)
        setResult(done)
        setProgress(null)
      },
      (err) => {
        setRunning(false)
        setError(err)
        setProgress(null)
      }
    )
  }

  const summary = result?.summary
  const rankings = summary?._rankings

  // Build chart data
  const speedData = summary && selectedModels.map((m, i) => ({
    name: m.split(':')[0],
    'Tokens/sec': summary[m]?.avg_tokens_per_second || 0,
    fill: COLORS[i % COLORS.length],
  }))

  const latencyData = summary && selectedModels.map((m, i) => ({
    name: m.split(':')[0],
    'First Token (ms)': summary[m]?.avg_first_token_latency_ms || 0,
    fill: COLORS[i % COLORS.length],
  }))

  const radarData = ALL_CATEGORIES.map(cat => {
    const entry = { category: cat.replace('_', ' ') }
    selectedModels.forEach(m => {
      // Quality per category from results
      entry[m.split(':')[0]] = Math.round((summary?.[m]?.avg_quality_score || 0) * 100)
    })
    return entry
  })

  const qualityData = summary && selectedModels.map((m, i) => ({
    name: m.split(':')[0],
    Quality: Math.round((summary[m]?.avg_quality_score || 0) * 100),
    Adherence: Math.round((summary[m]?.avg_adherence_score || 0) * 100),
    Coherence: Math.round((summary[m]?.avg_coherence_score || 0) * 100),
    fill: COLORS[i % COLORS.length],
  }))

  return (
    <div className={styles.root}>
      {/* Config Panel */}
      <div className={styles.config}>
        <div className={styles.configHeader}>
          <Gauge size={16} style={{ color: 'var(--accent)' }} />
          <h2 className={styles.configTitle}>Benchmark Configuration</h2>
        </div>

        {/* Model Selection */}
        <div className={styles.configSection}>
          <label className={styles.configLabel}>Models to Compare</label>
          {installedModels.length === 0 ? (
            <div className={styles.noModels}>
              No models installed. Go to <strong>Models</strong> to download some.
            </div>
          ) : (
            <div className={styles.modelCheckboxes}>
              {installedModels.map((m, i) => (
                <label key={m.name} className={`${styles.checkLabel} ${selectedModels.includes(m.name) ? styles.checkActive : ''}`}>
                  <input
                    type="checkbox"
                    checked={selectedModels.includes(m.name)}
                    onChange={() => toggleModel(m.name)}
                    className={styles.hidden}
                  />
                  <span
                    className={styles.colorDot}
                    style={{ background: COLORS[selectedModels.indexOf(m.name) % COLORS.length] || 'var(--border)' }}
                  />
                  <span className={styles.checkName}>{m.display_name || m.name}</span>
                  <span className={styles.checkMono}>{m.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Category Selection */}
        <div className={styles.configSection}>
          <label className={styles.configLabel}>Task Categories</label>
          <div className={styles.catGrid}>
            {ALL_CATEGORIES.map(cat => (
              <button
                key={cat}
                className={`${styles.catBtn} ${selectedCats.includes(cat) ? styles.catBtnActive : ''}`}
                onClick={() => toggleCat(cat)}
              >
                {selectedCats.includes(cat) ? <CheckSquare size={12} /> : <Square size={12} />}
                {cat.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Options */}
        <div className={styles.configSection}>
          <div className={styles.optionsRow}>
            <div className={styles.optionGroup}>
              <label className={styles.configLabel}>Run Name</label>
              <input
                className={styles.nameInput}
                value={runName}
                onChange={e => setRunName(e.target.value)}
              />
            </div>
            <div className={styles.optionGroup}>
              <label className={styles.configLabel}>Runs/Prompt</label>
              <select
                className={styles.nameInput}
                value={runsPerPrompt}
                onChange={e => setRunsPerPrompt(+e.target.value)}
              >
                <option value={1}>1 (Fast)</option>
                <option value={2}>2 (Reliable)</option>
                <option value={3}>3 (Statistical)</option>
              </select>
            </div>
          </div>
        </div>

        {error && <div className={styles.errorMsg}>{error}</div>}

        <button
          className={`${styles.runBtn} ${running ? styles.runBtnDisabled : ''}`}
          onClick={handleRun}
          disabled={running || selectedModels.length === 0}
        >
          {running
            ? <><Loader size={14} className="animate-spin" /> Running Benchmark...</>
            : <><Play size={14} /> Run Benchmark</>
          }
        </button>
      </div>

      {/* Results Area */}
      <div className={styles.results}>
        {!running && !result && (
          <div className={styles.emptyResults}>
            <Gauge size={40} style={{ color: 'var(--text-muted)', opacity: 0.3 }} />
            <h3>Ready to Benchmark</h3>
            <p>Configure models and categories on the left, then run.</p>
            <div className={styles.featureList}>
              <FeaturePill icon="⚡" text="Tokens/sec" />
              <FeaturePill icon="🕐" text="First token latency" />
              <FeaturePill icon="🧠" text="Quality scoring" />
              <FeaturePill icon="💾" text="RAM usage" />
              <FeaturePill icon="🏆" text="Rankings" />
            </div>
          </div>
        )}

        {running && progress && (
          <div className={styles.progressArea}>
            <div className={styles.progressTitle}>
              <Loader size={16} className="animate-spin" style={{ color: 'var(--accent)' }} />
              Benchmarking in progress...
            </div>
            <div className={styles.progressInfo}>
              <span>Model: <strong>{progress.current_model || '...'}</strong></span>
              <span>Task: <strong>{progress.current_category || '...'}</strong></span>
              <span>{progress.completed || 0}/{progress.total || '?'} runs</span>
            </div>
            <div className={styles.progressBarOuter}>
              <div
                className={styles.progressBarFill}
                style={{ width: `${progress.percent || 0}%` }}
              />
            </div>
            <div className={styles.progressPct}>{progress.percent?.toFixed(1) || 0}%</div>
          </div>
        )}

        {result && summary && (
          <div className={styles.resultsContent}>
            {/* Rankings */}
            {rankings && (
              <div className={styles.rankingCards}>
                <RankCard icon={<Zap size={16} />} label="Fastest" value={rankings.fastest} color="green" />
                <RankCard icon={<Award size={16} />} label="Best Quality" value={rankings.best_quality} color="accent" />
                <RankCard icon={<Scale size={16} />} label="Best Balance" value={rankings.best_balanced} color="blue" />
                <RankCard icon={<Clock size={16} />} label="Lowest Latency" value={rankings.lowest_latency} color="amber" />
              </div>
            )}

            {/* Summary Table */}
            <div className={styles.tableCard}>
              <h3 className={styles.chartTitle}>Performance Summary</h3>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Tokens/s</th>
                    <th>First Token</th>
                    <th>Quality Score</th>
                    <th>Coherence</th>
                    <th>Hallucination Risk</th>
                    <th>Runs</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedModels.map((m, i) => {
                    const s = summary[m]
                    if (!s || s.error) return (
                      <tr key={m}>
                        <td><span style={{ color: COLORS[i] }}>{m.split(':')[0]}</span></td>
                        <td colSpan={6} style={{ color: 'var(--red)', fontSize: 12 }}>Error: {s?.error}</td>
                      </tr>
                    )
                    return (
                      <tr key={m}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: COLORS[i], display: 'inline-block' }} />
                            <span>{m.split(':')[0]}</span>
                          </div>
                        </td>
                        <td><span className={styles.metricGreen}>{s.avg_tokens_per_second}</span></td>
                        <td>{s.avg_first_token_latency_ms}ms</td>
                        <td>
                          <QualityBar value={s.avg_quality_score} />
                        </td>
                        <td>{(s.avg_coherence_score * 100).toFixed(0)}%</td>
                        <td>
                          <span style={{ color: s.avg_hallucination_risk > 0.3 ? 'var(--red)' : 'var(--green)' }}>
                            {(s.avg_hallucination_risk * 100).toFixed(0)}%
                          </span>
                        </td>
                        <td>{s.total_runs}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Charts Row */}
            <div className={styles.chartsRow}>
              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}>Speed (Tokens/sec)</h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={speedData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8 }}
                      labelStyle={{ color: 'var(--text-primary)' }}
                    />
                    <Bar dataKey="Tokens/sec" radius={[4, 4, 0, 0]}>
                      {speedData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}>First Token Latency (ms)</h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={latencyData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8 }}
                    />
                    <Bar dataKey="First Token (ms)" radius={[4, 4, 0, 0]}>
                      {latencyData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Quality Radar + Bar */}
            <div className={styles.chartsRow}>
              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}>Quality Score Breakdown</h3>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={qualityData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, color: 'var(--text-muted)' }} />
                    <Bar dataKey="Quality" fill="#7c6af7" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Adherence" fill="#3ecf8e" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Coherence" fill="#60a5fa" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className={styles.tradeoffCard}>
                <h3 className={styles.chartTitle}>Tradeoff Analysis</h3>
                {selectedModels.map((m, i) => {
                  const s = summary[m]
                  if (!s || s.error) return null
                  const speed = s.avg_tokens_per_second
                  const quality = (s.avg_quality_score * 100).toFixed(0)
                  const latency = s.avg_first_token_latency_ms
                  return (
                    <div key={m} className={styles.tradeoffRow}>
                      <div className={styles.tradeoffModel}>
                        <span style={{ color: COLORS[i] }}>●</span>
                        <strong>{m.split(':')[0]}</strong>
                      </div>
                      <div className={styles.tradeoffBars}>
                        <div className={styles.tradeoffItem}>
                          <span>Speed</span>
                          <div className={styles.miniBar}>
                            <div className={styles.miniBarFill} style={{
                              width: `${Math.min(speed / 50 * 100, 100)}%`,
                              background: COLORS[i]
                            }} />
                          </div>
                          <span className={styles.tradeoffVal}>{speed} t/s</span>
                        </div>
                        <div className={styles.tradeoffItem}>
                          <span>Quality</span>
                          <div className={styles.miniBar}>
                            <div className={styles.miniBarFill} style={{
                              width: `${quality}%`,
                              background: COLORS[i]
                            }} />
                          </div>
                          <span className={styles.tradeoffVal}>{quality}%</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
                <div className={styles.tradeoffNote}>
                  <p>💡 Smaller models (2-4B) are often 2-4× faster with acceptable quality for most tasks.</p>
                  <p>🔒 All inference is local — no data sent to any server.</p>
                </div>
              </div>
            </div>

            <div className={styles.viewResultsBtn}>
              <button
                className={styles.navBtn}
                onClick={() => navigate('/results')}
              >
                View All Results →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RankCard({ icon, label, value, color }) {
  return (
    <div className={styles.rankCard} style={{ '--rc': `var(--${color})` }}>
      <div className={styles.rankIcon}>{icon}</div>
      <div className={styles.rankLabel}>{label}</div>
      <div className={styles.rankValue}>{value?.split(':')[0] || '—'}</div>
    </div>
  )
}

function QualityBar({ value }) {
  const pct = Math.round(value * 100)
  const color = pct >= 70 ? 'var(--green)' : pct >= 40 ? 'var(--amber)' : 'var(--red)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color }}>{pct}%</span>
    </div>
  )
}

function FeaturePill({ icon, text }) {
  return (
    <div className={styles.featurePill}>
      <span>{icon}</span>
      <span>{text}</span>
    </div>
  )
}
