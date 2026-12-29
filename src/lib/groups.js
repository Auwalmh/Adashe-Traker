import { supabase } from './supabaseClient'
import { enqueueAction } from './offlineQueue'

// ---------- Groups ----------

export async function createGroup({ name, contributionAmount, currency, frequency, userId }) {
  const { data: group, error } = await supabase
    .from('groups')
    .insert({
      name,
      contribution_amount: contributionAmount,
      currency,
      frequency,
      created_by: userId,
    })
    .select()
    .single()
  if (error) throw error

  // Creator becomes member #0 and admin.
  const { error: memberError } = await supabase.from('group_members').insert({
    group_id: group.id,
    user_id: userId,
    position: 0,
    is_admin: true,
  })
  if (memberError) throw memberError

  return group
}

export async function joinGroupByCode({ inviteCode, userId }) {
  const { data: groups, error } = await supabase.rpc('get_group_by_invite_code', {
    p_invite_code: inviteCode.trim().toLowerCase(),
  })
  if (error) throw error
  const group = groups?.[0]
  if (!group) throw new Error('No group found with that invite code.')

  const { count } = await supabase
    .from('group_members')
    .select('*', { count: 'exact', head: true })
    .eq('group_id', group.id)

  const { error: memberError } = await supabase.from('group_members').insert({
    group_id: group.id,
    user_id: userId,
    position: count ?? 0,
    is_admin: false,
  })
  if (memberError) throw memberError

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
    .select('*, profiles(full_name, phone)')
    .eq('group_id', groupId)
    .order('position', { ascending: true })
  if (membersError) throw membersError

  return { group, members }
}

// ---------- Cycles ----------

export async function fetchCycles(groupId) {
  const { data, error } = await supabase
    .from('cycles')
    .select('*, group_members!cycles_collector_member_id_fkey(id, profiles(full_name))')
    .eq('group_id', groupId)
    .order('cycle_number', { ascending: false })
  if (error) throw error
  return data
}

export async function fetchCurrentCycleWithPayments(groupId) {
  const { data: cycle, error } = await supabase
    .from('cycles')
    .select('*, group_members!cycles_collector_member_id_fkey(id, profiles(full_name))')
    .eq('group_id', groupId)
    .eq('status', 'open')
    .order('cycle_number', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!cycle) return null

  const { data: payments, error: paymentsError } = await supabase
    .from('payments')
    .select('*, group_members(id, profiles(full_name))')
    .eq('cycle_id', cycle.id)
  if (paymentsError) throw paymentsError

  return { cycle, payments }
}

/**
 * Admin action: open the next cycle. Picks the next member in rotation
 * order as collector and creates a payments row (unpaid) for every
 * member so the dashboard has something to render immediately.
 */
export async function startNextCycle({ groupId, members, dueDate }) {
  const { data: lastCycle } = await supabase
    .from('cycles')
    .select('cycle_number')
    .eq('group_id', groupId)
    .order('cycle_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  const nextNumber = (lastCycle?.cycle_number ?? 0) + 1
  const collector = members[(nextNumber - 1) % members.length]

  const { data: cycle, error } = await supabase
    .from('cycles')
    .insert({
      group_id: groupId,
      cycle_number: nextNumber,
      collector_member_id: collector.id,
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

// ---------- Payments (online + offline-queued) ----------

async function _selfReportPaid({ paymentId, paid }) {
  const { error } = await supabase
    .from('payments')
    .update({ self_reported_paid: paid, self_reported_at: new Date().toISOString() })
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

export async function selfReportPaid(args) {
  if (!navigator.onLine) {
    enqueueAction('selfReportPaid', args)
    return
  }
  await _selfReportPaid(args)
}

export async function confirmReceived(args) {
  if (!navigator.onLine) {
    enqueueAction('confirmReceived', args)
    return
  }
  await _confirmReceived(args)
}

export const offlineHandlers = {
  selfReportPaid: _selfReportPaid,
  confirmReceived: _confirmReceived,
}

export async function flagDispute({ paymentId }) {
  const { error } = await supabase.from('payments').update({ disputed: true }).eq('id', paymentId)
  if (error) throw error
}

export async function resolveDispute({ paymentId }) {
  const { error } = await supabase.from('payments').update({ disputed: false }).eq('id', paymentId)
  if (error) throw error
}
