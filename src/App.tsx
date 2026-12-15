import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { RequireRole, RequireSignedIn } from './auth/RequireRole'
import { RequireAdmin } from './auth/RequireAdmin'
import { SignIn } from './pages/SignIn'
import { TeacherHome } from './pages/TeacherHome'
import { TeacherClass } from './pages/TeacherClass'
import { TeacherSettings } from './pages/TeacherSettings'
import { StudentHome } from './pages/StudentHome'
import { StudentClasses } from './pages/StudentClasses'
import { StudentSettings } from './pages/StudentSettings'
import { StudentPlayer } from './pages/StudentPlayer'
import { LessonBuilder } from './pages/LessonBuilder'
import { AssignmentResults } from './pages/AssignmentResults'
import { AdminHome } from './pages/AdminHome'
import { ReportBug } from './pages/ReportBug'
import { Changelog } from './pages/Changelog'
import { TeacherSignup } from './pages/TeacherSignup'
import { TeacherGames } from './pages/TeacherGames'
import { GameSetEditor } from './pages/GameSetEditor'
import { GameHost } from './pages/GameHost'
import { StudentGames } from './pages/StudentGames'
import { StudentJoin } from './pages/StudentJoin'
import { StudentGame } from './pages/StudentGame'
import { StudentPractice } from './pages/StudentPractice'
import { StudentCharacter } from './pages/StudentCharacter'
import { TeacherCharacters } from './pages/TeacherCharacters'
import { FlashDecks, FlashDeckEditor, FlashStudy } from './pages/Flashcards'
import { LegalFooter } from './components/LegalFooter'
import { BetaBanner } from './components/BetaBanner'
import { RosterAutoSync } from './components/RosterAutoSync'
import { LEGAL_DOCS, type LegalDocId } from './legal/docs'
import { tx } from './i18n'

const Legal = lazy(() => import('./pages/Legal'))

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <BetaBanner />
        <RosterAutoSync />
        <Routes>
          <Route path="/" element={<SignIn />} />
          {/* Any signed-in account; the server decides whether it becomes a teacher. */}
          <Route path="/teacher/signup" element={<RequireSignedIn><TeacherSignup /></RequireSignedIn>} />
          <Route path="/teacher" element={<RequireRole role="teacher"><TeacherHome /></RequireRole>} />
          <Route path="/teacher/classes/:id" element={<RequireRole role="teacher"><TeacherClass /></RequireRole>} />
          <Route path="/teacher/settings" element={<RequireRole role="teacher"><TeacherSettings /></RequireRole>} />
          <Route path="/teacher/lessons/new" element={<RequireRole role="teacher"><LessonBuilder /></RequireRole>} />
          <Route path="/teacher/lessons/:id" element={<RequireRole role="teacher"><LessonBuilder /></RequireRole>} />
          <Route path="/teacher/games" element={<RequireRole role="teacher"><TeacherGames /></RequireRole>} />
          <Route path="/teacher/games/sets/new" element={<RequireRole role="teacher"><GameSetEditor /></RequireRole>} />
          <Route path="/teacher/games/sets/:id" element={<RequireRole role="teacher"><GameSetEditor /></RequireRole>} />
          <Route path="/teacher/games/host/:id" element={<RequireRole role="teacher"><GameHost /></RequireRole>} />
          <Route path="/teacher/characters" element={<RequireRole role="teacher"><TeacherCharacters /></RequireRole>} />
          <Route path="/student/join" element={<RequireRole role="student"><StudentJoin /></RequireRole>} />
          <Route path="/student/games" element={<RequireRole role="student"><StudentGames /></RequireRole>} />
          <Route path="/student/games/sets/new" element={<RequireRole role="student"><GameSetEditor /></RequireRole>} />
          <Route path="/student/games/sets/:id" element={<RequireRole role="student"><GameSetEditor /></RequireRole>} />
          <Route path="/student/games/host/:id" element={<RequireRole role="student"><GameHost /></RequireRole>} />
          <Route path="/student/games/:id" element={<RequireRole role="student"><StudentGame /></RequireRole>} />
          <Route path="/student/practice/:setId" element={<RequireRole role="student"><StudentPractice /></RequireRole>} />
          <Route path="/student/character" element={<RequireRole role="student"><StudentCharacter /></RequireRole>} />
          <Route path="/teacher/assignments/:id" element={<RequireRole role="teacher"><AssignmentResults /></RequireRole>} />
          <Route path="/teacher/flashcards" element={<RequireRole role="teacher"><FlashDecks /></RequireRole>} />
          <Route path="/teacher/flashcards/new" element={<RequireRole role="teacher"><FlashDeckEditor /></RequireRole>} />
          <Route path="/teacher/flashcards/:id" element={<RequireRole role="teacher"><FlashStudy /></RequireRole>} />
          <Route path="/teacher/flashcards/:id/edit" element={<RequireRole role="teacher"><FlashDeckEditor /></RequireRole>} />
          <Route path="/student/flashcards" element={<RequireRole role="student"><FlashDecks /></RequireRole>} />
          <Route path="/student/flashcards/new" element={<RequireRole role="student"><FlashDeckEditor /></RequireRole>} />
          <Route path="/student/flashcards/:id" element={<RequireRole role="student"><FlashStudy /></RequireRole>} />
          <Route path="/student/flashcards/:id/edit" element={<RequireRole role="student"><FlashDeckEditor /></RequireRole>} />
          <Route path="/student" element={<RequireRole role="student"><StudentHome /></RequireRole>} />
          <Route path="/student/classes" element={<RequireRole role="student"><StudentClasses /></RequireRole>} />
          <Route path="/student/classes/:id" element={<RequireRole role="student"><StudentClasses /></RequireRole>} />
          <Route path="/student/settings" element={<RequireRole role="student"><StudentSettings /></RequireRole>} />
          {/* Google Classroom posts link here (supabase/functions/_shared/classroomHandler.ts studentAssignmentUrl). */}
          <Route path="/student/assignments/:id" element={<RequireRole role="student"><StudentPlayer /></RequireRole>} />
          <Route path="/admin" element={<RequireAdmin><AdminHome /></RequireAdmin>} />
          <Route path="/report" element={<RequireSignedIn><ReportBug /></RequireSignedIn>} />
          <Route path="/changelog" element={<RequireSignedIn><Changelog /></RequireSignedIn>} />
          {/* Legal pages are public: no sign-in. */}
          {(Object.keys(LEGAL_DOCS) as LegalDocId[]).map((id) => (
            <Route
              key={id}
              path={LEGAL_DOCS[id].path}
              element={
                <Suspense fallback={<p className="muted center">{tx("Loading…")}</p>}>
                  <Legal doc={id} />
                </Suspense>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <LegalFooter />
      </BrowserRouter>
    </AuthProvider>
  )
}
