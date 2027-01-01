// A small, consistent-stroke icon set so the app isn't reaching for an
// external icon library just for a dozen glyphs. Every icon shares the
// same viewBox/stroke conventions so they drop into .icon-badge cleanly.
const PATHS = {
  card: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2.5" />
      <path d="M3 10.5h18" />
      <circle cx="7.5" cy="15" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  cycle: (
    <>
      <path d="M4 12a8 8 0 0 1 14-5.2M4 12a8 8 0 0 0 14 5.2M18 4v3.5h-3.5M6 20v-3.5h3.5" />
    </>
  ),
  megaphone: (
    <>
      <path d="M3 10v4a1.5 1.5 0 0 0 1.5 1.5H6l8 4V4.5L6 8.5H4.5A1.5 1.5 0 0 0 3 10Z" />
      <path d="M18 9.5a3 3 0 0 1 0 5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.2a3 3 0 0 1 0 5.6M19.5 19a5 5 0 0 0-4-4.9" />
    </>
  ),
  history: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.1" />
    </>
  ),
  chat: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5Z" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ),
  exit: (
    <>
      <path d="M10 7V5.5A1.5 1.5 0 0 1 11.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6.5A1.5 1.5 0 0 1 10 18.5V17" />
      <path d="M14 12H3.5M6.5 8.5 3 12l3.5 3.5" />
    </>
  ),
  link: (
    <>
      <path d="M9.5 14.5 14.5 9.5" />
      <path d="M11 6.5 12.6 4.9a3.2 3.2 0 0 1 4.5 4.5L15.5 11" />
      <path d="M13 17.5 11.4 19.1a3.2 3.2 0 0 1-4.5-4.5L8.5 13" />
    </>
  ),
  chevronRight: <path d="M9 6l6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
}

export default function Icon({ name, className = 'w-5 h-5', strokeWidth = 1.8 }) {
  const path = PATHS[name]
  if (!path) return null
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {path}
    </svg>
  )
}
