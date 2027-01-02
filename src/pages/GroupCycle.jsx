import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import Avatar from '../components/Avatar'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import {
  fetchGroupDetail,
  fetchCurrentCycleWithPayments,
  fetchCollectorHistory,
  startNextCycle,
  finishCycle,
  selfReportPaid,
  confirmReceived,
  rejectPayment,
  flagDispute,
  resolveDispute,
  getProofPhotoUrl,
} from '../lib/groups'
import { flushQueue, getQueueLength, subscribeToOnline } from '../lib/offlineQueue'
import { offlineHandlers } from '../lib/groups'

function nextDueDate(frequency) {
  const days = frequency === 'weekly' ? 7 : 30
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export default function GroupCycle() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [current, setCurrent] = useState(null)
  const [collectorHistory, setCollectorHistory] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyPaymentId, setBusyPaymentId] = useState(null)
  const [queueLength, setQueueLength] = useState(getQueueLength())
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [pickingCollector, setPickingCollector] = useState(false)
  const [selectedCollectorId, setSelectedCollectorId] = useState(null)
  const [starting, setStarting] = useState(false)
  const [finishing, setFinishing] = useState(false)

  const fileInputRefs = useRef({})

  const myMember = useMemo(() => members.find((m) => m.user_id === user?.id), [members, user])
  const isAdmin = !!myMember?.is_admin
  const isRotating = group?.group_type === 'rotating'
  const isCollector = current?.cycle?.collector_member_id === myMember?.id
  // Both the rotating collector and any group admin can confirm/reject —
  // an admin who isn't this cycle's collector still needs a way to act
  // if the collector is unavailable or the group wants admin oversight.
  const canConfirm = isCollector || isAdmin

  const confirmedTotal = useMemo(() => {
    if (!current) return 0
    const paidField = isRotating ? 'collector_confirmed' : 'self_reported_paid'
    return current.payments.filter((p) => p[paidField]).length * (group?.contribution_amount ?? 0)
  }, [current, group, isRotating])
  const expectedTotal = (group?.contribution_amount ?? 0) * members.length

  const loadAll = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setGroup(detail.group)
    setMembers(detail.members)
    const curr = await fetchCurrentCycleWithPayments(groupId)
    setCurrent(curr)
    if (detail.group.group_type === 'rotating') {
      setCollectorHistory(await fetchCollectorHistory(groupId))
    }
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [loadAll])

  useEffect(() => {
    const channel = supabase
      .channel(`group-cycle-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, loadAll)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cycles', filter: `group_id=eq.${groupId}` },
        loadAll
      )
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [groupId, loadAll])

  useEffect(() => {
    const unsub = subscribeToOnline(async () => {
      setIsOnline(true)
      await flushQueue(offlineHandlers)
      setQueueLength(getQueueLength())
      loadAll()
    })
    const offHandler = () => setIsOnline(false)
    window.addEventListener('offline', offHandler)
    return () => {
      unsub()
      window.removeEventListener('offline', offHandler)
    }
  }, [loadAll])

  async function handleStartPooled() {
    setStarting(true)
    try {
      await startNextCycle({ groupId, members, dueDate: null })
      loadAll()
    } catch (e) {
      setError(e.message)
    } finally {
      setStarting(false)
    }
  }

  async function handleStartRotating() {
    if (!selectedCollectorId) return
    setStarting(true)
    try {
      await startNextCycle({
        groupId,
        members,
        dueDate: nextDueDate(group.frequency),
        collectorMemberId: selectedCollectorId,
      })
      setPickingCollector(false)
      setSelectedCollectorId(null)
      loadAll()
    } catch (e) {
      setError(e.message)
    } finally {
      setStarting(false)
    }
  }

  async function handleFinishCycle() {
    const unconfirmed = current.payments.filter((p) => !p.collector_confirmed).length
    if (unconfirmed > 0) {
      const ok = window.confirm(
        `${unconfirmed} member${unconfirmed > 1 ? 's' : ''} not yet confirmed as paid. Close this round anyway?`
      )
      if (!ok) return
    }
    setFinishing(true)
    try {
      await finishCycle({ cycleId: current.cycle.id })
      loadAll()
    } catch (e) {
      setError(e.message)
    } finally {
      setFinishing(false)
    }
  }

  function triggerProofPicker(paymentId) {
    fileInputRefs.current[paymentId]?.click()
  }

  async function handleSelfReport(payment, file) {
    setCurrent((c) => ({
      ...c,
      payments: c.payments.map((p) => (p.id === payment.id ? { ...p, self_reported_paid: true } : p)),
    }))
    setBusyPaymentId(payment.id)
    try {
      await selfReportPaid({
        paymentId: payment.id,
        paid: true,
        file: file ?? null,
        groupId,
        cycleId: current.cycle.id,
        userId: user.id,
      })
      setQueueLength(getQueueLength())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusyPaymentId(null)
      loadAll()
    }
  }

  async function handleConfirm(payment, confirmed) {
    setCurrent((c) => ({
      ...c,
      payments: c.payments.map((p) => (p.id === payment.id ? { ...p, collector_confirmed: confirmed } : p)),
    }))
    await confirmReceived({ paymentId: payment.id, confirmed })
    setQueueLength(getQueueLength())
  }

  async function handleReject(payment) {
    setCurrent((c) => ({
      ...c,
      payments: c.payments.map((p) =>
        p.id === payment.id ? { ...p, self_reported_paid: false, collector_confirmed: false } : p
      ),
    }))
    await rejectPayment({ paymentId: payment.id })
    setQueueLength(getQueueLength())
    loadAll()
  }

  async function handleViewProof(proofPath) {
    try {
      const url = await getProofPhotoUrl(proofPath)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      setError(e.message)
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
            <Icon name="cycle" className="w-4 h-4" />
          </span>
          <h1 className="font-display text-xl text-ink">{isRotating ? 'Current cycle' : 'Fund progress'}</h1>
        </div>

        {!isOnline && (
          <p className="text-xs text-amber-900 bg-amber-100 rounded-lg px-3 py-1.5 mb-3">
            You're offline — actions will sync once you're back online.
          </p>
        )}
        {isOnline && queueLength > 0 && (
          <p className="text-xs text-blue-900 bg-blue-100 rounded-lg px-3 py-1.5 mb-3">
            Syncing {queueLength} pending action{queueLength > 1 ? 's' : ''}…
          </p>
        )}
        {error && <p className="text-sm text-rose mb-3">{error}</p>}

        {!current && isAdmin && !isRotating && (
          <button
            onClick={handleStartPooled}
            disabled={starting}
            className="w-full rounded-lg bg-forest text-white text-sm font-medium py-2.5 disabled:opacity-60"
          >
            {starting ? 'Starting…' : 'Start the pool'}
          </button>
        )}

        {!current && isAdmin && isRotating && !pickingCollector && (
          <button
            onClick={() => setPickingCollector(true)}
            className="w-full rounded-lg bg-forest text-white text-sm font-medium py-2.5"
          >
            Choose who's collecting
          </button>
        )}

        {!current && isAdmin && isRotating && pickingCollector && (
          <div className="card-soft p-4 space-y-3">
            <p className="text-sm text-ink-soft">
              Who's collecting this round? Members already marked "collected" are just for
              reference — pick whoever the group agreed on.
            </p>
            <ul className="space-y-1.5">
              {members.map((m) => (
                <li key={m.id}>
                  <label className="flex items-center gap-2.5 rounded-lg border border-ink/10 px-3 py-2 text-sm cursor-pointer has-[:checked]:border-forest has-[:checked]:bg-forest-soft/40">
                    <input
                      type="radio"
                      name="collector"
                      value={m.id}
                      checked={selectedCollectorId === m.id}
                      onChange={() => setSelectedCollectorId(m.id)}
                      className="accent-forest"
                    />
                    <Avatar name={m.profiles?.full_name} url={m.profiles?.avatar_url} />
                    <span className="flex-1 text-ink">{m.profiles?.full_name ?? 'Member'}</span>
                    {collectorHistory.has(m.id) && (
                      <span className="text-[11px] text-ink-soft">Already collected</span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <button
                onClick={handleStartRotating}
                disabled={!selectedCollectorId || starting}
                className="flex-1 rounded-lg bg-forest text-white text-sm font-medium py-2 disabled:opacity-60"
              >
                {starting ? 'Starting…' : 'Start this round'}
              </button>
              <button
                onClick={() => {
                  setPickingCollector(false)
                  setSelectedCollectorId(null)
                }}
                className="flex-1 rounded-lg border border-ink/20 text-ink-soft text-sm font-medium py-2"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!current && !isAdmin && (
          <p className="text-sm text-ink-soft">
            {isRotating
              ? "No open round yet. Waiting on the admin to choose who's collecting."
              : 'No open round yet. Waiting on the admin to start it.'}
          </p>
        )}

        {current && (
          <div className="card-soft p-4 space-y-3">
            {isRotating && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-soft">Cycle #{current.cycle.cycle_number}</span>
                <span className="text-ink-soft">Due {current.cycle.due_date}</span>
              </div>
            )}
            <div className="flex items-center gap-4">
              <ProgressRing percent={expectedTotal > 0 ? (confirmedTotal / expectedTotal) * 100 : 0} size={72} stroke={7} />
              <div className="flex-1 min-w-0">
                {isRotating && (
                  <div className="flex items-center gap-2 text-sm font-medium text-ink mb-1">
                    <Avatar
                      name={current.cycle.group_members?.profiles?.full_name}
                      url={current.cycle.group_members?.profiles?.avatar_url}
                    />
                    <span className="truncate">
                      Collecting: {current.cycle.group_members?.profiles?.full_name ?? 'Not assigned'}
                      {isCollector && <span className="text-forest"> (you)</span>}
                    </span>
                  </div>
                )}
                <p className="text-xs text-ink-soft tabular-amount">
                  {group.currency} {confirmedTotal.toLocaleString()} of {group.currency}{' '}
                  {expectedTotal.toLocaleString()} collected
                </p>
              </div>
            </div>

            <ul className="divide-y divide-ink/10">
              {current.payments.map((p) => {
                const isMe = p.group_members?.id === myMember?.id
                return (
                  <li key={p.id} className="py-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={p.group_members?.profiles?.full_name}
                          url={p.group_members?.profiles?.avatar_url}
                        />
                        <div>
                          <p className="text-sm text-ink">
                            {p.group_members?.profiles?.full_name ?? 'Member'}
                            {isMe && <span className="text-ink-soft"> (you)</span>}
                          </p>
                          {p.disputed && (
                            <p className="text-[11px] text-rose font-medium">Flagged for admin review</p>
                          )}
                          {!p.disputed && p.collector_rejected_at && !p.self_reported_paid && (
                            <p className="text-[11px] text-clay font-medium">
                              Rejected — please recheck and resend
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs shrink-0">
                        {isRotating ? (
                          <>
                            <span
                              className={`px-2 py-0.5 rounded-full font-medium ${
                                p.self_reported_paid ? 'bg-forest-soft text-forest' : 'bg-paper-dim text-ink-soft'
                              }`}
                            >
                              {p.self_reported_paid ? 'Reported paid' : 'Not reported'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-medium ${
                                p.collector_confirmed ? 'bg-forest-soft text-forest' : 'bg-paper-dim text-ink-soft'
                              }`}
                            >
                              {p.collector_confirmed ? 'Confirmed' : 'Unconfirmed'}
                            </span>
                          </>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium ${
                              p.self_reported_paid ? 'bg-forest-soft text-forest' : 'bg-paper-dim text-ink-soft'
                            }`}
                          >
                            {p.self_reported_paid ? 'Paid' : 'Not yet paid'}
                          </span>
                        )}
                        {p.proof_path && (canConfirm || isMe) && (
                          <button onClick={() => handleViewProof(p.proof_path)} className="underline text-ink-soft">
                            View proof
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {isMe && !p.self_reported_paid && (
                        <>
                          <input
                            ref={(el) => {
                              fileInputRefs.current[p.id] = el
                            }}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              e.target.value = ''
                              if (file) handleSelfReport(p, file)
                            }}
                          />
                          <button
                            onClick={() => triggerProofPicker(p.id)}
                            disabled={busyPaymentId === p.id}
                            className="text-xs rounded-md bg-forest text-white px-2 py-1 disabled:opacity-60"
                          >
                            {busyPaymentId === p.id ? 'Uploading…' : 'I paid'}
                          </button>
                          <button
                            onClick={() => handleSelfReport(p, null)}
                            disabled={busyPaymentId === p.id}
                            className="text-[11px] text-ink-soft underline disabled:opacity-60"
                          >
                            Mark as paid without a photo
                          </button>
                        </>
                      )}
                      {isMe && p.collector_rejected_at && !p.self_reported_paid && !p.disputed && (
                        <button
                          onClick={() => flagDispute({ paymentId: p.id }).then(loadAll)}
                          className="text-xs rounded-md border border-gold/50 text-clay px-2 py-1"
                        >
                          I already sent this
                        </button>
                      )}
                      {isRotating && canConfirm && p.self_reported_paid && !p.collector_confirmed && (
                        <button
                          onClick={() => handleConfirm(p, true)}
                          className="text-xs rounded-md bg-forest text-white px-2 py-1"
                        >
                          Confirm received
                        </button>
                      )}
                      {isRotating && canConfirm && p.self_reported_paid && !p.collector_confirmed && (
                        <button
                          onClick={() => handleReject(p)}
                          className="text-xs rounded-md border border-rose/40 text-rose px-2 py-1"
                        >
                          Reject
                        </button>
                      )}
                      {isAdmin && p.disputed && (
                        <button
                          onClick={() => resolveDispute({ paymentId: p.id }).then(loadAll)}
                          className="text-xs rounded-md border border-ink/20 text-ink px-2 py-1"
                        >
                          Mark resolved
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>

            {isAdmin && isRotating && (
              <button
                onClick={handleFinishCycle}
                disabled={finishing}
                className="w-full rounded-lg border border-forest text-forest text-sm font-medium py-2 disabled:opacity-60"
              >
                {finishing ? 'Finishing…' : `Finish cycle #${current.cycle.cycle_number}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
