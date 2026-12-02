import { useSearchParams } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { JoinGameForm } from '../components/JoinGameForm'
import { tx } from '../i18n'
import '../games.css'

/** Student: the Join game tab. Just the code box, big, so it's quick on a phone or Chromebook. ?code= fills it in. */
export function StudentJoin() {
  const [params] = useSearchParams()
  return (
    <StudentShell>
      <section className="s-card g-join-card">
        <h1>{tx('Join game')}</h1>
        <JoinGameForm big initialCode={params.get('code') ?? ''} />
      </section>
    </StudentShell>
  )
}
