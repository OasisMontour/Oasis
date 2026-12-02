import { useAuth } from '../auth/AuthProvider'

/** Where the Games pages live for whoever is signed in: /teacher/games or /student/games. */
export function useGamesBase() {
  const { profile } = useAuth()
  return profile?.role === 'teacher' ? '/teacher/games' : '/student/games'
}
