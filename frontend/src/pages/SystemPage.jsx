import { useState, useEffect, useRef } from 'react'
import { Server, Cpu, HardDrive, MemoryStick, Zap, Shield, DollarSign, Clock } from 'lucide-react'
import { getSystemStats, getStorageStats } from '../utils/api.js'
import styles from './SystemPage.module.css'

export default function SystemPage() {
  const [stats, setStats] = useState(null)
  const [storage, setStorage] = useState(null)
  const intervalRef = useRef(null)

  const fetchAll = async () => {
    try {
      const [s, st] = await Promise.all([getSystemStats(), getStorageStats()])
      setStats(s)
      setStorage(st)
    } catch {}
  }

  useEffect(() => {
    fetchAll()
    intervalRef.current = setInterval(fetchAll, 3000)
    return () => clearInterval(intervalRef.current)
  }, [])

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <h1 className={styles.title}>System Monitor</h1>
        <p className={styles.subtitle}>Real-time hardware utilization · Updates every 3 seconds</p>
      </div>

      {/* Live Stats */}
      <div className={styles.statsGrid}>
        <StatCard
          icon={<Cpu size={18} />}
          label="CPU Usage"
          value={`${stats?.cpu?.percent || 0}%`}
          sub={`${stats?.cpu?.cores_physical || '?'} cores · ${stats?.cpu?.freq_mhz || '?'} MHz`}
          bar={stats?.cpu?.percent || 0}
          color="blue"
        />
        <StatCard
          icon={<MemoryStick size={18} />}
          label="Memory"
          value={`${stats?.memory?.used_gb?.toFixed(1) || 0} GB`}
          sub={`${stats?.memory?.available_gb?.toFixed(1) || '?'} GB free of ${stats?.memory?.total_gb || '?'} GB`}
          bar={stats?.memory?.percent || 0}
          color={stats?.memory?.percent > 85 ? 'red' : 'green'}
        />
        <StatCard
          icon={<HardDrive size={18} />}
          label="Disk"
          value={`${stats?.disk?.used_gb?.toFixed(0) || 0} GB used`}
          sub={`${stats?.disk?.free_gb?.toFixed(1) || '?'} GB free`}
          bar={stats?.disk?.total_gb ? ((stats.disk.used_gb / stats.disk.total_gb) * 100) : 0}
          color="amber"
        />
        <StatCard
          icon={<Server size={18} />}
          label="Ollama"
          value={stats?.ollama?.connected ? 'Connected' : 'Offline'}
          sub={stats?.ollama?.url || 'localhost:11434'}
          color={stats?.ollama?.connected ? 'green' : 'red'}
        />
      </div>

      {/* GPU */}
      {stats?.gpu?.length > 0 && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}><Zap size={14} /> GPU</h2>
          <div className={styles.gpuGrid}>
            {stats.gpu.map((g, i) => (
              <div key={i} className={styles.gpuCard}>
                <div className={styles.gpuName}>{g.name}</div>
                <div className={styles.gpuStats}>
                  <div>
                    <span className={styles.gpuLabel}>VRAM</span>
                    <span className={styles.gpuVal}>{g.vram_used_mb} / {g.vram_total_mb} MB</span>
                    <div className={styles.smallBar}>
                      <div
                        className={styles.smallBarFill}
                        style={{ width: `${(g.vram_used_mb / g.vram_total_mb * 100).toFixed(0)}%`, background: 'var(--accent)' }}
                      />
                    </div>
                  </div>
                  <div>
                    <span className={styles.gpuLabel}>Utilization</span>
                    <span className={styles.gpuVal}>{g.utilization_pct}%</span>
                    <div className={styles.smallBar}>
                      <div
                        className={styles.smallBarFill}
                        style={{ width: `${g.utilization_pct}%`, background: 'var(--green)' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Platform */}
      <div className={styles.section}>
        <h2 className={styles.sectionTitle}><Server size={14} /> Platform</h2>
        <div className={styles.platformGrid}>
          {[
            ['OS', stats?.platform?.os],
            ['Architecture', stats?.platform?.machine],
            ['CPU', stats?.platform?.processor?.slice(0, 60)],
            ['Logical Cores', stats?.cpu?.cores_logical],
          ].map(([k, v]) => (
            <div key={k} className={styles.platformRow}>
              <span className={styles.platformKey}>{k}</span>
              <span className={styles.platformVal}>{v || '—'}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Storage Stats */}
      {storage && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}><HardDrive size={14} /> Local Storage</h2>
          <div className={styles.storageGrid}>
            <StoreStat label="Conversations" value={storage.conversations} />
            <StoreStat label="Messages" value={storage.messages} />
            <StoreStat label="Benchmark Runs" value={storage.benchmark_runs} />
          </div>
          <div className={styles.dbPath}>DB: {storage.db_path}</div>
        </div>
      )}

      {/* Why Local AI */}
      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>Why Run AI Locally?</h2>
        <div className={styles.whyGrid}>
          <WhyCard icon={<Shield size={20} />} title="Privacy" color="green"
            body="Your documents, prompts, and responses never leave this machine. Critical for healthcare, legal, and finance." />
          <WhyCard icon={<DollarSign size={20} />} title="Zero Cost Per Token" color="amber"
            body="No API bills. After the one-time hardware cost, inference is free — ideal for high-volume use cases." />
          <WhyCard icon={<Clock size={20} />} title="No Network Latency" color="blue"
            body="Responses start immediately. No internet dependency, no cloud outages, no rate limits." />
          <WhyCard icon={<Zap size={20} />} title="Offline-First" color="accent"
            body="Works on planes, secure facilities, air-gapped environments — anywhere without internet." />
        </div>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, sub, bar, color }) {
  return (
    <div className={styles.statCard}>
      <div className={styles.statTop}>
        <div className={styles.statIcon} style={{ color: `var(--${color})` }}>{icon}</div>
        <div>
          <div className={styles.statLabel}>{label}</div>
          <div className={styles.statValue} style={{ color: `var(--${color})` }}>{value}</div>
          <div className={styles.statSub}>{sub}</div>
        </div>
      </div>
      {bar !== undefined && (
        <div className={styles.statBar}>
          <div
            className={styles.statBarFill}
            style={{
              width: `${Math.min(bar, 100)}%`,
              background: `var(--${color})`
            }}
          />
        </div>
      )}
    </div>
  )
}

function StoreStat({ label, value }) {
  return (
    <div className={styles.storeStat}>
      <div className={styles.storeVal}>{value}</div>
      <div className={styles.storeLabel}>{label}</div>
    </div>
  )
}

function WhyCard({ icon, title, body, color }) {
  return (
    <div className={styles.whyCard} style={{ '--wc': `var(--${color})` }}>
      <div className={styles.whyIcon}>{icon}</div>
      <div className={styles.whyTitle}>{title}</div>
      <div className={styles.whyBody}>{body}</div>
    </div>
  )
}
