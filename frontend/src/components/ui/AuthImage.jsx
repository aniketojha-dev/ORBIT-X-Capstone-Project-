import { useEffect, useState } from 'react'
import { api } from '../../api/client'

/**
 * An output image that needs the signed-in user's token. Shows a soft
 * placeholder while loading and a short note if it can't be fetched.
 */
export default function AuthImage({ path, alt, className = '', imgClassName = '' }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!path) return undefined
    let cancelled = false
    let created = null
    setUrl(null)
    setFailed(false)
    api
      .image(path)
      .then((u) => {
        created = u
        if (!cancelled) setUrl(u)
        else URL.revokeObjectURL(u)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [path])

  return (
    <div className={`relative overflow-hidden rounded-xl neu-inset ${className}`}>
      {url ? (
        <img src={url} alt={alt} className={`w-full h-full object-cover ${imgClassName}`} />
      ) : (
        <div
          className={`absolute inset-0 flex items-center justify-center text-xs text-muted ${failed ? '' : 'animate-pulse'}`}
          role={failed ? 'note' : undefined}
        >
          {failed ? 'Image unavailable' : 'Loading image…'}
        </div>
      )}
    </div>
  )
}
