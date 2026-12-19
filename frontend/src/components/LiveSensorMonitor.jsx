
import { useEffect, useRef, useState } from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS, LineElement, PointElement, LinearScale, CategoryScale,
  Tooltip, Legend,
} from 'chart.js'
import api from '../utils/api'
import { Square, Play, WifiOff, Download, History, Eye } from 'lucide-react'

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend)

const MAX_POINTS = 120

export default function LiveSensorMonitor({ patients = [] }) {
  const socketRef = useRef(null)

  const [patientId, setPatientId] = useState('')
  const [port, setPort] = useState('COM9')
  const [baudRate, setBaudRate] = useState('9600')
  const [ports, setPorts] = useState([])
  const [status, setStatus] = useState({ connected: false, error: null })
  const [latest, setLatest] = useState(null)
  const [series, setSeries] = useState({
    labels: [], x: [], y: [], z: [], emg: []
  })
  const [patientOptions, setPatientOptions] = useState(patients)
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [savedSession, setSavedSession] = useState(null)
  const [sensorHistory, setSensorHistory] = useState([])
  const [savedGraphUrl, setSavedGraphUrl] = useState('')
  const [savedSummaryGraphUrl, setSavedSummaryGraphUrl] = useState('')
  const [stopping, setStopping] = useState(false)

  const loadPorts = async () => {
    try {
      const response = await api.get('/sensors/ports')
      setPorts(response.data.ports || [])
    } catch {
      setStatus(s => ({
        ...s,
        error: 'Unable to enumerate serial ports. COM9 can still be selected.'
      }))
    }
  }

  useEffect(() => {
    loadPorts()

    const statusTimer = setInterval(async () => {
      try {
        const response = await api.get('/sensors/status')
        setStatus(response.data)
      } catch (error) {
        setStatus(s => ({
          ...s,
          error: error.response?.data?.detail || 'Unable to refresh sensor connection status.'
        }))
      }
    }, 3000)

    let disposed = false
    let socket = null
    let reconnectTimer
    let connectTimer
    let reconnectAttempt = 0

    const connect = () => {
      if (disposed) return

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const token = localStorage.getItem('token')
      const nextSocket = new WebSocket(
        `${protocol}//${window.location.host}/api/sensors/ws?token=${encodeURIComponent(token || '')}`
      )
      socket = nextSocket
      socketRef.current = nextSocket

      nextSocket.onopen = () => {
        reconnectAttempt = 0
      }

      nextSocket.onmessage = event => {
        let data
        try {
          data = JSON.parse(event.data)
        } catch {
          return
        }

        if (data.type === 'status') {
          setStatus(data)
          return
        }

        setLatest(data)

        setSeries(old => {
          const labels = [
            ...old.labels,
            new Date(
              (data.timestamp || Date.now() / 1000) * 1000
            ).toLocaleTimeString()
          ]

          const x = [...old.x, Number(data.x)]
          const y = [...old.y, Number(data.y)]
          const z = [...old.z, Number(data.z)]
          const emg = [...old.emg, Number(data.emg)]

          if (labels.length > MAX_POINTS) labels.shift()
          if (x.length > MAX_POINTS) x.shift()
          if (y.length > MAX_POINTS) y.shift()
          if (z.length > MAX_POINTS) z.shift()
          if (emg.length > MAX_POINTS) emg.shift()

          return { labels, x, y, z, emg }
        })
      }

      nextSocket.onerror = () => {
        nextSocket.close()
      }

      nextSocket.onclose = event => {
        if (socketRef.current === nextSocket) socketRef.current = null
        if (disposed) return

        if (event.code === 1008) {
          setStatus(s => ({
            ...s,
            error: 'Live sensor stream access denied. Sign in again as a verified doctor.'
          }))
          return
        }

        const delay = Math.min(1000 * (2 ** reconnectAttempt), 15000)
        reconnectAttempt += 1
        reconnectTimer = setTimeout(connect, delay)
      }
    }

    // Deferring avoids opening a socket during React Strict Mode's test mount.
    connectTimer = setTimeout(connect, 0)

    return () => {
      disposed = true
      clearInterval(statusTimer)
      clearTimeout(connectTimer)
      clearTimeout(reconnectTimer)
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, 'Sensor monitor closed')
      }
      if (socketRef.current === socket) socketRef.current = null
    }
  }, [])

  useEffect(() => {
    setPatientOptions(patients)
  }, [patients])

  useEffect(() => {
    if (!savedGraphUrl) return undefined
    return () => URL.revokeObjectURL(savedGraphUrl)
  }, [savedGraphUrl])

  useEffect(() => {
    if (!savedSummaryGraphUrl) return undefined
    return () => URL.revokeObjectURL(savedSummaryGraphUrl)
  }, [savedSummaryGraphUrl])

  useEffect(() => {
    setSavedSession(null)
    setSavedGraphUrl('')
    setSavedSummaryGraphUrl('')
    if (!patientId) {
      setSensorHistory([])
      return
    }

    let cancelled = false
    api.get(`/sensors/sessions/patient-user/${patientId}`)
      .then(response => {
        if (!cancelled) setSensorHistory(response.data || [])
      })
      .catch(error => {
        if (!cancelled) {
          setStatus(s => ({
            ...s,
            error: error.response?.data?.detail || 'Unable to load this patient’s sensor history.'
          }))
        }
      })

    return () => { cancelled = true }
  }, [patientId])

  const showSavedSession = async session => {
    setSavedSession(session)
    setSavedGraphUrl('')
    setSavedSummaryGraphUrl('')
    if (!session.graph_available && !session.summary_graph_available) return

    try {
      const [signalResponse, summaryResponse] = await Promise.all([
        session.graph_available
          ? api.get(`/sensors/sessions/${session.id}/graph`, { responseType: 'blob' })
          : Promise.resolve(null),
        session.summary_graph_available
          ? api.get(`/sensors/sessions/${session.id}/summary-graph`, { responseType: 'blob' })
          : Promise.resolve(null),
      ])
      if (signalResponse) setSavedGraphUrl(URL.createObjectURL(signalResponse.data))
      if (summaryResponse) setSavedSummaryGraphUrl(URL.createObjectURL(summaryResponse.data))
    } catch (error) {
      setStatus(s => ({
        ...s,
        error: error.response?.data?.detail || 'Unable to load the saved sensor graph.'
      }))
    }
  }

  const downloadReport = async session => {
    try {
      const response = await api.get(
        `/sensors/sessions/${session.id}/report`,
        { responseType: 'blob' }
      )
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `sensor-session-${session.id}-report.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      setStatus(s => ({
        ...s,
        error: error.response?.data?.detail || 'Unable to download the patient report.'
      }))
    }
  }

  const start = async () => {
    if (!patientId || !port) return

    try {
      const response = await api.post('/sensors/start', {
        patient_user_id: Number(patientId),
        port,
        baud_rate: Number(baudRate)
      })

      setActiveSessionId(response.data.sensor_session_id)
      setSavedSession(null)
      setSavedGraphUrl('')
      setSavedSummaryGraphUrl('')
      setLatest(null)
      setSeries({ labels: [], x: [], y: [], z: [], emg: [] })
      setStatus(s => ({
        ...s,
        error: null
      }))
    } catch (error) {
      setStatus(s => ({
        ...s,
        error: error.response?.data?.detail || 'Unable to connect to Arduino.'
      }))
    }
  }

  const stop = async () => {
    setStopping(true)
    try {
      const response = await api.post('/sensors/stop')
      const finished = response.data.session
      setActiveSessionId(null)
      setStatus(s => ({
        ...s,
        ...response.data,
        connected: false,
        error: finished?.sample_count ? null : response.data.message
      }))

      if (finished) {
        setSensorHistory(old => [
          finished,
          ...old.filter(item => item.id !== finished.id)
        ])
        await showSavedSession(finished)
      }
    } catch (error) {
      setStatus(s => ({
        ...s,
        error: error.response?.data?.detail || 'Unable to stop sensor monitoring.'
      }))
    } finally {
      setStopping(false)
    }
  }

  const chartData = {
    labels: series.labels,
    datasets: [
      {
        label: 'X',
        data: series.x,
        borderColor: '#3b82f6',
        pointRadius: 0,
        tension: 0.2
      },
      {
        label: 'Y',
        data: series.y,
        borderColor: '#22c55e',
        pointRadius: 0,
        tension: 0.2
      },
      {
        label: 'Z',
        data: series.z,
        borderColor: '#f59e0b',
        pointRadius: 0,
        tension: 0.2
      },
      {
        label: 'EMG',
        data: series.emg,
        borderColor: '#ef4444',
        pointRadius: 0,
        tension: 0.2,
        yAxisID: 'emg'
      },
    ],
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: {
      mode: 'index',
      intersect: false
    },
    scales: {
      x: {
        ticks: { maxTicksLimit: 8 },
        grid: { color: 'rgba(148,163,184,.12)' }
      },
      y: {
        grid: { color: 'rgba(148,163,184,.12)' }
      },
      emg: {
        display: false,
        position: 'right'
      },
    },
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
        gap: 10,
        alignItems: 'end'
      }}>

        <label style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontSize: 12
        }}>
          Patient

          <select
            value={patientId}
            onChange={e => setPatientId(e.target.value)}
            disabled={Boolean(activeSessionId)}
            style={{
              padding: 9,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)'
            }}
          >
            <option value="">Select patient</option>

            {patientOptions.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} {p.rehab_patient_id ? `(ID ${p.rehab_patient_id})` : '(Rehab profile created when monitoring starts)'}
              </option>
            ))}
          </select>
        </label>

        <label style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontSize: 12
        }}>
          COM port

          <select
            value={port}
            onChange={e => setPort(e.target.value)}
            disabled={Boolean(activeSessionId)}
            style={{
              padding: 9,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)'
            }}
          >
            <option value="COM9">COM9 — Arduino</option>

            {ports
              .filter(p => p.port !== 'COM9')
              .map(p => (
                <option key={p.port} value={p.port}>
                  {p.port} — {p.description}
                </option>
              ))}
          </select>
        </label>

        <label style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontSize: 12
        }}>
          Baud rate

          <input
            value={baudRate}
            onChange={e => setBaudRate(e.target.value)}
            disabled={Boolean(activeSessionId)}
            type="number"
            style={{
              padding: 9,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)'
            }}
          />
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={start}
            disabled={!patientId || !port}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              border: 'none',
              borderRadius: 8,
              padding: '10px 12px',
              background: 'var(--success)',
              color: '#fff'
            }}
          >
            <Play size={15} />
            Start
          </button>

          <button
            onClick={stop}
            disabled={stopping || !activeSessionId}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '10px 12px',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)'
            }}
          >
            <Square size={15} />
            {stopping ? 'Saving…' : 'Stop & Save'}
          </button>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(100px,1fr))',
        gap: 8
      }}>
        {[
          ['X', latest?.x],
          ['Y', latest?.y],
          ['Z', latest?.z],
          ['EMG', latest?.emg],
          ['EMG Status', latest?.emg_status],
          ['Status', status.connected ? 'Connected' : 'Disconnected']
        ].map(([label, value]) => (
          <div
            key={label}
            style={{
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 12,
              background: 'var(--bg-card)'
            }}
          >
            <div style={{
              fontSize: 10,
              textTransform: 'uppercase',
              color: 'var(--text-muted)'
            }}>
              {label}
            </div>

            <div style={{
              marginTop: 4,
              fontSize: 18,
              fontWeight: 700,
              color: status.connected || label !== 'Status'
                ? 'var(--text-primary)'
                : 'var(--danger)'
            }}>
              {value ?? '—'}
            </div>
          </div>
        ))}
      </div>

      {status.error && (
        <div style={{
          color: 'var(--danger)',
          display: 'flex',
          gap: 6,
          alignItems: 'center'
        }}>
          <WifiOff size={16} />
          {status.error}
        </div>
      )}

      <div style={{
        height: 360,
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: 10,
        background: 'var(--bg-card)'
      }}>
        <Line data={chartData} options={options} />
      </div>

      {savedSession && (
        <section style={{
          display: 'grid',
          gap: 12,
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
          background: 'var(--bg-card)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Saved Sensor Session #{savedSession.id}</strong>
              <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 4 }}>
                {savedSession.sample_count} readings · {Number(savedSession.duration_secs || 0).toFixed(1)} seconds · {savedSession.repetition_count || 0} estimated repetitions
              </div>
            </div>
            {savedSession.report_available && (
              <button
                type="button"
                onClick={() => downloadReport(savedSession)}
                style={{ display: 'flex', alignItems: 'center', gap: 7, border: 'none', borderRadius: 8, padding: '9px 12px', background: 'var(--brand)', color: '#fff', fontWeight: 600 }}
              >
                <Download size={15} />Download patient report
              </button>
            )}
          </div>
          {savedGraphUrl && (
            <div>
              <strong>Sensor signal over time</strong>
              <img
                src={savedGraphUrl}
                alt={`Arduino X, Y, Z and EMG graphs for session ${savedSession.id}`}
                style={{ width: '100%', maxHeight: 640, objectFit: 'contain', borderRadius: 8, background: '#0d1117', marginTop: 8 }}
              />
            </div>
          )}
          {savedSummaryGraphUrl && (
            <div>
              <strong>Bar summary of mean device values</strong>
              <img
                src={savedSummaryGraphUrl}
                alt={`Mean X, Y, Z and EMG values for session ${savedSession.id}`}
                style={{ width: '100%', maxHeight: 480, objectFit: 'contain', borderRadius: 8, background: '#0d1117', marginTop: 8 }}
              />
            </div>
          )}
          {!savedSession.sample_count && (
            <div style={{ color: 'var(--warning)' }}>No valid device readings were saved for this session.</div>
          )}
        </section>
      )}

      {sensorHistory.length > 0 && (
        <section style={{
          display: 'grid',
          gap: 10,
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
          background: 'var(--bg-card)'
        }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 15 }}>
            <History size={17} />Patient Sensor Session History
          </h3>
          {sensorHistory.map(session => (
            <div key={session.id} style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              borderTop: '1px solid var(--border)',
              paddingTop: 10
            }}>
              <div style={{ fontSize: 13 }}>
                <strong>Session #{session.id}</strong>
                <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>
                  {session.started_at ? new Date(session.started_at).toLocaleString() : 'Date unavailable'} · {session.sample_count} readings
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(session.graph_available || session.summary_graph_available) && (
                  <button type="button" onClick={() => showSavedSession(session)} style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--border)', borderRadius: 7, padding: '7px 10px', background: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                    <Eye size={14} />View graph
                  </button>
                )}
                {session.report_available && (
                  <button type="button" onClick={() => downloadReport(session)} style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--border)', borderRadius: 7, padding: '7px 10px', background: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                    <Download size={14} />Report
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

    </div>
  )
}
