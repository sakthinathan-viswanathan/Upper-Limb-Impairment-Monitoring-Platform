/**
 * AdminVerificationsPanel.jsx — design-system tokens via panels.css
 */

import { useState, useEffect, useCallback } from 'react'
import api from '../utils/api'
import { useToast } from './ToastProvider'
import {
<<<<<<< HEAD
  RefreshCw, CheckCircle2, XCircle, User, Mail,
  BadgeCheck, FileText,
=======
  RefreshCw, CheckCircle2, XCircle, User, Mail, ShieldCheck,
  BadgeCheck, ChevronDown, FileCheck2, ScanLine,
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
} from 'lucide-react'

function Badge({ label, variant = 'default' }) {
  const mapped = variant === 'info' ? 'brand' : variant
  return <span className={`panel-badge panel-badge--${mapped}`}>{label}</span>
}

function StatusFilter({ active, label, count, tone, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`verification-filter verification-filter--${tone}${active ? ' is-active' : ''}`}>
      <span className="verification-filter__dot" />
      <span>{label}</span>
      <strong>{count}</strong>
    </button>
  )
}

const STATUS_META = {
<<<<<<< HEAD
  pending:       { label: 'Waiting for Review', variant: 'warning' },
  manual_review: { label: 'Needs Review',  variant: 'warning' },
  auto_verified: { label: 'AI Verified',   variant: 'info'    },
  verified:      { label: 'Verified',      variant: 'success' },
=======
  pending:       { label: 'Pending',       variant: 'warning' },
  verified:      { label: 'Approved',      variant: 'success' },
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
  rejected:      { label: 'Rejected',      variant: 'danger'  },
}

const FILTERS = [
<<<<<<< HEAD
  { key: 'pending',      label: 'Waiting for Review' },
  { key: 'manual_review', label: 'Needs Review' },
  { key: 'auto_verified', label: 'AI Verified' },
=======
  { key: 'pending',       label: 'Pending' },
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
  { key: 'verified',      label: 'Approved' },
  { key: 'rejected',      label: 'Rejected' },
  { key: '',              label: 'All' },
]

function DetailRow({ label, value }) {
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
      <span style={{ color: 'var(--text-muted)', minWidth: 140, flexShrink: 0 }}>{label}</span>
      <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{value ?? '—'}</span>
    </div>
  )
}

function VerificationDocuments({ verificationId }) {
  const [documents, setDocuments] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrls = []
    const documentTypes = [
      { key: 'face', label: 'Face Image' },
      { key: 'government-id', label: 'Government ID' },
      { key: 'medical-certificate', label: 'Medical Certificate' },
    ]

    Promise.all(documentTypes.map(document =>
      api.get(`/admin/verifications/${verificationId}/documents/${document.key}`, {
        responseType: 'blob',
      })
    )).then(responses => {
      const previews = responses.map((response, index) => ({
        ...documentTypes[index],
        url: URL.createObjectURL(response.data),
      }))
      objectUrls = previews.map(document => document.url)
      if (active) setDocuments(previews)
      else objectUrls.forEach(URL.revokeObjectURL)
    }).catch(() => {
      if (active) setError('Could not load one or more verification documents.')
    })

    return () => {
      active = false
      objectUrls.forEach(URL.revokeObjectURL)
    }
  }, [verificationId])

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 13, fontWeight: 700 }}>
        <FileText size={14} /> Uploaded Documents
      </div>
      {error ? (
        <div className="panel-note panel-note--danger">{error}</div>
      ) : documents.length === 0 ? (
        <div className="panel-note">Loading documents…</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          {documents.map(document => (
            <a key={document.key} href={document.url} target="_blank" rel="noreferrer"
              style={{ display: 'block', color: 'var(--text-primary)', fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>
              <img src={document.url} alt={document.label}
                style={{ display: 'block', width: '100%', height: 180, objectFit: 'contain', background: 'var(--bg-card2)', borderRadius: 8, marginBottom: 5 }} />
              {document.label} — open full size
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

function VerificationRow({ v, onReview, expanded, onToggle, acting }) {
  const meta = STATUS_META[v.status] || STATUS_META.pending
<<<<<<< HEAD
  const canReview = ['pending', 'manual_review', 'auto_verified'].includes(v.status)
=======
  const canReview = v.status === 'pending'
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
  const initials = (v.doctorName || '').split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()

  return (
    <div className={`verification-row${expanded ? ' is-expanded' : ''}`}>
      <div className="verification-row__main" onClick={onToggle} role="button" tabIndex={0}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onToggle() }}>
        <div className="verification-row__avatar">
          {initials || <User size={14} color="var(--text-inverse)" />}
        </div>
        <div className="verification-row__identity">
          <div className="verification-row__name">{v.doctorName}</div>
          <div className="verification-row__email">
            <Mail size={10} strokeWidth={2} /> {v.doctorEmail}
          </div>
        </div>
        <div className="verification-row__score">
          <span>AI score</span>
          {v.overallScore != null ? `${v.overallScore}/100` : '—'}
        </div>
        <Badge label={meta.label} variant={meta.variant} />
        <ChevronDown className="verification-row__chevron" size={17} />
      </div>

      {expanded && (
<<<<<<< HEAD
        <div className="panel-row__detail">
          <VerificationDocuments verificationId={v.id} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
=======
        <div className="verification-row__detail">
          <div className="verification-evidence__header">
            <div><FileCheck2 size={16} /> Automated evidence</div>
            <span>Submitted {v.createdAt ? new Date(v.createdAt).toLocaleDateString() : 'recently'}</span>
          </div>
          <div className="verification-evidence__grid">
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
            <DetailRow label="ID Name (OCR)"       value={v.extractedIdName} />
            <DetailRow label="ID Number (OCR)"     value={v.extractedIdNumber} />
            <DetailRow label="Cert Name (OCR)"     value={v.extractedCertName} />
            <DetailRow label="Registration No."    value={v.extractedRegistrationNumber} />
            <DetailRow label="Issuing Authority"   value={v.extractedIssuingAuthority} />
            <DetailRow label="Face Match"          value={v.faceMatchScore != null ? `${Math.round(v.faceMatchScore * 100)}%` : '—'} />
            <DetailRow label="Name Match"          value={v.nameMatchScore != null ? `${Math.round(v.nameMatchScore * 100)}%` : '—'} />
          </div>

          {v.aiNotes && (() => {
            try {
              const parsed = JSON.parse(v.aiNotes)
              return (
                <div className="verification-ai-note">
                  <div className="verification-ai-note__label"><ScanLine size={14} /> AI notes</div>
                  <div><strong>Summary:</strong> {parsed.summary}</div>
                  {parsed.reasons?.length > 0 && (
                      <div className="verification-ai-note__reasons">
                      {parsed.reasons.slice(0, 4).map((reason, idx) => (
                        <span key={idx}>
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}
                  {parsed.extracted_fields && (
                    <div className="verification-ai-note__extracted">
                      Extracted: {Object.entries(parsed.extracted_fields).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`).join(' • ')}
                    </div>
                  )}
                </div>
              )
            } catch {
              return <div className="verification-ai-note">{v.aiNotes}</div>
            }
          })()}

          {canReview && (
            <div className="verification-row__actions">
              <button
                type="button"
                disabled={!!acting}
                onClick={() => onReview(v.id, 'verified')}
                className="panel-btn panel-btn--success"
              >
                <CheckCircle2 size={14} strokeWidth={2.5} /> Approve doctor
              </button>
              <button
                type="button"
                disabled={!!acting}
                onClick={() => onReview(v.id, 'rejected')}
                className="panel-btn panel-btn--danger-outline"
              >
                <XCircle size={14} strokeWidth={2.5} /> Reject submission
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function AdminVerificationsPanel() {
  const { showToast } = useToast()

  const [filter,   setFilter]   = useState('pending')
  const [items,    setItems]    = useState([])
  const [loading,  setLoading]  = useState(true)
  const [expanded, setExpanded] = useState(null)
  const [acting,   setActing]   = useState(null)
  const [counts,   setCounts]   = useState({ pending: 0, verified: 0, rejected: 0 })

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      api.get('/admin/verifications', { params: filter ? { status: filter } : {} }),
      api.get('/admin/verifications'),
    ])
      .then(([filtered, all]) => {
        setItems(filtered.data.verifications || [])
        const allItems = all.data.verifications || []
        setCounts({
          pending: allItems.filter(item => item.status === 'pending').length,
          verified: allItems.filter(item => item.status === 'verified').length,
          rejected: allItems.filter(item => item.status === 'rejected').length,
        })
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }, [filter])

  useEffect(() => { load() }, [load])

  const handleReview = async (id, decision) => {
    setActing(id)
    try {
      await api.post(`/admin/verifications/${id}/review`, { decision, notes: '' })
      showToast({
        type: decision === 'verified' ? 'request_accepted' : 'request_declined',
        title: decision === 'verified' ? 'Doctor Verified' : 'Verification Rejected',
        message: decision === 'verified' ? 'The doctor has been marked as verified.' : 'The doctor has been notified.',
      })
      setItems(prev => prev.filter(v => v.id !== id))
      setExpanded(null)
    } catch (e) {
      showToast({ type: 'error', title: 'Error', message: e.response?.data?.message || 'Failed to save review.' })
    } finally {
      setActing(null)
    }
  }

  return (
<<<<<<< HEAD
    <div className="panel-stack">
      <div className="panel-header">
        <h1 className="panel-title">Doctor Verifications</h1>
        <p className="panel-subtitle">
          View uploaded documents and manually approve or reject doctor verification requests
        </p>
      </div>

      <div className="panel-filters">
        {FILTERS.map(f => (
          <button
            type="button"
            key={f.key || 'all'}
            onClick={() => setFilter(f.key)}
            className={`panel-btn panel-btn--pill${filter === f.key ? ' panel-btn--active' : ''}`}
          >
            {f.label}
          </button>
        ))}
        <button type="button" onClick={load} className="panel-btn panel-filters__spacer">
          <RefreshCw size={12} strokeWidth={2} /> Refresh
=======
    <div className="panel-stack verification-console">
      <div className="verification-hero">
        <div className="verification-hero__icon"><ShieldCheck size={25} /></div>
        <div className="verification-hero__copy">
          <div className="verification-hero__eyebrow">Credential operations</div>
          <h1>Doctor Verifications</h1>
          <p>Review identity evidence and decide who can provide care on the platform.</p>
        </div>
        <button type="button" onClick={load} className="verification-refresh">
          <RefreshCw size={15} /> Refresh queue
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
        </button>
      </div>

      <div className="verification-summary">
        <div className="verification-summary__intro"><span>Review queue</span><strong>Admin decisions</strong></div>
        {FILTERS.slice(0, 3).map(f => (
          <StatusFilter key={f.key} active={filter === f.key} label={f.label} count={counts[f.key] ?? '—'} tone={f.key === 'pending' ? 'pending' : f.key === 'verified' ? 'approved' : 'rejected'} onClick={() => setFilter(f.key)} />
        ))}
      </div>

      <div className="verification-list-card">
        <div className="verification-list-card__head">
          <div><h2>{FILTERS.find(f => f.key === filter)?.label || 'All'} submissions</h2><p>Expand a submission to inspect its evidence and make a decision.</p></div>
          <Badge label={`${items.length} shown`} variant="info" />
        </div>
        {loading ? (
          <div className="verification-empty">
            <RefreshCw size={20} className="panel-empty__icon" />
            <div>Loading…</div>
          </div>
        ) : items.length === 0 ? (
          <div className="verification-empty">
            <BadgeCheck size={28} />
            <strong>No submissions here</strong>
            <span>New doctor document uploads will appear in the Pending queue.</span>
          </div>
        ) : (
          items.map(v => (
            <VerificationRow
              key={v.id}
              v={v}
              expanded={expanded === v.id}
              onToggle={() => setExpanded(expanded === v.id ? null : v.id)}
              onReview={handleReview}
              acting={acting === v.id}
            />
          ))
        )}
      </div>
    </div>
  )
}
