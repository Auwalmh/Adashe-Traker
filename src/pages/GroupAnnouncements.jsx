import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
import {
  fetchGroupDetail,
  fetchAnnouncements,
  postAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
} from '../lib/groups'

export default function GroupAnnouncements() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [members, setMembers] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [newMessage, setNewMessage] = useState('')
  const [posting, setPosting] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editMessage, setEditMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setMembers(detail.members)
    const notices = await fetchAnnouncements(groupId)
    setAnnouncements(notices)
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [load])

  const myMember = members.find((m) => m.user_id === user?.id)
  const isAdmin = !!myMember?.is_admin

  async function handlePost(e) {
    e.preventDefault()
    if (!newMessage.trim()) return
    setPosting(true)
    try {
      await postAnnouncement({ groupId, authorId: user.id, message: newMessage.trim() })
      setNewMessage('')
      await load()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setPosting(false)
    }
  }

  function startEdit(a) {
    setEditingId(a.id)
    setEditMessage(a.message)
  }

  async function handleSaveEdit(id) {
    if (!editMessage.trim()) return
    setSaving(true)
    try {
      await updateAnnouncement({ id, message: editMessage.trim() })
      setEditingId(null)
      await load()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id) {
    try {
      await deleteAnnouncement(id)
      await load()
    } catch (e2) {
      setError(e2.message)
    }
  }

  if (loading) return <div className="p-6 text-sm text-ink-soft">Loading…</div>

  return (
    <div className="min-h-dvh bg-paper px-5 py-6 pb-16">
      <div className="max-w-lg mx-auto">
        <Link to={`/groups/${groupId}`} className="text-xs text-ink-soft underline">
          ← Back to group
        </Link>
        <div className="flex items-center gap-2.5 mt-2 mb-4">
          <span className="icon-badge sm">
            <Icon name="megaphone" className="w-4 h-4" />
          </span>
          <h1 className="font-display text-xl text-ink">Announcements</h1>
        </div>

        {error && <p className="text-sm text-rose mb-3">{error}</p>}

        {isAdmin && (
          <form onSubmit={handlePost} className="space-y-2 mb-6">
            <textarea
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Post an announcement to the group…"
              rows={4}
              className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-forest"
            />
            <button
              type="submit"
              disabled={posting}
              className="w-full rounded-lg bg-forest text-white text-sm font-medium px-3 py-2 disabled:opacity-60"
            >
              {posting ? 'Posting…' : 'Post'}
            </button>
          </form>
        )}

        {announcements.length === 0 && <p className="text-sm text-ink-soft">No announcements yet.</p>}

        <ul className="space-y-2">
          {announcements.map((a) => (
            <li key={a.id} className="bg-gold-soft border border-gold/40 rounded-xl px-4 py-3 text-sm text-ink">
              {editingId === a.id ? (
                <div className="space-y-2">
                  <textarea
                    value={editMessage}
                    onChange={(e) => setEditMessage(e.target.value)}
                    rows={4}
                    className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm resize-y bg-white focus:outline-none focus:ring-2 focus:ring-forest"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSaveEdit(a.id)}
                      disabled={saving}
                      className="flex-1 rounded-md bg-forest text-white text-xs font-medium py-1.5 disabled:opacity-60"
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="flex-1 rounded-md border border-ink/20 text-ink-soft text-xs font-medium py-1.5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="whitespace-pre-wrap">{a.message}</p>
                  <div className="flex items-center justify-between mt-1.5">
                    <p className="text-[11px] text-ink-soft">
                      {a.profiles?.full_name ?? 'Admin'} · {new Date(a.created_at).toLocaleDateString()}
                    </p>
                    {isAdmin && (
                      <div className="flex gap-3">
                        <button onClick={() => startEdit(a)} className="text-[11px] text-forest underline">
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(a.id)}
                          className="text-[11px] text-ink-soft underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
