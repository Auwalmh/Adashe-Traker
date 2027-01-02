import { supabase } from './supabaseClient'
import { enqueueAction } from './offlineQueue'

// ---------- Profile ----------

export function getGroupJoinLink(inviteCode) {
  return `${window.location.origin}/join/${inviteCode}`
}

export async function updateProfile({ userId, fullName, avatarFile }) {
  let avatarUrl
  if (avatarFile) {
    const ext = avatarFile.name.split('.').pop() || 'jpg'
    const path = `${userId}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, avatarFile, { upsert: true })
    if (uploadError) throw uploadError
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    avatarUrl = data.publicUrl
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: fullName, ...(avatarUrl ? { avatar_url: avatarUrl } : {}) })
    .eq('id', userId)
    .select()
    .single()
  if (error) throw error
  return data
}

// Admin adds someone directly by phone number, skipping the invite
// code flow entirely. Only works if that phone already has an account.
export async function adminAddMemberByPhone({ groupId, phone }) {
  const { error } = await supabase.rpc('admin_add_member_by_phone', {
    p_group_id: groupId,
    p_phone: phone,
  })
  if (error) throw error
}

// Promotes or demotes a member to/from admin. The server blocks
// demoting the group's last remaining admin.
export async function setMemberAdmin({ groupId, memberId, makeAdmin }) {
  const { error } = await supabase.rpc('set_member_admin', {
    p_group_id: groupId,
    p_member_id: memberId,
    p_make_admin: makeAdmin,
  })
  if (error) throw error
}

// A member removes themselves from a group. The server blocks this
// if the caller is the group's only remaining admin.
export async function leaveGroup(groupId) {
  const { error } = await supabase.rpc('leave_group', { p_group_id: groupId })
  if (error) throw error
}

// ---------- Group profile (photo + description) ----------

export async function updateGroupInfo({ groupId, name, description, photoFile }) {
  let photoUrl
  if (photoFile) {
    const ext = photoFile.name.split('.').pop() || 'jpg'
    const path = `${groupId}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage
      .from('group-photos')
      .upload(path, photoFile, { upsert: true })
    if (uploadError) throw uploadError
    const { data } = supabase.storage.from('group-photos').getPublicUrl(path)
    photoUrl = data.publicUrl
  }

  const { error } = await supabase
    .from('groups')
    .update({ name, description, ...(photoUrl ? { photo_url: photoUrl } : {}) })
    .eq('id', groupId)
  if (error) throw error
}

// Rough lifetime total: every paid-in payment across every cycle the
// group has ever had, at the group's current contribution amount.
// Rotating groups only count a payment once the collector has
// confirmed it; pooled groups have no collector, so a member's own
// "I paid" report is what counts.
export async function fetchGroupLifetimeTotal(groupId, contributionAmount, groupType = 'rotating') {
  const { data: cycles, error } = await supabase
    .from('cycles')
    .select('id')
    .eq('group_id', groupId)
  if (error) throw error
  const cycleIds = cycles.map((c) => c.id)
  if (cycleIds.length === 0) return 0

  const paidColumn = groupType === 'pooled' ? 'self_reported_paid' : 'collector_confirmed'
  const { count, error: countError } = await supabase
    .from('payments')
    .select('id', { count: 'exact', head: true })
    .in('cycle_id', cycleIds)
    .eq(paidColumn, true)
  if (countError) throw countError
  return (count ?? 0) * contributionAmount
}

// ---------- Bank details ----------

export async function updateGroupBankDetails({
  groupId,
  bankName,
  bankAccountName,
  bankAccountNumber,
}) {
  const { error } = await supabase
    .from('groups')
    .update({
      bank_name: bankName,
      bank_account_name: bankAccountName,
      bank_account_number: bankAccountNumber,
    })
    .eq('id', groupId)
  if (error) throw error
}

// ---------- Announcements ----------

export async function fetchAnnouncements(groupId) {
  const { data, error } = await supabase
    .from('announcements')
    .select('*, profiles(full_name)')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function postAnnouncement({ groupId, authorId, message }) {
  const { error } = await supabase
    .from('announcements')
    .insert({ group_id: groupId, author_id: authorId, message })
  if (error) throw error
}

export async function deleteAnnouncement(id) {
  const { error } = await supabase.from('announcements').delete().eq('id', id)
  if (error) throw error
}

export async function updateAnnouncement({ id, message }) {
  const { error } = await supabase.from('announcements').update({ message }).eq('id', id)
  if (error) throw error
}

// ---------- Feedback ----------
// Any member can send feedback; only the group's admins can read it.

export async function submitFeedback({ groupId, userId, message }) {
  const { error } = await supabase
    .from('feedback')
    .insert({ group_id: groupId, user_id: userId, message })
  if (error) throw error
}

export async function fetchFeedback(groupId) {
  const { data, error } = await supabase
    .from('feedback')
    .select('*, profiles(full_name)')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

// ---------- Groups ----------

export async function createGroup({
  name,
  contributionAmount,
  currency,
  frequency,
  userId,
  groupType = 'rotating',
}) {
  const { data: group, error } = await supabase
    .from('groups')
    .insert({
      name,
      contribution_amount: contributionAmount,
      currency,
      frequency: frequency || null,
      created_by: userId,
      group_type: groupType,
    })
    .select()
    .single()
  if (error) throw error

  // Creator becomes member #0 and admin. Deliberately not chaining
  // .select() onto this insert: the group_members select policy
  // checks membership via is_group_member(), which queries this same
  // table — asking Postgres to RETURN the row we just inserted, in
  // the same statement, runs into that self-reference and gets
  // rejected as an RLS violation even though the insert itself is
  // fine. Fetching it back afterward, as its own request, avoids that.
  const { error: memberError } = await supabase.from('group_members').insert({
    group_id: group.id,
    user_id: userId,
    position: 0,
    is_admin: true,
  })
  if (memberError) throw memberError

  // Pooled groups have no separate "start" step — there's only one
  // ongoing fund, so open it right away with the creator as its
  // first (and so far only) member.
  if (groupType === 'pooled') {
    const { data: member, error: fetchMemberError } = await supabase
      .from('group_members')
      .select('id')
      .eq('group_id', group.id)
      .eq('user_id', userId)
      .single()
    if (fetchMemberError) throw fetchMemberError
    await startNextCycle({ groupId: group.id, members: [member], dueDate: null })
  }

  return group
}

export async function joinGroupByCode({ inviteCode, userId }) {
  const { data: membership, error } = await supabase.rpc('join_group_by_invite_code', {
    p_invite_code: inviteCode.trim().toLowerCase(),
    p_user_id: userId,
  })
  if (error) throw error

  // Now that the membership row exists, the normal select policy lets
  // us read the group back directly.
  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('*')
    .eq('id', membership.group_id)
    .single()
  if (groupError) throw groupError

  return group
}

export async function fetchMyGroups(userId) {
  const { data, error } = await supabase
    .from('group_members')
    .select('position, is_admin, groups(*)')
    .eq('user_id', userId)
  if (error) throw error
  return data.map((row) => ({ ...row.groups, myPosition: row.position, isAdmin: row.is_admin }))
}

export async function fetchGroupDetail(groupId) {
  const { data: group, error } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single()
  if (error) throw error

  const { data: members, error: membersError } = await supabase
    .from('group_members')
    .select('*, profiles(full_name, phone, avatar_url)')
    .eq('group_id', groupId)
    .order('position', { ascending: true })
  if (membersError) throw membersError

  return { group, members }
}

// ---------- Cycles ----------

export async function fetchCycles(groupId) {
  const { data, error } = await supabase
    .from('cycles')
    .select('*, group_members!cycles_collector_member_id_fkey(id, profiles(full_name, avatar_url))')
    .eq('group_id', groupId)
    .order('cycle_number', { ascending: false })
  if (error) throw error
  return data
}

export async function fetchCurrentCycleWithPayments(groupId) {
  const { data: cycle, error } = await supabase
    .from('cycles')
    .select('*, group_members!cycles_collector_member_id_fkey(id, profiles(full_name, avatar_url))')
    .eq('group_id', groupId)
    .eq('status', 'open')
    .order('cycle_number', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!cycle) return null

  const { data: payments, error: paymentsError } = await supabase
    .from('payments')
    .select('*, group_members(id, profiles(full_name, avatar_url))')
    .eq('cycle_id', cycle.id)
  if (paymentsError) throw paymentsError

  return { cycle, payments }
}

/**
 * Admin action: close the current round. This only marks it
 * completed — it does NOT start the next one. Starting the next
 * round (with a freshly chosen collector, for rotating groups) is a
 * separate, deliberate admin action via startNextCycle below.
 */
export async function finishCycle({ cycleId }) {
  const { error } = await supabase.from('cycles').update({ status: 'completed' }).eq('id', cycleId)
  if (error) throw error
}

/**
 * Admin action: open a new round.
 *
 * Rotating groups: the admin picks who collects this round by hand
 * (real esusu/adashe groups agree on the order among themselves —
 * it isn't something the app should assign automatically), so
 * `collectorMemberId` is required.
 *
 * Pooled groups: there's no collector at all — contributions always
 * go to the group's own "Where to pay" account — so
 * `collectorMemberId` is omitted/null.
 *
 * Either way this also creates an (unpaid) payments row for every
 * current member so the round has something to render immediately.
 */
export async function startNextCycle({ groupId, members, dueDate, collectorMemberId = null }) {
  const { data: lastCycle } = await supabase
    .from('cycles')
    .select('cycle_number')
    .eq('group_id', groupId)
    .order('cycle_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  const nextNumber = (lastCycle?.cycle_number ?? 0) + 1

  const { data: cycle, error } = await supabase
    .from('cycles')
    .insert({
      group_id: groupId,
      cycle_number: nextNumber,
      collector_member_id: collectorMemberId,
      due_date: dueDate,
    })
    .select()
    .single()
  if (error) throw error

  const paymentRows = members.map((m) => ({ cycle_id: cycle.id, member_id: m.id }))
  const { error: paymentsError } = await supabase.from('payments').insert(paymentRows)
  if (paymentsError) throw paymentsError

  return cycle
}

// For the rotating-group collector picker: which members have
// already had a turn, so the admin can see who's left without the
// app forcing an order on them.
export async function fetchCollectorHistory(groupId) {
  const { data, error } = await supabase
    .from('cycles')
    .select('collector_member_id')
    .eq('group_id', groupId)
    .not('collector_member_id', 'is', null)
  if (error) throw error
  return new Set(data.map((c) => c.collector_member_id))
}

// ---------- Payments (online + offline-queued) ----------

// Uploads an optional proof-of-payment photo to private storage and
// returns its path, or null if no file was given. Requires network,
// so it's only attempted when online (the offline queue just stores
// the paid/unpaid flag and skips the photo if offline).
async function uploadProofPhoto({ file, groupId, cycleId, userId }) {
  if (!file) return null
  const ext = file.name.split('.').pop() || 'jpg'
  const path = `${groupId}/${cycleId}/${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('payment-proofs').upload(path, file)
  if (error) throw error
  return path
}

export async function getProofPhotoUrl(proofPath) {
  if (!proofPath) return null
  const { data, error } = await supabase.storage
    .from('payment-proofs')
    .createSignedUrl(proofPath, 60 * 10) // valid 10 minutes
  if (error) throw error
  return data.signedUrl
}

async function _selfReportPaid({ paymentId, paid, proofPath }) {
  const { error } = await supabase
    .from('payments')
    .update({
      self_reported_paid: paid,
      self_reported_at: new Date().toISOString(),
      ...(proofPath ? { proof_path: proofPath } : {}),
    })
    .eq('id', paymentId)
  if (error) throw error
}

async function _confirmReceived({ paymentId, confirmed }) {
  const { error } = await supabase
    .from('payments')
    .update({ collector_confirmed: confirmed, collector_confirmed_at: new Date().toISOString() })
    .eq('id', paymentId)
  if (error) throw error
}

// Collector/admin rejects a self-report: reverts it to unpaid so the
// member sees it as outstanding again next time they open the group.
async function _rejectPayment({ paymentId }) {
  const { error } = await supabase
    .from('payments')
    .update({
      self_reported_paid: false,
      self_reported_at: null,
      proof_path: null,
      collector_confirmed: false,
      collector_confirmed_at: null,
      collector_rejected_at: new Date().toISOString(),
    })
    .eq('id', paymentId)
  if (error) throw error
}

export async function selfReportPaid({ paymentId, paid, file, groupId, cycleId, userId }) {
  if (!navigator.onLine) {
    // Photos need network; queue just the paid flag for now.
    enqueueAction('selfReportPaid', { paymentId, paid })
    return
  }
  const proofPath = await uploadProofPhoto({ file, groupId, cycleId, userId })
  await _selfReportPaid({ paymentId, paid, proofPath })
}

export async function confirmReceived(args) {
  if (!navigator.onLine) {
    enqueueAction('confirmReceived', args)
    return
  }
  await _confirmReceived(args)
}

export async function rejectPayment(args) {
  if (!navigator.onLine) {
    enqueueAction('rejectPayment', args)
    return
  }
  await _rejectPayment(args)
}

export const offlineHandlers = {
  selfReportPaid: _selfReportPaid,
  confirmReceived: _confirmReceived,
  rejectPayment: _rejectPayment,
}

export async function flagDispute({ paymentId }) {
  const { error } = await supabase.from('payments').update({ disputed: true }).eq('id', paymentId)
  if (error) throw error
}

export async function resolveDispute({ paymentId }) {
  const { error } = await supabase.from('payments').update({ disputed: false }).eq('id', paymentId)
  if (error) throw error
}
