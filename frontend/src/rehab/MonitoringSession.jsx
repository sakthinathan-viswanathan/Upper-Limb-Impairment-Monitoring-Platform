/**
 * MonitoringSession.jsx
 * Theme-aware: reads from ThemeContext and uses CSS variables
 * Fully responsive - optimized for mobile, tablet, and desktop
 * Mobile: Includes back camera toggle functionality
 * Default: Uses back camera on mobile devices
 */

import { useState, useRef, useEffect, useCallback } from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS, LineElement, PointElement,
  LinearScale, CategoryScale, Filler, Tooltip, Legend,
} from 'chart.js'
import { useMediaPipe } from '../hooks/useMediaPipe'
import { calculateAngle, extractJoints, computeSessionStats } from '../utils/angleUtils'
import { useTheme } from '../context/ThemeContext'

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip, Legend)

const DURATION = 30
const TARGET = 90

const STATUS_CFG = {
  improving: { color: '#22C55E', bg: 'rgba(34,197,94,0.1)', border: 'rgba(34,197,94,0.3)', label: 'Improving' },
  stable: { color: '#2563EB', bg: 'rgba(37,99,235,0.1)', border: 'rgba(37,99,235,0.3)', label: 'Stable' },
  needs_attention: { color: '#EF4444', bg: 'rgba(239,68,68,0.1)', border: 'rgba(239,68,68,0.3)', label: 'Needs Attention' },
  first_session: { color: '#64748B', bg: 'rgba(100,116,139,0.1)', border: 'rgba(100,116,139,0.3)', label: 'First Session' },
}

const STEPS = [
  { n: '01', t: 'Stand 1–2 m from camera with arm fully visible side-on' },
  { n: '02', t: 'Slowly flex elbow from full extension to maximum bend' },
  { n: '03', t: 'Hold at maximum bend for 2 seconds' },
  { n: '04', t: 'Return slowly to start position and repeat' },
]

const MOVEMENT_STAGES = [
  { id: 'extended', label: 'Extended', range: '150–180°', color: '#60A5FA' },
  { id: 'target', label: '90° Flex', range: '75–115°', color: '#FBBF24' },
  { id: 'max', label: 'Max Flex', range: '0–45°', color: '#34D399' },
]

function getMovementStage(angle) {
  if (angle === null || angle === undefined) return null
  if (angle >= 150) return 'extended'
  if (angle >= 75 && angle <= 115) return 'target'
  if (angle <= 45) return 'max'
  return angle > 115 ? 'extended' : 'target'
}

function LiveMovementGuide({ angle, stage, compact = false }) {
  const activeIndex = MOVEMENT_STAGES.findIndex(item => item.id === stage)
  return (
    <div style={{
      background: 'rgba(10,15,30,0.9)', border: '1px solid rgba(255,255,255,0.14)',
      borderRadius: compact ? 10 : 14, padding: compact ? '9px 10px' : '12px 14px',
      width: compact ? 205 : '100%', maxWidth: compact ? 205 : 420,
      boxShadow: '0 8px 28px rgba(0,0,0,0.3)', backdropFilter: 'blur(12px)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: compact ? 8 : 10 }}>
        <span style={{ color: '#fff', fontSize: compact ? 9 : 10, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Movement guide</span>
        <span style={{ color: '#93C5FD', fontSize: compact ? 10 : 11, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>{angle !== null ? `${angle}°` : '—'}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {MOVEMENT_STAGES.map((item, index) => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', flex: index < MOVEMENT_STAGES.length - 1 ? 1 : 'none', gap: 4 }}>
            <div style={{
              width: compact ? 9 : 11, height: compact ? 9 : 11, borderRadius: '50%', flexShrink: 0,
              background: index <= activeIndex ? item.color : 'rgba(255,255,255,0.14)',
              border: `2px solid ${index <= activeIndex ? item.color : 'rgba(255,255,255,0.25)'}`,
              boxShadow: index === activeIndex ? `0 0 10px ${item.color}` : 'none',
            }} />
            {index < MOVEMENT_STAGES.length - 1 && <div style={{ height: 2, flex: 1, background: index < activeIndex ? item.color : 'rgba(255,255,255,0.14)' }} />}
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 4, marginTop: 6 }}>
        {MOVEMENT_STAGES.map((item, index) => (
          <div key={item.id} style={{ color: index === activeIndex ? item.color : 'rgba(255,255,255,0.5)', fontSize: compact ? 8 : 9, fontWeight: index === activeIndex ? 800 : 600, textAlign: index === 0 ? 'left' : index === 1 ? 'center' : 'right' }}>
            {item.label}
          </div>
        ))}
      </div>
      {!compact && <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 7, color: 'rgba(255,255,255,0.35)', fontSize: 9 }}>
        {MOVEMENT_STAGES.map(item => <span key={item.id}>{item.range}</span>)}
      </div>}
    </div>
  )
}

/* ─────────────────────────── Atoms ─────────────────────────── */

function StatusBadge({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.stable
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '5px 14px', borderRadius: 99, fontSize: 11, fontWeight: 700,
      border: `1px solid ${c.border}`, color: c.color, background: c.bg,
      letterSpacing: '0.05em', textTransform: 'uppercase',
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: c.color, boxShadow: `0 0 6px ${c.color}` }} />
      {c.label}
    </span>
  )
}

function MetricCard({ label, value, accent }) {
  return (
    <div style={{
      background: accent ? 'rgba(37,99,235,0.08)' : 'var(--bg-card2)',
      border: `1px solid ${accent ? 'rgba(37,99,235,0.25)' : 'var(--border-light)'}`,
      borderRadius: 14, padding: '18px 12px',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
      boxShadow: accent ? '0 0 20px rgba(37,99,235,0.12)' : 'none',
      transition: 'all 0.2s',
    }}>
      <span style={{
        fontSize: 26, fontWeight: 700,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        color: accent ? '#93C5FD' : 'var(--text-primary)', lineHeight: 1,
      }}>{value}</span>
      <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{label}</span>
    </div>
  )
}

function Spinner({ size = 18, color = '#2563EB' }) {
  return (
    <span style={{
      display: 'inline-block', width: size, height: size,
      border: `2px solid ${color}22`, borderTopColor: color,
      borderRadius: '50%', animation: 'ms-spin 0.7s linear infinite',
    }} />
  )
}

/* ─────────────────────────── Icons ─────────────────────────── */
function IconCamera({ size = 20, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

function IconPlay({ size = 18, color = 'currentColor' }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={color}><polygon points="5 3 19 12 5 21 5 3" /></svg>
}

function IconStop({ size = 16, color = 'currentColor' }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={color}><rect x="3" y="3" width="18" height="18" rx="2" /></svg>
}

function IconMaximize({ size = 14, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  )
}

function IconMinimize({ size = 14, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" />
      <line x1="10" y1="14" x2="3" y2="21" /><line x1="21" y1="3" x2="14" y2="10" />
    </svg>
  )
}

function IconRefresh({ size = 15, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  )
}

function IconDownload({ size = 15, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

function IconX({ size = 16, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function IconChevronDown({ size = 16, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function IconFlipCamera({ size = 16, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 4v6h-6" />
      <path d="M1 20v-6h6" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
      <path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14" />
    </svg>
  )
}

/* ─────────────────────────── Grid Overlay ─────────────────────────── */
function CameraGridOverlay({ visible }) {
  if (!visible) return null
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: '33.33%', width: 1, background: 'rgba(128,128,128,0.2)' }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: '66.66%', width: 1, background: 'rgba(128,128,128,0.2)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: '33.33%', height: 1, background: 'rgba(128,128,128,0.2)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: '66.66%', height: 1, background: 'rgba(128,128,128,0.2)' }} />
      {[{ top: 10, left: 10 }, { top: 10, right: 10 }, { bottom: 10, left: 10 }, { bottom: 10, right: 10 }].map((pos, i) => {
        const isR = pos.right !== undefined
        const isB = pos.bottom !== undefined
        return (
          <div key={i} style={{ position: 'absolute', ...pos }}>
            <div style={{ position: 'absolute', height: 2, width: 16, background: 'rgba(128,128,128,0.6)', borderRadius: 99, top: isB ? 'auto' : 0, bottom: isB ? 0 : 'auto', left: isR ? 'auto' : 0, right: isR ? 0 : 'auto' }} />
            <div style={{ position: 'absolute', width: 2, height: 16, background: 'rgba(128,128,128,0.6)', borderRadius: 99, top: isB ? 'auto' : 0, bottom: isB ? 0 : 'auto', left: isR ? 'auto' : 0, right: isR ? 0 : 'auto' }} />
          </div>
        )
      })}
    </div>
  )
}

/* ─────────────────────────── Exercise Diagram ─────────────────────────── */
function ExerciseDiagram() {
  return (
    <svg viewBox="0 0 480 170" fill="none" xmlns="http://www.w3.org/2000/svg"
      style={{ width: '100%', maxWidth: 500 }} aria-label="Elbow flexion exercise diagram">
      <text x="70" y="14" fontSize="10" fill="var(--text-muted)" textAnchor="middle" fontWeight="600" fontFamily="system-ui">A — Extended</text>
      <circle cx="70" cy="38" r="11" fill="rgba(37,99,235,0.15)" stroke="#2563EB" strokeWidth="1.5" />
      <line x1="70" y1="49" x2="70" y2="88" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="70" y1="60" x2="112" y2="76" stroke="#1d4ed8" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="112" y1="76" x2="155" y2="76" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="112" cy="76" r="5" fill="#2563EB" />
      <circle cx="155" cy="76" r="3.5" fill="#93C5FD" />
      <text x="130" y="70" fontSize="9" fill="var(--text-secondary)" fontFamily="monospace">~170°</text>
      <line x1="70" y1="88" x2="58" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="70" y1="88" x2="82" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="178" y1="76" x2="198" y2="76" stroke="var(--border)" strokeWidth="1.5" />
      <polyline points="194,72 202,76 194,80" fill="none" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      <text x="255" y="14" fontSize="10" fill="var(--text-muted)" textAnchor="middle" fontWeight="600" fontFamily="system-ui">B — 90° Flex</text>
      <circle cx="255" cy="38" r="11" fill="rgba(37,99,235,0.15)" stroke="#2563EB" strokeWidth="1.5" />
      <line x1="255" y1="49" x2="255" y2="88" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="255" y1="60" x2="297" y2="76" stroke="#1d4ed8" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="297" y1="76" x2="297" y2="42" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="297" cy="76" r="5" fill="#2563EB" />
      <circle cx="297" cy="42" r="3.5" fill="#93C5FD" />
      <path d="M297 62 A16 16 0 0 1 281 76" stroke="#2563EB" strokeWidth="1.5" fill="none" />
      <text x="302" y="62" fontSize="9" fill="#93C5FD" fontFamily="monospace" fontWeight="700">90°</text>
      <line x1="255" y1="88" x2="243" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="255" y1="88" x2="267" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="322" y1="76" x2="342" y2="76" stroke="var(--border)" strokeWidth="1.5" />
      <polyline points="338,72 346,76 338,80" fill="none" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      <text x="408" y="14" fontSize="10" fill="var(--text-muted)" textAnchor="middle" fontWeight="600" fontFamily="system-ui">C — Max Flex</text>
      <circle cx="408" cy="38" r="11" fill="rgba(37,99,235,0.15)" stroke="#2563EB" strokeWidth="1.5" />
      <line x1="408" y1="49" x2="408" y2="88" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="408" y1="60" x2="438" y2="78" stroke="#1d4ed8" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="438" y1="78" x2="424" y2="46" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="438" cy="78" r="5" fill="#2563EB" />
      <circle cx="424" cy="46" r="3.5" fill="#93C5FD" />
      <path d="M432 66 A12 12 0 0 1 426 78" stroke="#34d399" strokeWidth="1.5" fill="none" />
      <text x="443" y="66" fontSize="9" fill="#34d399" fontFamily="monospace" fontWeight="700">~30°</text>
      <line x1="408" y1="88" x2="396" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="408" y1="88" x2="420" y2="118" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" />

      <circle cx="24" cy="148" r="4" fill="#1d4ed8" />
      <text x="32" y="152" fontSize="9" fill="var(--text-muted)" fontFamily="system-ui">Shoulder</text>
      <circle cx="100" cy="148" r="4" fill="#2563EB" />
      <text x="108" y="152" fontSize="9" fill="var(--text-muted)" fontFamily="system-ui">Elbow (tracked)</text>
      <circle cx="212" cy="148" r="4" fill="#93C5FD" />
      <text x="220" y="152" fontSize="9" fill="var(--text-muted)" fontFamily="system-ui">Wrist</text>
    </svg>
  )
}

/* ═══════════════════════════ MAIN COMPONENT ═══════════════════════════ */
export default function MonitoringSession({ patient, onSessionComplete }) {
  const { isDark } = useTheme()

  const [phase, setPhase] = useState('idle')
  const [cameraReady, setCameraReady] = useState(false)
  const [timeLeft, setTimeLeft] = useState(DURATION)
  const [currentAngle, setAngle] = useState(null)
  const [liveAngles, setLive] = useState([])
  const [summary, setSummary] = useState(null)
  const [feedback, setFeedback] = useState('Position your arm in view')
  const [movementStage, setMovementStage] = useState(null)
  const [showGuide, setShowGuide] = useState(false)
  const [isMaximized, setMaximized] = useState(false)
  const [showGrid, setShowGrid] = useState(true)
  const [countdown, setCountdown] = useState(null)
  const [cameraError, setCameraError] = useState('')
  const [isMobile, setIsMobile] = useState(false)
  const [showMobileStats, setShowMobileStats] = useState(false)
  const [facingMode, setFacingMode] = useState('environment') // Default to back camera on mobile

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const timerRef = useRef(null)
  const startTimeRef = useRef(null)
  const angleBufferRef = useRef([])
  const streamRef = useRef(null)
  const prevAnglesRef = useRef([])
  const target = patient?.target_angle || TARGET

  // Detect mobile and set default camera
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth <= 768
      setIsMobile(mobile)
      // If mobile, default to back camera
      if (mobile) {
        setFacingMode('environment')
      } else {
        setFacingMode('user')
      }
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  /* ── Theme tokens ── */
  const T = {
    stepBg: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)',
    stepBorder: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)',
    ghostBg: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)',
    ghostBorder: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.10)',
    hudBg: 'rgba(10,15,30,0.88)',
    hudBorder: 'rgba(255,255,255,0.1)',
    chartGrid: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)',
    chartTick: isDark ? '#475569' : '#94a3b8',
    chartLegend: isDark ? '#64748b' : '#94a3b8',
  }

  /* ── Camera ── */
  const startCamera = useCallback(async (facing = facingMode) => {
    setCameraError('')
    try {
      // Stop any existing stream first
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }

      // Try to use back camera on mobile, fallback to front if not available
      let constraints = {
        video: { 
          width: { ideal: 1280 }, 
          height: { ideal: 720 }, 
          facingMode: facing 
        },
        audio: false,
      }

      // For mobile, try environment first, then fallback to user
      if (isMobile && facing === 'environment') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints)
          streamRef.current = stream
          setCameraReady(true)
        } catch {
          // If back camera fails, try front camera
          console.warn('Back camera not available, falling back to front camera')
          constraints.video.facingMode = 'user'
          const stream = await navigator.mediaDevices.getUserMedia(constraints)
          streamRef.current = stream
          setFacingMode('user')
          setCameraReady(true)
        }
      } else {
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        streamRef.current = stream
        setCameraReady(true)
      }

      if (videoRef.current && streamRef.current) {
        videoRef.current.srcObject = streamRef.current
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play()
        }
      }
      setPhase('camera_preview')
    } catch (err) {
      setCameraError(err.name === 'NotAllowedError'
        ? 'Camera access denied. Please allow camera permissions.'
        : 'Could not access camera. Check your device.')
    }
  }, [facingMode, isMobile])

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    setCameraReady(false)
  }, [])

  // Toggle camera between front and back
  const toggleCamera = useCallback(async () => {
    if (phase !== 'camera_preview' && phase !== 'monitoring') return
    
    const newFacing = facingMode === 'user' ? 'environment' : 'user'
    setFacingMode(newFacing)
    
    // Restart camera with new facing mode
    await startCamera(newFacing)
  }, [facingMode, phase, startCamera])

  /* ── MediaPipe ── */
  const onPoseResult = useCallback((landmarks) => {
    if (phase !== 'monitoring' || !landmarks) return
    const joints = extractJoints(landmarks)
    if (!joints) return
    const angle = calculateAngle(joints.shoulder, joints.elbow, joints.wrist)
    const wrist = joints.wrist
    const shoulder = joints.shoulder
    const prevAngles = prevAnglesRef.current
    const delta = prevAngles.length ? Math.abs(angle - prevAngles[prevAngles.length - 1]) : 0
    const wristBelowShoulder = wrist.y > shoulder.y + 0.08
    const nextStage = getMovementStage(angle)

    let nextFeedback = 'Move correctly'
    if (delta > 20) {
      nextFeedback = 'Slow down'
    } else if (nextStage === 'max') {
      nextFeedback = 'Maximum flex reached'
    } else if (nextStage === 'target') {
      nextFeedback = 'Good position'
    } else if (wristBelowShoulder) {
      nextFeedback = 'Raise your arm'
    } else if (angle < target - 30) {
      nextFeedback = 'Keep your elbow straight'
    } else if (angle > target + 25) {
      nextFeedback = 'Raise your arm'
    } else {
      nextFeedback = 'Move correctly'
    }

    prevAngles.push(angle)
    if (prevAngles.length > 30) prevAngles.shift()
    prevAnglesRef.current = prevAngles

    setFeedback(nextFeedback)
    setMovementStage(nextStage)
    setAngle(angle)
    const t = (Date.now() - startTimeRef.current) / 1000
    const point = { t: Math.round(t * 10) / 10, angle }
    angleBufferRef.current.push(point)
    setLive(prev => [...prev.slice(-89), point])
  }, [phase, target])

  const { ready: poseReady, error: poseError } = useMediaPipe({
    videoRef, canvasRef, onPoseResult,
    enabled: phase === 'monitoring',
    stream: streamRef.current,
  })

  /* ── Countdown 3-2-1 ── */
  const startCountdown = useCallback(() => {
    let n = 3
    setCountdown(n)
    const id = setInterval(() => {
      n -= 1
      if (n <= 0) {
        clearInterval(id)
        setCountdown(null)
        setLive([]); setSummary(null); setFeedback('Position your arm in view'); setAngle(null); setMovementStage(null)
        prevAnglesRef.current = []
        setPhase('monitoring')
      } else {
        setCountdown(n)
      }
    }, 1000)
  }, [])

  /* ── Recording timer ── */
  useEffect(() => {
    if (phase !== 'monitoring') return
    startTimeRef.current = Date.now()
    setTimeLeft(DURATION)
    angleBufferRef.current = []
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) { clearInterval(timerRef.current); _finishSession(); return 0 }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [phase])

  /* ── Escape key ── */
  useEffect(() => {
    const fn = (e) => { if (e.key === 'Escape' && isMaximized) setMaximized(false) }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [isMaximized])

  /* ── Cleanup ── */
  useEffect(() => () => { stopStream(); clearInterval(timerRef.current) }, [])

  const _finishSession = useCallback(() => {
    const collected = [...angleBufferRef.current]
    const stats = computeSessionStats(collected.map(p => p.angle), target)
    setSummary({ ...stats, series: collected })
    setPhase('complete')
    stopStream()
    onSessionComplete?.({ ...stats, series: collected })
  }, [stopStream, target, onSessionComplete])

  const reset = () => {
    clearInterval(timerRef.current)
    stopStream()
    setPhase('idle'); setLive([]); setSummary(null); setAngle(null); setFeedback('Position your arm in view'); setMovementStage(null)
    setMaximized(false); setCountdown(null); setCameraError('')
    setShowMobileStats(false)
    setFacingMode(isMobile ? 'environment' : 'user')
  }

  const cancelCamera = () => {
    stopStream()
    setPhase('idle')
    setCameraError('')
    setShowMobileStats(false)
    setFacingMode(isMobile ? 'environment' : 'user')
  }

  /* ── Derived ── */
  const timerPct = ((DURATION - timeLeft) / DURATION) * 100
  const r = isMobile ? 36 : 46
  const circ = 2 * Math.PI * r
  const angleColor = currentAngle === null ? 'var(--text-muted)'
    : currentAngle >= target ? '#34d399'
      : currentAngle >= target * 0.7 ? '#fbbf24'
        : '#f87171'

  const chartData = {
    labels: liveAngles.map(p => `${p.t}s`),
    datasets: [
      {
        label: 'Elbow Angle',
        data: liveAngles.map(p => p.angle),
        borderColor: '#2563EB',
        backgroundColor: 'rgba(37,99,235,0.06)',
        borderWidth: 2, pointRadius: 0, tension: 0.4, fill: true,
      },
      {
        label: `Target (${target}°)`,
        data: liveAngles.map(() => target),
        borderColor: T.chartGrid,
        borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, fill: false,
      },
    ],
  }
  const chartOpts = {
    responsive: true, maintainAspectRatio: false, animation: { duration: 0 },
    scales: {
      x: { 
        ticks: { color: T.chartTick, font: { size: isMobile ? 8 : 10 }, maxTicksLimit: isMobile ? 6 : 10 }, 
        grid: { color: T.chartGrid } 
      },
      y: { 
        min: 0, max: 180, 
        ticks: { color: T.chartTick, stepSize: 45, font: { size: isMobile ? 8 : 10 } }, 
        grid: { color: T.chartGrid } 
      },
    },
    plugins: {
      legend: {
        labels: {
          color: T.chartLegend,
          font: { size: isMobile ? 9 : 11 },
          boxWidth: isMobile ? 10 : 12,
        }
      },
    },
  }

  /* ══════════════════════════════ RENDER ══════════════════════════════ */
  return (
    <div style={{
      fontFamily: "var(--font-family)",
      color: 'var(--text-primary)',
      background: 'var(--bg-app)',
      minHeight: '100vh',
      padding: isMobile ? 12 : 24,
      boxSizing: 'border-box',
      paddingBottom: isMobile && phase === 'monitoring' ? 100 : 24,
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
        @keyframes ms-spin      { to { transform: rotate(360deg); } }
        @keyframes ms-pulse     { 0%,100%{opacity:1} 50%{opacity:0.35} }
        @keyframes ms-fadein    { from{opacity:0;transform:scale(0.97)} to{opacity:1;transform:scale(1)} }
        @keyframes ms-slideup   { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
        @keyframes ms-countdown { 0%{opacity:0;transform:scale(0.6)} 20%{opacity:1;transform:scale(1.1)} 80%{opacity:1;transform:scale(1)} 100%{opacity:0;transform:scale(0.8)} }
        @keyframes ms-scanline  { 0%{top:-4px} 100%{top:100%} }
        @keyframes ms-blink     { 0%,49%{opacity:1} 50%,100%{opacity:0} }

        .ms-cam-overlay { position:fixed!important; inset:0!important; z-index:1000!important; border-radius:0!important; border:none!important; animation:ms-fadein 0.2s ease; }

        .ms-section {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: ${isMobile ? '12px' : '16px'};
          overflow: hidden;
        }
        .ms-section-header {
          padding: ${isMobile ? '10px 16px' : '14px 20px'};
          border-bottom: 1px solid var(--border-light);
          display: flex; align-items: center; justify-content: space-between;
          background: var(--bg-card2);
          flex-wrap: wrap;
          gap: 8px;
        }
        .ms-label {
          font-size: 10px; font-weight: 700; letter-spacing: 0.12em;
          text-transform: uppercase; color: var(--text-muted);
        }
        .ms-divider { width:1px; height:18px; background:var(--border-light); margin:0 4px; }

        .ms-cam-btn {
          display: flex; align-items: center; gap: 6px;
          padding: ${isMobile ? '4px 10px' : '5px 12px'};
          border-radius: 8px;
          font-size: ${isMobile ? '10px' : '11px'};
          font-weight: 600; cursor: pointer;
          transition: all 0.15s; font-family: inherit; letter-spacing: 0.02em;
          border: 1px solid rgba(255,255,255,0.15);
          background: rgba(255,255,255,0.06);
          color: rgba(255,255,255,0.5);
          white-space: nowrap;
        }
        .ms-cam-btn:hover  { border-color: rgba(37,99,235,0.5); background: rgba(37,99,235,0.15); color: #93C5FD; }
        .ms-cam-btn.active { border-color: rgba(37,99,235,0.5); background: rgba(37,99,235,0.15); color: #93C5FD; }
        .ms-cam-icon-btn {
          display: flex; align-items: center; justify-content: center;
          width: ${isMobile ? '28px' : '32px'};
          height: ${isMobile ? '28px' : '32px'};
          border-radius: 8px; cursor: pointer;
          transition: all 0.15s;
          border: 1px solid rgba(255,255,255,0.15);
          background: rgba(255,255,255,0.06);
          color: rgba(255,255,255,0.5);
          flex-shrink: 0;
        }
        .ms-cam-icon-btn:hover  { border-color: rgba(37,99,235,0.5); background: rgba(37,99,235,0.15); color: #93C5FD; }
        .ms-cam-icon-btn.active { border-color: rgba(37,99,235,0.5); background: rgba(37,99,235,0.15); color: #93C5FD; }
        .ms-camera-layout {
          display: grid;
          grid-template-columns: ${isMobile ? '1fr' : '1.5fr 1fr'};
          gap: ${isMobile ? '12px' : '20px'};
          align-items: start;
        }
        .ms-step-grid {
          display: grid;
          grid-template-columns: ${isMobile ? '1fr' : '1fr 1fr'};
          gap: ${isMobile ? '8px' : '10px'};
          width: 100%;
        }
        .ms-mobile-bottom-sheet {
          position: fixed;
          bottom: 0;
          left: 0;
          right: 0;
          z-index: 100;
          background: var(--bg-card);
          border-top: 1px solid var(--border);
          border-radius: 16px 16px 0 0;
          padding: 16px 16px 20px;
          max-height: 70vh;
          overflow-y: auto;
          animation: ms-slideup 0.3s ease;
          box-shadow: 0 -4px 30px rgba(0,0,0,0.2);
        }
        .ms-mobile-bottom-sheet-close {
          position: sticky;
          top: 0;
          display: flex;
          justify-content: flex-end;
          margin-bottom: 12px;
        }
        .ms-mobile-fab {
          position: fixed;
          bottom: 20px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 50;
          display: flex;
          gap: 8px;
          background: var(--bg-card);
          padding: 8px 12px;
          border-radius: 16px;
          border: 1px solid var(--border);
          box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        }
        @media (max-width: 768px) {
          .ms-cam-toolbar {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
          }
          .ms-cam-btn {
            flex: 1 1 auto;
            min-width: 0;
            font-size: 9px;
            padding: 4px 8px;
          }
          .ms-section {
            border-radius: 12px;
          }
          .ms-section-header h3 {
            font-size: 14px;
          }
        }
        @media (max-width: 480px) {
          .ms-cam-btn span {
            display: none;
          }
          .ms-cam-btn {
            padding: 4px 6px;
          }
        }
      `}</style>

      {/* ════════════ IDLE ════════════ */}
      {phase === 'idle' && (
        <div style={{ maxWidth: 1020, margin: '0 auto', animation: 'ms-fadein 0.3s ease' }}>

          {/* Page title */}
          <div style={{ marginBottom: isMobile ? 16 : 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <div style={{
                width: isMobile ? 32 : 36, height: isMobile ? 32 : 36, borderRadius: 10,
                background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(37,99,235,0.25)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <IconCamera size={isMobile ? 15 : 17} color="#2563EB" />
              </div>
              <div>
                <h2 style={{ 
                  margin: 0, 
                  fontSize: isMobile ? 18 : 22, 
                  fontWeight: 700, 
                  color: 'var(--text-primary)', 
                  letterSpacing: '-0.02em' 
                }}>
                  Monitoring Session
                </h2>
                <p style={{ margin: 0, fontSize: isMobile ? 11 : 12, color: 'var(--text-muted)' }}>
                  AI-powered elbow angle tracking · MediaPipe pose detection
                </p>
              </div>
            </div>
          </div>

          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: isMobile ? '1fr' : '1.5fr 1fr', 
            gap: isMobile ? 12 : 20, 
            alignItems: 'start' 
          }}>

            {/* Left: Exercise Guide */}
            <div className="ms-section">
              <div className="ms-section-header">
                <span className="ms-label">Exercise Guide</span>
                <span style={{
                  fontSize: isMobile ? 9 : 10, fontWeight: 600, padding: '3px 10px', borderRadius: 99,
                  border: '1px solid rgba(37,99,235,0.3)', color: '#93C5FD',
                  background: 'rgba(37,99,235,0.08)',
                }}>
                  Elbow Flexion / Extension
                </span>
              </div>
              <div style={{ 
                padding: isMobile ? 16 : 24, 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                gap: isMobile ? 16 : 20 
              }}>
                <ExerciseDiagram />
                <div className="ms-step-grid">
                  {STEPS.map((s, i) => (
                    <div key={i} style={{
                      background: T.stepBg, border: `1px solid ${T.stepBorder}`,
                      borderRadius: 12, padding: isMobile ? '10px 12px' : '12px 14px',
                      display: 'flex', alignItems: 'flex-start', gap: 10,
                    }}>
                      <span style={{ 
                        fontFamily: "'JetBrains Mono', monospace", 
                        color: '#2563EB', fontWeight: 700, 
                        fontSize: isMobile ? 11 : 13, 
                        lineHeight: 1, flexShrink: 0, opacity: 0.8 
                      }}>
                        {s.n}
                      </span>
                      <span style={{ 
                        fontSize: isMobile ? 11 : 12, 
                        color: 'var(--text-secondary)', 
                        lineHeight: 1.55 
                      }}>
                        {s.t}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Setup */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 12 : 16 }}>

              {/* Session info */}
              <div className="ms-section">
                <div className="ms-section-header">
                  <span className="ms-label">Session Setup</span>
                </div>
                <div style={{ padding: '0 16px' }}>
                  {[
                    ['Patient', patient?.name || 'Guest'],
                    ['Target Angle', `${target}°`],
                    ['Duration', `${DURATION} seconds`],
                    ['Session', 'Live feedback only'],
                  ].map(([k, v], i, arr) => (
                    <div key={k} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: isMobile ? '10px 0' : '12px 0',
                      borderBottom: i < arr.length - 1 ? '1px solid var(--border-light)' : 'none',
                      fontSize: isMobile ? 12 : 13,
                    }}>
                      <span style={{ color: 'var(--text-muted)' }}>{k}</span>
                      <span style={{
                        fontWeight: 600, color: 'var(--text-primary)',
                        fontFamily: k === 'Target Angle' || k === 'Duration' ? "'JetBrains Mono', monospace" : 'inherit',
                        fontSize: isMobile ? 13 : 'inherit',
                      }}>
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ padding: isMobile ? 16 : 20, paddingTop: isMobile ? 12 : 16 }}>
                  {cameraError && (
                    <div style={{
                      background: 'var(--danger-bg)', border: '1px solid var(--danger-border)',
                      borderRadius: 10, padding: '10px 14px', fontSize: isMobile ? 11 : 12,
                      color: 'var(--danger)', marginBottom: 12, lineHeight: 1.5,
                    }}>
                      {cameraError}
                    </div>
                  )}
                  <button
                    onClick={() => startCamera()}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                      padding: isMobile ? '12px 0' : '14px 0',
                      background: 'linear-gradient(135deg, #1d4ed8, #2563EB)',
                      color: '#fff',
                      border: 'none', borderRadius: 12, 
                      fontSize: isMobile ? 14 : 15, 
                      fontWeight: 700,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      boxShadow: '0 4px 20px rgba(37,99,235,0.35)',
                      transition: 'all 0.2s',
                      letterSpacing: '0.01em',
                    }}
                  >
                    <IconCamera size={isMobile ? 16 : 18} color="currentColor" />
                    Start Camera {isMobile && '(Back Camera)'}
                  </button>
                </div>
              </div>

              {/* Tips */}
              <div style={{
                background: 'rgba(37,99,235,0.05)',
                border: '1px solid rgba(37,99,235,0.15)',
                borderRadius: 14, padding: isMobile ? '14px 16px' : '16px 18px',
              }}>
                <p style={{ margin: '0 0 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#2563EB' }}>
                  Camera Tips
                </p>
                {['Ensure good lighting on your arm', 'Wear a fitted sleeve or roll it up', 'Keep your body centered in frame', 'Keep your wrist and hand visible', 'Avoid fast or jerky movements'].map((t, i) => (
                  <div key={i} style={{ 
                    display: 'flex', alignItems: 'center', gap: 8, 
                    fontSize: isMobile ? 11 : 12, 
                    color: '#93C5FD', padding: '3px 0', opacity: 0.85 
                  }}>
                    <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#2563EB', flexShrink: 0 }} />
                    {t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ════════════ CAMERA PREVIEW + MONITORING ════════════ */}
      {(phase === 'camera_preview' || phase === 'monitoring') && (
        <div style={{
          maxWidth: isMaximized ? '100%' : 1100,
          margin: '0 auto',
          display: 'flex', flexDirection: 'column',
          gap: isMaximized ? 0 : (isMobile ? 12 : 20),
          animation: phase === 'camera_preview' ? 'ms-fadein 0.3s ease' : undefined,
        }}>

          {/* Header */}
          {!isMaximized && (
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}>
              <div>
                <h2 style={{ 
                  margin: 0, 
                  fontSize: isMobile ? 18 : 20, 
                  fontWeight: 700, 
                  color: 'var(--text-primary)', 
                  letterSpacing: '-0.02em' 
                }}>
                  {phase === 'camera_preview' ? 'Camera Preview' : 'Live Monitoring'}
                </h2>
                <p style={{ 
                  margin: '3px 0 0', 
                  fontSize: isMobile ? 11 : 12, 
                  color: 'var(--text-muted)' 
                }}>
                  Patient: <strong style={{ color: 'var(--text-secondary)' }}>{patient?.name || '—'}</strong>
                  {phase === 'camera_preview' && ' · Position yourself, then start recording'}
                </p>
              </div>
              {phase === 'monitoring' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f87171', animation: 'ms-pulse 1.2s infinite' }} />
                  <span style={{ fontSize: isMobile ? 10 : 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#f87171' }}>
                    Recording
                  </span>
                </div>
              )}
            </div>
          )}

          <div className={`ms-camera-layout`} style={{
            gridTemplateColumns: isMaximized ? '1fr' : (isMobile ? '1fr' : '1.5fr 1fr'),
            gap: isMaximized ? 0 : (isMobile ? 12 : 20),
            alignItems: 'start',
          }}>

            {/* ── Camera Panel ── */}
            <div
              className={isMaximized ? 'ms-cam-overlay' : 'ms-section'}
              style={{
                background: '#000',
                display: 'flex', flexDirection: 'column',
                borderRadius: isMaximized ? 0 : (isMobile ? 12 : 16),
                overflow: 'hidden',
              }}
            >
              {/* Toolbar */}
              <div style={{
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'space-between',
                padding: isMobile ? '8px 10px' : '10px 14px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(0,0,0,0.5)',
                flexShrink: 0, zIndex: 2,
                flexWrap: 'wrap',
                gap: isMobile ? 4 : 0,
              }}>
                {/* Left side */}
                <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{
                      width: isMobile ? 5 : 6, height: isMobile ? 5 : 6, borderRadius: '50%',
                      background: cameraReady ? '#34d399' : '#f87171',
                      boxShadow: cameraReady ? '0 0 6px #34d399' : '0 0 6px #f87171',
                    }} />
                    <span style={{ 
                      fontSize: isMobile ? 8 : 10, 
                      fontWeight: 700, 
                      letterSpacing: '0.12em', 
                      textTransform: 'uppercase', 
                      color: 'rgba(255,255,255,0.5)',
                      display: isMobile && phase === 'camera_preview' ? 'none' : 'inline',
                    }}>
                      {cameraReady ? 'Camera Active' : 'Connecting…'}
                    </span>
                  </div>
                  {phase === 'monitoring' && (
                    <>
                      <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.12)', margin: '0 4px' }} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ width: isMobile ? 5 : 6, height: isMobile ? 5 : 6, borderRadius: '50%', background: '#f87171', animation: 'ms-blink 1s infinite' }} />
                        <span style={{ 
                          fontSize: isMobile ? 8 : 10, 
                          fontWeight: 700, 
                          letterSpacing: '0.12em', 
                          textTransform: 'uppercase', 
                          color: '#f87171' 
                        }}>
                          REC
                        </span>
                      </div>
                    </>
                  )}
                  {phase === 'monitoring' && !poseReady && !poseError && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: isMobile ? 9 : 11, color: 'rgba(255,255,255,0.4)' }}>
                      <Spinner size={isMobile ? 10 : 12} color="#93C5FD" /> 
                      <span style={{ display: isMobile ? 'none' : 'inline' }}>Initializing…</span>
                    </div>
                  )}
                </div>

                {/* Right side */}
                <div className="ms-cam-toolbar" style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 4 : 6 }}>
                  {/* Flip Camera Button - Mobile Only */}
                  {isMobile && (
                    <button
                      onClick={toggleCamera}
                      className="ms-cam-icon-btn"
                      title="Switch Camera"
                      style={{
                        background: 'rgba(255,255,255,0.1)',
                        border: '1px solid rgba(255,255,255,0.2)',
                      }}
                    >
                      <IconFlipCamera size={isMobile ? 14 : 16} color="#fff" />
                    </button>
                  )}

                  {/* Grid toggle */}
                  <button
                    title={showGrid ? 'Hide grid' : 'Show grid'}
                    onClick={() => setShowGrid(g => !g)}
                    className={`ms-cam-icon-btn${showGrid ? ' active' : ''}`}
                  >
                    <svg width={isMobile ? 11 : 13} height={isMobile ? 11 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
                      <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
                    </svg>
                  </button>

                  {/* Guide toggle - hide text on mobile */}
                  <button
                    onClick={() => setShowGuide(g => !g)}
                    className={`ms-cam-btn${showGuide ? ' active' : ''}`}
                  >
                    {isMobile ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
                      </svg>
                    ) : (
                      <>{showGuide ? 'Hide Guide' : 'Show Guide'}</>
                    )}
                  </button>

                  <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.12)', margin: '0 4px' }} />

                  {/* Maximize */}
                  <button
                    title={isMaximized ? 'Minimize (Esc)' : 'Maximize'}
                    onClick={() => setMaximized(m => !m)}
                    className={`ms-cam-btn${isMaximized ? ' active' : ''}`}
                  >
                    {isMobile ? (
                      isMaximized ? <IconMinimize size={12} color="currentColor" /> : <IconMaximize size={12} color="currentColor" />
                    ) : (
                      <>{isMaximized ? <><IconMinimize size={12} color="currentColor" /> Minimize</> : <><IconMaximize size={12} color="currentColor" /> Maximize</>}</>
                    )}
                  </button>
                </div>
              </div>

              {/* Video */}
              <div style={{ 
                position: 'relative', 
                background: '#000', 
                lineHeight: 0, 
                flex: isMaximized ? 1 : 'none',
                minHeight: isMobile ? 300 : 'auto',
              }}>
                <video
                  ref={videoRef}
                  autoPlay playsInline muted
                  style={{
                    width: '100%', display: 'block', objectFit: 'cover',
                    minHeight: isMaximized ? 'calc(100vh - 52px - 60px)' : (isMobile ? 300 : 440),
                    maxHeight: isMaximized ? 'none' : (isMobile ? 400 : 520),
                    transform: facingMode === 'user' ? 'scaleX(-1)' : 'scaleX(1)',
                  }}
                />
                <canvas
                  ref={canvasRef}
                  style={{
                    position: 'absolute', top: 0, left: 0,
                    width: '100%', height: '100%',
                    pointerEvents: 'none', 
                    transform: facingMode === 'user' ? 'scaleX(-1)' : 'scaleX(1)',
                  }}
                />

                <CameraGridOverlay visible={showGrid} />

                {/* Camera Label - shows which camera is active */}
                {isMobile && (
                  <div style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    zIndex: 10,
                    background: 'rgba(0,0,0,0.7)',
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 10,
                    color: 'rgba(255,255,255,0.8)',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}>
                    {facingMode === 'user' ? '📱 Front Camera' : '📷 Back Camera'}
                  </div>
                )}

                {phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute', top: isMobile ? 44 : 14, left: isMobile ? 10 : 14,
                    zIndex: 10, pointerEvents: 'none',
                  }}>
                    <LiveMovementGuide angle={currentAngle} stage={movementStage} compact />
                  </div>
                )}

                {/* Scanline during recording */}
                {phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, height: 4,
                    background: 'linear-gradient(transparent, rgba(248,113,113,0.25), transparent)',
                    animation: 'ms-scanline 2.5s linear infinite',
                    pointerEvents: 'none', zIndex: 2,
                  }} />
                )}

                {/* Camera preview CTA */}
                {phase === 'camera_preview' && !countdown && (
                  <div style={{
                    position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)',
                    display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
                    paddingBottom: isMobile ? 20 : 28, zIndex: 10,
                  }}>
                    <div style={{ textAlign: 'center', animation: 'ms-slideup 0.25s ease', padding: isMobile ? 16 : 0 }}>
                      {!isMobile && (
                        <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13, marginBottom: 16, textShadow: '0 1px 4px rgba(0,0,0,0.8)' }}>
                          Position your arm in frame, then press Start Recording
                        </p>
                      )}
                      <button
                        onClick={startCountdown}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 10,
                          padding: isMobile ? '12px 24px' : '14px 32px',
                          background: 'linear-gradient(135deg, #dc2626, #EF4444)',
                          color: '#fff', border: 'none', borderRadius: 50,
                          fontSize: isMobile ? 14 : 15, fontWeight: 700, cursor: 'pointer',
                          fontFamily: 'inherit', letterSpacing: '0.02em',
                          boxShadow: '0 4px 24px rgba(239,68,68,0.5)',
                          width: isMobile ? '100%' : 'auto',
                          justifyContent: 'center',
                        }}
                      >
                        <IconPlay size={isMobile ? 14 : 16} color="#fff" />
                        {isMobile ? 'Start' : 'Start Recording'}
                      </button>
                      {isMobile && (
                        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, marginTop: 12 }}>
                          Position arm in frame
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* 3-2-1 Countdown */}
                {countdown !== null && (
                  <div style={{
                    position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    zIndex: 20,
                  }}>
                    <div style={{
                      fontSize: isMobile ? 72 : 100, fontWeight: 700,
                      fontFamily: "'JetBrains Mono', monospace",
                      color: '#fff',
                      textShadow: '0 0 60px rgba(37,99,235,0.8)',
                      animation: 'ms-countdown 1s ease forwards',
                    }}>
                      {countdown}
                    </div>
                  </div>
                )}

                {/* Pose loading overlay */}
                {phase === 'monitoring' && !poseReady && !poseError && (
                  <div style={{
                    position: 'absolute', inset: 0,
                    background: 'rgba(10,15,30,0.75)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    gap: 12, fontSize: isMobile ? 12 : 13, color: '#94a3b8', zIndex: 5,
                  }}>
                    <Spinner size={isMobile ? 24 : 28} color="#93C5FD" />
                    <span style={{ fontWeight: 500, textAlign: 'center', padding: '0 16px' }}>
                      {isMobile ? 'Loading pose…' : 'Initializing pose detection…'}
                    </span>
                  </div>
                )}

                {/* Pose error */}
                {poseError && (
                  <div style={{
                    position: 'absolute', inset: 0,
                    background: 'rgba(10,15,30,0.8)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 5,
                    padding: 16,
                  }}>
                    <span style={{ color: '#f87171', fontSize: isMobile ? 12 : 13, fontWeight: 600, textAlign: 'center' }}>
                      Camera error: {poseError}
                    </span>
                  </div>
                )}

                {/* Guide overlay - mobile optimized */}
                {showGuide && (
                  <div style={{
                    position: 'absolute', 
                    top: isMobile ? 8 : 12, 
                    right: isMobile ? 8 : 12, 
                    width: isMobile ? 160 : 190,
                    maxHeight: isMobile ? '50%' : 'auto',
                    overflowY: isMobile ? 'auto' : 'visible',
                    background: 'rgba(10,15,30,0.92)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 14, padding: isMobile ? 12 : 14,
                    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
                    zIndex: 10, backdropFilter: 'blur(10px)',
                    animation: 'ms-slideup 0.2s ease',
                  }}>
                    <p style={{ margin: '0 0 10px', fontSize: isMobile ? 9 : 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#2563EB' }}>
                      {isMobile ? 'Steps' : 'Exercise Steps'}
                    </p>
                    {STEPS.map((s, i) => (
                      <div key={i} style={{ 
                        display: 'flex', 
                        alignItems: 'flex-start', 
                        gap: isMobile ? 6 : 8, 
                        marginBottom: isMobile ? 6 : 8 
                      }}>
                        <span style={{ 
                          fontFamily: "'JetBrains Mono', monospace", 
                          color: '#2563EB', 
                          fontWeight: 700, 
                          fontSize: isMobile ? 10 : 11, 
                          flexShrink: 0 
                        }}>
                          {s.n}
                        </span>
                        <span style={{ 
                          fontSize: isMobile ? 10 : 11, 
                          color: '#94a3b8', 
                          lineHeight: 1.45 
                        }}>
                          {s.t}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Angle HUD chip - mobile optimized */}
                {phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute', 
                    bottom: isMobile ? 12 : 16, 
                    left: isMobile ? 12 : 16,
                    background: T.hudBg,
                    border: `1.5px solid ${angleColor}44`,
                    borderRadius: isMobile ? 12 : 16, 
                    padding: isMobile ? '10px 14px' : '14px 20px',
                    textAlign: 'center', 
                    minWidth: isMobile ? 80 : 120, 
                    zIndex: 10,
                    backdropFilter: 'blur(10px)',
                  }}>
                    <div style={{
                      fontSize: isMobile ? 28 : (isMaximized ? 48 : 38),
                      fontWeight: 700,
                      fontFamily: "'JetBrains Mono', monospace",
                      color: angleColor, lineHeight: 1,
                      transition: 'color 0.3s',
                    }}>
                      {currentAngle !== null ? `${currentAngle}°` : '—'}
                    </div>
                    {!isMobile && (
                      <>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
                          Elbow Angle
                        </div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', marginTop: 3 }}>
                          Target: <strong style={{ color: 'rgba(255,255,255,0.4)' }}>{target}°</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 6 }}>
                          <span style={{ width: 5, height: 5, borderRadius: '50%', background: angleColor, animation: 'ms-pulse 1.5s infinite' }} />
                          <span style={{ fontSize: 10, fontWeight: 600, color: angleColor }}>
                            {currentAngle === null ? 'Detecting…'
                              : currentAngle >= target ? 'On Target'
                              : currentAngle >= target * 0.7 ? 'Close'
                              : 'Below Target'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Live feedback text */}
                {phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute',
                    bottom: isMobile ? 88 : 110,
                    left: isMobile ? 12 : 16,
                    right: isMobile ? 12 : 'auto',
                    background: 'rgba(15,23,42,0.85)',
                    border: `1px solid rgba(255,255,255,0.14)`, 
                    borderRadius: 16,
                    padding: isMobile ? '10px 14px' : '12px 16px',
                    zIndex: 10,
                    backdropFilter: 'blur(10px)',
                    maxWidth: isMaximized ? 'calc(100% - 32px)' : 320,
                  }}>
                    <div style={{
                      fontSize: isMobile ? 10 : 11,
                      fontWeight: 700,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      color: '#93C5FD',
                      marginBottom: 4,
                    }}>
                      Live Feedback
                    </div>
                    <div style={{
                      fontSize: isMobile ? 14 : 15,
                      fontWeight: 700,
                      color: '#fff',
                      lineHeight: 1.3,
                    }}>
                      {feedback}
                    </div>
                    {movementStage && (
                      <div style={{
                        display: 'flex', alignItems: 'center', gap: 6, marginTop: 7,
                        color: MOVEMENT_STAGES.find(item => item.id === movementStage)?.color || '#93C5FD',
                        fontSize: isMobile ? 10 : 11, fontWeight: 800,
                        letterSpacing: '0.08em', textTransform: 'uppercase',
                      }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
                        {MOVEMENT_STAGES.find(item => item.id === movementStage)?.label}
                      </div>
                    )}
                  </div>
                )}

                {/* Frames badge - mobile optimized */}
                {!isMaximized && phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute', 
                    bottom: isMobile ? 12 : 14, 
                    right: isMobile ? 12 : 14,
                    background: T.hudBg, border: `1px solid ${T.hudBorder}`,
                    borderRadius: 8, padding: isMobile ? '3px 10px' : '5px 12px',
                    fontSize: isMobile ? 10 : 11, 
                    color: 'rgba(255,255,255,0.4)',
                    zIndex: 10, backdropFilter: 'blur(8px)',
                  }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: 'rgba(255,255,255,0.6)' }}>
                      {liveAngles.length}
                    </span> {!isMobile && 'frames'}
                  </div>
                )}

                {/* Live stats bar (maximized) */}
                {isMaximized && phase === 'monitoring' && liveAngles.length > 5 && (() => {
                  const s = computeSessionStats(liveAngles.map(p => p.angle), target)
                  return (
                    <div style={{
                      position: 'absolute', bottom: 16, left: '50%',
                      transform: 'translateX(-50%)',
                      display: 'flex', gap: 8, zIndex: 10,
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      padding: '0 16px',
                    }}>
                      {[['Avg', `${s.avg}°`], ['Max', `${s.max}°`], ['Min', `${s.min}°`], ['Acc', `${s.accuracy}%`]].map(([l, v]) => (
                        <div key={l} style={{
                          background: T.hudBg, border: `1px solid ${T.hudBorder}`,
                          borderRadius: 10, padding: isMobile ? '6px 10px' : '8px 14px', 
                          textAlign: 'center',
                          backdropFilter: 'blur(10px)',
                        }}>
                          <div style={{ 
                            fontSize: isMobile ? 14 : 16, 
                            fontWeight: 700, 
                            fontFamily: "'JetBrains Mono', monospace", 
                            color: '#93C5FD' 
                          }}>{v}</div>
                          <div style={{ 
                            fontSize: isMobile ? 8 : 9, 
                            fontWeight: 600, 
                            letterSpacing: '0.1em', 
                            textTransform: 'uppercase', 
                            color: 'rgba(255,255,255,0.35)' 
                          }}>{l}</div>
                        </div>
                      ))}
                    </div>
                  )
                })()}

                {/* Timer badge (maximized) */}
                {isMaximized && phase === 'monitoring' && (
                  <div style={{
                    position: 'absolute', 
                    bottom: isMobile ? 12 : 16, 
                    right: isMobile ? 12 : 16, 
                    zIndex: 10,
                    background: T.hudBg, border: `1px solid ${T.hudBorder}`,
                    borderRadius: 14, padding: isMobile ? '8px 12px' : '10px 18px',
                    backdropFilter: 'blur(10px)',
                    display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 12,
                  }}>
                    <div style={{ position: 'relative', width: isMobile ? 40 : 52, height: isMobile ? 40 : 52 }}>
                      <svg width={isMobile ? 40 : 52} height={isMobile ? 40 : 52} style={{ transform: 'rotate(-90deg)' }}>
                        <circle 
                          cx={isMobile ? 20 : 26} 
                          cy={isMobile ? 20 : 26} 
                          r={isMobile ? 14 : 20} 
                          fill="none" 
                          stroke="rgba(255,255,255,0.1)" 
                          strokeWidth={isMobile ? 3 : 4} 
                        />
                        <circle
                          cx={isMobile ? 20 : 26}
                          cy={isMobile ? 20 : 26}
                          r={isMobile ? 14 : 20}
                          fill="none" stroke="#2563EB" 
                          strokeWidth={isMobile ? 3 : 4}
                          strokeDasharray={2 * Math.PI * (isMobile ? 14 : 20)}
                          strokeDashoffset={(2 * Math.PI * (isMobile ? 14 : 20)) - (2 * Math.PI * (isMobile ? 14 : 20) * timerPct / 100)}
                          strokeLinecap="round"
                          style={{ transition: 'stroke-dashoffset 1s linear' }}
                        />
                      </svg>
                      <div style={{
                        position: 'absolute', inset: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <span style={{ 
                          fontSize: isMobile ? 12 : 14, 
                          fontWeight: 700, 
                          fontFamily: "'JetBrains Mono', monospace", 
                          color: '#f1f5f9' 
                        }}>
                          {timeLeft}
                        </span>
                      </div>
                    </div>
                    {!isMobile && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)' }}>
                          Time Left
                        </div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', fontWeight: 500 }}>
                          {liveAngles.length} frames
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Angle progress bar (not maximized, monitoring) */}
              {!isMaximized && phase === 'monitoring' && currentAngle !== null && (
                <div style={{
                  padding: isMobile ? '10px 14px' : '12px 18px',
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                  background: 'rgba(0,0,0,0.25)',
                }}>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    fontSize: isMobile ? 9 : 10, 
                    color: 'rgba(255,255,255,0.3)', 
                    marginBottom: 5 
                  }}>
                    <span>Angle Progress</span>
                    <span style={{ fontWeight: 600, color: angleColor }}>
                      {currentAngle >= target ? 'On Target' : currentAngle >= target * 0.7 ? 'Close' : 'Below Target'}
                    </span>
                  </div>
                  <div style={{ height: isMobile ? 4 : 5, background: 'rgba(255,255,255,0.08)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', borderRadius: 99,
                      width: `${Math.min(100, (currentAngle / 180) * 100)}%`,
                      background: `linear-gradient(90deg, #2563EB, ${angleColor})`,
                      transition: 'width 0.3s ease',
                    }} />
                  </div>
                  {!isMobile && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'rgba(255,255,255,0.2)', marginTop: 4 }}>
                      <span>0°</span>
                      <span style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 600 }}>Target: {target}°</span>
                      <span>180°</span>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom bar (camera preview) */}
              {!isMaximized && phase === 'camera_preview' && !countdown && (
                <div style={{
                  padding: isMobile ? '12px 14px' : '14px 18px',
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                  background: 'rgba(0,0,0,0.25)',
                  display: 'flex', gap: 10, alignItems: 'center',
                  flexDirection: isMobile ? 'column' : 'row',
                }}>
                  <button
                    onClick={startCountdown}
                    style={{
                      flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: isMobile ? '12px 0' : '11px 0',
                      background: 'linear-gradient(135deg, #dc2626, #EF4444)',
                      color: '#fff', border: 'none', borderRadius: 10,
                      fontSize: isMobile ? 14 : 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                      boxShadow: '0 4px 16px rgba(239,68,68,0.4)',
                      width: isMobile ? '100%' : 'auto',
                    }}
                  >
                    <IconPlay size={isMobile ? 16 : 14} color="#fff" /> 
                    {isMobile ? 'Start Recording' : 'Start Recording'}
                  </button>
                  {/* Flip Camera button in bottom bar for mobile */}
                  {isMobile && (
                    <button
                      onClick={toggleCamera}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        padding: isMobile ? '12px 16px' : '11px 18px',
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 10,
                        fontSize: isMobile ? 12 : 13,
                        fontWeight: 600,
                        color: 'rgba(255,255,255,0.6)',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        width: isMobile ? '100%' : 'auto',
                      }}
                    >
                      <IconFlipCamera size={isMobile ? 16 : 14} color="currentColor" />
                      {isMobile ? 'Switch Camera' : 'Flip'}
                    </button>
                  )}
                  <button
                    onClick={cancelCamera}
                    style={{
                      padding: isMobile ? '12px 16px' : '11px 18px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 10, 
                      fontSize: isMobile ? 14 : 13, 
                      fontWeight: 600,
                      color: 'rgba(255,255,255,0.5)', 
                      cursor: 'pointer', 
                      fontFamily: 'inherit',
                      width: isMobile ? '100%' : 'auto',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* ── Right Column (Desktop only) ── */}
            {!isMaximized && !isMobile && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

                {/* Camera ready info */}
                {phase === 'camera_preview' && !countdown && (
                  <div style={{
                    background: 'rgba(37,99,235,0.06)',
                    border: '1px solid rgba(37,99,235,0.15)',
                    borderRadius: 14, padding: '20px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#34d399', boxShadow: '0 0 8px #34d399', animation: 'ms-pulse 2s infinite' }} />
                      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#34d399' }}>
                        Camera Ready
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                      Your camera is live. Position yourself so your full arm —{' '}
                      <strong style={{ color: 'var(--text-secondary)' }}>shoulder to wrist</strong>{' '}
                      — is visible in the frame.
                    </p>
                    <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {['Stand side-on to the camera', 'Keep arm visible from shoulder to wrist', 'Ensure good lighting'].map((tip, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                          <div style={{
                            width: 18, height: 18, borderRadius: 6,
                            background: 'rgba(37,99,235,0.1)', border: '1px solid rgba(37,99,235,0.2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                          }}>
                            <span style={{ fontSize: 9, fontWeight: 700, color: '#2563EB', fontFamily: 'monospace' }}>{i + 1}</span>
                          </div>
                          {tip}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Circular timer (monitoring) */}
                {phase === 'monitoring' && (
                  <div className="ms-section" style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
                    <p style={{ margin: 0 }} className="ms-label">Time Remaining</p>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="120" height="120" style={{ transform: 'rotate(-90deg)' }}>
                        <circle
                          cx="60" cy="60" r={r}
                          fill="none" stroke="var(--border-light)" strokeWidth="7"
                        />
                        <circle
                          cx="60" cy="60" r={r}
                          fill="none" stroke="#2563EB" strokeWidth="7"
                          strokeDasharray={circ}
                          strokeDashoffset={circ - (circ * timerPct / 100)}
                          strokeLinecap="round"
                          style={{
                            transition: 'stroke-dashoffset 1s linear',
                            filter: 'drop-shadow(0 0 6px #2563EB)',
                          }}
                        />
                      </svg>
                      <div style={{ position: 'absolute', textAlign: 'center' }}>
                        <div style={{
                          fontSize: 32, fontWeight: 700,
                          fontFamily: "'JetBrains Mono', monospace",
                          color: 'var(--text-primary)', lineHeight: 1,
                        }}>
                          {timeLeft}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.1em', marginTop: 2 }}>
                          SEC
                        </div>
                      </div>
                    </div>

                    {/* Live mini stats */}
                    {liveAngles.length > 5 && (() => {
                      const s = computeSessionStats(liveAngles.map(p => p.angle), target)
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, width: '100%' }}>
                          {[['Avg', `${s.avg}°`], ['Max', `${s.max}°`], ['Min', `${s.min}°`], ['Acc', `${s.accuracy}%`]].map(([l, v]) => (
                            <div key={l} style={{
                              background: T.stepBg, border: `1px solid ${T.stepBorder}`,
                              borderRadius: 10, padding: '10px 4px', textAlign: 'center',
                            }}>
                              <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: '#93C5FD' }}>
                                {v}
                              </div>
                              <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 2 }}>
                                {l}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    })()}
                  </div>
                )}

                {/* Live chart */}
                {phase === 'monitoring' && (
                  <div className="ms-section" style={{ padding: '18px 20px', flex: 1 }}>
                    <p style={{ margin: '0 0 12px' }} className="ms-label">Live Angle Feed</p>
                    <div style={{ height: 200 }}>
                      <Line data={chartData} options={chartOpts} />
                    </div>
                  </div>
                )}

                {/* Stop early */}
                {phase === 'monitoring' && (
                  <button
                    onClick={() => { clearInterval(timerRef.current); _finishSession() }}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: '11px 0',
                      background: 'var(--danger-bg)', border: '1px solid var(--danger-border)',
                      borderRadius: 10, fontSize: 13, fontWeight: 600,
                      color: 'var(--danger)', cursor: 'pointer', fontFamily: 'inherit',
                      transition: 'all 0.15s',
                    }}
                  >
                    <IconStop size={13} color="var(--danger)" /> Stop Recording Early
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Mobile Floating Action Bar ── */}
      {!isMaximized && isMobile && phase === 'monitoring' && (
        <div className="ms-mobile-fab">
          <button
            onClick={() => setShowMobileStats(!showMobileStats)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 14px',
              background: 'var(--bg-card2)',
              border: '1px solid var(--border-light)',
              borderRadius: 10,
              fontSize: 12, fontWeight: 600,
              color: 'var(--text-primary)',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {showMobileStats ? 'Hide Stats' : 'Show Stats'}
            <IconChevronDown 
              size={12} 
              color="var(--text-muted)" 
              style={{ transform: showMobileStats ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
            />
          </button>
          <button
            onClick={() => { clearInterval(timerRef.current); _finishSession() }}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 14px',
              background: 'var(--danger-bg)',
              border: '1px solid var(--danger-border)',
              borderRadius: 10,
              fontSize: 12, fontWeight: 600,
              color: 'var(--danger)',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <IconStop size={12} color="var(--danger)" /> Stop
          </button>
        </div>
      )}

      {/* ── Mobile Bottom Sheet for Stats ── */}
      {!isMaximized && isMobile && phase === 'monitoring' && showMobileStats && (
        <div className="ms-mobile-bottom-sheet">
          <div className="ms-mobile-bottom-sheet-close">
            <button
              onClick={() => setShowMobileStats(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <IconX size={20} />
            </button>
          </div>

          {/* Mini stats */}
          {liveAngles.length > 5 && (() => {
            const s = computeSessionStats(liveAngles.map(p => p.angle), target)
            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginBottom: 16 }}>
                {[['Avg', `${s.avg}°`], ['Max', `${s.max}°`], ['Min', `${s.min}°`], ['Acc', `${s.accuracy}%`]].map(([l, v]) => (
                  <div key={l} style={{
                    background: T.stepBg, border: `1px solid ${T.stepBorder}`,
                    borderRadius: 10, padding: '12px 4px', textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: '#93C5FD' }}>
                      {v}
                    </div>
                    <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 2 }}>
                      {l}
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}

          {/* Mobile chart */}
          <div style={{ height: 180 }}>
            <Line data={chartData} options={chartOpts} />
          </div>
        </div>
      )}

      {/* ════════════ COMPLETE ════════════ */}
      {phase === 'complete' && summary && (
        <div style={{ 
          maxWidth: 880, 
          margin: '0 auto', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: isMobile ? 16 : 20, 
          animation: 'ms-fadein 0.3s ease' 
        }}>

          {/* Header card */}
          <div className="ms-section" style={{ padding: isMobile ? '20px 16px' : '28px 32px', textAlign: 'center' }}>
            <div style={{
              width: isMobile ? 48 : 56, height: isMobile ? 48 : 56, borderRadius: '50%',
              background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
            }}>
              <svg width={isMobile ? 20 : 24} height={isMobile ? 20 : 24} viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h2 style={{ 
              margin: '0 0 4px', 
              fontSize: isMobile ? 20 : 24, 
              fontWeight: 700, 
              color: 'var(--text-primary)', 
              letterSpacing: '-0.02em' 
            }}>
              Session Complete
            </h2>
            <p style={{ margin: '0 0 14px', color: 'var(--text-muted)', fontSize: isMobile ? 12 : 13 }}>
              {DURATION}-second session · {summary.count} frames collected
            </p>
          </div>
          {/* Metrics grid - mobile: 2 columns, desktop: 3 */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)', 
            gap: isMobile ? 10 : 12 
          }}>
            {[
              ['Avg Angle', `${summary.avg}°`, true],
              ['Max Angle', `${summary.max}°`, false],
              ['Min Angle', `${summary.min}°`, false],
              ['Accuracy', `${summary.accuracy}%`, true],
              ['Consistency', `${summary.consistency}%`, false],
              ['Std Dev', `${summary.stdDev}°`, false],
            ].map(([l, v, a]) => (
              <MetricCard key={l} label={l} value={v} accent={a} />
            ))}
          </div>

          {/* Full session chart */}
          <div className="ms-section" style={{ padding: isMobile ? '16px' : '20px 24px' }}>
            <p style={{ margin: '0 0 14px' }} className="ms-label">Session Recording — Angle vs Time</p>
            <div style={{ height: isMobile ? 180 : 220 }}>
              <Line
                data={{
                  labels: summary.series.map(p => `${p.t}s`),
                  datasets: [
                    {
                      label: 'Elbow Angle',
                      data: summary.series.map(p => p.angle),
                      borderColor: '#2563EB',
                      backgroundColor: 'rgba(37,99,235,0.06)',
                      borderWidth: 2, pointRadius: 0, tension: 0.4, fill: true,
                    },
                    {
                      label: `Target (${target}°)`,
                      data: summary.series.map(() => target),
                      borderColor: T.chartGrid,
                      borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, fill: false,
                    },
                  ],
                }}
                options={{
                  ...chartOpts,
                  plugins: {
                    legend: {
                      labels: {
                        color: T.chartLegend,
                        font: { size: isMobile ? 9 : 11 },
                        boxWidth: isMobile ? 10 : 12,
                      }
                    },
                  },
                }}
              />
            </div>
          </div>

          {/* Actions */}
          <div style={{ 
            display: 'flex', 
            gap: isMobile ? 10 : 12, 
            flexWrap: 'wrap', 
            alignItems: 'center',
            flexDirection: isMobile ? 'column' : 'row',
          }}>
            <button
              onClick={reset}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                gap: 8,
                padding: isMobile ? '12px 18px' : '12px 22px',
                background: T.ghostBg, border: `1px solid ${T.ghostBorder}`,
                color: 'var(--text-secondary)', borderRadius: 12,
                fontSize: isMobile ? 14 : 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                width: isMobile ? '100%' : 'auto',
              }}
            >
              <IconRefresh size={isMobile ? 14 : 15} color="currentColor" /> New Session
            </button>
          </div>

        </div>
      )}

    </div>
  )
}