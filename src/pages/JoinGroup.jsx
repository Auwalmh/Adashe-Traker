import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { joinGroupByCode } from '../lib/groups'

export default function JoinGroup() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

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
        <h1 className="text-xl font-semibold text-stone-900 mb-1">Join a group</h1>
        <p className="text-sm text-stone-500 mb-6">
          Ask the group admin for the invite code and enter it below.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 bg-white border border-stone-200 rounded-2xl p-5">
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
  )
}
