const SIZES = {
  sm: { box: 'h-8 w-8', text: 'text-xs' },
  md: { box: 'h-10 w-10', text: 'text-sm' },
  lg: { box: 'h-20 w-20', text: 'text-2xl' },
}

export default function Avatar({ name, url, size = 'sm' }) {
  const { box, text } = SIZES[size] ?? SIZES.sm
  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?'
  if (url) {
    return (
      <img
        src={url}
        alt={name ?? 'Member'}
        className={`${box} rounded-full object-cover shrink-0 bg-emerald-100`}
      />
    )
  }
  return (
    <div
      className={`${box} ${text} rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-semibold shrink-0`}
    >
      {initial}
    </div>
  )
}
