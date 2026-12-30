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
    <div className="min-h-dvh bg-stone-50">
      <header className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between">
        <Link to="/profile" className="flex items-center gap-3">
          <Avatar name={profile?.full_name} url={profile?.avatar_url} size="md" />
          <div>
            <p className="text-xs text-emerald-200">Welcome back</p>
            <h1 className="font-semibold">{profile?.full_name ?? 'Member'}</h1>
          </div>
        </Link>
        <button onClick={signOut} className="text-xs underline text-emerald-100">
          Sign out
        </button>
      </header>

      <main className="px-5 py-6 max-w-lg mx-auto">
        <div className="flex gap-3 mb-6">
          <Link
            to="/groups/new"
            className="flex-1 text-center rounded-lg bg-emerald-800 text-white text-sm font-medium py-2.5"
          >
            + Create group
          </Link>
          <Link
            to="/groups/join"
            className="flex-1 text-center rounded-lg border border-emerald-800 text-emerald-800 text-sm font-medium py-2.5"
          >
            Join with code
          </Link>
        </div>

        <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wide mb-3">
          Your groups
        </h2>

        {loading && <p className="text-sm text-stone-400">Loading…</p>}

        {!loading && groups.length === 0 && (
          <p className="text-sm text-stone-400">
            You're not in any groups yet. Create one or join with an invite code.
          </p>
        )}

        <ul className="space-y-2">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                to={`/groups/${g.id}`}
                className="block rounded-xl bg-white border border-stone-200 px-4 py-3 hover:border-emerald-700 transition"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-stone-900">{g.name}</span>
                  {g.isAdmin && (
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  {g.currency} {g.contribution_amount} · {g.frequency}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
