import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { fetchCycles } from '../lib/groups'

export default function GroupHistory() {
  const { groupId } = useParams()
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    fetchCycles(groupId)
      .then(setHistory)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [groupId])

  return (
    <div className="min-h-dvh bg-paper px-5 py-6 pb-16">
      <div className="max-w-lg mx-auto">
        <Link to={`/groups/${groupId}`} className="text-xs text-ink-soft underline">
          ← Back to group
        </Link>
        <div className="flex items-center gap-2.5 mt-2 mb-4">
          <span className="icon-badge sm">
            <Icon name="history" className="w-4 h-4" />
          </span>
          <h1 className="font-display text-xl text-ink">History</h1>
        </div>

        {loading && <p className="text-sm text-ink-soft">Loading…</p>}
        {error && <p className="text-sm text-rose">{error}</p>}
        {!loading && history.length === 0 && <p className="text-sm text-ink-soft">No past cycles yet.</p>}

        <ul className="space-y-1.5">
          {history.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between card-soft px-3 py-2 text-sm"
            >
              <span>
                Cycle #{c.cycle_number} — {c.group_members?.profiles?.full_name ?? '—'}
              </span>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                  c.status === 'completed'
                    ? 'bg-forest-soft text-forest'
                    : c.status === 'disputed'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-paper-dim text-ink-soft'
                }`}
              >
                {c.status}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
