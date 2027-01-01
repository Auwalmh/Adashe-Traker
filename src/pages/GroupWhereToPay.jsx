import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
import { fetchGroupDetail, updateGroupBankDetails } from '../lib/groups'

export default function GroupWhereToPay() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ bankName: '', bankAccountName: '', bankAccountNumber: '' })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setGroup(detail.group)
    setMembers(detail.members)
    setForm((prev) =>
      prev.touched
        ? prev
        : {
            bankName: detail.group.bank_name ?? '',
            bankAccountName: detail.group.bank_account_name ?? '',
            bankAccountNumber: detail.group.bank_account_number ?? '',
          }
    )
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [load])

  const isAdmin = !!members.find((m) => m.user_id === user?.id)?.is_admin

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      await updateGroupBankDetails({ groupId, ...form })
      setEditing(false)
      await load()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setSaving(false)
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
        <div className="flex items-center justify-between mt-2 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="icon-badge sm">
              <Icon name="card" className="w-4 h-4" />
            </span>
            <h1 className="font-display text-xl text-ink">Where to pay</h1>
          </div>
          {isAdmin && !editing && (
            <button onClick={() => setEditing(true)} className="text-xs text-forest underline">
              Edit
            </button>
          )}
        </div>

        {error && <p className="text-sm text-rose mb-3">{error}</p>}

        {!editing && (
          <div className="card-soft px-4 py-3 text-sm">
            {group.bank_name || group.bank_account_number ? (
              <>
                <p className="text-ink">{group.bank_name}</p>
                <p className="text-ink-soft">{group.bank_account_name}</p>
                <p className="text-ink tabular-amount font-medium mt-1">{group.bank_account_number}</p>
              </>
            ) : (
              <p className="text-ink-soft">
                {isAdmin
                  ? 'Add your bank details so members know where to send payments.'
                  : "The admin hasn't added payment details yet."}
              </p>
            )}
          </div>
        )}

        {editing && (
          <form onSubmit={handleSave} className="card-soft p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Bank name</label>
              <input
                value={form.bankName}
                onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value, touched: true }))}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Account name</label>
              <input
                value={form.bankAccountName}
                onChange={(e) => setForm((f) => ({ ...f, bankAccountName: e.target.value, touched: true }))}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Account number</label>
              <input
                value={form.bankAccountNumber}
                onChange={(e) => setForm((f) => ({ ...f, bankAccountNumber: e.target.value, touched: true }))}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm tabular-amount focus:outline-none focus:ring-2 focus:ring-forest"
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
      </div>
    </div>
  )
}
