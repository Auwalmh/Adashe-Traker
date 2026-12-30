import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { requestOtp, verifyOtp, ensureProfile } from '../lib/auth'
import { useAuth } from '../context/AuthContext'

function TurnsMotif() {
  // Three offset, broken arcs standing for members taking turns in a
  // rotating cycle — the idea at the center of adashe/esusu/ajo.
  return (
    <svg viewBox="0 0 200 200" className="h-28 w-28" aria-hidden="true">
      <circle
        cx="100" cy="100" r="86"
        fill="none" stroke="#F3E4CC" strokeWidth="3"
        strokeDasharray="140 180" strokeLinecap="round"
        transform="rotate(-20 100 100)"
      />
      <circle
        cx="100" cy="100" r="64"
        fill="none" stroke="#B9802E" strokeWidth="3"
        strokeDasharray="95 140" strokeLinecap="round"
        transform="rotate(140 100 100)"
      />
      <circle
        cx="100" cy="100" r="42"
        fill="none" stroke="#F3E4CC" strokeWidth="3" strokeOpacity="0.55"
        strokeDasharray="60 100" strokeLinecap="round"
        transform="rotate(60 100 100)"
      />
    </svg>
  )
}

export default function Login() {
  const [step, setStep] = useState('phone') // 'phone' | 'otp'
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { refreshProfile } = useAuth()
  const redirectTo = location.state?.from?.pathname ?? '/'

  function normalizePhone(raw) {
    // Strip spaces, dashes, parentheses, dots; ensure a leading +.
    let cleaned = raw.trim().replace(/[\s\-().]/g, '')
    if (!cleaned.startsWith('+')) {
      cleaned = `+${cleaned}`
    }
    return cleaned
  }

  async function handleSendCode(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const normalized = normalizePhone(phone)
      setPhone(normalized)
      await requestOtp(normalized)
      setStep('otp')
    } catch (err) {
      setError(err.message ?? 'Could not send code. Check the number and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleVerify(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await verifyOtp(phone, code)
      await ensureProfile(fullName || 'Member')
      await refreshProfile()
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(err.message ?? 'Invalid code. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-paper">
      <div className="bg-forest text-paper px-6 pt-12 pb-10 flex flex-col items-center text-center">
        <TurnsMotif />
        <h1 className="font-display text-3xl mt-4">Adashe</h1>
        <p className="text-sm text-paper/70 mt-1 max-w-[22ch]">
          Keep track of who has paid and whose turn is next — no notebook needed.
        </p>
      </div>

      <div className="flex-1 px-5 -mt-5">
        <div className="w-full max-w-sm mx-auto bg-paper border border-ink/10 rounded-2xl p-6">
          <p className="text-sm text-ink-soft mb-5">
            {step === 'phone'
              ? 'Enter your phone number to sign in or create an account.'
              : `Enter the code sent to ${phone}.`}
          </p>

          {step === 'phone' && (
            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">Your name</label>
                <input
                  type="text"
                  required
                  placeholder="Full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1">Phone number</label>
                <input
                  type="tel"
                  required
                  placeholder="+2348012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
                />
                <p className="mt-1 text-xs text-ink-soft">
                  Include your country code, e.g. +234 for Nigeria.
                </p>
              </div>
              {error && <p className="text-sm text-rose">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-forest text-paper font-medium py-2.5 text-sm disabled:opacity-60"
              >
                {loading ? 'Sending code…' : 'Send code'}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">6-digit code</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-white px-3 py-2 text-sm tracking-widest tabular-amount focus:outline-none focus:ring-2 focus:ring-forest"
                />
              </div>
              {error && <p className="text-sm text-rose">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-forest text-paper font-medium py-2.5 text-sm disabled:opacity-60"
              >
                {loading ? 'Verifying…' : 'Verify & continue'}
              </button>
              <button
                type="button"
                onClick={() => setStep('phone')}
                className="w-full text-xs text-ink-soft underline"
              >
                Use a different number
              </button>
            </form>
          )}
        </div>
      </div>
      <div className="h-6" />
    </div>
  )
}
