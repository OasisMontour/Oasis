import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import Brand from './Brand'
import '../student.css'
import { tx } from '../i18n'

/** Student pages: To-do, Classes, Settings (beta item 3). The signed-in address lives in Settings, not up here. */
export function StudentShell({ children }: { children: ReactNode }) {
  const { isAdmin, gamesOn } = useAuth()
  const { pathname } = useLocation()
  return (
    <div className="student-home">
      <header className="s-top">
        <Brand />
        <nav className="s-nav" aria-label={tx("Student")}>
          <NavLink to="/student" end>{tx("To-do")}</NavLink>
          <NavLink to="/student/classes">{tx("Classes")}</NavLink>
          {gamesOn && (
            <>
              <NavLink to="/student/join">{tx("Join game")}</NavLink>
              <NavLink to="/student/games">{tx("Games")}</NavLink>
              <NavLink to="/student/character">{tx("Character")}</NavLink>
            </>
          )}
          <NavLink to="/student/settings">{tx("Settings")}</NavLink>
        </nav>
        <Link className="s-btn ghost" to={`/report?from=${encodeURIComponent(pathname)}`}>
          {tx("Report a bug")}</Link>
        {isAdmin && (
          <Link className="s-btn ghost" to="/admin">
            {tx("Admin")}</Link>
        )}
      </header>
      <main className="s-main">{children}</main>
    </div>
  )
}
