import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import {
  MessageSquare, Gauge, Cpu, BarChart3, Server,
  Circle, Wifi, WifiOff
} from 'lucide-react'
import { useStore } from '../../store/useStore.js'
import { getHealth, getSystemStats, listInstalled } from '../../utils/api.js'
import styles from './Layout.module.css'

const NAV = [
  { to: '/chat', icon: MessageSquare, label: 'Chat' },
  { to: '/models', icon: Cpu, label: 'Models' },
  { to: '/benchmark', icon: Gauge, label: 'Benchmark' },
  { to: '/results', icon: BarChart3, label: 'Results' },
  { to: '/system', icon: Server, label: 'System' },
]

export default function Layout() {
  const { ollamaConnected, setOllamaConnected, setSystemStats, setInstalledModels } = useStore()
  const statsInterval = useRef(null)

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const h = await getHealth()
        setOllamaConnected(h.ollama === 'connected')
      } catch {
        setOllamaConnected(false)
      }
    }

    const fetchStats = async () => {
      try {
        const s = await getSystemStats()
        setSystemStats(s)
      } catch {}
    }

    const fetchModels = async () => {
      try {
        const data = await listInstalled()
        setInstalledModels(data || [])
      } catch {}
    }

    checkHealth()
    fetchStats()
    fetchModels()

    statsInterval.current = setInterval(() => {
      checkHealth()
      fetchStats()
    }, 8000)

    return () => clearInterval(statsInterval.current)
  }, [])

  return (
    <div className={styles.root}>
      <aside className={styles.sidebar}>
        <div className={styles.logo}>
          <span className={styles.logoIcon}>◈</span>
          <span className={styles.logoText}>LocalSLM</span>
        </div>

        <nav className={styles.nav}>
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive ? styles.navActive : ''}`
              }
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <StatusBadge connected={ollamaConnected} />
        </div>
      </aside>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}

function StatusBadge({ connected }) {
  return (
    <div className={`${styles.status} ${connected ? styles.statusOk : styles.statusErr}`}>
      {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span>{connected ? 'Ollama connected' : 'Ollama offline'}</span>
      <Circle
        size={6}
        fill={connected ? 'var(--green)' : 'var(--red)'}
        stroke="none"
        className={connected ? 'animate-pulse' : ''}
      />
    </div>
  )
}
