import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import Avatar from '../components/Avatar'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import {
  fetchGroupDetail,
  fetchCurrentCycleWithPayments,
  getGroupJoinLink,
  updateGroupBankDetails,
  fetchAnnouncements,
  leaveGroup,
} from '../lib/groups'
import { getQueueLength, subscribeToOnline, flushQueue } from '../lib/offlineQueue'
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
  const [qrDataUrl, setQrDataUrl] = useState(null)
  const [showInvite, setShowInvite] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [announcements, setAnnouncements] = useState([])
  const [editingBank, setEditingBank] = useState(false)
  const [bankForm, setBankForm] = useState({ bankName: '', bankAccountName: '', bankAccountNumber: '' })
  const [savingBank, setSavingBank] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const myMember = useMemo(
    () => members.find((m) => m.user_id === user?.id),
    [members, user]
  )
  const isAdmin = !!myMember?.is_admin
  const isCollector = current?.cycle?.collector_member_id === myMember?.id
  const isRotating = group?.group_type === 'rotating'

  const confirmedTotal = useMemo(() => {
    if (!current) return 0
    const paidField = isRotating ? 'collector_confirmed' : 'self_reported_paid'
    return current.payments.filter((p) => p[paidField]).length * (group?.contribution_amount ?? 0)
  }, [current, group, isRotating])
  const expectedTotal = (group?.contribution_amount ?? 0) * members.length

  // "I paid" on the dashboard itself deliberately doesn't self-report
  // on the spot — it sends the member to Details, where they get the
  // real choice (attach a photo of the receipt, or mark paid without
  // one), instead of silently recording a payment with no evidence.
  const myPayment = current?.payments?.find((p) => p.group_members?.id === myMember?.id)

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
    // Only the newest announcement surfaces on the dashboard itself —
    // everything else lives behind "See all".
    setAnnouncements(notices.slice(0, 1))
  }, [groupId, editingBank])

  useEffect(() => {
    setLoading(true)
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [loadAll])

  // Realtime: refresh when payments/cycles/announcements change for this group.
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

  const joinLink = group ? getGroupJoinLink(group.invite_code) : ''

  useEffect(() => {
    if (!showInvite || !joinLink) return
    QRCode.toDataURL(joinLink, { margin: 1, width: 220 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null))
  }, [showInvite, joinLink])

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

  async function handleCopyLink() {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard API')
      await navigator.clipboard.writeText(joinLink)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    } catch {
      // Clipboard API can be missing or blocked (older in-app
      // browsers, non-HTTPS, no user-activation). Fall back to the
      // old select-and-execCommand trick so "Copy" still does
      // something instead of silently failing.
      try {
        const textarea = document.createElement('textarea')
        textarea.value = joinLink
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(textarea)
        if (ok) {
          setLinkCopied(true)
          setTimeout(() => setLinkCopied(false), 2000)
        } else {
          setError("Couldn't copy automatically — long-press the link above to copy it.")
        }
      } catch {
        setError("Couldn't copy automatically — long-press the link above to copy it.")
      }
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
            <div className="flex items-center gap-3 mb-5">
              <Avatar name={group.name} url={group.photo_url} />
              <h2 className="font-display text-lg text-ink truncate flex-1">{group.name}</h2>
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Close menu"
                className="text-ink-soft shrink-0"
              >
                <Icon name="close" className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1">
              <Link
                to="/"
                onClick={() => setSidebarOpen(false)}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink-soft hover:bg-paper-dim"
              >
                <Icon name="chevronRight" className="w-4 h-4 rotate-180" />
                All groups
              </Link>

              {isAdmin && (
                <>
                  <button
                    onClick={() => setShowInvite((s) => !s)}
                    className="w-full flex items-center gap-3 text-left rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
                  >
                    <span className="icon-badge sm">
                      <Icon name="link" className="w-4 h-4" />
                    </span>
                    {showInvite ? 'Hide invite' : 'Invite people'}
                  </button>
                  {showInvite && (
                    <div className="mx-3 mb-2 bg-paper-dim rounded-xl p-3 space-y-3">
                      <div>
                        <p className="text-[11px] text-ink-soft mb-1">Invite code</p>
                        <p className="font-mono text-sm text-ink">{group.invite_code}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-ink-soft mb-1">Invite link</p>
                        <div className="flex items-center gap-2">
                          <p className="text-xs text-ink break-all">{joinLink}</p>
                          <button
                            onClick={handleCopyLink}
                            className="shrink-0 text-[11px] rounded-md bg-forest text-white px-2 py-1 font-medium"
                          >
                            {linkCopied ? 'Copied!' : 'Copy'}
                          </button>
                        </div>
                      </div>
                      {qrDataUrl && (
                        <div className="flex justify-center">
                          <img
                            src={qrDataUrl}
                            alt="QR code to join this group"
                            className="rounded-lg bg-white p-2"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="h-px bg-ink/10 my-2" />

              {[
                {
                  to: `/groups/${groupId}/cycle`,
                  icon: 'cycle',
                  label: isRotating ? 'Current cycle' : 'Fund progress',
                },
                { to: `/groups/${groupId}/pay`, icon: 'card', label: 'Where to pay' },
                { to: `/groups/${groupId}/announcements`, icon: 'megaphone', label: 'Announcements' },
                { to: `/groups/${groupId}/members`, icon: 'users', label: 'Members' },
                { to: `/groups/${groupId}/history`, icon: 'history', label: 'History' },
                { to: `/groups/${groupId}/feedback`, icon: 'chat', label: 'Feedback' },
                { to: `/groups/${groupId}/info`, icon: 'info', label: 'Group info' },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-paper-dim"
                >
                  <span className="icon-badge sm">
                    <Icon name={item.icon} className="w-4 h-4" />
                  </span>
                  {item.label}
                </Link>
              ))}
              <button
                onClick={() => {
                  setSidebarOpen(false)
                  handleExitGroup()
                }}
                className="w-full flex items-center gap-3 text-left rounded-lg px-3 py-2.5 text-sm text-rose hover:bg-rose/5 mt-2"
              >
                <span className="icon-badge sm bg-rose/10 text-rose">
                  <Icon name="exit" className="w-4 h-4" />
                </span>
                Exit group
              </button>
            </div>
          </nav>
        </div>
      )}

      <header className="relative bg-forest-dark text-white px-5 py-5 overflow-hidden">
        <div className="header-swirl">
          <svg width="220" height="220" viewBox="0 0 220 220" fill="none">
            <circle cx="140" cy="60" r="95" stroke="white" strokeOpacity="0.12" strokeWidth="26" />
            <circle cx="140" cy="60" r="60" stroke="white" strokeOpacity="0.1" strokeWidth="16" />
          </svg>
        </div>
        <div className="relative grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="text-paper/90 shrink-0"
          >
            <Icon name="menu" className="w-6 h-6" />
          </button>
          <div className="text-center min-w-0">
            <h1 className="font-display text-2xl truncate">{group.name}</h1>
            <p className="text-xs text-paper/80 tabular-amount mt-0.5">
              {group.currency} {Number(group.contribution_amount).toLocaleString()}{' '}
              <span className="text-paper/60">
                per member{group.frequency ? `, ${group.frequency}` : ''}
              </span>
            </p>
          </div>
          <Link to={`/groups/${groupId}/info`} className="shrink-0 justify-self-end">
            <Avatar name={group.name} url={group.photo_url} size="sm" />
          </Link>
        </div>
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

      <main className="px-5 py-6 max-w-lg mx-auto space-y-5">
        <section id="where-to-pay">
          {!editingBank && (
            <div className="card-soft px-4 py-4">
              <div className="flex items-start gap-3">
                <span className="icon-badge">
                  <Icon name="card" className="w-5 h-5" />
                </span>
                <div className="flex-1 min-w-0">
                  <h2 className="text-base font-display text-ink mb-1">Where to pay</h2>
                  {group.bank_name || group.bank_account_number ? (
                    <>
                      <p className="text-ink font-medium">{group.bank_name}</p>
                      <p className="text-ink-soft text-sm">{group.bank_account_name}</p>
                      <p className="text-ink tabular-amount font-semibold mt-1">{group.bank_account_number}</p>
                    </>
                  ) : (
                    <p className="text-ink-soft text-sm">
                      {isAdmin
                        ? 'Add your bank details so members know where to send payments.'
                        : "The admin hasn't added payment details yet."}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <button onClick={() => setEditingBank(true)} className="text-xs text-forest underline shrink-0">
                    Edit
                  </button>
                )}
              </div>
            </div>
          )}

          {editingBank && (
            <form onSubmit={handleSaveBank} className="card-soft p-4 space-y-3">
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

        <section id="current-cycle" className="card-soft p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <span className="icon-badge sm">
                <Icon name="cycle" className="w-4 h-4" />
              </span>
              <h2 className="text-base font-display text-ink">
                {isRotating ? 'Current cycle' : 'Fund progress'}
              </h2>
            </div>
            <Link to={`/groups/${groupId}/cycle`} className="text-xs text-forest underline flex items-center gap-0.5">
              Details <Icon name="chevronRight" className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!current && (
            <p className="text-sm text-ink-soft">
              {isAdmin ? (
                <Link to={`/groups/${groupId}/cycle`} className="text-forest underline">
                  {isRotating ? "Choose who's collecting" : 'Start the pool'}
                </Link>
              ) : isRotating ? (
                "No open round yet. Waiting on the admin to choose who's collecting."
              ) : (
                'No open round yet. Waiting on the admin to start it.'
              )}
            </p>
          )}

          {current && (
            <div className="flex items-center gap-4">
              <ProgressRing
                percent={expectedTotal > 0 ? (confirmedTotal / expectedTotal) * 100 : 0}
              />
              <div className="h-14 w-px bg-ink/10" />
              <div className="flex-1 min-w-0">
                {isRotating && (
                  <div className="flex items-center gap-2 text-sm font-medium text-ink mb-1.5">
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
                {!isRotating && myPayment && !myPayment.self_reported_paid && (
                  <Link
                    to={`/groups/${groupId}/cycle`}
                    className="mt-2 inline-block text-xs rounded-md bg-forest text-white px-2.5 py-1"
                  >
                    I paid
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>

        <section id="announcements" className="card-soft p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <span className="icon-badge sm">
                <Icon name="megaphone" className="w-4 h-4" />
              </span>
              <h2 className="text-base font-display text-ink">Announcements</h2>
            </div>
            <Link
              to={`/groups/${groupId}/announcements`}
              className="text-xs text-forest underline flex items-center gap-0.5"
            >
              See all <Icon name="chevronRight" className="w-3.5 h-3.5" />
            </Link>
          </div>
          {announcements.length === 0 && <p className="text-sm text-ink-soft">No announcements yet.</p>}
          {announcements.map((a) => (
            <div key={a.id} className="bg-gold-soft border border-gold/40 rounded-xl px-4 py-3 text-sm text-ink">
              <p className="whitespace-pre-wrap">{a.message}</p>
              <p className="text-[11px] text-ink-soft mt-1.5">
                {a.profiles?.full_name ?? 'Admin'} · {new Date(a.created_at).toLocaleDateString()}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  )
}
