import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { updateProfile } from '../lib/groups'

export default function Profile() {
  const { user, profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState(profile?.full_name ?? '')
  const [avatarFile, setAvatarFile] = useState(null)
  const [preview, setPreview] = useState(profile?.avatar_url ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function handleFileChange(e) {
    const file = e.target.files?.[0] ?? null
    setAvatarFile(file)
    if (file) setPreview(URL.createObjectURL(file))
  }

  async function handleSave(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await updateProfile({ userId: user.id, fullName, avatarFile })
      await refreshProfile()
      navigate('/')
    } catch (err) {
      setError(err.message ?? 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-dvh bg-stone-50 px-5 py-6">
      <div className="max-w-lg mx-auto">
        <Link to="/" className="text-xs text-stone-500 underline">
          ← Back
        </Link>
        <h1 className="text-xl font-semibold text-stone-900 mt-2 mb-1">Your profile</h1>
        <p className="text-sm text-stone-500 mb-6">
          Your name and photo are visible to people in your groups.
        </p>

        <form onSubmit={handleSave} className="space-y-5 bg-white border border-stone-200 rounded-2xl p-5">
          <div className="flex flex-col items-center gap-3">
            <div className="h-20 w-20 rounded-full bg-emerald-100 overflow-hidden flex items-center justify-center text-emerald-800 font-semibold text-2xl">
              {preview ? (
                <img src={preview} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                (profile?.full_name ?? '?').charAt(0).toUpperCase()
              )}
            </div>
            <label className="text-xs text-emerald-800 font-medium cursor-pointer">
              Change photo
              <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </label>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Full name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Phone number</label>
            <input
              disabled
              value={profile?.phone ?? ''}
              className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-400"
            />
            <p className="mt-1 text-xs text-stone-400">
              This is your verified sign-in number and can't be changed here.
            </p>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-emerald-800 text-white font-medium py-2.5 text-sm disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </div>
    </div>
  )
}
