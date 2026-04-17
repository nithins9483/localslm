import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { BarChart3, Clock, Cpu, Database, ChevronRight } from 'lucide-react'
import { listResults, getResult } from '../utils/api.js'
import styles from './ResultsPage.module.css'

export default function ResultsPage() {
  const { runId } = useParams()
  const [results, setResults] = useState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    listResults().then(r => {
      setResults(r)
      if (r.length > 0) setSelected(r[0].id)
    }).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (runId) setSelected(runId)
  }, [runId])

  return (
    <div className={styles.root}>
      {/* Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <BarChart3 size={14} style={{ color: 'var(--accent)' }} />
          <span>Benchmark History</span>
        </div>
        <div className={styles.list}>
          {loading && <div className={styles.muted}>Loading...</div>}
          {!loading && results.length === 0 && (
            <div className={styles.muted}>No benchmarks yet. Run one from the Benchmark tab.</div>
          )}
          {results.map(r => (
            <div
              key={r.id}
              className={`${styles.listItem} ${selected === r.id ? styles.listItemActive : ''}`}
              onClick={() => setSelected(r.id)}
            >
              <div className={styles.listItemName}>{r.name}</div>
              <div className={styles.listItemMeta}>
                <span>{r.models?.join(', ')}</span>
                <span>{new Date(r.created_at).toLocaleDateString()}</span>
              </div>
              <ChevronRight size={12} className={styles.listChevron} />
            </div>
          ))}
        </div>
      </aside>

      {/* Detail */}
      <div className={styles.detail}>
        {selected
          ? <ResultDetail runId={selected} />
          : <div className={styles.empty}>Select a benchmark run to view results</div>
        }
      </div>
    </div>
  )
}

function ResultDetail({ runId }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    setData(null)
    getResult(runId).then(setData).catch(() => {})
  }, [runId])

  if (!data) return <div className={styles.loading}>Loading...</div>

  const { summary, models, categories, duration_ms } = data
  const rankings = summary._rankings

  return (
    <div className={styles.detailContent}>
      <div className={styles.detailHeader}>
        <h2 className={styles.detailTitle}>{data.name || 'Benchmark Run'}</h2>
        <div className={styles.detailMeta}>
          <MetaChip icon={<Clock size={11} />} label={`${(duration_ms / 1000).toFixed(1)}s`} />
          <MetaChip icon={<Cpu size={11} />} label={`${models.length} models`} />
          <MetaChip icon={<Database size={11} />} label={`${categories.length} categories`} />
          <MetaChip label={new Date(data.created_at).toLocaleString()} />
        </div>
      </div>

      {rankings && (
        <div className={styles.rankRow}>
          <RankBadge color="green" label="Fastest" value={rankings.fastest} />
          <RankBadge color="accent" label="Best Quality" value={rankings.best_quality} />
          <RankBadge color="blue" label="Best Balance" value={rankings.best_balanced} />
        </div>
      )}

      <div className={styles.statsTable}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Model</th>
              <th>Tokens/s</th>
              <th>First Token</th>
              <th>Quality</th>
              <th>Adherence</th>
              <th>Hallucination</th>
              <th>Runs</th>
            </tr>
          </thead>
          <tbody>
            {models.map(m => {
              const s = summary[m]
              if (!s || s.error) return (
                <tr key={m}><td colSpan={7} style={{ color: 'var(--red)' }}>{m}: {s?.error}</td></tr>
              )
              return (
                <tr key={m}>
                  <td><strong>{m.split(':')[0]}</strong><br /><span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>{m}</span></td>
                  <td style={{ color: 'var(--green)', fontFamily: 'var(--font-mono)' }}>{s.avg_tokens_per_second}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{s.avg_first_token_latency_ms}ms</td>
                  <td><QBar v={s.avg_quality_score} /></td>
                  <td><QBar v={s.avg_adherence_score} /></td>
                  <td style={{ color: s.avg_hallucination_risk > 0.3 ? 'var(--red)' : 'var(--green)', fontFamily: 'var(--font-mono)' }}>
                    {(s.avg_hallucination_risk * 100).toFixed(0)}%
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>{s.total_runs}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function QBar({ v }) {
  const pct = Math.round(v * 100)
  const color = pct >= 70 ? 'var(--green)' : pct >= 40 ? 'var(--amber)' : 'var(--red)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color, width: 28, textAlign: 'right' }}>{pct}%</span>
    </div>
  )
}

function RankBadge({ color, label, value }) {
  return (
    <div style={{
      padding: '10px 16px', borderRadius: 'var(--radius)', background: `var(--${color}-dim)`,
      border: `1px solid color-mix(in srgb, var(--${color}) 20%, transparent)`,
      display: 'flex', flexDirection: 'column', gap: 3
    }}>
      <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', fontWeight: 700 }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: `var(--${color})` }}>{value?.split(':')[0] || '—'}</span>
    </div>
  )
}

function MetaChip({ icon, label }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px',
      background: 'var(--bg-elevated)', border: '1px solid var(--border)',
      borderRadius: 20, fontSize: 11, color: 'var(--text-secondary)'
    }}>
      {icon}
      <span>{label}</span>
    </div>
  )
}
