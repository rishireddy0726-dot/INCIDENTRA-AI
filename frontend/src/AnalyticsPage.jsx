import { authFetch } from './api'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  RefreshCw,
  TrendingUp,
  Database,
} from 'lucide-react'

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'

import { parseBackendDate } from './utils/dateTime'

const API_BASE = import.meta.env.VITE_API_BASE_URL || ''

const COLORS = ['#8b5cf6', '#06b6d4', '#f59e0b', '#f43f5e', '#10b981']

function extractRecords(data, keys) {
  if (Array.isArray(data)) return data

  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key]
  }

  return []
}

function getDate(item) {
  const value = item.timestamp || item.createdAt || item.created_at
  if (!value) return null

  const date = parseBackendDate(value)
  return date
}

function getLevel(item) {
  return String(item.level || item.severity || 'INFO').toUpperCase()
}

function getApplication(item) {
  return item.application || item.applicationName || item.appName || 'Unknown'
}

function getStatus(item) {
  return String(item.status || 'OPEN').toUpperCase()
}

function AnalyticsPage() {
  const [logs, setLogs] = useState([])
  const [applications, setApplications] = useState([])
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [logError, setLogError] = useState('')
  const [incidentError, setIncidentError] = useState('')
  const [applicationError, setApplicationError] = useState('')
  const [lastUpdated, setLastUpdated] = useState(null)

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    setLogError('')
    setIncidentError('')
    setApplicationError('')

    const [logsResult, incidentsResult, applicationsResult] = await Promise.allSettled([
      authFetch(`${API_BASE}/api/workspace/logs`),
      authFetch(`${API_BASE}/api/workspace/incidents`),
      authFetch(`${API_BASE}/api/applications`),
    ])

    if (logsResult.status === 'fulfilled') {
      try {
        if (!logsResult.value.ok) {
          throw new Error(`HTTP ${logsResult.value.status}`)
        }

        const data = await logsResult.value.json()
        setLogs(extractRecords(data, ['content', 'logs', 'data']))
      } catch (error) {
        setLogError(error.message)
        setLogs([])
      }
    } else {
      setLogError(logsResult.reason?.message || 'Unable to connect')
      setLogs([])
    }

    if (incidentsResult.status === 'fulfilled') {
      try {
        if (!incidentsResult.value.ok) {
          throw new Error(`HTTP ${incidentsResult.value.status}`)
        }

        const data = await incidentsResult.value.json()
        setIncidents(extractRecords(data, ['content', 'incidents', 'data']))
      } catch (error) {
        setIncidentError(error.message)
        setIncidents([])
      }
    } else {
      setIncidentError(incidentsResult.reason?.message || 'Unable to connect')
      setIncidents([])
    }

    if (applicationsResult.status === 'fulfilled') {
      try {
        if (!applicationsResult.value.ok) {
          throw new Error(`HTTP ${applicationsResult.value.status}`)
        }

        const data = await applicationsResult.value.json()
        setApplications(extractRecords(data, ['content', 'applications', 'data']))
      } catch (error) {
        setApplicationError(error.message)
        setApplications([])
      }
    } else {
      setApplicationError(applicationsResult.reason?.message || 'Unable to connect')
      setApplications([])
    }
    setLastUpdated(new Date())
    setLoading(false)
  }, [])

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      loadAnalytics()
    }, 0)

    const timer = window.setInterval(() => {
      loadAnalytics()
    }, 30000)

    return () => {
      window.clearTimeout(initialLoad)
      window.clearInterval(timer)
    }
  }, [loadAnalytics])

  const stats = useMemo(() => {

    const errors = logs.filter(item =>
      ['ERROR', 'CRITICAL', 'FATAL'].includes(getLevel(item)),
    )

    const warnings = logs.filter(
      item => getLevel(item) === 'WARN' || getLevel(item) === 'WARNING',
    )

    const resolved = incidents.filter(
      item => getStatus(item) === 'RESOLVED',
    )

    return {
      totalLogs: logs.length,
      totalApplications: applications.length,
      totalIncidents: incidents.length,
      errorLogs: errors.length,
      warningLogs: warnings.length,
      resolvedIncidents: resolved.length,
      openIncidents: incidents.filter(
        item => getStatus(item) === 'OPEN',
      ).length,
    }
  }, [logs, incidents, applications])

  const dailyData = useMemo(() => {
    const days = []

    for (let i = 6; i >= 0; i--) {
      const date = new Date()
      date.setHours(0, 0, 0, 0)
      date.setDate(date.getDate() - i)

      days.push({
        key: date.toDateString(),
        day: date.toLocaleDateString('en-US', { weekday: 'short' }),
        total: 0,
        errors: 0,
        warnings: 0,
      })
    }

    logs.forEach(item => {
      const date = getDate(item)
      if (!date) return

      const day = days.find(
        entry => entry.key === date.toDateString(),
      )

      if (!day) return

      day.total++

      if (['ERROR', 'CRITICAL', 'FATAL'].includes(getLevel(item))) {
        day.errors++
      }

      if (['WARN', 'WARNING'].includes(getLevel(item))) {
        day.warnings++
      }
    })

    return days
  }, [logs])

  const severityData = useMemo(() => {
    const levels = ['INFO', 'WARN', 'ERROR', 'CRITICAL']

    return levels.map(level => ({
      name: level,
      value: logs.filter(item => {
        const current = getLevel(item)

        return level === 'WARN'
          ? current === 'WARN' || current === 'WARNING'
          : level === 'ERROR'
            ? current === 'ERROR' || current === 'FATAL'
            : current === level
      }).length,
    }))
  }, [logs])

  const applicationData = useMemo(() => {
    const counts = {}

    logs.forEach(item => {
      const app = getApplication(item)
      counts[app] = (counts[app] || 0) + 1
    })

    return Object.entries(counts)
      .map(([name, count]) => ({ name, logs: count }))
      .sort((a, b) => b.logs - a.logs)
      .slice(0, 6)
  }, [logs])

  const incidentData = [
    { name: 'Open', value: stats.openIncidents },
    {
      name: 'Investigating',
      value: incidents.filter(
        item => getStatus(item) === 'INVESTIGATING',
      ).length,
    },
    { name: 'Resolved', value: stats.resolvedIncidents },
  ]

  const cardData = [
    {
      label: 'TOTAL LOG EVENTS',
      value: stats.totalLogs,
      icon: Database,
      color: 'text-violet-400',
      background: 'bg-violet-500/10',
    },
    {
      label: 'APPLICATIONS',
      value: stats.totalApplications,
      icon: Activity,
      color: 'text-cyan-400',
      background: 'bg-cyan-500/10',
    },
    {
      label: 'ERROR EVENTS',
      value: stats.errorLogs,
      icon: AlertTriangle,
      color: 'text-rose-400',
      background: 'bg-rose-500/10',
    },
    {
      label: 'RESOLVED INCIDENTS',
      value: stats.resolvedIncidents,
      icon: CheckCircle2,
      color: 'text-emerald-400',
      background: 'bg-emerald-500/10',
    },
  ]

  const chartCard =
    'rounded-2xl border border-slate-800 bg-slate-900/80 p-5'

  return (
    <div className="space-y-7 pb-10">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.2em] text-violet-400">
            <BarChart3 size={16} />
            INTELLIGENCE / ANALYTICS
          </div>

          <h1 className="text-3xl font-bold text-white">
            Analytics <span className="text-violet-400">Dashboard</span>
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Understand application behaviour, error trends and incident performance.
          </p>
        </div>

        <button
          onClick={loadAnalytics}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white hover:border-violet-500"
        >
          <RefreshCw
            size={16}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh Analytics
        </button>
      </div>

      {/* DATA STATUS */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-5 py-3">
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`h-2 w-2 rounded-full ${
              !logError && !incidentError && !applicationError
                ? 'bg-emerald-400'
                : 'bg-rose-400'
            }`}
          />

          <span className="text-slate-300">
            {!logError && !incidentError && !applicationError
              ? 'Backend data synchronized'
              : 'Some analytics sources unavailable'}
          </span>
        </div>

        <span className="text-xs text-slate-500">
          Last updated:{' '}
          {lastUpdated
            ? lastUpdated.toLocaleTimeString()
            : 'Waiting...'}
        </span>
      </div>

      {(logError || incidentError) && (
        <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {logError && <p>Logs API: {logError}</p>}
          {incidentError && <p>Incidents API: {incidentError}</p>}
          {applicationError && <p>Applications API: {applicationError}</p>}
        </div>
      )}

      {/* METRIC CARDS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cardData.map(card => {
          const Icon = card.icon

          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs tracking-wide text-slate-400">
                  {card.label}
                </span>

                <div className={`rounded-xl p-2 ${card.background}`}>
                  <Icon size={19} className={card.color} />
                </div>
              </div>

              <div className={`mt-5 text-3xl font-bold ${card.color}`}>
                {card.value}
              </div>

              <p className="mt-2 text-xs text-slate-500">
                Based on retrieved backend records
              </p>
            </div>
          )
        })}
      </div>

      {/* WEEKLY ACTIVITY */}
      <section className={chartCard}>
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-white">
              Application Activity
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              Log activity over the last seven calendar days
            </p>
          </div>

          <TrendingUp size={20} className="text-violet-400" />
        </div>

        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyData}>
              <defs>
                <linearGradient
                  id="totalGradient"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="#8b5cf6"
                    stopOpacity={0.4}
                  />
                  <stop
                    offset="95%"
                    stopColor="#8b5cf6"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#1e293b"
                strokeDasharray="4 4"
              />

              <XAxis
                dataKey="day"
                stroke="#64748b"
                tickLine={false}
              />

              <YAxis stroke="#64748b" tickLine={false} />

              <Tooltip
                contentStyle={{
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  color: '#fff',
                }}
              />

              <Area
                type="monotone"
                dataKey="total"
                name="Total logs"
                stroke="#8b5cf6"
                strokeWidth={3}
                fill="url(#totalGradient)"
              />

              <Area
                type="monotone"
                dataKey="errors"
                name="Errors"
                stroke="#f43f5e"
                strokeWidth={2}
                fill="transparent"
              />

              <Area
                type="monotone"
                dataKey="warnings"
                name="Warnings"
                stroke="#f59e0b"
                strokeWidth={2}
                fill="transparent"
              />

              <Legend />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* DISTRIBUTION CHARTS */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={chartCard}>
          <h2 className="font-semibold text-white">
            Log Severity Distribution
          </h2>

          <p className="mt-1 text-xs text-slate-400">
            Breakdown of retrieved log levels
          </p>

          <div className="mt-5 h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={95}
                  paddingAngle={4}
                >
                  {severityData.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={COLORS[index]}
                    />
                  ))}
                </Pie>

                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    color: '#fff',
                  }}
                />

                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className={chartCard}>
          <h2 className="font-semibold text-white">
            Incident Lifecycle
          </h2>

          <p className="mt-1 text-xs text-slate-400">
            Current incident status distribution
          </p>

          <div className="mt-5 h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={incidentData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={95}
                  paddingAngle={4}
                >
                  {incidentData.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={['#f43f5e', '#f59e0b', '#10b981'][index]}
                    />
                  ))}
                </Pie>

                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    color: '#fff',
                  }}
                />

                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* APPLICATION COMPARISON */}
      <section className={chartCard}>
        <h2 className="font-semibold text-white">
          Application Log Comparison
        </h2>

        <p className="mt-1 text-xs text-slate-400">
          Applications ranked by retrieved log volume
        </p>

        <div className="mt-6 h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={applicationData} layout="vertical">
              <CartesianGrid
                stroke="#1e293b"
                strokeDasharray="4 4"
                horizontal={false}
              />

              <XAxis type="number" stroke="#64748b" />

              <YAxis
                type="category"
                dataKey="name"
                width={110}
                stroke="#94a3b8"
                tick={{ fontSize: 11 }}
              />

              <Tooltip
                contentStyle={{
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '10px',
                  color: '#fff',
                }}
              />

              <Bar
                dataKey="logs"
                name="Log events"
                fill="#8b5cf6"
                radius={[0, 6, 6, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {applicationData.length === 0 && (
          <p className="mt-3 text-center text-sm text-slate-500">
            No application log data available.
          </p>
        )}
      </section>

      {/* SUMMARY */}
      <section className="rounded-2xl border border-violet-500/20 bg-gradient-to-r from-violet-500/10 to-cyan-500/5 p-6">
        <div className="flex items-center gap-2">
          <Activity size={19} className="text-violet-400" />

          <h2 className="font-semibold text-white">
            Operational Summary
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-400">Warning events</p>

            <p className="mt-2 text-2xl font-bold text-amber-400">
              {stats.warningLogs}
            </p>
          </div>

          <div>
          
           <p className="text-xs text-slate-400">Active incidents</p>

<p className="mt-2 text-2xl font-bold text-rose-400">
  {stats.openIncidents + incidents.filter(
    item => getStatus(item) === 'INVESTIGATING'
  ).length}
</p>
            <p className="text-xs text-slate-400">Resolved incidents</p>

            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {stats.resolvedIncidents}
            </p>
          </div>
        </div>
      </section>

      {loading && (
        <p className="text-center text-xs text-slate-500">
          Synchronizing analytics data...
        </p>
      )}
    </div>
  )
}

export default AnalyticsPage
