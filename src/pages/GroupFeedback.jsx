import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
import { fetchGroupDetail, fetchFeedback, submitFeedback } from '../lib/groups'

export default function GroupFeedback() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [members, setMembers] = useState([])
  const [feedback, setFeedback] = useState([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setMembers(detail.members)
    const isAdmin = !!detail.members.find((m) => m.user_id === user?.id)?.is_admin
    if (isAdmin) {
      const items = await fetchFeedback(groupId)
      setFeedback(items)
    }
  }, [groupId, user])

  useEffect(() => {
    setLoading(true)
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [load])

  const isAdmin = !!members.find((m) => m.user_id === user?.id)?.is_admin

  async function handleSubmit(e) {
    e.preventDefault()
    if (!message.trim()) return
    setSending(true)
    setError('')
    try {
      await submitFeedback({ groupId, userId: user.id, message: message.trim() })
      setMessage('')
      setSent(true)
      await load()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setSending(false)
    }
  }

  if (loading) return <div className="p-6 text-sm text-ink-soft">Loading…</div>

  return (
    <div className="min-h-dvh bg-paper px-5 py-6 pb-16">
      <div className="max-w-lg mx-auto">
        <Link to={`/groups/${groupId}`} className="text-xs text-ink-soft underline">
          ← Back to group
        </Link>
        <div className="flex items-center gap-2.5 mt-2 mb-1">
          <span className="icon-badge sm">
            <Icon name="chat" className="w-4 h-4" />
          </span>
          <h1 className="font-display text-xl text-ink">Feedback</h1>
        </div>
        <p className="text-sm text-ink-soft mb-4">
          {isAdmin
            ? "Send a note, or read what members have sent you."
            : 'Send a note to the group admin — only they can read it.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-2 mb-6">
          <textarea
            value={message}
            onChange={(e) => {
              setMessage(e.target.value)
              setSent(false)
            }}
            placeholder="What's on your mind?"
            rows={4}
            className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-forest"
          />
          <button
            type="submit"
            disabled={sending}
            className="w-full rounded-lg bg-forest text-white text-sm font-medium px-3 py-2 disabled:opacity-60"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
          {sent && <p className="text-xs text-forest">Sent — thanks!</p>}
          {error && <p className="text-xs text-rose">{error}</p>}
        </form>

        {isAdmin && (
          <>
            <h2 className="text-sm font-display text-ink mb-2">From members</h2>
            {feedback.length === 0 && <p className="text-sm text-ink-soft">Nothing submitted yet.</p>}
            <ul className="space-y-2">
              {feedback.map((f) => (
                <li key={f.id} className="card-soft px-4 py-3 text-sm text-ink">
                  <p className="whitespace-pre-wrap">{f.message}</p>
                  <p className="text-[11px] text-ink-soft mt-1.5">
                    {f.profiles?.full_name ?? 'Member'} · {new Date(f.created_at).toLocaleDateString()}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
