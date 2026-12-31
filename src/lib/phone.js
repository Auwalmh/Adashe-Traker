// A small curated list rather than a full ISO country list — enough
// to cover where this app's groups actually are, plus a few common
// outside options. Nigeria first since that's the primary market.
export const COUNTRIES = [
  { name: 'Nigeria', iso: 'NG', dial: '+234', flag: '🇳🇬' },
  { name: 'Ghana', iso: 'GH', dial: '+233', flag: '🇬🇭' },
  { name: 'Kenya', iso: 'KE', dial: '+254', flag: '🇰🇪' },
  { name: 'South Africa', iso: 'ZA', dial: '+27', flag: '🇿🇦' },
  { name: 'Egypt', iso: 'EG', dial: '+20', flag: '🇪🇬' },
  { name: 'Cameroon', iso: 'CM', dial: '+237', flag: '🇨🇲' },
  { name: 'Niger', iso: 'NE', dial: '+227', flag: '🇳🇪' },
  { name: 'Senegal', iso: 'SN', dial: '+221', flag: '🇸🇳' },
  { name: "Ivory Coast", iso: 'CI', dial: '+225', flag: '🇨🇮' },
  { name: 'Tanzania', iso: 'TZ', dial: '+255', flag: '🇹🇿' },
  { name: 'Uganda', iso: 'UG', dial: '+256', flag: '🇺🇬' },
  { name: 'United Kingdom', iso: 'GB', dial: '+44', flag: '🇬🇧' },
  { name: 'United States', iso: 'US', dial: '+1', flag: '🇺🇸' },
  { name: 'Canada', iso: 'CA', dial: '+1', flag: '🇨🇦' },
  { name: 'United Arab Emirates', iso: 'AE', dial: '+971', flag: '🇦🇪' },
  { name: 'Saudi Arabia', iso: 'SA', dial: '+966', flag: '🇸🇦' },
  { name: 'India', iso: 'IN', dial: '+91', flag: '🇮🇳' },
]

// Builds a full E.164 number from a dial code and whatever the person
// typed locally — strips non-digits and a leading 0 (Nigerian-style
// local numbers are usually written as 0803... but the country code
// already implies the leading 0 is dropped).
export function toE164(dial, localRaw) {
  const digits = (localRaw || '').replace(/\D/g, '').replace(/^0+/, '')
  return digits ? `${dial}${digits}` : ''
}
