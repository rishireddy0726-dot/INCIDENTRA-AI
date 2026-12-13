import './incidentra-demo.css'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from 'react'
import { motion } from 'framer-motion'
import { authFetch } from './api'
import WebsiteMonitoring from './WebsiteMonitoring'
import './PublicAccess.css'
const AnomalyDetectionPage = lazy(() => import('./AnomalyDetection'))
const FailurePredictionPage = lazy(() => import('./FailurePrediction'))
const AIInvestigationPage = lazy(() => import('./AIInvestigation'))
const IncidentsPage = lazy(() => import('./IncidentsPage'))
const AnalyticsPage = lazy(() => import('./AnalyticsPage'))
const SeverityClassificationPage = lazy(() => import('./SeverityClassification'))

import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Database,
  Download,
  FileText,
  Gauge,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MoreHorizontal,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react'

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'

import { parseBackendDate, formatDateTime } from './utils/dateTime'

const API_BASE = import.meta.env.VITE_API_BASE_URL || ''
const CAMPUSCONNECT_DEMO_URL =
  import.meta.env.VITE_CAMPUSCONNECT_DEMO_URL ||
  (['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? `http://127.0.0.1:${window.location.port === '5175' ? '5176' : '5174'}`
    : 'https://campusconnect-frontend-pmzs.onrender.com/')

const navigation = [
  {
    heading: 'MONITORING',
    items: [
      { label: 'Overview', icon: LayoutDashboard },
      { label: 'Applications', icon: Network },
      { label: 'Live Logs', icon: Terminal },
    ],
  },
  {
    heading: 'INTELLIGENCE',
    items: [
      { label: 'Anomaly Detection', icon: Activity },
      { label: 'Failure Prediction', icon: TrendingUp },
      { label: 'AI Investigation', icon: BrainCircuit },
      { label: 'Severity Classification', icon: ShieldAlert },
    ],
  },
  {
    heading: 'MANAGEMENT',
    items: [
      { label: 'Incidents', icon: ShieldAlert },
      { label: 'Analytics', icon: Gauge },
    ],
  },
]

async function fetchApi(path) {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 10000)

  try {
    const response = await authFetch(`${API_BASE}${path}`, {
      headers: {
        Accept: 'application/json',
        ...(sessionStorage.getItem('incidentra_token') && {
          Authorization: 'Bearer ' + sessionStorage.getItem('incidentra_token'),
        }),
      },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`${path} returned HTTP ${response.status}`)
    }

    return await response.json()
  } finally {
    window.clearTimeout(timeout)
  }
}

function getRows(data) {
  if (Array.isArray(data)) return data

  const rows =
    data?.content ||
    data?.logs ||
    data?.data ||
    data?.incidents

  return Array.isArray(rows) ? rows : []
}

function normalizeLog(log, index) {
  return {
    id: log.id ?? `LOG-${index + 1}`,
    application:
      log.application ?? log.applicationName ?? 'Unknown application',
    level: String(log.level ?? 'INFO').toUpperCase(),
    message: log.message ?? log.description ?? '',
    timestamp: log.timestamp ?? log.createdAt ?? null,
  }
}

function getIncidentStatus(status) {
  return String(status || 'OPEN').toUpperCase()
}

function formatIncidentTime(value) {
  if (!value) return 'â€”'

  const date = parseBackendDate(value)

  if (Number.isNaN(date.getTime())) return String(value)

  const difference = Math.max(0, Date.now() - date.getTime())
  const minutes = Math.floor(difference / 60000)

  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`

  const hours = Math.floor(minutes / 60)

  if (hours < 24) return `${hours} hr ago`

  return `${Math.floor(hours / 24)} days ago`
}

function buildActivityData(logs, range) {
  const now = Date.now()

  const settings = {
    '1 hour': { duration: 60 * 60 * 1000, buckets: 12 },
    '24 hours': { duration: 24 * 60 * 60 * 1000, buckets: 12 },
    '7 days': { duration: 7 * 24 * 60 * 60 * 1000, buckets: 7 },
  }

  const { duration, buckets } = settings[range] || settings['24 hours']
  const interval = duration / buckets

  const result = Array.from({ length: buckets }, (_, index) => {
    const time = now - duration + index * interval

    return {
      start: time,
      time:
        range === '7 days'
          ? new Date(time).toLocaleDateString([], {
              weekday: 'short',
            })
          : new Date(time).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
      logs: 0,
      errors: 0,
    }
  })

  logs.forEach((log) => {
    if (!log.timestamp) return

    const timestamp = parseBackendDate(log.timestamp)?.getTime() ?? 0

    if (!Number.isFinite(timestamp)) return
    if (timestamp < now - duration || timestamp > now) return

    const index = Math.min(
      buckets - 1,
      Math.floor((timestamp - (now - duration)) / interval),
    )

    result[index].logs += 1

    if (['ERROR', 'CRITICAL', 'FATAL'].includes(log.level)) {
      result[index].errors += 1
    }
  })

  return result
}

function MetricCard({
  title,
  value,
  icon: Icon,
  color,
  description,
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="metric-card"
    >
      <div className="metric-top">
        <div className={`metric-icon ${color}`}>
          <Icon size={19} />
        </div>
        <button className="icon-button">
          <MoreHorizontal size={19} />
        </button>
      </div>

      <p className="metric-title">{title}</p>

      <div className="metric-value-row">
        <h2>{value}</h2>
      </div>

      <p className="metric-description">{description}</p>
    </motion.div>
  )
}

function SectionTitle({ title, subtitle, action }) {
  return (
    <div className="section-title">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null

  return (
    <div className="chart-tooltip">
      <p>{label}</p>
      {payload.map((item) => (
        <div key={item.dataKey}>
          <span style={{ background: item.color }} />
          {item.name}: <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* LIVE LOGS PAGE                                                              */
/* -------------------------------------------------------------------------- */

function LiveLogsPage() {
  const [logs, setLogs] = useState([])
  const [totalLogs, setTotalLogs] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [source, setSource] = useState('unavailable')
  const [query, setQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState('ALL')
  const [appFilter, setAppFilter] = useState('ALL')
  const [expandedLog, setExpandedLog] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)

  const loadLogs = useCallback(async () => {
    try {
      const [data, countData] = await Promise.all([
        fetchApi('/api/logs'),
        fetchApi('/api/logs/count'),
      ])

      const rows = getRows(data)

      const normalizedLogs = rows
        .map(normalizeLog)
        .sort(
          (a, b) =>
            (parseBackendDate(b.timestamp)?.getTime() ?? 0) - (parseBackendDate(a.timestamp)?.getTime() ?? 0),
        )

      setLogs(normalizedLogs)
      setTotalLogs(Number(countData?.total) || 0)

      setSource('backend')
      setError('')
      setLastUpdated(new Date())
    } catch (err) {
      setSource('unavailable')
      setError(err.message || 'Unable to reach the backend')
      setLastUpdated(new Date())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initialTimer = window.setTimeout(loadLogs, 0)
    const refreshTimer = window.setInterval(loadLogs, 15000)

    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(refreshTimer)
    }
  }, [loadLogs])

  const applications = [
    ...new Set(logs.map((log) => log.application).filter(Boolean)),
  ]

  const filteredLogs = logs.filter((log) => {
    const text =
      `${log.id} ${log.application} ${log.message} ${log.level}`.toLowerCase()

    return (
      text.includes(query.toLowerCase()) &&
      (levelFilter === 'ALL' || log.level === levelFilter) &&
      (appFilter === 'ALL' || log.application === appFilter)
    )
  })

  const countLevel = (level) =>
    logs.filter((log) => log.level === level).length

  const errorCount =
    countLevel('ERROR') +
    countLevel('CRITICAL') +
    countLevel('FATAL')

  const warningCount =
    countLevel('WARN') +
    countLevel('WARNING')

  const infoCount = countLevel('INFO')

  const formatTime = (value) => {
    if (!value) return 'â€”'

    const date = parseBackendDate(value)

    return Number.isNaN(date.getTime())
      ? String(value)
      : formatDateTime(value)
  }

  const downloadCsv = () => {
    if (!filteredLogs.length) return

    const escapeCsvCell = (value) => {
      let text = String(value ?? '')

      if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`
      }

      return `"${text.replaceAll('"', '""')}"`
    }

    const rows = [
      ['ID', 'Application', 'Level', 'Message', 'Timestamp'],
      ...filteredLogs.map((log) => [
        log.id,
        log.application,
        log.level,
        log.message,
        log.timestamp,
      ]),
    ]

    const csv = rows
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n')

    const blob = new Blob(['\uFEFF', csv], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = 'incidentra-logs.csv'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()

    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="dashboard-container logs-page">
      <div className="welcome-section">
        <div>
          <div className="welcome-label">
            <Terminal size={14} /> OBSERVABILITY / LOG STREAM
          </div>

          <h1>
            Live <span>Logs</span>
          </h1>

          <p>
            Monitor application events, investigate errors and track activity
            across connected services.
          </p>
        </div>

        <div className="welcome-actions">
          <button className="secondary-button" onClick={loadLogs}>
            <RefreshCw size={15} /> Refresh
          </button>

          <button
            className="primary-button"
            onClick={downloadCsv}
            disabled={!filteredLogs.length}
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      <div className="logs-summary">
        <div className="logs-stat">
          <span>TOTAL EVENTS</span>
          <strong>{totalLogs.toLocaleString()}</strong>
          <small>Complete database records</small>
        </div>

        <div className="logs-stat error">
          <span>ERROR / CRITICAL</span>
          <strong>{errorCount}</strong>
          <small>Among loaded records</small>
        </div>

        <div className="logs-stat warn">
          <span>WARNINGS</span>
          <strong>{warningCount}</strong>
          <small>Among loaded records</small>
        </div>

        <div className="logs-stat info">
          <span>INFO EVENTS</span>
          <strong>{infoCount}</strong>
          <small>Among loaded records</small>
        </div>
      </div>

      <section className="panel logs-panel">
        <SectionTitle
          title="Application log stream"
          subtitle="Latest events retrieved from the logging API."
          action={
            <span
              className={`logs-source ${
                source === 'unavailable' ? 'unavailable' : ''
              }`}
            >
              <span className="live-dot" />
              {source === 'backend'
                ? 'BACKEND CONNECTED'
                : 'BACKEND UNAVAILABLE'}
            </span>
          }
        />

        {error && source === 'unavailable' && (
          <div className="logs-alert">
            Backend connection unavailable: {error}.
          </div>
        )}

        <div className="logs-toolbar">
          <div className="logs-search">
            <Search size={17} />

            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search messages, applications or IDs..."
            />
          </div>

          <select
            className="logs-select"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
          >
            {[
              'ALL',
              'CRITICAL',
              'ERROR',
              'WARN',
              'WARNING',
              'INFO',
              'DEBUG',
            ].map((level) => (
              <option key={level} value={level}>
                {level === 'ALL' ? 'All severity levels' : level}
              </option>
            ))}
          </select>

          <select
            className="logs-select"
            value={appFilter}
            onChange={(e) => setAppFilter(e.target.value)}
          >
            <option value="ALL">All applications</option>

            {applications.map((app) => (
              <option key={app} value={app}>
                {app}
              </option>
            ))}
          </select>
        </div>

        <div className="logs-table-wrap">
          <table className="logs-table">
            <thead>
              <tr>
                <th>SEVERITY</th>
                <th>APPLICATION</th>
                <th>EVENT MESSAGE</th>
                <th>TIMESTAMP</th>
                <th>EVENT ID</th>
              </tr>
            </thead>

            <tbody>
              {filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <span className={`log-level ${log.level.toLowerCase()}`}>
                      {log.level}
                    </span>
                  </td>

                  <td className="log-app-cell">{log.application}</td>

                  <td className="log-message-cell">
                    <div className="log-message">{log.message}</div>

                    <button
                      className="log-expand"
                      onClick={() =>
                        setExpandedLog(
                          expandedLog === log.id ? null : log.id,
                        )
                      }
                    >
                      {expandedLog === log.id
                        ? 'Hide event details'
                        : 'View event details'}
                    </button>

                    {expandedLog === log.id && (
                      <div className="log-detail">
                        <strong>Event details</strong>
                        <span>Event ID: {log.id}</span>
                        <span>Application: {log.application}</span>
                        <span>Severity: {log.level}</span>
                        <span>Timestamp: {formatTime(log.timestamp)}</span>
                        <span>Message: {log.message}</span>
                      </div>
                    )}
                  </td>

                  <td className="log-time-cell">
                    {formatTime(log.timestamp)}
                  </td>

                  <td className="log-id-cell">#{log.id}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && filteredLogs.length === 0 && (
            <div className="logs-empty">
              {logs.length === 0
                ? 'No log events are currently available from the backend.'
                : 'No events match your search or selected filters.'}
            </div>
          )}

          {loading && (
            <div className="logs-empty">
              Loading application events...
            </div>
          )}
        </div>

        <div className="logs-foot">
          <span>
            Showing {filteredLogs.length} of {logs.length} loaded records
            ({totalLogs.toLocaleString()} total database events)
          </span>

          <span>Auto-refresh: 15 seconds</span>

          <span>
            Last updated:{' '}
            {lastUpdated ? lastUpdated.toLocaleTimeString() : 'â€”'}
          </span>
        </div>
      </section>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* APPLICATION REGISTRY                                                        */
/* -------------------------------------------------------------------------- */


function RegisteredApplications() {
  const [registered, setRegistered] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [issuedKey, setIssuedKey] = useState('')
  const [technology, setTechnology] = useState('Python')
  const [testBusy, setTestBusy] = useState(false)

  const endpoint = new URL(
    `${API_BASE || window.location.origin}/api/ingest/logs`,
    window.location.origin
  ).href

  const snippets = {
    Python: `import os
import requests

response = requests.post(
    "${endpoint}",
    headers={
        "X-API-Key": os.environ["INCIDENTRA_API_KEY"]
    },
    json={
        "level": "INFO",
        "message": "Application connected successfully"
    },
    timeout=10
)
response.raise_for_status()
print(response.status_code)`,

    Java: `import java.net.URI;
import java.net.http.*;
import java.time.Duration;

class IncidentraExample {
    public static void main(String[] args) throws Exception {
        String key = System.getenv("INCIDENTRA_API_KEY");

        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create("${endpoint}"))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/json")
            .header("X-API-Key", key)
            .POST(HttpRequest.BodyPublishers.ofString(
                "{\\"level\\":\\"INFO\\",\\"message\\":\\"Application connected successfully\\"}"
            ))
            .build();

        var response = HttpClient.newHttpClient()
            .send(request, HttpResponse.BodyHandlers.ofString());

        if (response.statusCode() >= 400) {
            throw new RuntimeException("Telemetry request failed");
        }
        System.out.println(response.statusCode());
    }
}`,

    'Node.js': `async function sendTelemetry() {
    const response = await fetch("${endpoint}", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-API-Key": process.env.INCIDENTRA_API_KEY
        },
        body: JSON.stringify({
            level: "INFO",
            message: "Application connected successfully"
        }),
        signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
        throw new Error("Telemetry request failed");
    }
    console.log(response.status);
}

sendTelemetry().catch(console.error);`,

    'REST API': `POST ${endpoint}
Content-Type: application/json
X-API-Key: YOUR_APPLICATION_API_KEY

{
  "level": "INFO",
  "message": "Application connected successfully"
}`
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(snippets[technology])
      setNotice('Integration code copied.')
    } catch {
      setError('Clipboard unavailable. Copy the code manually.')
    }
  }

  async function testConnection() {
    if (!issuedKey || testBusy) return
    setTestBusy(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': issuedKey
        },
        body: JSON.stringify({
          level: 'INFO',
          message: '[INTEGRATION TEST] Customer connection test'
        }),
        signal: AbortSignal.timeout(15000)
      })

      if (!response.ok) {
        throw new Error(`Connection test failed: HTTP ${response.status}`)
      }

      setNotice('Test event accepted. Your server integration must still be configured.')
      await loadRegistered()
    } catch (err) {
      setError(err.message || 'Connection test failed.')
    } finally {
      setTestBusy(false)
    }
  }

  const loadRegistered = useCallback(async () => {
    try {
      const data = await fetchApi('/api/applications')
      const rows = Array.isArray(data) ? data : data.applications
      if (!Array.isArray(rows)) {
        throw new Error('Unexpected application response.')
      }
      setRegistered(rows.filter(app => app.integrationType === 'API'))
      setError('')
    } catch (err) {
      setError(err.message || 'Unable to load registered applications.')
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(loadRegistered, 0)
    const interval = window.setInterval(loadRegistered, 15000)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(interval)
    }
  }, [loadRegistered])

  async function request(path, method, body) {
    const response = await authFetch(`${API_BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    })

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      throw new Error(data.message || data.detail || `HTTP ${response.status}`)
    }

    return data
  }

  async function registerApplication(event) {
    event.preventDefault()
    if (busy || !name.trim()) return

    setBusy(true)
    setError('')
    setNotice('')
    setIssuedKey('')

    try {
      const data = await request('/api/applications', 'POST', {
        name: name.trim()
      })

      setIssuedKey(data.apiKey || data.api_key || '')
      setNotice('Application registered successfully.')
      setName('')
      setShowForm(false)
      await loadRegistered()
    } catch (err) {
      setError(err.message || 'Registration failed.')
    } finally {
      setBusy(false)
    }
  }

  async function rotateKey(id) {
    if (busy) return
    if (!window.confirm('Regenerate API key? The previous key will stop working.')) return

    setBusy(true)
    setError('')
    setNotice('')
    setIssuedKey('')

    try {
      const data = await request(
        `/api/applications/${id}/api-key`, 'PATCH'
      )

      setIssuedKey(data.apiKey || data.api_key || '')
      setNotice('API key regenerated successfully.')
      await loadRegistered()
    } catch (err) {
      setError(err.message || 'Key regeneration failed.')
    } finally {
      setBusy(false)
    }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(issuedKey)
      setNotice('API key copied securely.')
    } catch {
      setError('Clipboard unavailable. Copy the displayed key manually.')
    }
  }

  return (
    <section className="panel apps-panel" style={{ marginBottom: 24 }}>
      <SectionTitle
        title="Developer integrations"
        subtitle="Connect your application server and receive internal telemetry."
        action={
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => setShowForm(!showForm)}
          >
            <Plus size={16} />
            {showForm ? 'Cancel' : 'Add Application'}
          </button>
        }
      />

      {error && <div className="logs-alert">{error}</div>}

      {notice && (
        <p role="status" style={{ color: '#34d399', padding: 12 }}>
          {notice}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={registerApplication}
          style={{ display: 'grid', gap: 14, padding: 20 }}
        >
          <label htmlFor="registered-app-name">Application name</label>

          <input
            id="registered-app-name"
            className="public-input"
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="e.g. Payment Service"
            maxLength={120}
            required
            disabled={busy}
          />

          <button
            type="submit"
            className="primary-button"
            disabled={busy || !name.trim()}
          >
            {busy ? 'Registering...' : 'Register Application'}
          </button>
        </form>
      )}

      {issuedKey && (
        <div style={{
          padding: 20,
          margin: 16,
          border: '1px solid #34d399',
          borderRadius: 12
        }}>
          <h3>Your application API key</h3>

          <p>
            Save this key securely. It will not be displayed again
            after closing this panel.
          </p>

          <input
            className="public-input"
            value={issuedKey}
            readOnly
            aria-label="Application API key"
            style={{ width: '100%', margin: '12px 0' }}
          />

          <div className="welcome-actions">
            <button
              className="secondary-button"
              disabled={testBusy || busy}
              onClick={testConnection}
            >
              {testBusy ? 'Testing...' : 'Test Connection'}
            </button>
            <button className="primary-button" onClick={copyKey}>
              Copy API Key
            </button>

            <button
              className="secondary-button"
              onClick={() => setIssuedKey('')}
            >
              Hide Key
            </button>
          </div>
        </div>
      )}

      <div className="apps-table-wrap">
        <table className="apps-table">
          <thead>
            <tr>
              <th>APPLICATION</th>
              <th>APPLICATION ID</th>
              <th>CONNECTION STATUS</th>
              <th>EVENTS</th>
              <th>LAST EVENT</th>
              <th>MANAGEMENT</th>
            </tr>
          </thead>

          <tbody>
            {registered.map(app => {
              const id = app.id ?? app.applicationId

              return (
                <tr key={id}>
                  <td>{app.name ?? app.applicationName}</td>
                  <td>#{id}</td>
                  <td>
                    {({
                      TELEMETRY_RECEIVED: 'Telemetry Received',
                      AWAITING_TELEMETRY: 'Awaiting Telemetry',
                      INACTIVE: 'Inactive'
                    })[app.connectionStatus] || 'Not assessed'}
                  </td>
                  <td>{app.totalEvents ?? '—'}</td>
                  <td>{app.lastEventAt
                    ? new Date(app.lastEventAt).toLocaleString()
                    : 'No events yet'}</td>
                  <td>
                    <button
                      className="secondary-button"
                      disabled={busy || id == null || app.apiKeySupported !== true}
                      onClick={() => rotateKey(id)}
                    >
                      Regenerate Key
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {!registered.length && !error && (
          <div className="empty-apps">
            No registered applications. Add your first application
            to start monitoring.
          </div>
        )}
      </div>

      <div style={{ padding: 20 }}>
        <h3>Application Integration Wizard</h3>

        <p style={{ margin: '12px 0' }}>
          Register an application, securely save its API key,
          choose your server technology and send your first event.
        </p>

        <label htmlFor="integration-technology">
          Select your backend technology
        </label>

        <select
          id="integration-technology"
          className="public-input"
          value={technology}
          onChange={event => setTechnology(event.target.value)}
          style={{ margin: '12px 0', width: '100%' }}
        >
          {Object.keys(snippets).map(item => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>

        <p style={{ marginBottom: 12 }}>
          {technology === 'Python'
            ? 'Install requests using pip install requests.'
            : technology === 'Java'
              ? 'Use Java 11 or later.'
              : technology === 'Node.js'
                ? 'Use Node.js 18 or later.'
                : 'Use any HTTP client or server-side language.'}
        </p>

        <pre style={{
          padding: 16,
          background: '#0b1020',
          borderRadius: 10,
          overflowX: 'auto',
          whiteSpace: 'pre-wrap'
        }}>{snippets[technology]}</pre>

        <button
          className="primary-button"
          onClick={copySnippet}
          style={{ marginTop: 12 }}
        >
          Copy Integration Code
        </button>

        <div style={{
          marginTop: 20,
          padding: 16,
          border: '1px solid #334155',
          borderRadius: 10
        }}>
          <h4>Secure Integration</h4>
          <p>
            Store your API key in the server environment variable
            INCIDENTRA_API_KEY. Never include it in public frontend code.
          </p>
          <p style={{ marginTop: 10 }}>
            Telemetry Received means events have been recorded.
            It does not guarantee current application availability.
          </p>
          <p style={{ marginTop: 10 }}>
            For website availability monitoring without source code,
            use Connect Your Website above.
          </p>
        </div>
      </div>
    </section>
  )
}

function ApplicationsPage() {
  const [apps, setApps] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [lastUpdated, setLastUpdated] = useState(null)

  const loadApplications = useCallback(async () => {
    try {
      const data = await fetchApi('/api/logs')
      const rows = getRows(data).map(normalizeLog)

      const grouped = new Map()

      rows.forEach((log) => {
        const name = log.application || 'Unknown application'

        if (!grouped.has(name)) {
          grouped.set(name, {
            name,
            total: 0,
            critical: 0,
            errors: 0,
            warnings: 0,
            info: 0,
            latest: null,
            latestTimestamp: 0,
          })
        }

        const app = grouped.get(name)

        app.total += 1

        if (app.level === 'CRITICAL' || log.level === 'CRITICAL') {
          app.critical += 1
        } else if (log.level === 'ERROR') {
          app.errors += 1
        } else if (['WARN', 'WARNING'].includes(log.level)) {
          app.warnings += 1
        } else if (log.level === 'INFO') {
          app.info += 1
        }

        const timestamp = new Date(log.timestamp || 0).getTime()

        if (Number.isFinite(timestamp) && timestamp >= app.latestTimestamp) {
          app.latestTimestamp = timestamp
          app.latest = log
        }
      })

      const discoveredApps = [...grouped.values()]
        .map((app) => {
          let status = 'Observed'

          if (app.critical > 0) {
            status = 'Critical'
          } else if (app.errors > 0) {
            status = 'Degraded'
          } else if (app.warnings > 0) {
            status = 'Warning'
          }

          return {
            ...app,
            status,
          }
        })
        .sort((a, b) => b.total - a.total)

      setApps(discoveredApps)
      setError('')
      setLastUpdated(new Date())
    } catch (err) {
      setApps([])
      setError(err.message || 'Unable to retrieve application data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initialTimer = window.setTimeout(loadApplications, 0)
    const refreshTimer = window.setInterval(loadApplications, 15000)

    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(refreshTimer)
    }
  }, [loadApplications])

  const filteredApps = apps.filter((app) => {
    const matchesQuery = app.name
      .toLowerCase()
      .includes(query.toLowerCase())

    const matchesStatus =
      statusFilter === 'ALL' || app.status === statusFilter

    return matchesQuery && matchesStatus
  })

  const critical = apps.filter((app) => app.status === 'Critical').length
  const degraded = apps.filter((app) => app.status === 'Degraded').length
  const warning = apps.filter((app) => app.status === 'Warning').length
  const observed = apps.filter((app) => app.status === 'Observed').length

  const formatTime = (value) => {
    if (!value) return 'â€”'

    const date = parseBackendDate(value)

    return Number.isNaN(date.getTime())
      ? String(value)
      : formatDateTime(value)
  }

  return (
    <div className="dashboard-container applications-page">
      <div className="welcome-section">
        <div>
          <div className="welcome-label">
            <Network size={14} /> APPLICATION MONITORING
          </div>

          <h1>
            Application <span>Registry</span>
          </h1>

          <p>
            Discover applications and monitor their activity through
            connected application logs.
          </p>
        </div>

        <div className="welcome-actions">
          <button className="secondary-button" onClick={loadApplications}>
            <RefreshCw size={15} /> Refresh registry
          </button>
        </div>
      </div>

      <div className="space-y-8">
  <WebsiteMonitoring />

  <div className="border-t border-slate-700 pt-8">
    <p className="mb-2 text-xs font-semibold tracking-widest text-cyan-400">
      DEVELOPER INTEGRATION
    </p>

    <h2 className="mb-2 text-2xl font-bold text-white">
      Developer API Integration
    </h2>

    <p className="mb-6 text-sm text-slate-400">
      Connect application telemetry using secure API keys
      for internal logs and deeper incident analysis.
    </p>

    <RegisteredApplications />
  </div>
</div>

      <div className="apps-summary">
        <div className="apps-summary-card">
          <span>DISCOVERED APPLICATIONS</span>
          <strong>{apps.length}</strong>
          <small>Identified from backend logs</small>
        </div>

        <div className="apps-summary-card critical">
          <span>CRITICAL</span>
          <strong>{critical}</strong>
          <small>Critical events recorded</small>
        </div>

        <div className="apps-summary-card degraded">
          <span>DEGRADED</span>
          <strong>{degraded}</strong>
          <small>Applications with errors</small>
        </div>

        <div className="apps-summary-card warning">
          <span>WARNING / OBSERVED</span>
          <strong>{warning + observed}</strong>
          <small>Other discovered applications</small>
        </div>
      </div>

      <section className="panel apps-panel">
        <SectionTitle
          title="Discovered applications"
          subtitle="Application information derived from actual backend log events."
          action={
            <span className="apps-note">
              <span className="live-dot" /> LIVE API DATA
            </span>
          }
        />

        {error && (
          <div className="logs-alert">
            Unable to load applications: {error}
          </div>
        )}

        <div className="apps-toolbar">
          <div className="apps-search">
            <Search size={17} />

            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search discovered applications..."
            />
          </div>

          <select
            className="apps-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="Critical">Critical</option>
            <option value="Degraded">Degraded</option>
            <option value="Warning">Warning</option>
            <option value="Observed">Observed</option>
          </select>
        </div>

        <div className="apps-table-wrap">
          <table className="apps-table">
            <thead>
              <tr>
                <th>APPLICATION</th>
                <th>STATUS</th>
                <th>TOTAL EVENTS</th>
                <th>CRITICAL</th>
                <th>ERRORS</th>
                <th>WARNINGS</th>
                <th>LAST EVENT</th>
              </tr>
            </thead>

            <tbody>
              {filteredApps.map((app) => (
                <tr key={app.name}>
                  <td>
                    <div className="app-name-cell">
                      <div className="app-avatar">
                        <Server size={17} />
                      </div>

                      <div>
                        <strong>{app.name}</strong>
                        <small>Discovered through logs</small>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span className={`app-state ${app.status.toLowerCase()}`}>
                      {app.status}
                    </span>
                  </td>

                  <td className="app-number">{app.total}</td>
                  <td className="app-number critical-text">
                    {app.critical}
                  </td>
                  <td className="app-number error-text">
                    {app.errors}
                  </td>
                  <td className="app-number warning-text">
                    {app.warnings}
                  </td>

                  <td className="app-time">
                    {formatTime(app.latest?.timestamp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && filteredApps.length === 0 && (
            <div className="empty-apps">
              {apps.length === 0
                ? 'No applications have been discovered in the available logs.'
                : 'No applications match your search or selected filter.'}
            </div>
          )}

          {loading && (
            <div className="empty-apps">
              Discovering applications from backend logs...
            </div>
          )}
        </div>

        <div className="logs-foot">
          <span>
            Showing {filteredApps.length} of {apps.length} applications
          </span>

          <span>Auto-refresh: 15 seconds</span>

          <span>
            Last updated:{' '}
            {lastUpdated ? lastUpdated.toLocaleTimeString() : 'â€”'}
          </span>
        </div>
      </section>

      <div className="apps-information">
        <AlertTriangle size={16} />

        <p>
          Application discovery is based on recorded log events. Health score,
          uptime, latency and error-rate measurements are not displayed because
          no verified monitoring metrics are currently available.
        </p>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* COMING SOON PAGE                                                            */
/* -------------------------------------------------------------------------- */

function ComingSoonPage({ page }) {
  return (
    <div className="dashboard-container">
      <section className="panel" style={{ padding: '40px' }}>
        <div className="welcome-label">
          <Sparkles size={14} /> INCIDENTRA AI
        </div>

        <h1>
          {page} <span>Module</span>
        </h1>

        <p>This module is currently under development.</p>
      </section>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* MAIN APPLICATION                                                            */
/* -------------------------------------------------------------------------- */

function App() {
  const isPublicDemo = window.location.pathname === '/demo-dashboard'

  const [isAuthenticated, setIsAuthenticated] = useState(
    () => Boolean(sessionStorage.getItem('incidentra_token'))
  )

  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState(false)

  useEffect(() => {
    setProfile(null)
    setProfileError(false)

    if (!isAuthenticated || isPublicDemo) return

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)
    let active = true

    async function loadProfile() {
      try {
        const response = await authFetch(`${API_BASE}/api/auth/me`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        })

        if (!response.ok) {
          throw new Error('Profile unavailable')
        }

        const data = await response.json()

        if (active) setProfile(data)
      } catch {
        if (active) setProfileError(true)
      } finally {
        clearTimeout(timeout)
      }
    }

    loadProfile()

    return () => {
      active = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [isAuthenticated, isPublicDemo])

  const displayUsername = profile?.username ||
    (profileError ? 'Profile unavailable' : 'Loading...')

  const displayWorkspace = profile?.workspaceName ||
    (profileError ? 'Workspace unavailable' : 'Loading...')

  const displayRole = profile?.role === 'ADMIN'
    ? 'Administrator'
    : profile?.role === 'USER' ? 'User' : 'Account'

  const profileInitials = profile?.username
    ? profile.username.slice(0, 2).toUpperCase()
    : '?'

  const workspaceInitial = profile?.workspaceName
    ? profile.workspaceName.charAt(0).toUpperCase()
    : '?'

  const [loginUsername, setLoginUsername] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [registerUsername, setRegisterUsername] = useState('')
  const [registerEmail, setRegisterEmail] = useState('')
  const [registerPassword, setRegisterPassword] = useState('')
  const [registerError, setRegisterError] = useState('')
  const [registerLoading, setRegisterLoading] = useState(false)
  const [activePage, setActivePage] = useState('Overview')
  const [timeRange, setTimeRange] = useState('24 hours')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
    // Dynamic SEO metadata based on the current page
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '') || '/'
    const baseUrl = 'https://incidentra-frontend.onrender.com'

    let title = 'INCIDENTRA AI | Application Monitoring & AI Incident Management'
    let description =
      'AI-powered application monitoring, anomaly detection, failure risk assessment, ML severity classification and automated incident management.'
    let shouldIndex = false

    if (path === '/' && !isAuthenticated) {
      shouldIndex = true
    } else if (path === '/demo' && !isAuthenticated) {
      title = 'Application Monitoring Demo | INCIDENTRA AI'
      description =
        'Explore INCIDENTRA AI application monitoring, machine learning anomaly detection, failure risk assessment and AI-assisted incident management.'
      shouldIndex = true
    } else if (path === '/admin') {
      title = 'Admin Login | INCIDENTRA AI'
    } else if (path === '/register') {
      title = 'Create Account | INCIDENTRA AI'
    } else if (path === '/demo-dashboard') {
      title = 'Interactive Demo Dashboard | INCIDENTRA AI'
    } else if (isAuthenticated) {
      title = 'Monitoring Dashboard | INCIDENTRA AI'
    }

    const pageUrl = `${baseUrl}${path === '/' ? '/' : path}`

    document.title = title

    const setMeta = (selector, attribute, value) => {
      let element = document.querySelector(selector)

      if (!element) {
        element = document.createElement('meta')
        const identity = selector.match(/meta\[(name|property)="([^"]+)"\]/)
        if (identity) {
          element.setAttribute(identity[1], identity[2])
        }
        document.head.appendChild(element)
      }

      element.setAttribute(attribute, value)
    }

    setMeta('meta[name="description"]', 'content', description)

    setMeta(
      'meta[name="robots"]',
      'content',
      shouldIndex ? 'index, follow' : 'noindex, nofollow'
    )

    setMeta('meta[property="og:title"]', 'content', title)
    setMeta('meta[property="og:description"]', 'content', description)
    setMeta('meta[property="og:url"]', 'content', pageUrl)

    setMeta('meta[name="twitter:title"]', 'content', title)
    setMeta('meta[name="twitter:description"]', 'content', description)

    let canonical = document.querySelector('link[rel="canonical"]')

    if (shouldIndex) {
      if (!canonical) {
        canonical = document.createElement('link')
        canonical.rel = 'canonical'
        document.head.appendChild(canonical)
      }

      canonical.href = pageUrl
    } else if (canonical) {
      canonical.remove()
    }
  }, [isAuthenticated])
  const [overview, setOverview] = useState({
    loading: true,
    backend: null,
    logs: [],
    incidents: [],
    totalLogs: 0,
    totalIncidents: 0,
    ai: null,
    errors: [],
    lastUpdated: null,
  })

  const handleLogin = async (event) => {
    event.preventDefault()
    setLoginError('')
    setLoginLoading(true)

    try {
      const response = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername,
          password: loginPassword,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.access_token) {
        throw new Error(data.message || 'Invalid username or password.')
      }

      sessionStorage.setItem('incidentra_token', data.access_token)
      setLoginPassword('')
      setIsAuthenticated(true)
    } catch (error) {
      setLoginError(error.message || 'Login failed. Please try again.')
    } finally {
      setLoginLoading(false)
    }
  }

  const handleRegister = async (event) => {
    event.preventDefault()
    setRegisterError('')
    setRegisterLoading(true)

    try {
      const response = await fetch(`${API_BASE}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          username: registerUsername.trim(),
          email: registerEmail.trim(),
          password: registerPassword,
        }),
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok || !data.access_token) {
        throw new Error(data.detail || data.message || 'Registration failed.')
      }

      sessionStorage.setItem('incidentra_token', data.access_token)
      setRegisterPassword('')
      setIsAuthenticated(true)
      window.history.replaceState({}, '', '/')
    } catch (error) {
      setRegisterError(error.message || 'Registration failed. Please try again.')
    } finally {
      setRegisterLoading(false)
    }
  }
  const handleLogout = () => {
    setProfile(null)
    setProfileError(false)
    sessionStorage.removeItem('incidentra_token')
    setIsAuthenticated(false)
    setOverview((previous) => ({ ...previous, loading: true }))
  }

  const loadOverview = useCallback(async () => {
    if (isPublicDemo) {
      const now = Date.now()

      const sampleLogs = [
        { id: 1, application: 'CampusConnect', level: 'INFO', message: 'Student login successful', timestamp: new Date(now - 300000).toISOString() },
        { id: 2, application: 'CampusConnect', level: 'ERROR', message: 'Database connection timeout', timestamp: new Date(now - 240000).toISOString() },
        { id: 3, application: 'Payment-Service', level: 'CRITICAL', message: 'Payment transaction failed', timestamp: new Date(now - 180000).toISOString() },
        { id: 4, application: 'Attendance-Service', level: 'WARN', message: 'High response latency detected', timestamp: new Date(now - 120000).toISOString() },
        { id: 5, application: 'CampusConnect', level: 'INFO', message: 'Student attendance updated', timestamp: new Date(now - 60000).toISOString() },
        { id: 6, application: 'Library-Service', level: 'ERROR', message: 'Book reservation service unavailable', timestamp: new Date(now - 30000).toISOString() },
      ]

      const sampleIncidents = [
        {
          id: 101,
          title: 'Database Connection Timeout',
          application: 'CampusConnect',
          severity: 'HIGH',
          status: 'INVESTIGATING',
          createdAt: new Date(now - 240000).toISOString(),
        },
        {
          id: 102,
          title: 'Payment Transaction Failure',
          application: 'Payment-Service',
          severity: 'CRITICAL',
          status: 'OPEN',
          createdAt: new Date(now - 180000).toISOString(),
        },
        {
          id: 103,
          title: 'Library Reservation Service Unavailable',
          application: 'Library-Service',
          severity: 'MEDIUM',
          status: 'OPEN',
          createdAt: new Date(now - 30000).toISOString(),
        },
      ]

      setOverview({
        loading: false,
        backend: { status: 'RUNNING' },
        logs: sampleLogs,
        incidents: sampleIncidents,
        totalLogs: 1248,
        totalIncidents: 12,
        ai: {
          status: 'RUNNING',
          generative_ai: {
            available: true,
            model_installed: true,
            model: 'Qwen 2.5',
          },
          knowledge_base: {
            available: true,
            documents: 24,
          },
        },
        errors: [],
        lastUpdated: new Date(),
      })

      return
    }

    if (!isAuthenticated) return

    const endpoints = [
      { key: 'backend', path: '/api/health' },
      { key: 'logs', path: '/api/logs' },
      { key: 'incidents', path: '/api/incidents' },
      { key: 'logCount', path: '/api/logs/count' },
      { key: 'incidentCount', path: '/api/incidents/count' },
      { key: 'ai', path: '/api/ai/health' },
    ]

    const results = await Promise.allSettled(
      endpoints.map((endpoint) => fetchApi(endpoint.path)),
    )

    const next = {
      loading: false,
      backend: null,
      logs: [],
      incidents: [],
      totalLogs: 0,
      totalIncidents: 0,
      ai: null,
      errors: [],
      lastUpdated: new Date(),
    }

    results.forEach((result, index) => {
      const endpoint = endpoints[index]

      if (result.status === 'rejected') {
        next.errors.push({
          key: endpoint.key,
          message: result.reason?.message || 'Request failed',
        })
        return
      }

      const data = result.value

      if (endpoint.key === 'logs') {
        next.logs = getRows(data).map(normalizeLog)
      } else if (endpoint.key === 'incidents') {
        next.incidents = getRows(data)
      } else if (endpoint.key === 'logCount') {
        next.totalLogs = Number(data?.total) || 0
      } else if (endpoint.key === 'incidentCount') {
        next.totalIncidents = Number(data?.total) || 0
      } else {
        next[endpoint.key] = data
      }
    })

    setOverview(next)
  }, [isAuthenticated])

  useEffect(() => {
    const initialLoad = window.setTimeout(loadOverview, 0)
    const timer = window.setInterval(loadOverview, 15000)

    return () => {
      window.clearTimeout(initialLoad)
      window.clearInterval(timer)
    }
  }, [loadOverview])

  const handleNavigation = (page) => {
    if (isPublicDemo && page !== 'Overview') return

    setActivePage(page)
    setSidebarOpen(false)
  }

  const activeIncidents = overview.incidents.filter((incident) =>
    ['OPEN', 'INVESTIGATING'].includes(
      getIncidentStatus(incident.status),
    ),
  )

  const applicationNames = [
    ...new Set(
      overview.logs
        .map((log) => log.application)
        .filter((name) => name && name !== 'Unknown application'),
    ),
  ].sort()

  const recentIncidents = [...overview.incidents]
    .sort(
      (a, b) =>
        (parseBackendDate(b.createdAt || b.updatedAt)?.getTime() ?? 0) - (parseBackendDate(a.createdAt || a.updatedAt)?.getTime() ?? 0),
    )
    .slice(0, 5)

  const chartData = buildActivityData(overview.logs, timeRange)

  const backendRunning =
    String(overview.backend?.status || '').toUpperCase() === 'RUNNING'

  const aiRunning =
    String(overview.ai?.status || '').toUpperCase() === 'RUNNING'

  const generativeAiStatus = overview.ai?.generative_ai?.status ||
    (overview.ai?.generative_ai?.available ? 'CONFIGURED' : 'UNKNOWN')

  const generativeAiAvailable = isPublicDemo
    ? overview.ai?.generative_ai?.available === true
    : overview.ai?.generative_ai?.verified === true

  const generativeAiLabel = generativeAiAvailable
    ? 'Connected'
    : ({
        CONFIGURED: 'Configured',
        UNAVAILABLE: 'Unavailable',
        NOT_CONFIGURED: 'Not configured',
        STALE: 'Verification expired',
        UNKNOWN: 'Not confirmed',
      }[generativeAiStatus] || 'Not confirmed')

  const criticalLogs = overview.logs.filter((log) =>
    ['CRITICAL', 'FATAL'].includes(log.level),
  ).length

  const errorLogs = overview.logs.filter(
    (log) => log.level === 'ERROR',
  ).length

  const hasAttention =
    activeIncidents.length > 0 ||
    criticalLogs > 0 ||
    errorLogs > 0 ||
    overview.errors.length > 0

  const systemStatus = overview.loading
    ? 'Connecting to services'
    : !backendRunning
      ? 'Backend unavailable'
      : hasAttention
        ? 'Attention required'
        : 'Systems operational'

  const systemStatusColor =
    systemStatus === 'Systems operational'
      ? 'green'
      : systemStatus === 'Connecting to services'
        ? 'yellow'
        : 'red'

  /* ---------------------------------------------------------------------- */
  /* OVERVIEW REPORT EXPORT                                                  */
  /* ---------------------------------------------------------------------- */

  const exportOverviewReport = () => {
    const report = {
      platform: 'INCIDENTRA AI',
      generatedAt: new Date().toISOString(),

      backend: overview.backend,
      ai: overview.ai,

      // Actual complete database totals from count endpoints.
      totalLogs: overview.totalLogs,
      totalIncidents: overview.totalIncidents,

      // These values describe the records currently loaded in the UI.
      loadedLogs: overview.logs.length,
      loadedIncidents: overview.incidents.length,

      discoveredApplications: applicationNames,

      activeIncidents: activeIncidents.length,
      recentIncidents,

      endpointErrors: overview.errors,
    }

    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    })

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = 'incidentra-overview-report.json'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()

    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!isAuthenticated) {
    const currentPath = window.location.pathname

    if (currentPath === '/register') {
      return (
        <main className="public-access">
          <header className="public-header">
            <a className="public-brand" href="/">INCIDENTRA<span>AI</span></a>
            <a className="public-nav-link" href="/">Back to Home</a>
          </header>

          <section className="public-form-section">
            <div className="public-kicker">CREATE YOUR WORKSPACE</div>
            <h1>Start monitoring <span>smarter.</span></h1>
            <p className="public-description">
              Create your account and get an isolated workspace for your applications.
            </p>

            <form className="public-form" onSubmit={handleRegister}>
              <label>Username</label>
              <input
                className="public-input"
                type="text"
                value={registerUsername}
                onChange={(e) => setRegisterUsername(e.target.value)}
                placeholder="Choose a username"
                minLength={3}
                maxLength={80}
                autoComplete="username"
                required
              />

              <label>Email address</label>
              <input
                className="public-input"
                type="email"
                value={registerEmail}
                onChange={(e) => setRegisterEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />

              <label>Password</label>
              <input
                className="public-input"
                type="password"
                value={registerPassword}
                onChange={(e) => setRegisterPassword(e.target.value)}
                placeholder="Create a strong password"
                minLength={12}
                maxLength={72}
                autoComplete="new-password"
                required
              />

              <small className="public-hint">
                Use a password with at least 12 characters.
              </small>

              {registerError && (
                <div className="public-error">{registerError}</div>
              )}

              <button className="public-button public-button-primary" type="submit" disabled={registerLoading}>
                {registerLoading ? 'Creating workspace...' : 'Create Account'}
              </button>
            </form>

            <p className="public-bottom-link">
              Already have an account? <a href="/admin">Sign in</a>
            </p>
          </section>
          <footer className="public-footer">INCIDENTRA AI · Intelligent Application Observability</footer>
        </main>
      )
    }

    if (currentPath === '/admin') {
      return (
        <main className="public-access">
          <header className="public-header">
            <a className="public-brand" href="/">INCIDENTRA<span>AI</span></a>
            <a className="public-nav-link" href="/">Back to Home</a>
          </header>

          <section className="public-form-section">
            <div className="public-kicker">SECURE ACCESS</div>
            <h1>Welcome <span>back.</span></h1>
            <p className="public-description">
              Sign in to access your authorized monitoring workspace.
            </p>

            <form className="public-form" onSubmit={handleLogin}>
              <label>Username</label>
              <input
                className="public-input"
                type="text"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Enter your username"
                autoComplete="username"
                required
              />

              <label>Password</label>
              <input
                className="public-input"
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
              />

              {loginError && <div className="public-error">{loginError}</div>}

              <button className="public-button public-button-primary" type="submit" disabled={loginLoading}>
                {loginLoading ? 'Authenticating...' : 'Sign In Securely'}
              </button>
            </form>

            <p className="public-bottom-link">
              New to INCIDENTRA? <a href="/register">Create an account</a>
            </p>
          </section>
          <footer className="public-footer">Protected access · INCIDENTRA AI</footer>
        </main>
      )
    }

    if (currentPath === '/demo') {
      const features = [
        { icon: '◉', title: 'Application Monitoring', color: 'violet', desc: 'Connect applications and monitor their health, availability and performance from one place.' },
        { icon: '⌁', title: 'Live Log Monitoring', color: 'cyan', desc: 'Collect, search and inspect application logs to understand what is happening inside your systems.' },
        { icon: '✧', title: 'Anomaly Detection', color: 'pink', desc: 'Identify unusual application behaviour and highlight potentially dangerous patterns.' },
        { icon: '◈', title: 'Failure Prediction', color: 'orange', desc: 'Use intelligent analysis to identify warning signs before they become major failures.' },
        { icon: '✳', title: 'AI Investigation', color: 'blue', desc: 'Investigate errors, understand possible root causes and receive actionable recommendations.' },
        { icon: '▤', title: 'Incident Management & Analytics', color: 'green', desc: 'Track incidents, monitor their status and understand system reliability through analytics.' }
      ]

      const steps = [
        ['01', 'Connect your application', 'Register your application and configure its integration with INCIDENTRA AI.'],
        ['02', 'Collect application logs', 'Send application events and logs to the monitoring platform.'],
        ['03', 'Detect and investigate', 'Explore anomalies, failure predictions and AI-powered investigations.'],
        ['04', 'Manage and improve', 'Track incidents, review analytics and take corrective action.']
      ]

      return (
        <main className="public-access showcase-page">
          <header className="public-header">
            <a className="public-brand" href="/">INCIDENTRA<span>AI</span></a>
            <nav className="showcase-nav">
              <a href="#features">Features</a>
              <a href="#how-it-works">How it works</a>
              <a href="#getting-started">Get started</a>
            </nav>
            <a className="public-nav-link" href="/admin">Sign in ↗</a>
          </header>

          <section className="showcase-hero">
            <div className="showcase-glow showcase-glow-one" />
            <div className="showcase-glow showcase-glow-two" />
            <div className="showcase-kicker"><span /> INTELLIGENT APPLICATION OBSERVABILITY</div>
            <h1>See problems sooner.<br /><span>Resolve them smarter.</span></h1>
            <p>
              Meet INCIDENTRA AI — an intelligent application monitoring and
              incident management platform that helps you understand failures,
              detect anomalies and investigate issues with AI.
            </p>
            <div className="showcase-actions">
              <a className="public-button public-button-primary" href="#features">Explore platform features ↓</a>
              <a className="public-button showcase-secondary" href="/admin">Access your workspace ↗</a>
            </div>
            <div className="showcase-trust">
              <span>✦ AI-powered insights</span>
              <span>◉ Centralized monitoring</span>
              <span>⌁ Intelligent incident response</span>
            </div>
          </section>

          <section className="showcase-section" id="features">
            <div className="showcase-heading">
              <div className="public-kicker">ONE PLATFORM. COMPLETE VISIBILITY.</div>
              <h2>Everything you need to<br /><span>stay ahead of failures.</span></h2>
              <p>Discover the capabilities that make INCIDENTRA AI an intelligent observability platform.</p>
            </div>
            <div className="showcase-feature-grid">
              {features.map((feature, index) => (
                <article className={`showcase-feature feature-${feature.color}`} key={feature.title}>
                  <div className="showcase-feature-top">
                    <div className="showcase-feature-icon">{feature.icon}</div>
                    <span>0{index + 1}</span>
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.desc}</p>
                  <div className="showcase-feature-line" />
                </article>
              ))}
            </div>
          </section>

          <section className="showcase-workflow" id="how-it-works">
            <div className="showcase-heading">
              <div className="public-kicker">HOW INCIDENTRA AI WORKS</div>
              <h2>From application activity<br /><span>to actionable intelligence.</span></h2>
              <p>One connected workflow helps teams move from detecting a problem to understanding and resolving it.</p>
            </div>
            <div className="showcase-flow">
              {[
                ['01', 'APPLICATION', 'Your applications generate events and logs.'],
                ['02', 'MONITORING', 'INCIDENTRA collects and analyses application activity.'],
                ['03', 'INTELLIGENCE', 'AI helps identify anomalies and investigate failures.'],
                ['04', 'RESPONSE', 'Teams review incidents and take corrective action.']
              ].map((item, index) => (
                <article className="showcase-flow-card" key={item[0]}>
                  <span>{item[0]}</span>
                  <div className={`showcase-flow-dot flow-${index}`} />
                  <h3>{item[1]}</h3>
                  <p>{item[2]}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="showcase-section showcase-steps" id="getting-started">
            <div className="showcase-heading">
              <div className="public-kicker">GETTING STARTED</div>
              <h2>Your monitoring journey,<br /><span>made simple.</span></h2>
              <p>Follow these steps to start monitoring an application using INCIDENTRA AI.</p>
            </div>
            <div className="showcase-step-list">
              {steps.map(([number, title, desc]) => (
                <article className="showcase-step" key={number}>
                  <span>{number}</span>
                  <div><h3>{title}</h3><p>{desc}</p></div>
                  <b>↗</b>
                </article>
              ))}
            </div>
          </section>

          <section className="showcase-campus">
            <div>
              <div className="public-kicker">SAMPLE APPLICATION</div>
              <h2>Explore <span>CampusConnect.</span></h2>
              <p>
                CampusConnect is a sample college management application
                designed to demonstrate how application activity can be
                monitored through INCIDENTRA AI.
              </p>
            </div>
            {CAMPUSCONNECT_DEMO_URL ? (
              <a className="public-button public-button-primary" href={CAMPUSCONNECT_DEMO_URL} target="_blank" rel="noopener noreferrer">
                Explore CampusConnect ↗
              </a>
            ) : (
              <span className="showcase-config-note">Sample application link will be available soon.</span>
            )}
          </section>

          <section className="showcase-final">
            <div className="public-kicker">INTELLIGENCE. VISIBILITY. CONTROL.</div>
            <h2>Understand your applications.<br /><span>Stay ahead of incidents.</span></h2>
            <p>Sign in to access your authorized INCIDENTRA AI monitoring workspace.</p>
            <a className="public-button public-button-primary" href="/admin">Enter INCIDENTRA AI →</a>
          </section>

          <footer className="public-footer">INCIDENTRA AI · Intelligent Application Monitoring & Incident Management</footer>
        </main>
      )
    }

    return (
      <main className="public-access">
        <header className="public-header">
          <a className="public-brand" href="/">INCIDENTRA<span>AI</span></a>
          <a className="public-nav-link" href="/admin">Admin Login ↗</a>
        </header>

        <section className="public-hero">
          <div className="public-kicker">
            <span className="public-status-dot"></span>
            AI-POWERED APPLICATION OBSERVABILITY
          </div>

          <h1>
            See failures before<br />
            they become <span>incidents.</span>
          </h1>

          <p className="public-description">
            Monitor application health, detect anomalies, predict failures and
            investigate incidents with an intelligent observability platform.
          </p>

          <div className="public-grid">
            <a className="public-card public-card-demo" href="/demo">
              <div className="public-card-icon">↗</div>
              <div className="public-card-label">LIVE SAMPLE APPLICATION</div>
              <h2>Explore Demo</h2>
              <p>Discover CampusConnect and experience the application monitoring demo.</p>
              <span className="public-card-action">Explore demonstration →</span>
            </a>

            <a className="public-card public-card-register" href="/register">
              <div className="public-card-icon">＋</div>
              <div className="public-card-label">GET STARTED</div>
              <h2>Create Account</h2>
              <p>Register and create your own isolated application monitoring workspace.</p>
              <span className="public-card-action">Register now →</span>
            </a>

            <a className="public-card public-card-admin" href="/admin">
              <div className="public-card-icon">⌘</div>
              <div className="public-card-label">AUTHORIZED ACCESS</div>
              <h2>Admin Login</h2>
              <p>Securely sign in to your existing INCIDENTRA monitoring workspace.</p>
              <span className="public-card-action">Sign in →</span>
            </a>
          </div>
        </section>

        <footer className="public-footer">
          <span>INCIDENTRA AI</span>
          <span>Predict · Detect · Investigate · Resolve</span>
        </footer>
      </main>
    )
  }
  return (
    <div className="app-shell">
      {/* SIDEBAR */}

      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-symbol">
            <ShieldCheck size={25} />
          </div>

          <div>
            <h1>INCIDENTRA<span> AI</span></h1>
            <p>INTELLIGENCE PLATFORM</p>
          </div>

          <button
            className="mobile-close"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">{isPublicDemo ? 'D' : workspaceInitial}</div>
          <div className="workspace-info">
            <span>{isPublicDemo ? 'Public Demo' : 'Workspace'}</span>
            <strong>{isPublicDemo ? 'CampusConnect Demo' : displayWorkspace}</strong>
          </div>
          <ChevronDown size={16} />
        </div>

        <nav className="navigation">
          {navigation
            .filter((group) => !isPublicDemo || group.heading === 'MONITORING')
            .map((group) => (
            <div className="nav-group" key={group.heading}>
              <p className="nav-heading">{group.heading}</p>

              {group.items
                .filter((item) => !isPublicDemo || item.label === 'Overview')
                .map((item) => {
                const Icon = item.icon

                return (
                  <button
                    key={item.label}
                    onClick={() => handleNavigation(item.label)}
                    className={`nav-item ${
                      activePage === item.label ? 'active' : ''
                    }`}
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>

                    {item.label === 'Incidents' &&
                      activeIncidents.length > 0 && (
                        <span className="nav-badge">
                          {activeIncidents.length}
                        </span>
                      )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="ai-status-card">
            <div className="ai-status-heading">
              <Sparkles size={17} />
              <span>AI ENGINE</span>
              <span className="live-dot" />
            </div>

            <h4>
              {overview.loading
                ? 'Checking AI Service'
                : aiRunning
                  ? 'Intelligence Online'
                  : 'AI Service Unavailable'}
            </h4>

            <p>
              {aiRunning
                ? 'Python AI service is responding.'
                : 'AI service connection has not been confirmed.'}
            </p>

            <div className="ai-status-footer">
              <span>
                {overview.ai?.generative_ai?.model || 'Generative AI'}
              </span>
              <span>
                {generativeAiLabel}
              </span>
            </div>
          </div>

          {!isPublicDemo && (
            <>
              <button
                className={`nav-item ${
                  activePage === 'Settings' ? 'active' : ''
                }`}
                onClick={() => handleNavigation('Settings')}
              >
                <Settings size={18} />
                <span>Settings</span>
              </button>

              <button className="nav-item">
                <LifeBuoy size={18} />
                <span>Help & Support</span>
              </button>
            </>
          )}

          <div className="profile">
            <div className="profile-avatar">{isPublicDemo ? 'DV' : profileInitials}</div>
            <div className="profile-info">
              <strong>{isPublicDemo ? 'Demo Visitor' : displayUsername}</strong>
              <span>{isPublicDemo ? 'Read-only access' : displayRole}</span>
            </div>
            <MoreHorizontal size={19} />
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* MAIN CONTENT */}

      <main className="main-content">
        {/* TOPBAR */}

        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="search-box">
              <Search size={17} />
              <input
                placeholder="Search anything..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>âŒ˜ K</kbd>
            </div>

            <div className={`system-status ${systemStatusColor}`}>
              <span className="live-dot" />
              {systemStatus}
            </div>

            <button
              className="notification-button"
              onClick={() => setNotificationsOpen(!notificationsOpen)}
            >
              <Bell size={19} />
              <span />
            </button>

            {notificationsOpen && (
              <div className="notification-panel">
                <strong>Notifications</strong>

                {activeIncidents.length > 0 ? (
                  <p>
                    {activeIncidents.length} active incident(s) require
                    attention.
                  </p>
                ) : (
                  <p>No active incidents reported by the API.</p>
                )}

                <p>
                  AI service: {aiRunning ? 'Available' : 'Not confirmed'}.
                </p>

                {overview.errors.length > 0 && (
                  <p>
                    {overview.errors.length} API endpoint(s) unavailable.
                  </p>
                )}
              </div>
            )}

            {!isPublicDemo && (
              <button
                className="logout-button"
                onClick={handleLogout}
                title="Sign out"
              >
                <LogOut size={17} />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </header>

        {/* PAGE CONTENT */}

        <Suspense
          fallback={
            <div
              style={{
                padding: '40px',
                textAlign: 'center',
                color: '#94a3b8',
              }}
            >
              Loading module...
            </div>
          }
        >
          {activePage === 'Overview' ? (
            <div className="dashboard-container">
              <div className="welcome-section">
                <div>
                  <div className="welcome-label">
                    <Sparkles size={14} />
                    {isPublicDemo ? 'PUBLIC DEMONSTRATION · READ ONLY' : 'AI-POWERED OBSERVABILITY'}
                  </div>

                  <h1>
                    Command <span>Center</span>
                  </h1>

                  <p>
                    Your application intelligence, monitoring and incident
                    operations at a glance.
                  </p>
                </div>

                <div className="welcome-actions">
                  <button
                    className="secondary-button"
                    onClick={exportOverviewReport}
                  >
                    <Download size={16} />
                    Export Report
                  </button>

                  {!isPublicDemo && (
                    <button
                      className="primary-button"
                      onClick={() => handleNavigation('Applications')}
                    >
                      <Plus size={17} />
                      Applications
                    </button>
                  )}
                </div>
              </div>

              {!isPublicDemo && profile?.role === 'ADMIN' && (
  <section className="incidentra-demo-card">
    <div className="incidentra-demo-heading">
      <div>
        <div className="incidentra-demo-kicker">
          LIVE DEMO & APPLICATION TESTING
        </div>
        <h2>Experience INCIDENTRA AI in action</h2>
        <p>
          Explore CampusConnect, our connected demonstration
          application. Generate application logs, simulate failures
          and observe intelligent incident management in real time.
        </p>
      </div>
      <span className="incidentra-demo-badge">
        INTERACTIVE DEMO
      </span>
    </div>

    <div className="incidentra-demo-steps">
      <div>
        <span>01</span>
        <strong>Launch CampusConnect</strong>
        <p>Explore student modules to generate INFO logs.</p>
      </div>
      <div>
        <span>02</span>
        <strong>Simulate application failures</strong>
        <p>
          Try Attendance DB Failure, Payment Failure,
          Repeated Login Failures or Library Service Failure.
        </p>
      </div>
      <div>
        <span>03</span>
        <strong>Monitor and investigate</strong>
        <p>
          Return to INCIDENTRA AI to review logs,
          detected anomalies and generated incidents.
          Demo events must belong to your authorized workspace
          to appear in workspace-scoped views.
        </p>
      </div>
    </div>

    <div className="incidentra-demo-actions">
      <a
        className="primary-button"
        href={CAMPUSCONNECT_DEMO_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Launch CampusConnect &#8599;
      </a>
      <button
        className="secondary-button"
        onClick={() => handleNavigation('Live Logs')}
      >
        View Live Logs
      </button>
      <button
        className="secondary-button"
        onClick={() => handleNavigation('Incidents')}
      >
        View Incidents
      </button>
    </div>

    <div className="incidentra-demo-url">
      Connected demo application: {CAMPUSCONNECT_DEMO_URL}
    </div>
  </section>
)}

{/* SYSTEM OVERVIEW */}

              <div className="overview-banner">
                <div className="overview-main-icon">
                  {backendRunning ? (
                    <ShieldCheck size={24} />
                  ) : (
                    <ShieldAlert size={24} />
                  )}
                </div>

                <div className="overview-banner-text">
                  <span>GLOBAL SYSTEM HEALTH</span>
                  <h3>{systemStatus}</h3>
                  <p>
                    {overview.loading
                      ? 'Checking backend and AI service availability.'
                      : backendRunning
                        ? 'Backend health endpoint responded successfully.'
                        : 'Backend health could not be confirmed.'}
                  </p>
                </div>

                <div className="overview-stat">
                  <span>BACKEND</span>
                  <strong>{backendRunning ? 'ONLINE' : 'OFFLINE'}</strong>
                </div>

                <div className="overview-stat">
                  <span>AI SERVICE</span>
                  <strong>{aiRunning ? 'ONLINE' : 'UNKNOWN'}</strong>
                </div>

                <div className="overview-stat">
                  <span>LAST CHECK</span>
                  <strong>
                    {overview.lastUpdated
                      ? overview.lastUpdated.toLocaleTimeString()
                      : 'â€”'}
                  </strong>
                </div>

                <div className="overview-live">
                  <span className="live-dot" />
                  LIVE
                </div>
              </div>

              {/* API ERRORS */}

              {overview.errors.length > 0 && (
                <div className="logs-alert" style={{ margin: '14px 0' }}>
                  Some API endpoints could not be loaded:{' '}
                  {overview.errors.map((item) => item.key).join(', ')}.
                  Overview figures may be incomplete.
                </div>
              )}

              {/* METRICS */}

              <div className="section-heading">
                <div>
                  <h3>Platform Overview</h3>
                  <p>Live metrics returned by your backend services.</p>
                </div>

                <button className="filter-button" onClick={loadOverview}>
                  <RefreshCw size={15} />
                  Refresh data
                </button>
              </div>

              <div className="metrics-grid">
                <MetricCard
                  title="Discovered Applications"
                  value={
                    overview.loading ? 'â€”' : applicationNames.length
                  }
                  icon={Network}
                  color="violet"
                  description="Distinct applications found in loaded logs"
                />

                <MetricCard
                  title="Total Log Events"
                  value={
                    overview.loading
                      ? 'â€”'
                      : overview.totalLogs.toLocaleString()
                  }
                  icon={FileText}
                  color="cyan"
                  description="Complete database records"
                />

                <MetricCard
                  title="Active Incidents"
                  value={
                    overview.loading ? 'â€”' : activeIncidents.length
                  }
                  icon={AlertCircle}
                  color="red"
                  description="OPEN and INVESTIGATING incidents in loaded records"
                />

                <MetricCard
                  title="Predicted Failure Risk"
                  value="Not assessed"
                  icon={BrainCircuit}
                  color="green"
                  description="No aggregate risk score available yet"
                />
              </div>

              {/* CHARTS */}

              <div className="charts-grid">
                <section className="panel activity-panel">
                  <SectionTitle
                    title="Application Activity"
                    subtitle="Log volume and error events grouped by timestamp."
                    action={
                      <div className="range-selector">
                        {['1 hour', '24 hours', '7 days'].map((range) => (
                          <button
                            key={range}
                            className={
                              timeRange === range ? 'selected' : ''
                            }
                            onClick={() => setTimeRange(range)}
                          >
                            {range}
                          </button>
                        ))}
                      </div>
                    }
                  />

                  <div className="chart-legend">
                    <span>
                      <i className="legend-violet" /> Total Logs
                    </span>
                    <span>
                      <i className="legend-cyan" /> Error Events
                    </span>
                  </div>

                  <div className="activity-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData}>
                        <defs>
                          <linearGradient
                            id="logsGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#9165ff"
                              stopOpacity={0.3}
                            />
                            <stop
                              offset="95%"
                              stopColor="#9165ff"
                              stopOpacity={0}
                            />
                          </linearGradient>

                          <linearGradient
                            id="errorsGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#27d7e8"
                              stopOpacity={0.2}
                            />
                            <stop
                              offset="95%"
                              stopColor="#27d7e8"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>

                        <CartesianGrid
                          stroke="#25283b"
                          strokeDasharray="4 5"
                          vertical={false}
                        />

                        <XAxis
                          dataKey="time"
                          stroke="#777c91"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11 }}
                        />

                        <YAxis
                          stroke="#777c91"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11 }}
                        />

                        <Tooltip content={<CustomTooltip />} />

                        <Area
                          type="monotone"
                          dataKey="logs"
                          name="Total Logs"
                          stroke="#9165ff"
                          strokeWidth={2.5}
                          fill="url(#logsGradient)"
                        />

                        <Area
                          type="monotone"
                          dataKey="errors"
                          name="Error Events"
                          stroke="#27d7e8"
                          strokeWidth={2}
                          fill="url(#errorsGradient)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="chart-footer">
                    <span>
                      <Radio size={14} /> Backend log activity
                    </span>
                    <span>
                      {overview.logs.length} loaded records
                    </span>
                  </div>
                </section>

                {/* APPLICATION HEALTH */}

                <section className="panel health-panel">
                  <SectionTitle
                    title="Application Health"
                    subtitle="Applications discovered from backend log records."
                    action={
                      <button className="icon-button" onClick={loadOverview}>
                        <RefreshCw size={17} />
                      </button>
                    }
                  />

                  <div className="health-score">
                    <div className="health-score-ring">
                      <div>
                        <strong>{applicationNames.length}</strong>
                        <span>DISCOVERED</span>
                      </div>
                    </div>

                    <div className="health-score-description">
                      <span className="health-positive">
                        <CheckCircle2 size={15} />
                        Application discovery
                      </span>
                      <p>
                        These applications were identified from actual log
                        records. Individual health scores are not available.
                      </p>
                    </div>
                  </div>

                  <div className="health-divider" />

                  <div className="application-list">
                    {applicationNames.slice(0, 5).map((name) => {
                      const appLogs = overview.logs.filter(
                        (log) => log.application === name,
                      )

                      const hasCritical = appLogs.some((log) =>
                        ['CRITICAL', 'FATAL'].includes(log.level),
                      )

                      const hasErrors = appLogs.some(
                        (log) => log.level === 'ERROR',
                      )

                      const status = hasCritical
                        ? 'Critical events detected'
                        : hasErrors
                          ? 'Errors detected'
                          : 'No errors in loaded logs'

                      const color = hasCritical
                        ? 'red'
                        : hasErrors
                          ? 'yellow'
                          : 'green'

                      return (
                        <div className="application-row" key={name}>
                          <div className="application-icon">
                            <Server size={17} />
                          </div>

                          <div className="application-details">
                            <strong>{name}</strong>
                            <span>
                              <i className={`status-dot ${color}`} />
                              {status}
                            </span>
                          </div>

                          <div className="application-health">
                            <strong>{appLogs.length} logs</strong>
                            <div className="health-bar">
                              <span
                                className={color}
                                style={{
                                  width: `${
                                    appLogs.length > 0 ? 100 : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      )
                    })}

                    {!overview.loading && applicationNames.length === 0 && (
                      <p className="logs-empty">
                        No applications found in the loaded log records.
                      </p>
                    )}
                  </div>

                  {!isPublicDemo && (
                    <button
                      className="view-all-button"
                      onClick={() => handleNavigation('Applications')}
                    >
                      View all applications
                      <ArrowUpRight size={15} />
                    </button>
                  )}
                </section>
              </div>

              {/* LOWER GRID */}

              <div className="lower-grid">
                <section className="panel incidents-panel">
                  <SectionTitle
                    title="Recent Incidents"
                    subtitle="Latest incidents returned by the incident API."
                    action={
                      <button
                        className="text-button"
                        onClick={() => handleNavigation('Incidents')}
                      >
                        View all <ArrowUpRight size={15} />
                      </button>
                    }
                  />

                  <div className="incident-table-wrapper">
                    <table className="incident-table">
                      <thead>
                        <tr>
                          <th>INCIDENT</th>
                          <th>APPLICATION</th>
                          <th>SEVERITY</th>
                          <th>TIME</th>
                          <th>STATUS</th>
                        </tr>
                      </thead>

                      <tbody>
                        {recentIncidents.map((incident) => {
                          const severity = String(
                            incident.severity || 'UNKNOWN',
                          ).toLowerCase()

                          const status = getIncidentStatus(incident.status)

                          return (
                            <tr key={incident.id}>
                              <td>
                                <div className="incident-title">
                                  <strong>
                                    {incident.title || 'Untitled incident'}
                                  </strong>
                                  <span>INC-{incident.id}</span>
                                </div>
                              </td>

                              <td>
                                {incident.application || 'Unknown'}
                              </td>

                              <td>
                                <span className={`severity ${severity}`}>
                                  {incident.severity || 'Unknown'}
                                </span>
                              </td>

                              <td>
                                {formatIncidentTime(
                                  incident.createdAt || incident.updatedAt,
                                )}
                              </td>

                              <td>
                                <span
                                  className={`incident-status ${status.toLowerCase()}`}
                                >
                                  {status.replaceAll('_', ' ')}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>

                    {!overview.loading && recentIncidents.length === 0 && (
                      <div className="logs-empty">
                        No incidents returned by the backend.
                      </div>
                    )}
                  </div>
                </section>

                {/* AI INTELLIGENCE */}

                <section className="panel intelligence-panel">
                  <SectionTitle
                    title="AI Intelligence"
                    subtitle="Live status reported by the AI service."
                    action={<Sparkles size={18} className="sparkle-icon" />}
                  />

                  <div className="intelligence-feature">
                    <div className="intelligence-icon">
                      <BrainCircuit size={21} />
                    </div>

                    <div>
                      <strong>Python AI Service</strong>
                      <span>AI API availability</span>
                    </div>

                    <span
                      className={`engine-status ${
                        aiRunning ? '' : 'unavailable'
                      }`}
                    >
                      {overview.loading
                        ? 'CHECKING'
                        : aiRunning
                          ? 'ONLINE'
                          : 'OFFLINE'}
                    </span>
                  </div>

                  <div className="intelligence-feature">
                    <div className="intelligence-icon cyan-bg">
                      <Activity size={21} />
                    </div>

                    <div>
                      <strong>Generative AI</strong>
                      <span>
                        {overview.ai?.generative_ai?.model || 'Model status'}
                      </span>
                    </div>

                    <span
                      className={`engine-status ${
                        generativeAiAvailable ? '' : 'unavailable'
                      }`}
                    >
                      {generativeAiAvailable ? 'ONLINE' : generativeAiStatus}
                    </span>
                  </div>

                  <div className="intelligence-feature">
                    <div className="intelligence-icon green-bg">
                      <Database size={21} />
                    </div>

                    <div>
                      <strong>Knowledge Base</strong>
                      <span>
                        {overview.ai?.knowledge_base?.documents ?? 'â€”'} documents
                      </span>
                    </div>

                    <span
                      className={`engine-status ${
                        overview.ai?.knowledge_base?.available
                          ? ''
                          : 'unavailable'
                      }`}
                    >
                      {overview.ai?.knowledge_base?.available
                        ? 'READY'
                        : 'UNKNOWN'}
                    </span>
                  </div>

                  <div className="intelligence-footer">
                    <Zap size={15} />
                    Model health is reported separately by the AI API.
                  </div>
                </section>
              </div>

              {/* FOOTER */}

              <footer className="dashboard-footer">
                <span>Â© 2026 INCIDENTRA AI. All rights reserved.</span>

                <div>
                  <span>
                    <Database size={13} /> Infrastructure monitoring
                  </span>
                  <span>
                    <Cloud size={13} /> Development environment
                  </span>
                </div>
              </footer>
            </div>
          ) : activePage === 'Applications' ? (
            <ApplicationsPage />
          ) : activePage === 'Live Logs' ? (
            <LiveLogsPage />
          ) : activePage === 'Anomaly Detection' ? (
            <AnomalyDetectionPage />
          ) : activePage === 'Failure Prediction' ? (
            <FailurePredictionPage />
          ) : activePage === 'Severity Classification' ? (
            <SeverityClassificationPage />
          ) : activePage === 'AI Investigation' ? (
            <AIInvestigationPage />
          ) : activePage === 'Incidents' ? (
            <IncidentsPage />
          ) : activePage === 'Analytics' ? (
            <AnalyticsPage />
          ) : (
            <ComingSoonPage page={activePage} />
          )}
        </Suspense>
      </main>
    </div>
  )
}

export default App


