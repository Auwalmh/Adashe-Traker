import { supabase } from './supabaseClient'

/**
 * Sends a one-time passcode to the given phone number via Supabase's
 * phone auth. Requires an SMS provider (Twilio/MessageBird/Vonage) to
 * be configured under Supabase Dashboard -> Authentication -> Providers -> Phone.
 *
 * @param {string} phone - E.164 format, e.g. "+2348012345678"
 */
export async function requestOtp(phone) {
  const { error } = await supabase.auth.signInWithOtp({ phone })
  if (error) throw error
}

/**
 * Verifies the 6-digit code the user received by SMS and completes sign-in.
 */
export async function verifyOtp(phone, token) {
  const { data, error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: 'sms',
  })
  if (error) throw error
  return data.session
}

/**
 * Ensures a row exists in public.profiles for the signed-in user.
 * Call this right after a successful OTP verification (first login).
 */
export async function ensureProfile(fullName) {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not signed in')

  const { data: existing } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (existing) return existing

  const { data, error } = await supabase
    .from('profiles')
    .insert({ id: user.id, full_name: fullName, phone: user.phone })
    .select()
    .single()

  if (error) throw error
  return data
}

export async function signOut() {
  await supabase.auth.signOut()
}
