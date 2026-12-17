import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ConfigService, StatsService } from '../bindings/github.com/go-i2p/go-i2p/lib/gui/services'
import type { ConfigSnapshot, StatsSnapshot } from '../bindings/github.com/go-i2p/go-i2p/lib/gui/services'

// QUICK POC made by a local model (Qwen 4)

// Router stats console — cream post-modern theme. Chrome is neutral ink;
// each metric gets its own muted color and its OWN sparkline — nothing is
// ever mixed into a shared chart. 1 Hz polling over Wails bindings; history
// lives in a ref fed by the same poll. Guards: in-flight flag so slow calls
// never stack, visibility pause, teardown.

const POLL_MS = 1000
const MAX_SAMPLES = 120 // ~2 minutes at 1 Hz

const C_INK = '#26241f' // deep warm ink — header (chrome stays neutral)
const C_BW_IN = '#3a7ca5' // calm blue — bandwidth in
const C_BW_OUT = '#c96f4a' // terracotta — bandwidth out
const C_NTCP = '#b07d2a' // ochre — NTCP2 peers
const C_SSU = '#7d6aa5' // muted plum — SSU2 peers

// formatRate renders a live bytes/second rate. 0 is a real value here.
function formatRate(n: number): string {
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

// formatLimit renders a configured bandwidth limit, where 0 means unlimited.
function formatLimit(n: number): string {
  if (!n) return 'unlimited'
  return formatRate(n)
}

// formatUptime turns the Go-side Unix-seconds creation stamp into a compact
// duration. Returns '--' until the router reports a stamp (zero snapshot).
function formatUptime(createdAtUnixSec: number): string {
  if (createdAtUnixSec <= 0) return '--'
  const secs = Math.max(0, Math.floor(Date.now() / 1000 - createdAtUnixSec))
  const d = Math.floor(secs / 86400)
  const h = Math.floor((secs % 86400) / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const sec = secs % 60
  if (d > 0) return `${d}d ${h}h ${m}m`
  if (h > 0) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}

function boolText(b: boolean): string {
  return b ? 'yes' : 'no'
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div style={s.line}>
      <span style={s.label}>{label}</span>
      <span style={s.value}>{value}</span>
    </div>
  )
}

function Chip({ label, value, dot }: { label: string; value: string; dot: string }) {
  return (
    <div style={s.chip}>
      <div style={s.chipLabel}>
        <span style={{ ...s.colorDot, background: dot }} />
        {label}
      </div>
      <div style={s.chipValue}>{value}</div>
    </div>
  )
}

// Sparkline: single series, right-aligned sliding window, autoscaled to the
// visible maximum. Rebuilt every render (max 120 points — trivially cheap).
function Sparkline({ values, color }: { values: number[]; color: string }) {
  const W = 600
  const H = 120
  const PAD = 4
  const maxVal = Math.max(1, ...values) * 1.05
  const step = W / (MAX_SAMPLES - 1)

  const n = values.length
  let line: string | null = null
  let area: string | null = null
  if (n > 0) {
    const pts = values.map((v, i) => {
      const x = W - (n - 1 - i) * step
      const y = H - PAD - (Math.min(v, maxVal) / maxVal) * (H - 2 * PAD)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    const firstX = (W - (n - 1) * step).toFixed(1)
    line = `M${pts.join(' L')}`
    area = `M${firstX},${H} L${pts.join(' L')} L${W},${H} Z`
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={s.chart}>
      {[0.25, 0.5, 0.75].map((f) => (
        <line
          key={f}
          x1={0}
          x2={W}
          y1={H * f}
          y2={H * f}
          stroke="#ece4d0"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {area && <path d={area} fill={color} fillOpacity={0.13} />}
      {line && (
        <path d={line} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  )
}

function GraphPanel({
  title,
  values,
  color,
  current,
}: {
  title: string
  values: number[]
  color: string
  current: string
}) {
  return (
    <div style={s.panel}>
      <div style={s.graphHead}>
        <span style={s.graphTitle}>{title}</span>
        <span style={{ ...s.graphNow, color }}>{current}</span>
      </div>
      <Sparkline values={values} color={color} />
    </div>
  )
}

function StatsBlock() {
  const [stats, setStats] = useState<StatsSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const histRef = useRef<{ in: number[]; out: number[]; ntcp: number[]; ssu: number[] }>({
    in: [],
    out: [],
    ntcp: [],
    ssu: [],
  })

  useEffect(() => {
    let cancelled = false
    let inFlight = false

    const tick = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const snap = await StatsService.GetStats()
        if (!cancelled) {
          const h = histRef.current
          h.in = [...h.in, snap.bwIn].slice(-MAX_SAMPLES)
          h.out = [...h.out, snap.bwOut].slice(-MAX_SAMPLES)
          h.ntcp = [...h.ntcp, snap.ntcp2peers].slice(-MAX_SAMPLES)
          h.ssu = [...h.ssu, snap.ssu2peers].slice(-MAX_SAMPLES)
          setStats(snap)
          setError(null)
          setUpdatedAt(new Date().toLocaleTimeString())
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      } finally {
        inFlight = false
      }
    }

    void tick()
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void tick()
    }, POLL_MS)
    const onVis = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      cancelled = true
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  return (
    <div>
      <div style={s.sectionHead}>
        <span>live stats</span>
        <span style={s.dim}>{updatedAt !== null ? `updated ${updatedAt}` : 'connecting...'}</span>
      </div>
      {error !== null && <div style={s.error}>ERROR: {error}</div>}
      {stats === null && error === null && <div style={s.dim}>waiting for first snapshot...</div>}
      {stats !== null && (
        <>
          <div style={s.chipRow}>
            <Chip label="uptime" value={formatUptime(stats.created_at)} dot="#8b8471" />
            <Chip label="ntcp2 peers" value={String(stats.ntcp2peers)} dot={C_NTCP} />
            <Chip label="ssu2 peers" value={String(stats.ssu2peers)} dot={C_SSU} />
          </div>
          <div style={s.grid}>
            <GraphPanel
              title="bandwidth in"
              values={histRef.current.in}
              color={C_BW_IN}
              current={formatRate(stats.bwIn)}
            />
            <GraphPanel
              title="bandwidth out"
              values={histRef.current.out}
              color={C_BW_OUT}
              current={formatRate(stats.bwOut)}
            />
            <GraphPanel
              title="ntcp2 peers"
              values={histRef.current.ntcp}
              color={C_NTCP}
              current={String(stats.ntcp2peers)}
            />
            <GraphPanel
              title="ssu2 peers"
              values={histRef.current.ssu}
              color={C_SSU}
              current={String(stats.ssu2peers)}
            />
          </div>
          <div style={s.line}>
            <span style={s.label}>identity</span>
            <span style={s.idVal}>{stats.routerIdentity || '--'}</span>
          </div>
          {stats.netStatus !== '' && (
            <div style={s.line}>
              <span style={s.label}>net status</span>
              <span style={s.netBadge}>{stats.netStatus}</span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ConfigBlock() {
  const [config, setConfig] = useState<ConfigSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setConfig(await ConfigService.GetConfig())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <div style={s.sectionHead}>
        <span>configuration</span>
        <button style={s.button} onClick={() => void load()}>refresh</button>
      </div>
      {error !== null && <div style={s.error}>ERROR: {error}</div>}
      {config === null && error === null && <div style={s.dim}>loading...</div>}
      {config !== null && (
        <>
          <Line label="base directory2" value={config.baseDir} />
          <Line label="working directory" value={config.workingDir} />
          <Line label="router.info" value={config.routerInfoFile || '(default)'} />
          <Line label="max bandwidth" value={formatLimit(config.maxBandwidth)} />
          <Line label="max bw in" value={formatLimit(config.maxBandwidthIn)} />
          <Line label="max bw out" value={formatLimit(config.maxBandwidthOut)} />
          <Line label="bandwidth tier" value={config.bandwidthTier || '(auto)'} />
          <Line label="share %" value={String(config.sharePercentage)} />
          <Line label="max connections" value={String(config.maxConnections)} />
          <Line label="max sessions" value={String(config.maxConcurrentSessions)} />
          <Line label="accept tunnels" value={boolText(config.acceptTunnels)} />
          <Line label="testnet" value={boolText(config.testnet)} />
          <Line label="hidden" value={boolText(config.hidden)} />
          <Line label="upnp" value={boolText(config.upnpEnabled)} />
          <Line label="external addr" value={config.externalAddress || '(auto-detect)'} />
          <Line label="ri refresh" value={config.routerInfoRefreshInterval} />
          <Line label="msg expiration" value={config.messageExpirationTime} />
        </>
      )}
    </div>
  )
}

export default function App() {
  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.headerTitle}>go-i2p</div>
      </div>
      <StatsBlock />
      <div style={s.sep} />
      <ConfigBlock />
    </div>
  )
}


// Styling should be moved to its OWN file... Might think of using tailwind or MUI moving forward...
const s: { [k: string]: CSSProperties } = {
  page: {
    minHeight: '100vh',
    boxSizing: 'border-box',
    padding: 18,
    background: '#f7f2e7', // cream paper
    color: '#33312b',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 13,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderBottom: '1px solid #e5dcc5',
    paddingBottom: 10,
    marginBottom: 4,
  },
  headerTitle: {
    fontFamily: 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    fontSize: 21,
    fontWeight: 800,
    letterSpacing: -0.2,
    color: C_INK, // one solid color — neutral ink on cream
  },
  sectionHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
    color: '#8b8471',
    margin: '12px 0 6px',
  },
  chipRow: { display: 'flex', gap: 10, margin: '10px 0' },
  chip: {
    flex: 1,
    background: '#fffdf6',
    border: '1px solid #e5dcc5',
    borderRadius: 8,
    padding: '8px 12px',
  },
  chipLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    fontSize: 11,
    color: '#8b8471',
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
    marginBottom: 2,
  },
  colorDot: { display: 'inline-block', width: 7, height: 7, borderRadius: 2, flexShrink: 0 },
  chipValue: { fontSize: 16, fontWeight: 700, color: '#33312b' },
  grid: { display: 'flex', flexWrap: 'wrap', gap: 12, margin: '10px 0' },
  panel: {
    flex: '1 1 340px',
    minWidth: 0,
    background: '#fffdf6',
    border: '1px solid #e5dcc5',
    borderRadius: 8,
    padding: '10px 12px',
  },
  graphHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  graphTitle: { fontSize: 12, color: '#8b8471' },
  graphNow: { fontSize: 13, fontWeight: 700 },
  chart: { width: '100%', height: 96, display: 'block' },
  line: { display: 'flex', gap: 10, padding: '2px 0' },
  label: { width: 110, flexShrink: 0, color: '#8b8471' },
  value: { color: '#44413a', wordBreak: 'break-all' as const },
  idVal: { color: '#6f6a5c', fontSize: 12, wordBreak: 'break-all' as const },
  netBadge: {
    color: '#44413a',
    border: '1px solid #e5dcc5',
    background: '#fffdf6',
    borderRadius: 999,
    padding: '1px 8px',
    fontSize: 12,
  },
  dim: { color: '#8b8471', fontSize: 12 },
  error: { color: '#b3402f', whiteSpace: 'pre-wrap' as const, padding: '4px 0' },
  sep: { borderTop: '1px solid #e5dcc5', marginTop: 14 },
  button: {
    background: '#fffdf6',
    color: '#33312b',
    border: '1px solid #ddd3bc',
    borderRadius: 6,
    padding: '2px 10px',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 12,
  },
}