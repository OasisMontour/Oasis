import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { tx } from '../i18n'

// The Oasis mark + name, at the left of every page header. It links home: the teacher dashboard, the student
// to-do list, or the sign-in page when signed out (`to` overrides, e.g. the admin page links to /admin).
export default function Brand({ suffix, to }: { suffix?: string; to?: string }) {
  const { profile } = useAuth()
  const home = to ?? (profile?.role === 'teacher' ? '/teacher' : profile?.role === 'student' ? '/student' : '/')
  return (
    <Link className="brand" to={home} aria-label={tx('Oasis home')}>
      <img src="/logo.svg" alt="" width={24} height={24} />
      <span aria-hidden="true">{tx("Oasis")}{suffix ? ` ${suffix}` : ''}</span>
    </Link>
  )
}
