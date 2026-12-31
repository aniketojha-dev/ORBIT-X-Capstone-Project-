import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import Card from '../ui/Card'
import Button from '../ui/Button'
import Modal from '../ui/Modal'
import { Field, TextInput } from '../ui/Field'
import { useToast } from '../ui/Toast'

const fieldError = (err, name) => err?.fields?.find((f) => f.field === name)?.message

function ChangePasswordForm() {
  const { changePassword } = useAuth()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const mismatch = confirm.length > 0 && next !== confirm
  const canSave = current && next.length >= 8 && next === confirm && !saving

  const submit = async (e) => {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      toast.success('Other devices were signed out.', { title: 'Password changed' })
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Current password" required>
        <TextInput
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          invalid={error?.code === 'WRONG_PASSWORD'}
        />
      </Field>
      <Field
        label="New password"
        hint="At least 8 characters, mixing letters with numbers or symbols."
        error={fieldError(error, 'new_password')}
        required
      >
        <TextInput
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </Field>
      <Field label="Repeat new password" error={mismatch ? "The passwords don't match." : null} required>
        <TextInput
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          invalid={mismatch}
        />
      </Field>
      {error && !fieldError(error, 'new_password') && <p className="text-sm text-danger">{error.message}</p>}
      <Button type="submit" icon="check" loading={saving} disabled={!canSave}>
        Change password
      </Button>
    </form>
  )
}

function DeleteAccountDialog({ open, onClose }) {
  const { deleteAccount } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)

  const close = () => {
    if (deleting) return
    setPassword('')
    setError(null)
    onClose()
  }

  const confirm = async (e) => {
    e?.preventDefault()
    if (!password || deleting) return
    setDeleting(true)
    setError(null)
    try {
      await deleteAccount(password)
      toast.success('Your account and all its analyses were deleted.', { title: 'Account deleted' })
      navigate('/login', { replace: true })
    } catch (err) {
      setError(err.message)
      setDeleting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete your account?"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" icon="trash" onClick={confirm} loading={deleting} disabled={!password}>
            Delete account
          </Button>
        </>
      }
    >
      <form onSubmit={confirm} className="space-y-4">
        <p className="text-sm text-ink-secondary">
          Your account, every analysis, and all result images are removed for good. This can't be undone.
        </p>
        <Field label="Enter your password to confirm" required>
          <TextInput
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </form>
    </Modal>
  )
}

export default function SecurityCard() {
  const { logoutAll } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [signingOut, setSigningOut] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const signOutEverywhere = async () => {
    setSigningOut(true)
    try {
      await logoutAll()
      navigate('/login', { replace: true })
    } catch (err) {
      toast.error(err.message, { title: "Couldn't sign out other devices" })
      setSigningOut(false)
    }
  }

  return (
    <>
      <Card title="Password" subtitle="Changing it signs you out on every other device.">
        <ChangePasswordForm />
      </Card>

      <Card title="Sessions and data">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">Sign out everywhere</div>
              <p className="text-xs text-muted">Ends every session, including this one. Use it if you lost a device.</p>
            </div>
            <Button variant="secondary" icon="logout" onClick={signOutEverywhere} loading={signingOut}>
              Sign out everywhere
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">Delete account</div>
              <p className="text-xs text-muted">Removes your account, analyses and images for good.</p>
            </div>
            <Button variant="danger" icon="trash" onClick={() => setDeleteOpen(true)}>
              Delete account
            </Button>
          </div>
        </div>
      </Card>
      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </>
  )
}
