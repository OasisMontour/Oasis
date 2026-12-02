import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { TeacherBar } from './TeacherBar'
import { StudentShell } from './StudentShell'

/** The teacher header or the student menu around a Games page (the set editor is shared). */
export function GamesShell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  if (profile?.role === 'teacher')
    return (
      <main className="page narrow">
        <TeacherBar />
        {children}
      </main>
    )
  return <StudentShell>{children}</StudentShell>
}
