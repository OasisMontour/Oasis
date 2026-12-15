import { Link } from 'react-router-dom'
import type { GameUnlock } from '../lib/games'
import { tx } from '../i18n'

/** Learn first, then play: unlocked, or the assignment to finish first. The server enforces the rule; this only explains it. */
export function GameUnlockCard({ state }: { state: GameUnlock | null }) {
  if (!state) return null
  if (state.unlocked)
    return state.title ? (
      <p className="s-unlocked" role="status">
        <span aria-hidden="true">🔓 </span>
        {tx('Games unlocked. You scored {score}% on "{title}".', { score: state.score ?? state.need ?? 0, title: state.title })}
      </p>
    ) : null

  const status = !state.started
    ? tx("You haven't started it yet.")
    : !state.finished
      ? tx("You've started it. Finish it to see your score.")
      : state.score === null
        ? tx('Your teacher is still grading it. Games unlock once your score is in.')
        : tx('You scored {score}%. You need {need}%. Ask your teacher if you can try again.', { score: state.score, need: state.need })

  return (
    <section className="s-card s-locked" aria-labelledby="lock-h">
      <h2 id="lock-h">
        <span aria-hidden="true">🔒 </span>
        {tx('Learn first, then play')}
      </h2>
      <p>{tx('Score {need}% or higher on your latest assignment to unlock games.', { need: state.need })}</p>
      <p>
        <strong>{state.title}</strong> <span className="s-muted">· {state.class_name}</span>
      </p>
      <p className="s-muted">{status}</p>
      {!state.finished && (
        <Link className="s-btn primary" to={`/student/assignments/${state.assignment_id}`}>
          {state.started ? tx('Keep going') : tx('Start the assignment')}
        </Link>
      )}
      <p className="s-muted small">{tx("Your teacher's live class games and practice sets stay open.")}</p>
    </section>
  )
}
