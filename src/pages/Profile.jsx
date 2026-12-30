import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { updateProfile } from '../lib/groups'
import { signOut } from '../lib/auth'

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
    <div className="min-h-dvh bg-paper px-5 py-6">
      <div className="max-w-lg mx-auto">
        <Link to="/" className="text-xs text-ink-soft underline">
          ← Back
        </Link>
        <h1 className="text-xl font-display text-ink mt-2 mb-1">Your profile</h1>
        <p className="text-sm text-ink-soft mb-6">
          Your name and photo are visible to people in your groups.
        </p>

        <form onSubmit={handleSave} className="space-y-5 bg-paper border border-ink/10 rounded-2xl p-5">
          <div className="flex flex-col items-center gap-3">
            <div className="h-20 w-20 rounded-full bg-forest-soft overflow-hidden flex items-center justify-center text-forest font-semibold text-2xl">
              {preview ? (
                <img src={preview} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                (profile?.full_name ?? '?').charAt(0).toUpperCase()
              )}
            </div>
            <label className="text-xs text-forest font-medium cursor-pointer">
              Change photo
              <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </label>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink mb-1">Full name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink mb-1">Phone number</label>
            <input
              disabled
              value={profile?.phone ?? ''}
              className="w-full rounded-lg border border-ink/10 bg-paper px-3 py-2 text-sm text-ink-soft"
            />
            <p className="mt-1 text-xs text-ink-soft">
              This is your verified sign-in number and can't be changed here.
            </p>
          </div>

          {error && <p className="text-sm text-rose">{error}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-forest text-white font-medium py-2.5 text-sm disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <button
          onClick={signOut}
          className="w-full mt-4 rounded-lg border border-ink/10 text-rose text-sm font-medium py-2.5"
        >
          Sign out
        </button>
      </div>
    </div>
  )
}
