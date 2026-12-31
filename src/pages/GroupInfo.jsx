import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { fetchGroupDetail, updateGroupInfo, fetchGroupLifetimeTotal, leaveGroup } from '../lib/groups'

export default function GroupInfo() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [lifetimeTotal, setLifetimeTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: '', description: '' })
  const [photoFile, setPhotoFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setGroup(detail.group)
    setMembers(detail.members)
    setForm({ name: detail.group.name, description: detail.group.description ?? '' })
    const total = await fetchGroupLifetimeTotal(groupId, detail.group.contribution_amount)
    setLifetimeTotal(total)
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [load])

  const myMember = members.find((m) => m.user_id === user?.id)
  const isAdmin = !!myMember?.is_admin

  function handleFileChange(e) {
    const file = e.target.files?.[0] ?? null
    setPhotoFile(file)
    if (file) setPreview(URL.createObjectURL(file))
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await updateGroupInfo({ groupId, name: form.name, description: form.description, photoFile })
      setEditing(false)
      setPhotoFile(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleLeave() {
    const ok = window.confirm(
      'Leave this group? You will lose access to its history unless someone adds you back.'
    )
    if (!ok) return
    try {
      await leaveGroup(groupId)
      navigate('/')
    } catch (err) {
      setError(err.message)
    }
  }

  if (loading) return <div className="p-6 text-sm text-ink-soft">Loading…</div>
  if (!group) return null

  return (
    <div className="min-h-dvh bg-paper px-5 py-6 pb-16">
      <div className="max-w-lg mx-auto">
        <Link to={`/groups/${groupId}`} className="text-xs text-ink-soft underline">
          ← Back to group
        </Link>

        <div className="flex flex-col items-center text-center mt-4 mb-6">
          <div className="h-24 w-24 rounded-full overflow-hidden bg-forest-soft flex items-center justify-center shrink-0">
            {preview || group.photo_url ? (
              <img
                src={preview || group.photo_url}
                alt={group.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-3xl text-forest">
                {group.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          {isAdmin && editing && (
            <label className="mt-2 text-xs text-forest font-medium cursor-pointer">
              Change photo
              <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </label>
          )}
          {!editing && <h1 className="font-display text-2xl text-ink mt-3">{group.name}</h1>}
          {!editing && group.description && (
            <p className="text-sm text-ink-soft mt-1 max-w-[36ch]">{group.description}</p>
          )}
          {!editing && !group.description && isAdmin && (
            <p className="text-sm text-ink-soft mt-1">
              Add a description so members know what this group is for.
            </p>
          )}
        </div>

        {editing && (
          <form
            onSubmit={handleSave}
            className="space-y-3 bg-paper border border-ink/10 rounded-2xl p-4 mb-6"
          >
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Group name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-forest"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-lg bg-forest text-white text-sm font-medium py-2 disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex-1 rounded-lg border border-ink/20 text-ink-soft text-sm font-medium py-2"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {!editing && isAdmin && (
          <button onClick={() => setEditing(true)} className="w-full mb-6 text-xs text-forest underline">
            Edit group info
          </button>
        )}

        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3 text-center">
            <p className="text-lg font-display text-ink tabular-amount">{members.length}</p>
            <p className="text-[11px] text-ink-soft">Members</p>
          </div>
          <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3 text-center">
            <p className="text-lg font-display text-ink tabular-amount">
              {group.currency} {lifetimeTotal.toLocaleString()}
            </p>
            <p className="text-[11px] text-ink-soft">Collected lifetime</p>
          </div>
        </div>

        <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3 text-sm text-ink-soft mb-6">
          <p>Created {new Date(group.created_at).toLocaleDateString()}</p>
          <p className="mt-0.5">
            {group.currency} {Number(group.contribution_amount).toLocaleString()} per member,{' '}
            {group.frequency}
          </p>
        </div>

        {error && <p className="text-sm text-rose mb-4">{error}</p>}

        <button
          onClick={handleLeave}
          className="w-full rounded-lg border border-rose/40 text-rose text-sm font-medium py-2.5"
        >
          Leave group
        </button>
      </div>
    </div>
  )
}
