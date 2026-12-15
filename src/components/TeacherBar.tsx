import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import Brand from './Brand'
import { tx } from '../i18n'

/** Header for teacher pages: Lessons, Settings, Report a bug (always visible), Admin, Sign out. */
export function TeacherBar() {
  const { isAdmin, signOut } = useAuth()
  const { pathname } = useLocation()
  return (
    <header className="bar teacher-bar">
      <Brand />
      <nav aria-label={tx("Teacher")} className="tnav">
        <NavLink to="/teacher" end>{tx("Home")}</NavLink>
        <NavLink to="/teacher/games">{tx("Games")}</NavLink>
        <NavLink to="/teacher/flashcards">{tx("Flashcards")}</NavLink>
        <NavLink to="/teacher/characters">{tx("Characters")}</NavLink>
        <NavLink to="/teacher/settings">{tx("Settings")}</NavLink>
      </nav>
      <Link to={`/report?from=${encodeURIComponent(pathname)}`}>{tx("Report a bug")}</Link>
      {isAdmin && <Link className="button" to="/admin">{tx("Admin")}</Link>}
      <button onClick={signOut}>{tx("Sign out")}</button>
    </header>
  )
}
