import { useState } from 'react'
import { api } from '../../api/client'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useToast } from '../ui/Toast'

/**
 * Confirmation dialog for deleting one analysis. Calls onDeleted(uid) after
 * the server confirms; the dialog stays open with the error if it refuses.
 */
export default function DeleteAnalysisDialog({ analysisId, onClose, onDeleted }) {
  const toast = useToast()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)

  const close = () => {
    if (deleting) return
    setError(null)
    onClose()
  }

  const confirm = async () => {
    setDeleting(true)
    setError(null)
    try {
      await api.del(`/analyses/${analysisId}`)
      toast.success(`${analysisId} was deleted.`, { title: 'Analysis deleted' })
      onDeleted(analysisId)
    } catch (err) {
      // Already gone (deleted in another tab) counts as done.
      if (err.status === 404) {
        onDeleted(analysisId)
      } else {
        setError(err.message)
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Modal
      open={Boolean(analysisId)}
      onClose={close}
      title="Delete this analysis?"
      subtitle={analysisId}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" icon="trash" onClick={confirm} loading={deleting}>
            Delete
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-secondary">
        Its results, change regions and images are removed for good. This can't be undone.
      </p>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Modal>
  )
}
