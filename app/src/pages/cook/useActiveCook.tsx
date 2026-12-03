import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { EmailSignIn } from '../../components/EmailSignIn'
import { EmptyState } from '../../components/ui'
import type { Cook } from '../../data/types'

/**
 * Which kitchen the cook pages act on.
 * Demo: the cook picked in the header switcher. Live: the signed-in user's own kitchen.
 * Returns either the cook or a gate screen (sign in / apply / waiting for approval).
 */
export function useActiveCook(): { cook: Cook; gate: null } | { cook: null; gate: React.ReactNode } {
  useDbVersion()
  const { demoCookId } = useSession()

  if (repo.mode === 'demo') {
    const cook = repo.cook(demoCookId)
    return cook ? { cook, gate: null } : { cook: null, gate: <EmptyState icon="Work" title="No cook selected" /> }
  }

  const auth = repo.auth()
  if (auth.isAnonymous)
    return {
      cook: null,
      gate: (
        <div className="p-4">
          <h1 className="mb-3 text-xl font-bold">Cook sign-in</h1>
          <EmailSignIn intro="Sign in with the email you applied with." />
          <p className="mt-4 text-center text-sm">
            New here?{' '}
            <Link to="/cook/apply" className="font-semibold text-brand-700">
              Apply to sell food →
            </Link>
          </p>
        </div>
      ),
    }

  const cook = repo.myCook()
  if (!cook)
    return {
      cook: null,
      gate: (
        <EmptyState icon="Work" title="No kitchen on this account yet">
          <Link to="/cook/apply" className="font-semibold text-brand-700">
            Apply to sell food →
          </Link>
        </EmptyState>
      ),
    }
  if (cook.status !== 'APPROVED')
    return {
      cook: null,
      gate: (
        <EmptyState icon={cook.status === 'PENDING_APPROVAL' ? 'TimeCircle' : 'Danger'} title={cook.status === 'PENDING_APPROVAL' ? 'Application under review' : `Kitchen ${cook.status.toLowerCase()}`}>
          {cook.status === 'PENDING_APPROVAL'
            ? "We'll check your ID and do a quick taste test. You'll be able to take orders once you're approved."
            : 'Contact Zimbo Eats support for details.'}
        </EmptyState>
      ),
    }
  return { cook, gate: null }
}
