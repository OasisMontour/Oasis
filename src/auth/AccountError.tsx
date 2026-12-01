import { useAuth } from './AuthProvider'
import { tx } from '../i18n'

/** Shown when the account lookup failed, instead of treating it as "no account" or "not allowed". */
export function AccountError() {
  const { refreshProfile, signOut } = useAuth()
  return (
    <main className="page narrow">
      <p className="error" role="alert">{tx("Couldn't load your account. Check your connection and try again.")}</p>
      <p className="row">
        <button className="primary" onClick={refreshProfile}>{tx("Try again")}</button>
        <button onClick={() => void signOut()}>{tx("Sign out")}</button>
      </p>
    </main>
  )
}
