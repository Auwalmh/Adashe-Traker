import { useState } from 'react'
import { COUNTRIES, toE164 } from '../lib/phone'

// Country-code dropdown + local-number field, combined. Emits a full
// E.164 number (e.g. +2348012345678) via onChange so callers never
// have to think about the + prefix themselves.
export default function PhoneInput({ onChange, placeholder = '802 345 6789' }) {
  const [countryIdx, setCountryIdx] = useState(0)
  const [local, setLocal] = useState('')

  function update(nextIdx, nextLocal) {
    setCountryIdx(nextIdx)
    setLocal(nextLocal)
    onChange(toE164(COUNTRIES[nextIdx].dial, nextLocal))
  }

  return (
    <div className="flex gap-2">
      <select
        value={countryIdx}
        onChange={(e) => update(Number(e.target.value), local)}
        aria-label="Country"
        className="shrink-0 rounded-lg border border-ink/20 bg-white px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
      >
        {COUNTRIES.map((c, i) => (
          <option key={c.iso} value={i}>
            {c.flag} {c.dial}
          </option>
        ))}
      </select>
      <input
        type="tel"
        inputMode="numeric"
        required
        placeholder={placeholder}
        value={local}
        onChange={(e) => update(countryIdx, e.target.value)}
        className="flex-1 min-w-0 rounded-lg border border-ink/20 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
      />
    </div>
  )
}
