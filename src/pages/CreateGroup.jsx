import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
import { createGroup } from '../lib/groups'

const GROUP_TYPES = [
  {
    value: 'rotating',
    icon: 'cycle',
    title: 'Rotating (esusu / adashe / ajo)',
    blurb: 'Members take turns collecting the full pot each round, in an order the group agrees on.',
  },
  {
    value: 'pooled',
    icon: 'users',
    title: 'Pooled fund',
    blurb: 'Everyone just contributes toward a shared goal — no turns, no collector, just a running total.',
  },
]

export default function CreateGroup() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [groupType, setGroupType] = useState(null)
  const [form, setForm] = useState({
    name: '',
    contributionAmount: '',
    currency: 'NGN',
    frequency: 'monthly',
  })
  const [useFrequency, setUseFrequency] = useState(true)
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
        frequency: groupType === 'pooled' && !useFrequency ? null : form.frequency,
        userId: user.id,
        groupType,
      })
      navigate(`/groups/${group.id}`)
    } catch (err) {
      setError(err.message ?? 'Could not create group.')
    } finally {
      setLoading(false)
    }
  }

  if (!groupType) {
    return (
      <div className="min-h-dvh bg-paper px-5 py-6">
        <div className="max-w-lg mx-auto">
          <Link to="/" className="text-xs text-ink-soft underline">
            ← Cancel
          </Link>
          <h1 className="text-xl font-display text-ink mt-2 mb-1">What kind of group is this?</h1>
          <p className="text-sm text-ink-soft mb-6">
            This decides how the group works, so pick the one that matches what you're doing.
          </p>

          <div className="space-y-3">
            {GROUP_TYPES.map((t) => (
              <button
                key={t.value}
                onClick={() => setGroupType(t.value)}
                className="w-full text-left card-soft p-4 flex items-start gap-3 active:scale-[0.99] transition-transform"
              >
                <span className="icon-badge">
                  <Icon name={t.icon} className="w-5 h-5" />
                </span>
                <span>
                  <span className="block font-display text-base text-ink">{t.title}</span>
                  <span className="block text-sm text-ink-soft mt-0.5">{t.blurb}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-paper px-5 py-6">
      <div className="max-w-lg mx-auto">
        <button onClick={() => setGroupType(null)} className="text-xs text-ink-soft underline">
          ← Choose a different type
        </button>
        <h1 className="text-xl font-display text-ink mt-2 mb-1">Create a group</h1>
        <p className="text-sm text-ink-soft mb-6">
          You'll be the admin and first member. Add others once it's created, via the invite code.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 card-soft p-5">
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Group name</label>
            <input
              required
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="e.g. Family Adashe"
              className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">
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
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => update('currency', e.target.value)}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              >
                <option value="NGN">NGN</option>
                <option value="GHS">GHS</option>
                <option value="KES">KES</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-ink">Frequency</label>
              {groupType === 'pooled' && (
                <label className="flex items-center gap-1.5 text-xs text-ink-soft cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useFrequency}
                    onChange={(e) => setUseFrequency(e.target.checked)}
                    className="accent-forest"
                  />
                  Use a schedule
                </label>
              )}
            </div>
            {(groupType !== 'pooled' || useFrequency) ? (
              <select
                value={form.frequency}
                onChange={(e) => update('frequency', e.target.value)}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            ) : (
              <p className="text-xs text-ink-soft">
                No fixed schedule — members just contribute whenever they can.
              </p>
            )}
          </div>

          {error && <p className="text-sm text-rose">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-forest text-white font-medium py-2.5 text-sm disabled:opacity-60"
          >
            {loading ? 'Creating…' : 'Create group'}
          </button>
        </form>
      </div>
    </div>
  )
}
