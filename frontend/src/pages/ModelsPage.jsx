import { useState, useEffect } from 'react'
import { Download, Trash2, Info, Check, HardDrive, Zap, Tag, Loader } from 'lucide-react'
import { listModels, pullModelStream, deleteModel } from '../utils/api.js'
import styles from './ModelsPage.module.css'

const TAG_COLORS = {
  balanced: 'blue', coding: 'amber', reasoning: 'blue',
  fast: 'green', efficient: 'green', rag: 'amber',
  tiny: 'green', cpu: 'green', laptop: 'green',
  large: 'red', 'high-quality': 'red', gpu: 'red',
  local: 'accent', specialized: 'amber', google: 'blue',
}

export default function ModelsPage() {
  const [models, setModels] = useState([])
  const [loading, setLoading] = useState(true)
  const [pulling, setPulling] = useState({})  // name -> progress info
  const [error, setError] = useState(null)

  const fetchModels = async () => {
    try {
      const data = await listModels()
      setModels(data.models || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchModels() }, [])

  const handlePull = async (modelName) => {
    setPulling(p => ({ ...p, [modelName]: { status: 'Starting...', percent: 0 } }))
    await pullModelStream(modelName, (chunk) => {
      const status = chunk.status || ''
      const total = chunk.total || 0
      const completed = chunk.completed || 0
      const percent = total > 0 ? Math.round((completed / total) * 100) : null
      setPulling(p => ({
        ...p,
        [modelName]: { status, percent, total, completed }
      }))
      if (chunk.status === 'complete' || chunk.status === 'success') {
        setTimeout(() => {
          setPulling(p => { const n = { ...p }; delete n[modelName]; return n })
          fetchModels()
        }, 800)
      }
    })
  }

  const handleDelete = async (modelName) => {
    if (!confirm(`Delete ${modelName}? This will remove the model files.`)) return
    await deleteModel(modelName)
    fetchModels()
  }

  if (loading) return (
    <div className={styles.loading}>
      <Loader size={20} className="animate-spin" />
      <span>Loading models...</span>
    </div>
  )

  const installed = models.filter(m => m.installed)
  const available = models.filter(m => !m.installed)

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Model Library</h1>
          <p className={styles.subtitle}>
            {installed.length} installed · All inference runs locally · No internet required after download
          </p>
        </div>
        <div className={styles.headerStats}>
          <Stat label="Installed" value={installed.length} color="green" />
          <Stat label="Available" value={available.length} color="blue" />
        </div>
      </div>

      {installed.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <Check size={14} style={{ color: 'var(--green)' }} />
            Installed Models
          </h2>
          <div className={styles.grid}>
            {installed.map(m => (
              <ModelCard
                key={m.name}
                model={m}
                pullProgress={pulling[m.name]}
                onPull={handlePull}
                onDelete={handleDelete}
              />
            ))}
          </div>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          <Download size={14} style={{ color: 'var(--blue)' }} />
          Available to Download
        </h2>
        <div className={styles.grid}>
          {available.map(m => (
            <ModelCard
              key={m.name}
              model={m}
              pullProgress={pulling[m.name]}
              onPull={handlePull}
              onDelete={handleDelete}
            />
          ))}
        </div>
      </section>

      <section className={styles.tradeoffSection}>
        <h2 className={styles.sectionTitle}><Zap size={14} style={{ color: 'var(--amber)' }} /> Tradeoff Guide</h2>
        <div className={styles.tradeoffGrid}>
          <TradeoffCard
            title="CPU-Only Machine"
            rec="Phi-3 Mini or Gemma 2 2B"
            why="Under 3GB RAM, runs on any modern laptop without GPU"
            icon="💻"
          />
          <TradeoffCard
            title="Best Quality"
            rec="Llama 3 8B"
            why="Best reasoning/coding balance in the 7-8B class"
            icon="🏆"
          />
          <TradeoffCard
            title="Fastest Inference"
            rec="Gemma 2 2B or Phi-3 Mini"
            why="2-3B models generate 2-4× faster than 8B models"
            icon="⚡"
          />
          <TradeoffCard
            title="Privacy-First Teams"
            rec="Any installed model"
            why="Zero data leaves device — ideal for legal, health, finance"
            icon="🔒"
          />
        </div>
      </section>
    </div>
  )
}

function ModelCard({ model, pullProgress, onPull, onDelete }) {
  const isPulling = !!pullProgress

  return (
    <div className={`${styles.card} ${model.installed ? styles.cardInstalled : ''}`}>
      <div className={styles.cardTop}>
        <div>
          <div className={styles.cardName}>{model.display_name}</div>
          <div className={styles.cardMono}>{model.name}</div>
        </div>
        <div className={styles.cardBadge}>
          <HardDrive size={10} />
          <span>{model.size_gb}GB</span>
        </div>
      </div>

      <p className={styles.cardDesc}>{model.description}</p>

      <div className={styles.cardTags}>
        {model.tags?.map(tag => (
          <span
            key={tag}
            className={styles.tag}
            style={{ '--tag-color': `var(--${TAG_COLORS[tag] || 'accent'})` }}
          >
            {tag}
          </span>
        ))}
        <span className={styles.tagMono}>{model.params}</span>
        <span className={styles.tagMono}>{model.quantization}</span>
      </div>

      {isPulling && (
        <div className={styles.pullProgress}>
          <div className={styles.pullStatus}>{pullProgress.status}</div>
          {pullProgress.percent !== null && (
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${pullProgress.percent}%` }}
              />
            </div>
          )}
          {pullProgress.total > 0 && (
            <div className={styles.pullBytes}>
              {formatBytes(pullProgress.completed)} / {formatBytes(pullProgress.total)}
            </div>
          )}
        </div>
      )}

      <div className={styles.cardActions}>
        {model.installed ? (
          <>
            <span className={styles.installedBadge}><Check size={11} /> Installed</span>
            <button
              className={styles.deleteBtn}
              onClick={() => onDelete(model.name)}
            >
              <Trash2 size={12} /> Remove
            </button>
          </>
        ) : (
          <button
            className={`${styles.pullBtn} ${isPulling ? styles.pullBtnActive : ''}`}
            onClick={() => onPull(model.name)}
            disabled={isPulling}
          >
            {isPulling
              ? <><Loader size={12} className="animate-spin" /> Downloading...</>
              : <><Download size={12} /> Download</>
            }
          </button>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, color }) {
  return (
    <div className={styles.stat} style={{ '--c': `var(--${color})` }}>
      <div className={styles.statValue}>{value}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  )
}

function TradeoffCard({ title, rec, why, icon }) {
  return (
    <div className={styles.tradeoffCard}>
      <div className={styles.tradeoffIcon}>{icon}</div>
      <div className={styles.tradeoffTitle}>{title}</div>
      <div className={styles.tradeoffRec}>{rec}</div>
      <div className={styles.tradeoffWhy}>{why}</div>
    </div>
  )
}

function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const gb = bytes / (1024 ** 3)
  if (gb >= 1) return gb.toFixed(2) + ' GB'
  const mb = bytes / (1024 ** 2)
  return mb.toFixed(0) + ' MB'
}
