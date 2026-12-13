import { useEffect, useState } from 'react'
import { authFetch } from './api'
import {
  Globe, ShieldCheck, Activity, Mail, Copy,
  RefreshCw, Plus, Play, Pause, BrainCircuit
} from 'lucide-react'
import {
  ResponsiveContainer, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts'

const BASE = '/api/applications/websites'
const EMAIL = '/api/applications/email-verification'

const emptyForm = {
  name: '',
  websiteUrl: '',
  ownerName: '',
  organizationName: '',
  authorized: false
}

const panel = 'rounded-2xl border border-slate-700 bg-slate-900/80 p-5'
const input = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-500'
const button = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40'
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-40'

async function request(path, method = 'GET', body) {
  const response = await authFetch(path, {
    method,
    ...(body !== undefined ? {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    } : {})
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(
      data.message || data.detail ||
      `Request failed (${response.status})`
    )
  }

  return data
}

function Badge({ value }) {
  const color = {
    ONLINE: 'bg-emerald-500/15 text-emerald-400',
    VERIFIED: 'bg-emerald-500/15 text-emerald-400',
    OFFLINE: 'bg-red-500/15 text-red-400',
    HIGH: 'bg-red-500/15 text-red-400',
    CRITICAL: 'bg-red-500/15 text-red-400',
    DEGRADED: 'bg-amber-500/15 text-amber-400',
    MEDIUM: 'bg-amber-500/15 text-amber-400',
    PENDING: 'bg-amber-500/15 text-amber-400'
  }[value] || 'bg-slate-700 text-slate-300'

  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${color}`}>
      {value || 'UNKNOWN'}
    </span>
  )
}

function Metric({ label, value, note }) {
  return (
    <div className={panel}>
      <p className="text-xs uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className="mt-3 text-2xl font-bold text-white">
        {value ?? 'Not available'}
      </p>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </div>
  )
}

function formatDate(value) {
  if (!value) return 'Not available'

  const text = String(value)
  const normalized = /Z$|[+-]\d\d:\d\d$/.test(text)
    ? text
    : `${text.replace(' ', 'T')}Z`

  const date = new Date(normalized)

  return Number.isNaN(date.getTime())
    ? text
    : date.toLocaleString()
}

export default function WebsiteMonitoring() {
  const [websites, setWebsites] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [details, setDetails] = useState(null)
  const [statistics, setStatistics] = useState(null)
  const [history, setHistory] = useState([])
  const [analysis, setAnalysis] = useState(null)
  const [email, setEmail] = useState(null)
  const [otp, setOtp] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function refreshList() {
    const data = await request(BASE)
    setWebsites(Array.isArray(data) ? data : [])
  }

  async function refreshEmail() {
    setEmail(await request(`${EMAIL}/status`))
  }

  async function refreshSelected(id) {
    const [d, s, h] = await Promise.all([
      request(`${BASE}/${id}`),
      request(`${BASE}/${id}/statistics`),
      request(`${BASE}/${id}/history?limit=100`)
    ])

    setDetails(d)
    setStatistics(s)
    setHistory(Array.isArray(h) ? h : [])
  }

  useEffect(() => {
    let active = true

    Promise.all([
      request(BASE),
      request(`${EMAIL}/status`)
    ]).then(([list, status]) => {
      if (!active) return
      setWebsites(Array.isArray(list) ? list : [])
      setEmail(status)
    }).catch(e => {
      if (active) setError(e.message)
    })

    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedId) return

    let active = true
    let loading = false

    async function load() {
      if (loading) return
      loading = true

      try {
        const [d, s, h] = await Promise.all([
          request(`${BASE}/${selectedId}`),
          request(`${BASE}/${selectedId}/statistics`),
          request(`${BASE}/${selectedId}/history?limit=100`)
        ])

        if (!active) return

        setDetails(d)
        setStatistics(s)
        setHistory(Array.isArray(h) ? h : [])
      } catch (e) {
        if (active) setError(e.message)
      } finally {
        loading = false
      }
    }

    load()

    const timer = setInterval(load, 30000)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [selectedId])

  useEffect(() => {
    if (cooldown <= 0) return

    const timer = setTimeout(
      () => setCooldown(c => Math.max(0, c - 1)),
      1000
    )

    return () => clearTimeout(timer)
  }, [cooldown])

  async function run(action) {
    if (busy) return

    setBusy(true)
    setError('')
    setNotice('')

    try {
      await action()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  function selectWebsite(id) {
    setDetails(null)
    setStatistics(null)
    setHistory([])
    setAnalysis(null)
    setSelectedId(id)
  }

  function updateForm(key, value) {
    setForm(previous => ({
      ...previous,
      [key]: value
    }))
  }

  async function registerWebsite(e) {
    e.preventDefault()

    await run(async () => {
      const result = await request(BASE, 'POST', form)

      setForm(emptyForm)
      setShowForm(false)
      await refreshList()

      if (result.monitorId) {
        selectWebsite(result.monitorId)
      }

      setNotice('Website registered. Complete email and domain verification.')
    })
  }

  async function sendOtp() {
    await run(async () => {
      const result = await request(`${EMAIL}/send`, 'POST')

      setCooldown(result.resendAfterSeconds || 60)
      setNotice('Verification code requested. Check your email inbox and spam folder.')
    })
  }

  async function verifyOtp() {
    await run(async () => {
      await request(`${EMAIL}/verify`, 'POST', { otp })

      setOtp('')
      await refreshEmail()
      setNotice('Email verification completed.')
    })
  }

  async function monitorAction(action) {
    const id = selectedId

    await run(async () => {
      await request(`${BASE}/${id}/${action}`, 'POST')

      await refreshSelected(id)
      await refreshList()

      setNotice(
        action === 'verify'
          ? 'DNS verification checked. Review the verification status.'
          : 'Website monitoring settings updated.'
      )
    })
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(String(value))
      setNotice('Copied to clipboard.')
    } catch {
      setError('Clipboard unavailable. Copy the displayed value manually.')
    }
  }

  async function analyze() {
    const id = selectedId

    await run(async () => {
      const result = await request(
        `${BASE}/${id}/analyze`,
        'POST'
      )

      setAnalysis(result)
    })
  }

  const chartData = [...history]
    .reverse()
    .map(check => ({
      time: formatDate(check.checkedAt),
      latency: check.responseTimeMs
    }))

  return (
    <section className="space-y-6 text-slate-200">

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-cyan-400">
            CUSTOMER WEBSITE MONITORING
          </p>
          <h2 className="mt-2 text-2xl font-bold text-white">
            Connect Your Website
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Monitor public websites without installing an SDK or modifying application code.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            className={button}
            disabled={busy}
            onClick={() => run(async () => {
              await refreshList()
              await refreshEmail()
              if (selectedId) await refreshSelected(selectedId)
            })}
          >
            <RefreshCw size={16} /> Refresh
          </button>

          <button
            className={primary}
            disabled={busy}
            onClick={() => setShowForm(v => !v)}
          >
            <Plus size={16} /> Connect Website
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-cyan-300">
          {notice}
        </div>
      )}

      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <Mail size={18} /> Account Email Verification
          </h3>

          <Badge value={
            email?.emailVerified ? 'VERIFIED' : 'PENDING'
          } />
        </div>

        {!email?.emailVerified && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-slate-400">
              Verify your registered email address before activating monitoring.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                className={button}
                disabled={busy || cooldown > 0 || !email?.emailServiceConfigured}
                onClick={sendOtp}
              >
                {cooldown > 0
                  ? `Resend in ${cooldown}s`
                  : 'Send Verification Code'}
              </button>

              <input
                className={`${input} max-w-48`}
                aria-label="Email verification code"
                placeholder="6-digit OTP"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={e =>
                  setOtp(e.target.value.replace(/\D/g, ''))
                }
              />

              <button
                className={primary}
                disabled={busy || otp.length !== 6}
                onClick={verifyOtp}
              >
                Verify Email
              </button>
            </div>

            {email?.emailServiceConfigured === false && (
              <p className="text-sm text-amber-400">
                Email verification service is unavailable.
              </p>
            )}
          </div>
        )}
      </div>

      {showForm && (
        <form className={`${panel} space-y-4`} onSubmit={registerWebsite}>
          <h3 className="text-lg font-semibold text-white">
            Register Website
          </h3>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              ['name', 'Application name', 120, true],
              ['websiteUrl', 'Website URL', 2048, true],
              ['ownerName', 'Owner or authorized representative', 150, true],
              ['organizationName', 'Organization (optional)', 150, false]
            ].map(([key, label, max, required]) => (
              <label key={key} className="space-y-2">
                <span className="text-sm text-slate-300">{label}</span>
                <input
                  className={input}
                  required={required}
                  maxLength={max}
                  value={form[key]}
                  placeholder={key === 'websiteUrl' ? 'https://example.com' : label}
                  onChange={e => updateForm(key, e.target.value)}
                />
              </label>
            ))}
          </div>

          <label className="flex items-start gap-3 text-sm text-slate-300">
            <input
              type="checkbox"
              required
              checked={form.authorized}
              onChange={e => updateForm('authorized', e.target.checked)}
            />
            I own this website or have explicit authorization to monitor it.
          </label>

          <p className="text-xs text-slate-500">
            Domain control must be verified using a DNS TXT record.
            Internal application logs are not accessible through URL monitoring.
          </p>

          <button
            className={primary}
            disabled={busy || !form.authorized}
          >
            Register Website
          </button>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Metric
          label="Connected Websites"
          value={websites.length}
          note="Registered in your workspace"
        />
        <Metric
          label="Monitoring Enabled"
          value={websites.filter(w => w.monitoringEnabled).length}
          note="Configured for automatic checks"
        />
        <Metric
          label="Domain Verified"
          value={websites.filter(w => w.verificationStatus === 'VERIFIED').length}
          note="Verified domain control"
        />
      </div>

      <div className={panel}>
        <h3 className="mb-4 flex items-center gap-2 font-semibold">
          <Globe size={18} /> Your Websites
        </h3>

        {websites.length === 0 && (
          <p className="py-8 text-center text-slate-400">
            No websites registered yet. Connect your first website.
          </p>
        )}

        <div className="space-y-3">
          {websites.map(site => (
            <button
              key={site.monitorId}
              disabled={busy}
              onClick={() => selectWebsite(site.monitorId)}
              className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-left ${
                selectedId === site.monitorId
                  ? 'border-cyan-500 bg-cyan-500/5'
                  : 'border-slate-700 hover:bg-slate-800'
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold text-white">{site.name}</p>
                <p className="break-all text-sm text-slate-400">
                  {site.websiteUrl}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge value={site.verificationStatus} />
                <Badge value={site.healthStatus} />
              </div>
            </button>
          ))}
        </div>
      </div>

      {details && (
        <div className="space-y-5">

          <div className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold text-white">
                  {details.name}
                </h3>
                <p className="break-all text-sm text-slate-400">
                  {details.websiteUrl}
                </p>
              </div>

              <Badge value={details.healthStatus} />
            </div>

            <p className="mt-4 text-sm text-slate-400">
              Last check: {formatDate(details.lastCheckedAt)}
            </p>

            {details.verificationStatus === 'VERIFIED' && (
              <div className="mt-4 flex flex-wrap gap-2">
                {details.monitoringEnabled ? (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => monitorAction('pause')}
                  >
                    <Pause size={16} /> Pause Monitoring
                  </button>
                ) : (
                  <button
                    className={primary}
                    disabled={busy || !email?.emailVerified}
                    onClick={() => monitorAction('activate')}
                  >
                    <Play size={16} /> Activate Monitoring
                  </button>
                )}
              </div>
            )}
          </div>

          {['PENDING', 'REVERIFICATION_REQUIRED'].includes(details.verificationStatus) && (
            <div className={`${panel} space-y-4`}>
              <h3 className="flex items-center gap-2 font-semibold">
                <ShieldCheck size={18} /> Verify Domain Ownership
              </h3>

              <p className="text-sm text-slate-400">
                Open your domain provider's DNS management panel.
                Create a TXT record using the following values.
                Some providers require the relative record name.
              </p>

              {[
                ['Record type', details.dnsRecordType || 'TXT'],
                ['Record name', details.dnsRecordName],
                ['Record value', details.dnsRecordValue]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-950 p-4">
                  <p className="text-xs text-slate-400">{label}</p>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <code className="break-all text-sm text-cyan-300">
                      {value}
                    </code>
                    <button
                      className={button}
                      disabled={!value}
                      onClick={() => copy(value)}
                    >
                      <Copy size={14} />
                    </button>
                  </div>
                </div>
              ))}

              <p className="text-xs text-slate-400">
                Challenge expires: {formatDate(details.verificationExpiresAt)}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  className={primary}
                  disabled={busy}
                  onClick={() => monitorAction('verify')}
                >
                  Verify DNS Record
                </button>

                <button
                  className={button}
                  disabled={busy}
                  onClick={() => monitorAction('renew')}
                >
                  Renew Challenge
                </button>
              </div>
            </div>
          )}

          {statistics && (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <Metric
                label="Successful Check Rate"
                value={statistics.uptimePercentage == null
                  ? 'Not assessed'
                  : `${statistics.uptimePercentage}%`}
                note="Sampled checks over 24 hours"
              />
              <Metric
                label="Average Response"
                value={statistics.averageResponseTimeMs == null
                  ? 'Not assessed'
                  : `${Math.round(statistics.averageResponseTimeMs)} ms`}
                note="Recorded external response times"
              />
              <Metric
                label="Observed Failure Risk"
                value={statistics.riskLevel}
                note="Historical check-based assessment"
              />
              <Metric
                label="SSL Expiration"
                value={formatDate(statistics.sslExpiresAt)}
                note="Last observed certificate"
              />
            </div>
          )}

          <div className={panel}>
            <h3 className="mb-4 flex items-center gap-2 font-semibold">
              <Activity size={18} /> Response Time History
            </h3>

            {chartData.some(point => point.latency != null) ? (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={chartData}>
                  <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
                  <XAxis dataKey="time" hide />
                  <YAxis unit=" ms" stroke="#94a3b8" />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="latency"
                    name="Response time"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-10 text-center text-slate-400">
                Waiting for recorded response measurements.
              </p>
            )}
          </div>

          <div className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 font-semibold">
                <BrainCircuit size={18} /> Website Intelligence
              </h3>

              <button
                className={primary}
                disabled={busy || details.verificationStatus !== 'VERIFIED'}
                onClick={analyze}
              >
                Run AI Analysis
              </button>
            </div>

            <p className="mt-3 text-sm text-slate-400">
              Analyze recorded external checks for anomalies,
              failure risk and severity. Internal root causes cannot
              be confirmed from website checks alone.
            </p>

            {analysis && (
              <div className="mt-4 space-y-3">
                <Badge value={analysis.status} />

                {analysis.message && (
                  <p className="text-sm">{analysis.message}</p>
                )}

                {analysis.evidence && (
                  <p className="text-sm text-slate-400">
                    {analysis.evidence}
                  </p>
                )}

                {[
                  ['Anomaly Analysis', analysis.anomalyAnalysis, analysis.anomalyAnalysisStatus],
                  ['Failure Risk Assessment', analysis.failurePrediction, analysis.failurePredictionStatus],
                  ['Severity Classification', analysis.severityClassification, analysis.severityClassificationStatus]
                ].map(([label, value, status]) => (
                  <div key={label} className="rounded-xl bg-slate-950 p-4">
                    <h4 className="mb-3 font-semibold">{label}</h4>
                    <pre className="whitespace-pre-wrap break-all text-xs text-slate-300">
                      {value ? JSON.stringify(value, null, 2) : status || 'Not assessed'}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={panel}>
            <h3 className="mb-4 font-semibold">Monitoring Check History</h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-700 text-slate-400">
                  <tr>
                    {['Checked At', 'Result', 'HTTP', 'Latency', 'Error'].map(label => (
                      <th key={label} className="p-3">{label}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {history.map(check => (
                    <tr key={check.id} className="border-b border-slate-800">
                      <td className="p-3">{formatDate(check.checkedAt)}</td>
                      <td className="p-3"><Badge value={check.result} /></td>
                      <td className="p-3">{check.httpStatus ?? '-'}</td>
                      <td className="p-3">
                        {check.responseTimeMs == null
                          ? '-'
                          : `${check.responseTimeMs} ms`}
                      </td>
                      <td className="p-3">{check.errorCategory || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {history.length === 0 && (
                <p className="py-8 text-center text-slate-400">
                  No monitoring checks recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}