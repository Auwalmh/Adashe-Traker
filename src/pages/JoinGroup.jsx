import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import jsQR from 'jsqr'
import { useAuth } from '../context/AuthContext'
import { joinGroupByCode } from '../lib/groups'

function extractCode(scannedText) {
  const marker = '/join/'
  const idx = scannedText.indexOf(marker)
  if (idx === -1) return scannedText.trim()
  return scannedText.slice(idx + marker.length).split(/[/?#]/)[0].trim()
}

export default function JoinGroup() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { code: codeFromLink } = useParams()
  const [code, setCode] = useState(codeFromLink ?? '')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [scanning, setScanning] = useState(false)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(null)

  useEffect(() => {
    return () => stopScan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function startScan() {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setScanning(true)
      tick()
    } catch {
      setError('Could not access the camera. You can still type the code instead.')
    }
  }

  function stopScan() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setScanning(false)
  }

  function tick() {
    const video = videoRef.current
    if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
      rafRef.current = requestAnimationFrame(tick)
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const result = jsQR(imageData.data, imageData.width, imageData.height)
    if (result) {
      setCode(extractCode(result.data))
      stopScan()
      return
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const group = await joinGroupByCode({ inviteCode: code, userId: user.id })
      navigate(`/groups/${group.id}`)
    } catch (err) {
      setError(err.message ?? 'Could not join that group.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh bg-stone-50 px-5 py-6">
      <div className="max-w-lg mx-auto">
        <Link to="/" className="text-xs text-stone-500 underline">
          ← Cancel
        </Link>
        <h1 className="text-xl font-semibold text-stone-900 mt-2 mb-1">Join a group</h1>
        <p className="text-sm text-stone-500 mb-6">
          Ask the group admin for the invite code, scan their QR code, or open their invite link.
        </p>

        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
          {!scanning && (
            <button
              type="button"
              onClick={startScan}
              className="w-full rounded-lg border border-emerald-800 text-emerald-800 text-sm font-medium py-2.5"
            >
              Scan QR code
            </button>
          )}

          {scanning && (
            <div className="space-y-2">
              <video ref={videoRef} className="w-full rounded-lg bg-black" muted playsInline />
              <button
                type="button"
                onClick={stopScan}
                className="w-full rounded-lg border border-stone-300 text-stone-600 text-xs font-medium py-2"
              >
                Cancel scan
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Invite code</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. a1b2c3d4"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-800 text-white font-medium py-2.5 text-sm disabled:opacity-60"
            >
              {loading ? 'Joining…' : 'Join group'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
