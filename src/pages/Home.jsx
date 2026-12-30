import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { fetchMyGroups } from '../lib/groups'
import { signOut } from '../lib/auth'
import Avatar from '../components/Avatar'

export default function Home() {
  const { user, profile } = useAuth()
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return
    fetchMyGroups(user.id)
      .then(setGroups)
      .finally(() => setLoading(false))
  }, [user])

  return (
    <div className="min-h-dvh bg-paper">
      <header className="bg-forest-dark text-white px-5 py-4 flex items-center justify-between">
        <Link to="/profile" className="flex items-center gap-3">
          <Avatar name={profile?.full_name} url={profile?.avatar_url} size="md" />
          <div>
            <p className="text-xs text-paper/70">Welcome back</p>
            <h1 className="font-display text-base">{profile?.full_name ?? 'Member'}</h1>
          </div>
        </Link>
        <button onClick={signOut} className="text-xs underline text-paper/80">
          Sign out
        </button>
      </header>

      <main className="px-5 py-6 max-w-lg mx-auto">
        <div className="flex gap-3 mb-6">
          <Link
            to="/groups/new"
            className="flex-1 text-center rounded-lg bg-forest text-white text-sm font-medium py-2.5"
          >
            + Create group
          </Link>
          <Link
            to="/groups/join"
            className="flex-1 text-center rounded-lg border border-forest text-forest text-sm font-medium py-2.5"
          >
            Join with code
          </Link>
        </div>

        <h2 className="text-base font-display text-ink mb-3">
          Your groups
        </h2>

        {loading && <p className="text-sm text-ink-soft">Loading…</p>}

        {!loading && groups.length === 0 && (
          <p className="text-sm text-ink-soft">
            You're not in any groups yet. Create one or join with an invite code.
          </p>
        )}

        <ul className="space-y-2">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                to={`/groups/${g.id}`}
                className="block rounded-xl bg-paper border border-ink/10 px-4 py-3 hover:border-forest transition"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink">{g.name}</span>
                  {g.isAdmin && (
                    <span className="text-[11px] font-semibold text-forest bg-forest-soft px-2 py-0.5 rounded-full">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink-soft tabular-amount mt-0.5">
                  {g.currency} {Number(g.contribution_amount).toLocaleString()} per member, {g.frequency}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
