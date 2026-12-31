import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import Avatar from '../components/Avatar'
import {
  fetchGroupDetail,
  fetchCurrentCycleWithPayments,
  startNextCycle,
  finishCycleAndStartNext,
  selfReportPaid,
  confirmReceived,
  rejectPayment,
  flagDispute,
  resolveDispute,
  getProofPhotoUrl,
  getGroupJoinLink,
  updateGroupBankDetails,
  fetchAnnouncements,
  postAnnouncement,
  deleteAnnouncement,
  leaveGroup,
} from '../lib/groups'
import { flushQueue, getQueueLength, subscribeToOnline } from '../lib/offlineQueue'
import { offlineHandlers } from '../lib/groups'

export default function GroupDashboard() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [current, setCurrent] = useState(null) // { cycle, payments }
  const [loading, setLoading] = useState(true)
  const [queueLength, setQueueLength] = useState(getQueueLength())
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [error, setError] = useState('')
  const [busyPaymentId, setBusyPaymentId] = useState(null)
  const [qrDataUrl, setQrDataUrl] = useState(null)
  const [showInvite, setShowInvite] = useState(false)
  const [announcements, setAnnouncements] = useState([])
  const [newAnnouncement, setNewAnnouncement] = useState('')
  const [postingAnnouncement, setPostingAnnouncement] = useState(false)
  const [editingBank, setEditingBank] = useState(false)
  const [bankForm, setBankForm] = useState({ bankName: '', bankAccountName: '', bankAccountNumber: '' })
  const [savingBank, setSavingBank] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const fileInputRefs = useRef({})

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
    setBankForm((prev) =>
      editingBank
        ? prev
        : {
            bankName: detail.group.bank_name ?? '',
            bankAccountName: detail.group.bank_account_name ?? '',
            bankAccountNumber: detail.group.bank_account_number ?? '',
          }
    )
    const curr = await fetchCurrentCycleWithPayments(groupId)
    setCurrent(curr)
    const notices = await fetchAnnouncements(groupId)
    setAnnouncements(notices)
  }, [groupId, editingBank])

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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements', filter: `group_id=eq.${groupId}` },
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

  async function handlePostAnnouncement(e) {
    e.preventDefault()
    if (!newAnnouncement.trim()) return
    setPostingAnnouncement(true)
    try {
      await postAnnouncement({ groupId, authorId: user.id, message: newAnnouncement.trim() })
      setNewAnnouncement('')
      loadAll()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setPostingAnnouncement(false)
    }
  }

  async function handleDeleteAnnouncement(id) {
    try {
      await deleteAnnouncement(id)
      loadAll()
    } catch (e2) {
      setError(e2.message)
    }
  }

  async function handleSaveBank(e) {
    e.preventDefault()
    setSavingBank(true)
    try {
      await updateGroupBankDetails({ groupId, ...bankForm })
      setEditingBank(false)
      loadAll()
    } catch (e2) {
      setError(e2.message)
    } finally {
      setSavingBank(false)
    }
  }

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

  async function handleFinishCycle() {
    const unconfirmed = current.payments.filter((p) => !p.collector_confirmed).length
    if (unconfirmed > 0) {
      const ok = window.confirm(
        `${unconfirmed} member${unconfirmed > 1 ? 's' : ''} not yet confirmed as paid. Close this cycle and start the next one anyway?`
      )
      if (!ok) return
    }
    try {
      await finishCycleAndStartNext({
        cycleId: current.cycle.id,
        groupId,
        members,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      })
      loadAll()
    } catch (e) {
      setError(e.message)
    }
  }

  // Tapping "I paid" opens the photo picker directly — choosing a
  // photo uploads it and marks the payment paid in one step, no
  // separate submit tap. "Mark as paid without a photo" is the
  // fallback for when there's nothing to attach.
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

  async function handleExitGroup() {
    const ok = window.confirm(
      'Leave this group? You will lose access to its history unless someone adds you back.'
    )
    if (!ok) return
    try {
      await leaveGroup(groupId)
      navigate('/')
    } catch (e) {
      setError(e.message)
    }
  }

  const joinLink = group ? getGroupJoinLink(group.invite_code) : ''

  useEffect(() => {
    if (!showInvite || !joinLink) return
    QRCode.toDataURL(joinLink, { margin: 1, width: 220 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null))
  }, [showInvite, joinLink])

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(joinLink)
    } catch {
      // clipboard API may be unavailable; the link is still visible to copy manually
    }
  }

  if (loading) return <div className="p-6 text-sm text-ink-soft">Loading…</div>
  if (error && !group) return <div className="p-6 text-sm text-rose">{error}</div>
  if (!group) return null

  return (
    <div className="min-h-dvh bg-paper pb-16">
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setSidebarOpen(false)} />
          <nav className="relative z-10 w-72 max-w-[80%] h-full bg-paper border-r border-ink/10 p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg text-ink truncate pr-2">{group.name}</h2>
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Close menu"
                className="text-ink-soft text-lg shrink-0"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1">
              <a
                href="#current-cycle"
                onClick={() => setSidebarOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                Current cycle
              </a>
              <a
                href="#where-to-pay"
                onClick={() => setSidebarOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                Where to pay
              </a>
              <a
                href="#announcements"
                onClick={() => setSidebarOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                Announcements
              </a>
              <Link
                to={`/groups/${groupId}/members`}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                Members
              </Link>
              <Link
                to={`/groups/${groupId}/history`}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                History
              </Link>
              <Link
                to={`/groups/${groupId}/info`}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
              >
                Group info
              </Link>
              <button
                onClick={() => {
                  setSidebarOpen(false)
                  handleExitGroup()
                }}
                className="w-full text-left rounded-lg px-3 py-2.5 text-sm text-rose hover:bg-rose/5 mt-2"
              >
                Exit group
              </button>
            </div>
          </nav>
        </div>
      )}

      <header className="bg-forest-dark text-white px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="text-xs text-paper/80 shrink-0"
          >
            ☰
          </button>
          <Link to="/" className="text-xs text-paper/70 underline shrink-0">
            ← All groups
          </Link>
          <Link to={`/groups/${groupId}/info`} className="shrink-0">
            <Avatar name={group.name} url={group.photo_url} size="sm" />
          </Link>
        </div>
        <h1 className="font-display text-xl mt-2">{group.name}</h1>
        <p className="text-sm text-paper/80 tabular-amount mt-0.5">
          {group.currency} {Number(group.contribution_amount).toLocaleString()}{' '}
          <span className="text-paper/60">per member, {group.frequency}</span>
        </p>
        <button
          onClick={() => setShowInvite((s) => !s)}
          className="mt-2 text-xs rounded-md bg-forest px-2.5 py-1 font-medium"
        >
          {showInvite ? 'Hide invite' : 'Invite people'}
        </button>

        {showInvite && (
          <div className="mt-3 bg-forest/60 rounded-xl p-3 space-y-3">
            <div>
              <p className="text-[11px] text-paper/70 mb-1">Invite code</p>
              <p className="font-mono text-sm">{group.invite_code}</p>
            </div>
            <div>
              <p className="text-[11px] text-paper/70 mb-1">Invite link</p>
              <div className="flex items-center gap-2">
                <p className="text-xs break-all">{joinLink}</p>
                <button
                  onClick={handleCopyLink}
                  className="shrink-0 text-[11px] rounded-md bg-white text-forest-dark px-2 py-1 font-medium"
                >
                  Copy
                </button>
              </div>
            </div>
            {qrDataUrl && (
              <div className="flex justify-center">
                <img src={qrDataUrl} alt="QR code to join this group" className="rounded-lg bg-white p-2" />
              </div>
            )}
          </div>
        )}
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
      {error && (
        <div className="bg-rose/10 text-rose text-xs text-center py-1.5 px-4">{error}</div>
      )}

      <main className="px-5 py-6 max-w-lg mx-auto space-y-8">
        <section id="where-to-pay">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-display text-ink">Where to pay</h2>
            {isAdmin && !editingBank && (
              <button onClick={() => setEditingBank(true)} className="text-xs text-forest underline">
                Edit
              </button>
            )}
          </div>

          {!editingBank && (
            <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3 text-sm">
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

          {editingBank && (
            <form onSubmit={handleSaveBank} className="bg-paper border border-ink/10 rounded-xl p-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Bank name</label>
                <input
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm((f) => ({ ...f, bankName: e.target.value }))}
                  className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Account name</label>
                <input
                  value={bankForm.bankAccountName}
                  onChange={(e) => setBankForm((f) => ({ ...f, bankAccountName: e.target.value }))}
                  className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Account number</label>
                <input
                  value={bankForm.bankAccountNumber}
                  onChange={(e) => setBankForm((f) => ({ ...f, bankAccountNumber: e.target.value }))}
                  className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm tabular-amount focus:outline-none focus:ring-2 focus:ring-forest"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingBank}
                  className="flex-1 rounded-lg bg-forest text-white text-sm font-medium py-2 disabled:opacity-60"
                >
                  {savingBank ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBank(false)}
                  className="flex-1 rounded-lg border border-ink/20 text-ink-soft text-sm font-medium py-2"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        <section id="current-cycle">
          <h2 className="text-base font-display text-ink mb-3">Current cycle</h2>

          {!current && isAdmin && (
            <button
              onClick={handleStartCycle}
              className="w-full rounded-lg bg-forest text-white text-sm font-medium py-2.5"
            >
              Start first cycle
            </button>
          )}
          {!current && !isAdmin && (
            <p className="text-sm text-ink-soft">No open cycle yet. Waiting on the admin to start one.</p>
          )}

          {current && (
            <div className="bg-paper border border-ink/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-soft">Cycle #{current.cycle.cycle_number}</span>
                <span className="text-ink-soft">Due {current.cycle.due_date}</span>
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                <Avatar
                  name={current.cycle.group_members?.profiles?.full_name}
                  url={current.cycle.group_members?.profiles?.avatar_url}
                />
                <span>
                  Collecting: {current.cycle.group_members?.profiles?.full_name ?? '—'}
                  {isCollector && <span className="text-forest"> (you)</span>}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-ink-soft mb-1">
                  <span>
                    {group.currency} {confirmedTotal.toLocaleString()} of {group.currency}{' '}
                    {expectedTotal.toLocaleString()} collected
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
                          {p.proof_path && (isCollector || isAdmin || isMe) && (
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
                        {isCollector && p.self_reported_paid && !p.collector_confirmed && (
                          <button
                            onClick={() => handleConfirm(p, true)}
                            className="text-xs rounded-md bg-forest text-white px-2 py-1"
                          >
                            Confirm received
                          </button>
                        )}
                        {isCollector && p.self_reported_paid && !p.collector_confirmed && (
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

              {isAdmin && (
                <button
                  onClick={handleFinishCycle}
                  className="w-full rounded-lg border border-forest text-forest text-sm font-medium py-2"
                >
                  Finish cycle #{current.cycle.cycle_number} & start next
                </button>
              )}
            </div>
          )}
        </section>

        <section id="announcements">
          <h2 className="text-base font-display text-ink mb-3">Announcements</h2>
          {announcements.length === 0 && (
            <p className="text-sm text-ink-soft mb-3">No announcements yet.</p>
          )}
          <ul className="space-y-2 mb-3">
            {announcements.map((a) => (
              <li key={a.id} className="bg-gold-soft border border-gold/40 rounded-xl px-4 py-3 text-sm text-ink">
                <p className="whitespace-pre-wrap">{a.message}</p>
                <div className="flex items-center justify-between mt-1.5">
                  <p className="text-[11px] text-ink-soft">
                    {a.profiles?.full_name ?? 'Admin'} · {new Date(a.created_at).toLocaleDateString()}
                  </p>
                  {isAdmin && (
                    <button
                      onClick={() => handleDeleteAnnouncement(a.id)}
                      className="text-[11px] text-ink-soft underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {isAdmin && (
            <form onSubmit={handlePostAnnouncement} className="space-y-2">
              <textarea
                value={newAnnouncement}
                onChange={(e) => setNewAnnouncement(e.target.value)}
                placeholder="Post an announcement to the group…"
                rows={3}
                className="w-full rounded-lg border border-ink/20 px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-forest"
              />
              <button
                type="submit"
                disabled={postingAnnouncement}
                className="w-full rounded-lg bg-forest text-white text-sm font-medium px-3 py-2 disabled:opacity-60"
              >
                {postingAnnouncement ? 'Posting…' : 'Post'}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
