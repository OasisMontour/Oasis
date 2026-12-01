import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, cleanCode, gameError } from '../lib/games'
import { tx } from '../i18n'

/** The code box students type the game code into. `big` is the Join game tab's version. */
export function JoinGameForm({ big = false, initialCode = '' }: { big?: boolean; initialCode?: string }) {
  const navigate = useNavigate()
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  const join = async (e: FormEvent) => {
    e.preventDefault()
    const c = cleanCode(code)
    if (!c) return setError(tx('Game codes are 6 numbers.'))
    setError(null)
    setJoining(true)
    try {
      navigate(`/student/games/${await api.join(c)}`)
    } catch (err) {
      setError(gameError(err as Error))
      setJoining(false)
    }
  }

  return (
    <>
      <form className={big ? 'g-join big' : 'row'} onSubmit={join}>
        <input className="text" inputMode="numeric" autoComplete="off" maxLength={9} value={code} autoFocus={big}
          onChange={(e) => setCode(e.target.value)} placeholder="123 456" aria-label={tx('Game code')}
          style={big ? undefined : { fontSize: '1.4rem', width: '11ch', letterSpacing: '.1em' }} />
        <button className={big ? 's-btn primary big' : 's-btn primary'} disabled={joining}>{joining ? tx('Joining…') : tx('Join')}</button>
      </form>
      <p className="s-muted">{tx("Type the code from the board or the host's screen.")}</p>
      {error && <p className="s-alert" role="alert">{error}</p>}
    </>
  )
}
