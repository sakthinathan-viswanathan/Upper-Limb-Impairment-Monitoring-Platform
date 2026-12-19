/**
 * DoctorVerificationPanel.jsx — design-system tokens via panels.css
 * Face Image + Government ID + Medical Certificate -> AI Verification -> Identity Confirmed
 */

import { createElement, useState, useEffect, useCallback } from 'react'
import api from '../utils/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from './ToastProvider'
import {
  UploadCloud, User, IdCard, FileBadge2, BadgeCheck, Clock,
  CheckCircle2, XCircle, RefreshCw, Image as ImageIcon,
  Sparkles,
} from 'lucide-react'

function Badge({ label, variant = 'default' }) {
  const cls = ['panel-badge', `panel-badge--${variant === 'info' ? 'brand' : variant}`].join(' ')
  return <span className={cls}>{label}</span>
}

const STATUS_META = {
<<<<<<< HEAD
  not_submitted: { label: 'Not Submitted', variant: 'default', Icon: AlertCircle },
  pending:       { label: 'Waiting for Admin Verification', variant: 'warning', Icon: Clock },
  manual_review: { label: 'Under Review',  variant: 'warning', Icon: Clock       },
  auto_verified: { label: 'Waiting for Admin Verification', variant: 'warning', Icon: Clock },
  verified:      { label: 'Verified',      variant: 'success', Icon: BadgeCheck  },
=======
  pending:       { label: 'Pending',       variant: 'warning', Icon: Clock       },
  verified:      { label: 'Approved',     variant: 'success', Icon: BadgeCheck  },
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
  rejected:      { label: 'Rejected',      variant: 'danger',  Icon: XCircle     },
}

function FileDropField({ label, description, icon, file, onChange }) {
  return (
    <label className={`panel-drop${file ? ' panel-drop--filled' : ''}`}>
      <input
        type="file"
        accept="image/*"
        onChange={e => onChange(e.target.files?.[0] || null)}
        style={{ display: 'none' }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div className="panel-icon-box panel-icon-box--sm panel-icon-box--brand" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
          {createElement(icon, { size: 16, strokeWidth: 2 })}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{label}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{description}</div>
        </div>
        {file
          ? <CheckCircle2 size={16} color="var(--success)" strokeWidth={2} />
          : <UploadCloud size={16} color="var(--text-muted)" strokeWidth={2} />}
      </div>
      {file && (
        <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
          <ImageIcon size={11} strokeWidth={2} /> {file.name}
        </div>
      )}
    </label>
  )
}

export default function DoctorVerificationPanel() {
  const { setUser } = useAuth()
  const { showToast } = useToast()

  const [status,     setStatus]     = useState(null)
  const [loading,    setLoading]    = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [faceImage,     setFaceImage]     = useState(null)
  const [governmentId,  setGovernmentId]  = useState(null)
  const [medicalCert,   setMedicalCert]   = useState(null)
  const [uploadProgress, setUploadProgress] = useState(0)

  const loadStatus = useCallback(() => {
    setLoading(true)
    api.get('/doctors/verification-status')
      .then(r => {
        setStatus(r.data)
        if (typeof r.data.doctorVerified === 'boolean') {
          setUser(previous => {
            if (!previous) return previous
            const nextUser = { ...previous, verified: r.data.doctorVerified }
            localStorage.setItem('user', JSON.stringify(nextUser))
            return nextUser
          })
        }
      })
      .catch(() => setStatus({ status: 'not_submitted' }))
      .finally(() => setLoading(false))
  }, [setUser])

  useEffect(() => { loadStatus() }, [loadStatus])

  const canSubmit = faceImage && governmentId && medicalCert && !submitting

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setUploadProgress(10)
    try {
      const form = new FormData()
      form.append('face_image', faceImage)
      form.append('government_id', governmentId)
      form.append('medical_certificate', medicalCert)

      setUploadProgress(35)
      const res = await api.post('/doctors/verify-certificate', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      setUploadProgress(100)
      setStatus(res.data)
      if (typeof res.data.doctorVerified === 'boolean') {
        setUser(previous => {
          if (!previous) return previous
          const nextUser = { ...previous, verified: res.data.doctorVerified }
          localStorage.setItem('user', JSON.stringify(nextUser))
          return nextUser
        })
      }
      setFaceImage(null); setGovernmentId(null); setMedicalCert(null)

      showToast({
        type: 'doctor_request',
        title: 'Submitted for Review',
<<<<<<< HEAD
        message: 'Your documents were uploaded. Waiting for admin verification.',
=======
        message: 'Your documents are pending admin review.',
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
      })
    } catch (e) {
      showToast({
        type: 'error', title: 'Submission Failed',
        message: e.response?.data?.message || 'Could not submit verification documents.',
      })
    } finally {
      setSubmitting(false)
      setUploadProgress(0)
    }
  }

  if (loading) {
    return (
      <div className="panel-card panel-empty">
        <RefreshCw size={18} className="panel-empty__icon" />
        <div>Loading verification status…</div>
      </div>
    )
  }

  const hasSubmission = status?.status && status.status !== 'not_submitted'
  const meta = STATUS_META[status?.status] || STATUS_META.pending
  const StatusIcon = meta.Icon
  const canResubmit = ['not_submitted', 'rejected'].includes(status?.status)
  const iconTone = meta.variant === 'success' ? 'success' : meta.variant === 'danger' ? 'danger' : meta.variant === 'default' ? 'brand' : 'warning'

  return (
    <div className="panel-stack">

      {hasSubmission && <div className="panel-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className={`panel-icon-box panel-icon-box--${iconTone}`}>
            <StatusIcon size={18} strokeWidth={2} />
          </div>
          <div style={{ flex: 1 }}>
            <div className="panel-section-title" style={{ marginBottom: 3 }}>
              Verification Status
            </div>
            <Badge label={meta.label} variant={meta.variant} />
          </div>
          {status?.status !== 'not_submitted' && (
            <button type="button" onClick={loadStatus} className="panel-btn">
              <RefreshCw size={12} strokeWidth={2} /> Refresh
            </button>
          )}
        </div>

        {status?.status === 'pending' && (
          <div className="panel-note panel-note--brand" style={{ marginTop: 14 }}>
            Your documents have been uploaded. Waiting for admin verification.
          </div>
        )}

        {status?.status !== 'not_submitted' && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-light)' }}>
            {status?.status === 'rejected' && status?.reviewNotes && (
              <div className="panel-note panel-note--danger">
                <strong>Reviewer note:</strong> {status.reviewNotes}
              </div>
            )}
          </div>
        )}
      </div>}

      {canResubmit && (
        <div className="panel-card">
          <div className="panel-section-title">
            {status?.status === 'rejected' ? 'Resubmit Documents' : 'Submit Verification Documents'}
          </div>
          <p className="panel-section-desc">
            Upload a clear selfie, a government-issued ID, and your medical certificate.
            An administrator will review your documents before your profile is available
            for patients to select.
          </p>

          <div className="panel-drop-grid">
            <FileDropField
              label="Face Image" description="A clear selfie" icon={User}
              file={faceImage} onChange={setFaceImage}
            />
            <FileDropField
              label="Government ID" description="Passport, license, etc." icon={IdCard}
              file={governmentId} onChange={setGovernmentId}
            />
            <FileDropField
              label="Medical Certificate" description="Your registration cert" icon={FileBadge2}
              file={medicalCert} onChange={setMedicalCert}
            />
          </div>

          {submitting && (
            <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                <span><Sparkles size={12} strokeWidth={2} style={{ display: 'inline-block', marginRight: 4 }} /> Analyzing documents…</span>
                <span>{uploadProgress}%</span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-card2)', overflow: 'hidden' }}>
                <div style={{ width: `${uploadProgress}%`, height: '100%', background: 'linear-gradient(90deg, var(--brand), var(--success))', transition: 'width 0.2s ease' }} />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="panel-btn panel-btn--primary panel-btn--block"
          >
            <UploadCloud size={14} strokeWidth={2} />
            {submitting ? 'Uploading…' : 'Submit for Verification'}
          </button>
        </div>
      )}
    </div>
  )
}
