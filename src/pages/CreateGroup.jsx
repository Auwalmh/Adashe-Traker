import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { createGroup } from '../lib/groups'

export default function CreateGroup() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    name: '',
    contributionAmount: '',
    currency: 'NGN',
    frequency: 'monthly',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const group = await createGroup({
        name: form.name,
        contributionAmount: Number(form.contributionAmount),
        currency: form.currency,
        frequency: form.frequency,
        userId: user.id,
      })
      navigate(`/groups/${group.id}`)
    } catch (err) {
      setError(err.message ?? 'Could not create group.')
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
        <h1 className="text-xl font-semibold text-stone-900 mt-2 mb-1">Create a group</h1>
        <p className="text-sm text-stone-500 mb-6">
          You'll be the admin and first member. Add others once it's created, via the invite code.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 bg-white border border-stone-200 rounded-2xl p-5">
          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Group name</label>
            <input
              required
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="e.g. Family Adashe"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                Contribution amount
              </label>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={form.contributionAmount}
                onChange={(e) => update('contributionAmount', e.target.value)}
                placeholder="5000"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => update('currency', e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="NGN">NGN</option>
                <option value="GHS">GHS</option>
                <option value="KES">KES</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Frequency</label>
            <select
              value={form.frequency}
              onChange={(e) => update('frequency', e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-800 text-white font-medium py-2.5 text-sm disabled:opacity-60"
          >
            {loading ? 'Creating…' : 'Create group'}
          </button>
        </form>
      </div>
    </div>
  )
}
