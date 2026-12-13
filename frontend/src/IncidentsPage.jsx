import { authFetch } from './api'

import { useCallback, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  RefreshCw,
  Search,
  ShieldAlert,
  Activity,
  X,
  ChevronRight,
  Lock,
  FileText,
  CalendarClock,
  Server,
  BrainCircuit,
} from 'lucide-react'

import { formatDateTime } from './utils/dateTime'

const API_BASE = import.meta.env.VITE_API_BASE_URL || ''

const statusOptions = [
  'OPEN',
  'INVESTIGATING',
  'RESOLVED',
  'CLOSED',
]

function getStatus(item) {
  return String(item.status || 'OPEN').toUpperCase()
}

function getSeverity(item) {
  return String(item.severity || 'MEDIUM').toUpperCase()
}

function getDescription(item) {
  return (
    item.description ||
    item.title ||
    item.message ||
    'No description available'
  )
}

function getInvestigationReport(item) {
  const report =
    item?.investigationReport ||
    item?.investigation_report ||
    ''

  if (typeof report === 'string') return report

  if (report && typeof report === 'object') {
    return (
      report.report ||
      report.investigationReport ||
      JSON.stringify(report, null, 2)
    )
  }

  return ''
}

function normalizeMarkdown(value) {
  return String(value || '')
    .replace(/\\([#*_])/g, '$1')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+(?=#{1,6}\s)/g, '\n\n')
    .trim()
}

function formatDate(value) {
  return value ? formatDateTime(value) : '—'
}

const markdownComponents = {
  h1: ({ children }) => (
    <h1 className="mb-4 mt-7 border-b border-slate-700 pb-3 text-2xl font-bold text-white first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-3 mt-7 text-xl font-bold text-violet-300">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-3 mt-6 text-base font-bold text-cyan-300">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mb-2 mt-5 text-sm font-bold text-violet-300">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="mb-4 text-sm leading-7 text-slate-300">
      {children}
    </p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-white">
      {children}
    </strong>
  ),
  ul: ({ children }) => (
    <ul className="mb-5 ml-5 list-disc space-y-3 text-sm leading-7 text-slate-300 marker:text-violet-400">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-5 ml-5 list-decimal space-y-3 text-sm leading-7 text-slate-300 marker:font-bold marker:text-violet-400">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="pl-1">{children}</li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-5 border-l-4 border-violet-500 bg-violet-500/5 py-3 pl-4 text-slate-300">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-cyan-300">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="mb-5 overflow-x-auto rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm leading-6 text-cyan-300">
      {children}
    </pre>
  ),
  hr: () => <hr className="my-6 border-slate-700" />,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-cyan-400 underline decoration-cyan-500/40 underline-offset-4 hover:text-cyan-300"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="mb-5 overflow-x-auto rounded-xl border border-slate-700">
      <table className="w-full text-left text-sm">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-slate-700 bg-slate-800 px-4 py-3 font-semibold text-white">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-slate-800 px-4 py-3 text-slate-300">
      {children}
    </td>
  ),
}

export default function IncidentsPage() {
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [selected, setSelected] = useState(null)

  const [investigating, setInvestigating] = useState(false)
  const [investigatingId, setInvestigatingId] = useState(null)

  const [updating, setUpdating] = useState(false)
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [registeredApps, setRegisteredApps] = useState([])
  const [appsLoading, setAppsLoading] = useState(true)
  const [appsError, setAppsError] = useState('')
  const [newIncident, setNewIncident] = useState({
    applicationId: '',
    title: '',
    description: '',
    errorMessage: '',
    severity: 'MEDIUM'
  })

  const [predictingSeverity, setPredictingSeverity] = useState(false)
  const [severityPrediction, setSeverityPrediction] = useState(null)
  const [predictionError, setPredictionError] = useState('')

  const activePrediction =
    severityPrediction &&
    severityPrediction.applicationId === newIncident.applicationId &&
    severityPrediction.message === newIncident.errorMessage.trim()
      ? severityPrediction
      : null

  const loadIncidents = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true)

    try {
      const response = await authFetch(`${API_BASE}/api/incidents`)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const data = await response.json()

      const records = Array.isArray(data)
        ? data
        : data.content || data.incidents || data.data || []

      setIncidents(records)

      setSelected(previous => {
        if (!previous) return null

        return (
          records.find(
            item => String(item.id) === String(previous.id)
          ) || null
        )
      })

      setError('')
    } catch (err) {
      setError(`Unable to retrieve incidents: ${err.message}`)
    } finally {
      if (showLoader) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!showCreateForm) return

    let cancelled = false
    const controller = new AbortController()

    setAppsLoading(true)
    setAppsError('')
    setSeverityPrediction(null)
    setPredictionError('')

    const loadApplications = async () => {
      try {
        const response = await authFetch(
          `${API_BASE}/api/applications`,
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = await response.json()
        const records = Array.isArray(data) ? data : data.applications

        if (!Array.isArray(records)) {
          throw new Error('Invalid application response')
        }

        const activeApps = records.filter(app => app.active === true)

        if (cancelled) return

        setRegisteredApps(activeApps)

        setNewIncident(previous => ({
          ...previous,
          applicationId: activeApps.some(
            app => String(app.id) === previous.applicationId
          )
            ? previous.applicationId
            : activeApps.length === 1
              ? String(activeApps[0].id)
              : ''
        }))
      } catch (err) {
        if (!cancelled) {
          setRegisteredApps([])
          setNewIncident(previous => ({
            ...previous,
            applicationId: ''
          }))
          setAppsError(`Unable to load applications: ${err.message}`)
        }
      } finally {
        if (!cancelled) setAppsLoading(false)
      }
    }

    loadApplications()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [showCreateForm])

  const predictIncidentSeverity = async () => {
    if (predictingSeverity || creating || appsLoading || appsError) return

    const applicationId = newIncident.applicationId
    const message = newIncident.errorMessage.trim()

    setPredictionError('')
    setSeverityPrediction(null)

    if (!applicationId || !message) {
      setPredictionError('Select an application and enter an error message first.')
      return
    }

    setPredictingSeverity(true)

    try {
      const response = await authFetch(
        `${API_BASE}/api/workspace/incidents/classify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ applicationId, message })
        }
      )

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(result.error || `Prediction failed (HTTP ${response.status})`)
      }

      if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(result.predicted_severity)) {
        throw new Error('Invalid severity prediction received.')
      }

      setSeverityPrediction({
        applicationId,
        message,
        severity: result.predicted_severity,
        modelVersion: result.model_version
      })

    } catch (err) {
      setPredictionError(
        `${err.message}. You can still select severity manually.`
      )
    } finally {
      setPredictingSeverity(false)
    }
  }

  // Create a manual incident in the authenticated workspace
  const createIncident = async (event) => {
    event.preventDefault();

    if (creating) return;

    setCreating(true);
    setError("");
    setNotice("");

    try {
      const response = await authFetch(`${API_BASE}/api/workspace/incidents`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          applicationId: newIncident.applicationId,
          title: newIncident.title.trim(),
          description: newIncident.description.trim(),
          errorMessage: newIncident.errorMessage.trim(),
          severity: newIncident.severity,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error || `Unable to create incident (HTTP ${response.status})`,
        );
      }

      setNewIncident({
        applicationId: "",
        title: "",
        description: "",
        errorMessage: "",
        severity: "MEDIUM",
      });

      setSeverityPrediction(null)
      setPredictionError('')
      setShowCreateForm(false)
      setNotice(`Incident #${result.id} created successfully.`)

      await loadIncidents(false);
    } catch (err) {
      setError(`Incident creation failed: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };


  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      loadIncidents()
    }, 0)

    const interval = window.setInterval(() => {
      loadIncidents(false)
    }, 15000)

    return () => {
      window.clearTimeout(initialLoad)
      window.clearInterval(interval)
    }
  }, [loadIncidents])

  const investigateIncident = async incident => {
    if (investigating) return

    setInvestigating(true)
    setInvestigatingId(incident.id)
    setError('')
    setNotice('')

    try {
      const response = await authFetch(
        `${API_BASE}/api/ai/investigate/${incident.id}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      )

      if (!response.ok) {
        const message = await response.text()
        throw new Error(message || `HTTP ${response.status}`)
      }

      const result = await response.json()

      if (
        result.investigation_status &&
        result.investigation_status !== 'COMPLETED'
      ) {
        throw new Error('AI investigation did not complete successfully.')
      }

      const refreshResponse = await authFetch(
        `${API_BASE}/api/incidents`
      )

      if (!refreshResponse.ok) {
        throw new Error(
          'Investigation completed, but refreshing incident records failed.'
        )
      }

      const data = await refreshResponse.json()

      const records = Array.isArray(data)
        ? data
        : data.content || data.incidents || data.data || []

      setIncidents(records)

      const updatedIncident = records.find(
        item => String(item.id) === String(incident.id)
      )

      if (updatedIncident) {
        setSelected(updatedIncident)
      } else if (result.incident) {
        setSelected(result.incident)
      }

      setNotice(
        `AI investigation completed successfully for Incident #${incident.id}. Report saved to the database.`
      )
    } catch (err) {
      setError(`AI investigation failed: ${err.message}`)
    } finally {
      setInvestigating(false)
      setInvestigatingId(null)
    }
  }

  const updateStatus = async (incident, newStatus) => {
    if (updating || getStatus(incident) === newStatus) return

    setUpdating(true)
    setError('')
    setNotice('')

    try {
      const response = await authFetch(
        `${API_BASE}/api/incidents/${incident.id}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: newStatus,
          }),
        }
      )

      if (!response.ok) {
        const message = await response.text()
        throw new Error(message || `HTTP ${response.status}`)
      }

      const updatedIncident = await response.json()

      setIncidents(previous =>
        previous.map(item =>
          String(item.id) === String(incident.id)
            ? updatedIncident
            : item
        )
      )

      setSelected(updatedIncident)

      setNotice(
        `Incident #${incident.id} successfully updated to ${newStatus}.`
      )
    } catch (err) {
      setError(`Status update failed: ${err.message}`)
    } finally {
      setUpdating(false)
    }
  }

  const filtered = incidents.filter(item => {
    const searchable = [
      item.id,
      item.application,
      getDescription(item),
      getSeverity(item),
      getStatus(item),
    ]
      .join(' ')
      .toLowerCase()

    return (
      searchable.includes(search.toLowerCase()) &&
      (statusFilter === 'ALL' || getStatus(item) === statusFilter) &&
      (severityFilter === 'ALL' || getSeverity(item) === severityFilter)
    )
  })

  const openCount = incidents.filter(
    item => getStatus(item) === 'OPEN'
  ).length

  const investigatingCount = incidents.filter(
    item => getStatus(item) === 'INVESTIGATING'
  ).length

  const resolvedCount = incidents.filter(
    item => getStatus(item) === 'RESOLVED'
  ).length

  const closedCount = incidents.filter(
    item => getStatus(item) === 'CLOSED'
  ).length

  const criticalCount = incidents.filter(
    item => getSeverity(item) === 'CRITICAL'
  ).length

  const severityStyle = {
    CRITICAL: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
    HIGH: 'border-orange-500/30 bg-orange-500/10 text-orange-400',
    MEDIUM: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    LOW: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  }

  const statusStyle = {
    OPEN: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
    INVESTIGATING: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    RESOLVED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
    CLOSED: 'border-slate-500/30 bg-slate-500/10 text-slate-400',
  }

  return (
    <div className="space-y-7 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.2em] text-violet-400">
            <ShieldAlert size={16} />
            OPERATIONS / INCIDENT MANAGEMENT
          </div>

          <h1 className="text-3xl font-bold text-white">
            Incident <span className="text-violet-400">Management</span>
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Monitor, investigate and manage application incidents from one centralized command center.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCreateForm(previous => !previous)}
            className="rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-violet-500"
          >
            {showCreateForm ? 'Close Form' : '+ Create Incident'}
          </button>
          <button
            onClick={() => loadIncidents()}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white transition hover:border-violet-500 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      {showCreateForm && (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-white">
            Create New Incident
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Manually report an incident for an active application in your
            workspace.
          </p>
        </div>

        <form onSubmit={createIncident} className="space-y-4">

          <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-4">
            <label className="mb-2 block text-sm font-semibold text-violet-300">
              AI Severity Intelligence
            </label>

            <p className="mb-3 text-xs text-slate-400">
              Select an application below and provide the original error message
              to receive an AI severity recommendation.
            </p>

            <textarea
              rows={4}
              maxLength={5000}
              value={newIncident.errorMessage}
              disabled={predictingSeverity || creating}
              onChange={(event) => {
                setSeverityPrediction(null)
                setPredictionError('')
                setNewIncident(previous => ({
                  ...previous,
                  errorMessage: event.target.value
                }))
              }}
              placeholder="Example: Database connections repeatedly failing"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-violet-500"
            />

            <div className="mt-2 text-right text-xs text-slate-500">
              {newIncident.errorMessage.length}/5000
            </div>

            <button
              type="button"
              onClick={predictIncidentSeverity}
              disabled={
                predictingSeverity ||
                creating ||
                appsLoading ||
                  !!appsError ||
                  !newIncident.applicationId ||
                !newIncident.errorMessage.trim()
              }
              className="mt-3 rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-3 text-sm font-semibold text-violet-300 transition hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {predictingSeverity ? 'Analyzing severity...' : 'Predict Severity with AI'}
            </button>

            {predictionError && (
              <p className="mt-3 text-sm text-amber-300">
                {predictionError}
              </p>
            )}

            {activePrediction && (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  AI Recommended Severity
                </p>

                <p className="mt-1 text-xl font-bold text-white">
                  {activePrediction.severity}
                </p>

                {activePrediction.modelVersion != null && (
                  <p className="mt-1 text-xs text-slate-400">
                    Model version: {activePrediction.modelVersion}
                  </p>
                )}

                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setNewIncident(previous => ({
                    ...previous,
                    severity: activePrediction.severity
                  }))}
                  className="mt-3 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Apply Recommended Severity
                </button>

                <p className="mt-2 text-xs text-slate-400">
                  You can override this recommendation using the severity selector.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm text-slate-300">Select Application</label>
              <select
                  required
                  disabled={appsLoading || !!appsError || predictingSeverity || creating || registeredApps.length === 0}
                  value={newIncident.applicationId}
                  onChange={(event) => {
                    setSeverityPrediction(null)
                    setPredictionError('')
                    setNewIncident(previous => ({
                      ...previous,
                      applicationId: event.target.value
                    }))
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-violet-500 disabled:opacity-50"
                >
                  <option value="">
                    {appsLoading ? 'Loading applications...' : 'Select an application'}
                  </option>

                  {registeredApps.map(app => (
                    <option key={app.id} value={String(app.id)}>
                      {app.name}
                    </option>
                  ))}
                </select>

                {appsError && (
                  <p className="mt-2 text-xs text-red-400">{appsError}</p>
                )}

                {!appsLoading && !appsError && registeredApps.length === 0 && (
                  <p className="mt-2 text-xs text-amber-400">
                    Register an active application from the Applications page first.
                  </p>
                )}
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Severity
              </label>
              <select
                value={newIncident.severity}
                onChange={(event) =>
                  setNewIncident((previous) => ({
                    ...previous,
                    severity: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-violet-500"
              >
                {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm text-slate-300">
              Incident Title
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={newIncident.title}
              onChange={(event) =>
                setNewIncident((previous) => ({
                  ...previous,
                  title: event.target.value,
                }))
              }
              placeholder="Enter incident title"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-slate-300">
              Description
            </label>
            <textarea
              required
              rows={4}
              value={newIncident.description}
              onChange={(event) =>
                setNewIncident((previous) => ({
                  ...previous,
                  description: event.target.value,
                }))
              }
              placeholder="Describe what happened..."
              className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-violet-500"
            />
          </div>

          <button
            type="submit"
            disabled={
                creating ||
                predictingSeverity ||
                appsLoading ||
                !!appsError ||
                !registeredApps.some(
                  app => String(app.id) === newIncident.applicationId
                )
              }
            className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? "Creating Incident..." : "+ Create Incident"}
          </button>
        </form>
      </section>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: 'TOTAL INCIDENTS', value: incidents.length, icon: Activity, color: 'text-violet-400' },
          { label: 'OPEN', value: openCount, icon: AlertTriangle, color: 'text-rose-400' },
          { label: 'INVESTIGATING', value: investigatingCount, icon: Clock3, color: 'text-amber-400' },
          { label: 'RESOLVED', value: resolvedCount, icon: CheckCircle2, color: 'text-emerald-400' },
          { label: 'CLOSED', value: closedCount, icon: Lock, color: 'text-slate-400' },
        ].map(card => {
          const Icon = card.icon

          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 transition hover:border-violet-500/40"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs tracking-wide text-slate-400">
                  {card.label}
                </span>
                <Icon size={19} className={card.color} />
              </div>

              <div className={`mt-5 text-3xl font-bold ${card.color}`}>
                {card.value}
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle size={18} className="text-rose-400" />
          <span className="text-sm text-slate-300">
            Critical incidents
          </span>
          <span className="font-bold text-rose-400">
            {criticalCount}
          </span>
        </div>

        <span className="hidden h-5 w-px bg-slate-700 sm:block" />

        <span className="text-xs text-slate-400">
          Live incident records synchronized with the backend every 15 seconds.
        </span>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
        <div className="border-b border-slate-800 p-5">
          <h2 className="font-semibold text-white">
            Incident Register
          </h2>

          <p className="mt-1 text-xs text-slate-400">
            Search, filter and manage incident lifecycle status.
          </p>

          <div className="mt-5 flex flex-col gap-3 lg:flex-row">
            <div className="flex flex-1 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 px-4">
              <Search size={17} className="text-slate-500" />

              <input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search incidents, applications, descriptions..."
                className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white"
            >
              <option value="ALL">All statuses</option>
              {statusOptions.map(value => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>

            <select
              value={severityFilter}
              onChange={event => setSeverityFilter(event.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white"
            >
              <option value="ALL">All severities</option>
              {['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(value => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4">Incident</th>
                <th className="px-5 py-4">Application</th>
                <th className="px-5 py-4">Severity</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Created</th>
                <th className="px-5 py-4">Details</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/80">
              {filtered.map(item => (
                <tr
                  key={item.id}
                  className="transition hover:bg-white/[0.02]"
                >
                  <td className="px-5 py-4 font-semibold text-white">
                    #{item.id}
                  </td>

                  <td className="px-5 py-4 text-slate-300">
                    {item.application || 'â€”'}
                  </td>

                  <td className="px-5 py-4">
                    <span className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${severityStyle[getSeverity(item)] || severityStyle.MEDIUM}`}>
                      {getSeverity(item)}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <span className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${statusStyle[getStatus(item)] || statusStyle.OPEN}`}>
                      {getStatus(item)}
                    </span>
                  </td>

                  <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-400">
                    {formatDate(item.createdAt || item.created_at || item.timestamp)}
                  </td>

                  <td className="px-5 py-4">
                    <button
                      onClick={() => {
                        setSelected(item)
                        setError('')
                        setNotice('')
                      }}
                      className="flex items-center gap-1 text-violet-400 transition hover:text-violet-300"
                    >
                      View <ChevronRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}

              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-400">
                    No incidents match your filters.
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-400">
                    Loading incidents...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-800 px-5 py-4 text-xs text-slate-500">
          Showing {filtered.length} of {incidents.length} incidents.
        </div>
      </section>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={event => {
            if (event.target === event.currentTarget && !investigating) {
              setSelected(null)
            }
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs tracking-widest text-violet-400">
                  INCIDENT DETAILS
                </p>

                <h2 className="mt-2 text-xl font-bold text-white">
                  Incident #{selected.id}
                </h2>
              </div>

              <button
                onClick={() => setSelected(null)}
                disabled={investigating}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Server size={15} />
                APPLICATION
              </div>

              <p className="mt-2 text-sm font-semibold text-white">
                {selected.application || 'â€”'}
              </p>
            </div>

            <div className="mt-5">
              <p className="text-xs text-slate-500">
                DESCRIPTION
              </p>

              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                {getDescription(selected)}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 p-4">
                <p className="text-xs text-slate-500">SEVERITY</p>

                <span className={`mt-3 inline-block rounded-lg border px-3 py-1 text-xs font-bold ${severityStyle[getSeverity(selected)] || severityStyle.MEDIUM}`}>
                  {getSeverity(selected)}
                </span>
              </div>

              <div className="rounded-xl border border-slate-800 p-4">
                <p className="text-xs text-slate-500">CURRENT STATUS</p>

                <span className={`mt-3 inline-block rounded-lg border px-3 py-1 text-xs font-bold ${statusStyle[getStatus(selected)] || statusStyle.OPEN}`}>
                  {getStatus(selected)}
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <CalendarClock size={14} />
                  CREATED AT
                </p>

                <p className="mt-2 text-sm text-slate-300">
                  {formatDate(selected.createdAt || selected.created_at)}
                </p>
              </div>

              <div>
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <Clock3 size={14} />
                  INVESTIGATED AT
                </p>

                <p className="mt-2 text-sm text-slate-300">
                  {formatDate(selected.investigatedAt || selected.investigated_at)}
                </p>
              </div>
            </div>

            <section className="mt-6 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5">
              <div className="flex items-center gap-2">
                <BrainCircuit size={19} className="text-violet-400" />
                <h3 className="text-sm font-semibold tracking-wide text-violet-300">
                  AI SEVERITY ASSESSMENT
                </h3>
              </div>

              <p className="mt-2 text-xs leading-5 text-slate-400">
                Stored machine learning recommendation compared with the current incident severity.
              </p>

              {(() => {
                const allowed = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

                const prediction = String(
                  selected.predictedSeverity ??
                  selected.predicted_severity ??
                  ''
                ).trim().toUpperCase()

                const finalSeverity = String(
                  selected.severity ?? ''
                ).trim().toUpperCase()

                const hasPrediction = allowed.includes(prediction)
                const hasFinalSeverity = allowed.includes(finalSeverity)

                const originalError = String(
                  selected.errorMessage ??
                  selected.error_message ??
                  ''
                ).trim()

                return (
                  <>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        <p className="text-xs text-slate-400">
                          AI Recommended Severity
                        </p>

                        <span className={`mt-3 inline-block rounded-lg border px-3 py-1 text-xs font-bold ${
                          hasPrediction
                            ? severityStyle[prediction]
                            : 'border-slate-700 bg-slate-800 text-slate-400'
                        }`}>
                          {hasPrediction ? prediction : 'Not assessed'}
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        <p className="text-xs text-slate-400">
                          Final Incident Severity
                        </p>

                        <span className={`mt-3 inline-block rounded-lg border px-3 py-1 text-xs font-bold ${
                          hasFinalSeverity
                            ? severityStyle[finalSeverity]
                            : 'border-slate-700 bg-slate-800 text-slate-400'
                        }`}>
                          {hasFinalSeverity ? finalSeverity : 'Unavailable'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3 text-xs leading-5">
                      {!hasPrediction ? (
                        <p className="text-slate-400">
                          No stored ML severity recommendation is available for this incident.
                        </p>
                      ) : !hasFinalSeverity ? (
                        <p className="text-slate-400">
                          Final severity is unavailable for comparison.
                        </p>
                      ) : prediction === finalSeverity ? (
                        <p className="text-emerald-400">
                          Final severity matches the AI recommendation.
                        </p>
                      ) : (
                        <p className="text-amber-300">
                          Final severity differs from the AI recommendation.
                        </p>
                      )}
                    </div>

                    <div className="mt-4">
                      <p className="text-xs font-semibold tracking-wide text-slate-400">
                        ORIGINAL ERROR MESSAGE
                      </p>

                      <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950/70 p-4 font-mono text-xs leading-6 text-slate-300">
                        {originalError || 'No original error message recorded.'}
                      </div>
                    </div>
                  </>
                )
              })()}
            </section>

            <div className="mt-7 border-t border-slate-800 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-violet-400" />

                  <h3 className="font-semibold text-white">
                    AI Investigation Report
                  </h3>
                </div>

                <button
                  onClick={() => investigateIncident(selected)}
                  disabled={investigating}
                  className="flex items-center gap-2 rounded-xl border border-violet-500/40 bg-violet-600/15 px-4 py-2.5 text-sm font-semibold text-violet-300 transition hover:border-violet-400 hover:bg-violet-600/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {investigating &&
                  String(investigatingId) === String(selected.id) ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <BrainCircuit size={16} />
                  )}

                  {investigating &&
                  String(investigatingId) === String(selected.id)
                    ? 'Investigating...'
                    : getInvestigationReport(selected)
                      ? 'Regenerate Report'
                      : 'Run AI Investigation'}
                </button>
              </div>

              {investigating &&
                String(investigatingId) === String(selected.id) && (
                  <div className="mt-4 flex items-center gap-3 rounded-xl border border-violet-500/20 bg-violet-500/5 p-4 text-sm text-violet-300">
                    <RefreshCw size={17} className="animate-spin" />
                    AI agent is analyzing the incident. This may take a few minutes.
                  </div>
                )}

              {getInvestigationReport(selected) ? (
                <div className="mt-4 rounded-xl border border-violet-500/20 bg-slate-900/80 p-5 sm:p-6">
                  <div className="mb-5 flex items-center gap-2 border-b border-slate-800 pb-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10">
                      <ShieldAlert size={17} className="text-violet-400" />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-white">
                        AI-generated analysis
                      </p>

                      <p className="text-xs text-slate-500">
                        Incident #{selected.id} Â· {selected.application || 'Application'}
                      </p>
                    </div>
                  </div>

                  <article className="max-w-none">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={markdownComponents}
                    >
                      {normalizeMarkdown(getInvestigationReport(selected))}
                    </ReactMarkdown>
                  </article>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-5 text-sm text-slate-500">
                  No AI investigation report is available for this incident yet.
                  Click Run AI Investigation to generate one.
                </div>
              )}
            </div>

            <div className="mt-7 border-t border-slate-800 pt-6">
              <p className="text-xs font-semibold tracking-wider text-slate-400">
                UPDATE INCIDENT STATUS
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {statusOptions.map(status => (
                  <button
                    key={status}
                    disabled={updating || getStatus(selected) === status}
                    onClick={() => updateStatus(selected, status)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${statusStyle[status]} hover:brightness-125`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              {updating && (
                <p className="mt-4 flex items-center gap-2 text-xs text-cyan-400">
                  <RefreshCw size={14} className="animate-spin" />
                  Updating incident...
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
