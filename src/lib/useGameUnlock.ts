import { useEffect, useState } from 'react'
import { api, type GameUnlock } from './games'

/**
 * Learn first, then play. Shows whether this student's games are unlocked and, if not, the assignment to finish
 * and the score it needs. The server enforces the rule; this only explains it.
 */
export function useGameUnlock(): GameUnlock | null {
  const [state, setState] = useState<GameUnlock | null>(null)
  useEffect(() => {
    let live = true
    // If the check fails, show nothing: the server still decides when a game starts.
    api.myGameUnlock().then((s) => live && setState(s), () => undefined)
    return () => {
      live = false
    }
  }, [])
  return state
}

