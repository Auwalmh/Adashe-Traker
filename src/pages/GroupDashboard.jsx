import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import {
  fetchGroupDetail,
  fetchCurrentCycleWithPayments,
  fetchCycles,
  startNextCycle,
  selfReportPaid,
  confirmReceived,
  rejectPayment,
  flagDispute,
  resolveDispute,
  getProofPhotoUrl,
} from '../lib/groups'
import { flushQueue, getQueueLength, subscribeToOnline } from '../lib/offlineQueue'
import { offlineHandlers } from '../lib/groups'

export default function GroupDashboard() {
  const { groupId } = useParams()
  const { user } = useAuth()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [current, setCurrent] = useState(null) // { cycle, payments }
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [queueLength, setQueueLength] = useState(getQueueLength())
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [error, setError] = useState('')
  const [proofFiles, setProofFiles] = useState({}) // paymentId -> File
  const [busyPaymentId, setBusyPaymentId] = useState(null)

  const myMember = useMemo(
    () => members.find((m) => m.user_id === user?.id),
    [members, user]
  )
  const isAdmin = !!myMember?.is_admin
  const isCollector = current?.cycle?.collector_member_id === myMember?.id

  const confirmedTotal = useMemo(() => {
    if (!current) return 0
    return current.payments.filter((p) => p.collector_confirmed).length * (group?.contribution_amount ?? 0)
  }, [current, group])
  const expectedTotal = (group?.contribution_amount ?? 0) * members.length

  const loadAll = useCallback(async () => {
    const detail = await fetchGroupDetail(groupId)
    setGroup(detail.group)
    setMembers(detail.members)
    const curr = await fetchCurrentCycleWithPayments(groupId)
    setCurrent(curr)
    const hist = await fetchCycles(groupId)
    setHistory(hist)
  }, [groupId])

  useEffect(() => {
    setLoading(true)
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [loadAll])

  // Realtime: refresh when payments/cycles change for this group.
  useEffect(() => {
    const channel = supabase
      .channel(`group-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, loadAll)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cycles', filter: `group_id=eq.${groupId}` },
        loadAll
      )
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [groupId, loadAll])

  // Offline queue: flush when back online.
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

  async function handleStartCycle() {
    try {
      await startNextCycle({
        groupId,
        members,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      })
      loadAll()
    } catch (e) {
      setError(e.message)
    }
  }

  async function handleSelfReport(payment, paid) {
    setCurrent((c) => ({
      ...c,
      payments: c.payments.map((p) => (p.id === payment.id ? { ...p, self_reported_paid: paid } : p)),
    }))
    setBusyPaymentId(payment.id)
    try {
      await selfReportPaid({
        paymentId: payment.id,
        paid,
        file: proofFiles[payment.id] ?? null,
        groupId,
        cycleId: current.cycle.id,
        userId: user.id,
      })
      setProofFiles((f) => ({ ...f, [payment.id]: null }))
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

  if (loading) return <div className="p-6 text-sm text-stone-400">Loading…</div>
  if (error) return <div className="p-6 text-sm text-red-600">{error}</div>
  if (!group) return null

  return (
    <div className="min-h-dvh bg-stone-50 pb-16">
      <header className="bg-emerald-900 text-white px-5 py-4">
        <Link to="/" className="text-xs text-emerald-200 underline">
          ← All groups
        </Link>
        <h1 className="font-semibold text-lg mt-1">{group.name}</h1>
        <p className="text-xs text-emerald-200">
          {group.currency} {group.contribution_amount} · {group.frequency} · invite code:{' '}
          <span className="font-mono">{group.invite_code}</span>
        </p>
      </header>

      {!isOnline && (
        <div className="bg-amber-100 text-amber-900 text-xs text-center py-1.5 px-4">
          You're offline — actions will sync once you're back online.
        </div>
      )}
      {isOnline && queueLength > 0 && (
        <div className="bg-blue-100 text-blue-900 text-xs text-center py-1.5 px-4">
          Syncing {queueLength} pending action{queueLength > 1 ? 's' : ''}…
        </div>
      )}

      <main className="px-5 py-6 max-w-lg mx-auto space-y-8">
        <section>
          <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wide mb-3">
            Current cycle
          </h2>

          {!current && isAdmin && (
            <button
              onClick={handleStartCycle}
              className="w-full rounded-lg bg-emerald-800 text-white text-sm font-medium py-2.5"
            >
              Start first cycle
            </button>
          )}
          {!current && !isAdmin && (
            <p className="text-sm text-stone-400">No open cycle yet. Waiting on the admin to start one.</p>
          )}

          {current && (
            <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-500">Cycle #{current.cycle.cycle_number}</span>
                <span className="text-stone-500">Due {current.cycle.due_date}</span>
              </div>
              <div className="text-sm font-medium text-stone-900">
                Collecting:{' '}
                {current.cycle.group_members?.profiles?.full_name ?? '—'}
                {isCollector && <span className="text-emerald-700"> (you)</span>}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
                  <span>
                    {group.currency} {confirmedTotal.toLocaleString()} of {group.currency}{' '}
                    {expectedTotal.toLocaleString()} collected
                  </span>
                  <span>
                    {expectedTotal > 0 ? Math.round((confirmedTotal / expectedTotal) * 100) : 0}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 rounded-full transition-all"
                    style={{
                      width: `${expectedTotal > 0 ? Math.min(100, (confirmedTotal / expectedTotal) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <ul className="divide-y divide-stone-100">
                {current.payments.map((p) => {
                  const isMe = p.group_members?.id === myMember?.id
                  return (
                    <li key={p.id} className="py-2.5 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm text-stone-900">
                            {p.group_members?.profiles?.full_name ?? 'Member'}
                            {isMe && <span className="text-stone-400"> (you)</span>}
                          </p>
                          {p.disputed && (
                            <p className="text-[11px] text-red-600 font-medium">Flagged for admin review</p>
                          )}
                          {!p.disputed && p.collector_rejected_at && !p.self_reported_paid && (
                            <p className="text-[11px] text-amber-700 font-medium">
                              Rejected — please recheck and resend
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium ${
                              p.self_reported_paid
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-stone-100 text-stone-500'
                            }`}
                          >
                            {p.self_reported_paid ? 'Reported paid' : 'Not reported'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium ${
                              p.collector_confirmed
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-stone-100 text-stone-500'
                            }`}
                          >
                            {p.collector_confirmed ? 'Confirmed' : 'Unconfirmed'}
                          </span>
                          {p.proof_path && (isCollector || isAdmin || isMe) && (
                            <button
                              onClick={() => handleViewProof(p.proof_path)}
                              className="underline text-stone-500"
                            >
                              View proof
                            </button>
                          )}
                        </div>
                      </div>

                      {isMe && !p.self_reported_paid && (
                        <div className="w-full flex items-center gap-2">
                          <label className="text-[11px] text-stone-500 flex-1">
                            <span className="sr-only">Attach proof (optional)</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={(e) =>
                                setProofFiles((f) => ({ ...f, [p.id]: e.target.files?.[0] ?? null }))
                              }
                              className="block w-full text-[11px] text-stone-500 file:mr-2 file:rounded-md file:border-0 file:bg-stone-100 file:px-2 file:py-1 file:text-[11px]"
                            />
                          </label>
                        </div>
                      )}

                      <div className="flex gap-1">
                        {isMe && !p.self_reported_paid && (
                          <button
                            onClick={() => handleSelfReport(p, true)}
                            disabled={busyPaymentId === p.id}
                            className="text-xs rounded-md bg-emerald-800 text-white px-2 py-1 disabled:opacity-60"
                          >
                            {busyPaymentId === p.id ? 'Sending…' : 'I paid'}
                          </button>
                        )}
                        {isMe && p.collector_rejected_at && !p.self_reported_paid && !p.disputed && (
                          <button
                            onClick={() => flagDispute({ paymentId: p.id }).then(loadAll)}
                            className="text-xs rounded-md border border-amber-300 text-amber-700 px-2 py-1"
                          >
                            I already sent this
                          </button>
                        )}
                        {isCollector && p.self_reported_paid && !p.collector_confirmed && (
                          <button
                            onClick={() => handleConfirm(p, true)}
                            className="text-xs rounded-md bg-emerald-700 text-white px-2 py-1"
                          >
                            Confirm received
                          </button>
                        )}
                        {isCollector && p.self_reported_paid && !p.collector_confirmed && (
                          <button
                            onClick={() => handleReject(p)}
                            className="text-xs rounded-md border border-red-300 text-red-700 px-2 py-1"
                          >
                            Reject
                          </button>
                        )}
                        {isAdmin && p.disputed && (
                          <button
                            onClick={() => resolveDispute({ paymentId: p.id }).then(loadAll)}
                            className="text-xs rounded-md border border-stone-300 text-stone-700 px-2 py-1"
                          >
                            Mark resolved
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>

        <section>
          <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wide mb-3">
            Members ({members.length})
          </h2>
          <ul className="space-y-1.5">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between bg-white border border-stone-200 rounded-lg px-3 py-2 text-sm"
              >
                <span>
                  {m.position + 1}. {m.profiles?.full_name ?? 'Member'}
                </span>
                {m.is_admin && <span className="text-[11px] text-emerald-700 font-medium">Admin</span>}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wide mb-3">History</h2>
          {history.length === 0 && <p className="text-sm text-stone-400">No past cycles yet.</p>}
          <ul className="space-y-1.5">
            {history.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between bg-white border border-stone-200 rounded-lg px-3 py-2 text-sm"
              >
                <span>
                  Cycle #{c.cycle_number} — {c.group_members?.profiles?.full_name ?? '—'}
                </span>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                    c.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : c.status === 'disputed'
                        ? 'bg-red-50 text-red-700'
                        : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {c.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  )
}
