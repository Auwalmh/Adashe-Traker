import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Avatar from '../components/Avatar'
import Icon from '../components/Icon'
import PhoneInput from '../components/PhoneInput'
import {
  fetchGroupDetail,
  fetchCurrentCycleWithPayments,
  adminAddMemberByPhone,
  setMemberAdmin,
} from '../lib/groups'

export default function GroupMembers() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [current, setCurrent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [addPhone, setAddPhone] = useState('')
  const [addMemberError, setAddMemberError] = useState('')
  const [addMemberLoading, setAddMemberLoading] = useState(false)
  const [busyMemberId, setBusyMemberId] = useState(null)

  const load = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setGroup(detail.group)
    setMembers(detail.members)
    const curr = await fetchCurrentCycleWithPayments(groupId)
    setCurrent(curr)
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [load])

  const myMember = members.find((m) => m.user_id === user?.id)
  const isAdmin = !!myMember?.is_admin
  const isRotating = group?.group_type === 'rotating'

  const amountFor = useCallback(
    (member) => {
      if (!current || !group) return { amount: 0, status: 'Not paid' }
      const payment = current.payments.find((p) => p.member_id === member.id)
      if (!payment) return { amount: 0, status: 'Not paid' }
      if (!isRotating) {
        if (payment.self_reported_paid)
          return { amount: Number(group.contribution_amount), status: 'Paid' }
        return { amount: 0, status: 'Not paid' }
      }
      if (payment.collector_confirmed) return { amount: Number(group.contribution_amount), status: 'Confirmed' }
      if (payment.self_reported_paid)
        return { amount: Number(group.contribution_amount), status: 'Pending confirmation' }
      return { amount: 0, status: 'Not paid' }
    },
    [current, group, isRotating]
  )

  const confirmedTotal = useMemo(() => {
    if (!current) return 0
    const paidField = isRotating ? 'collector_confirmed' : 'self_reported_paid'
    return current.payments.filter((p) => p[paidField]).length * (group?.contribution_amount ?? 0)
  }, [current, group, isRotating])
  const expectedTotal = (group?.contribution_amount ?? 0) * members.length

  async function handleAddMember(e) {
    e.preventDefault()
    setAddMemberError('')
    if (!addPhone) {
      setAddMemberError('Enter a phone number.')
      return
    }
    setAddMemberLoading(true)
    try {
      await adminAddMemberByPhone({ groupId, phone: addPhone })
      setAddPhone('')
      await load()
    } catch (e2) {
      setAddMemberError(e2.message ?? 'Could not add that person.')
    } finally {
      setAddMemberLoading(false)
    }
  }

  async function handleToggleAdmin(member) {
    setBusyMemberId(member.id)
    try {
      await setMemberAdmin({ groupId, memberId: member.id, makeAdmin: !member.is_admin })
      await load()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setBusyMemberId(null)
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
        <div className="flex items-center gap-2.5 mt-2 mb-4">
          <span className="icon-badge sm">
            <Icon name="users" className="w-4 h-4" />
          </span>
          <h1 className="font-display text-xl text-ink">Members ({members.length})</h1>
        </div>

        {current && (
          <div className="mb-5">
            <div className="flex items-center justify-between text-xs text-ink-soft mb-1">
              <span>
                {group.currency} {confirmedTotal.toLocaleString()} of {group.currency}{' '}
                {expectedTotal.toLocaleString()} collected this cycle
              </span>
              <span>{expectedTotal > 0 ? Math.round((confirmedTotal / expectedTotal) * 100) : 0}%</span>
            </div>
            <div className="h-2 rounded-full bg-paper-dim overflow-hidden">
              <div
                className="h-full bg-forest rounded-full transition-all"
                style={{
                  width: `${expectedTotal > 0 ? Math.min(100, (confirmedTotal / expectedTotal) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}

        <ul className="space-y-1.5 mb-6">
          {members.map((m) => {
            const { amount, status } = amountFor(m)
            return (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 card-soft px-3 py-2.5 text-sm"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Avatar name={m.profiles?.full_name} url={m.profiles?.avatar_url} />
                  <span className="min-w-0">
                    <span className="text-ink">
                      {m.position + 1}. {m.profiles?.full_name ?? 'Member'}
                    </span>
                    {m.is_admin && <span className="ml-1.5 text-[11px] text-forest font-medium">Admin</span>}
                    <p className="text-[11px] text-ink-soft tabular-amount">
                      {group.currency} {amount.toLocaleString()} · {status}
                    </p>
                  </span>
                </span>
                {isAdmin && m.user_id !== user.id && (
                  <button
                    onClick={() => handleToggleAdmin(m)}
                    disabled={busyMemberId === m.id}
                    className="text-[11px] text-forest underline shrink-0 disabled:opacity-60"
                  >
                    {m.is_admin ? 'Remove admin' : 'Make admin'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>

        {isAdmin && (
          <form onSubmit={handleAddMember} className="card-soft p-3 space-y-2">
            <p className="text-xs font-medium text-ink">Add someone by phone number</p>
            <PhoneInput onChange={setAddPhone} />
            <button
              type="submit"
              disabled={addMemberLoading}
              className="w-full rounded-md bg-forest text-white text-xs font-medium px-3 py-1.5 disabled:opacity-60"
            >
              {addMemberLoading ? 'Adding…' : 'Add'}
            </button>
            <p className="text-[11px] text-ink-soft">
              Only works if that phone number already has an account on the app.
            </p>
            {addMemberError && <p className="text-xs text-rose">{addMemberError}</p>}
          </form>
        )}

        {error && <p className="text-sm text-rose mt-4">{error}</p>}
      </div>
    </div>
  )
}
