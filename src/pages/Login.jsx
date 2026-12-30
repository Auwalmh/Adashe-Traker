import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { requestOtp, verifyOtp, ensureProfile } from '../lib/auth'
import { useAuth } from '../context/AuthContext'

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
    <div className="min-h-dvh flex items-center justify-center bg-stone-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-stone-200 p-6">
        <h1 className="text-xl font-semibold text-stone-900 mb-1">Adashe Tracker</h1>
        <p className="text-sm text-stone-500 mb-6">
          {step === 'phone'
            ? 'Enter your phone number to sign in or create an account.'
            : `Enter the code sent to ${phone}.`}
        </p>

        {step === 'phone' && (
          <form onSubmit={handleSendCode} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                Phone number
              </label>
              <input
                type="tel"
                required
                placeholder="+2348012345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
              <p className="mt-1 text-xs text-stone-400">
                Include your country code, e.g. +234 for Nigeria.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Your name</label>
              <input
                type="text"
                required
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-800 text-white font-medium py-2.5 text-sm disabled:opacity-60"
            >
              {loading ? 'Sending code…' : 'Send code'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                6-digit code
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-800 text-white font-medium py-2.5 text-sm disabled:opacity-60"
            >
              {loading ? 'Verifying…' : 'Verify & continue'}
            </button>
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="w-full text-xs text-stone-500 underline"
            >
              Use a different number
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
