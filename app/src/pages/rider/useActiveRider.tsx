import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { EmailSignIn } from '../../components/EmailSignIn'
import { EmptyState } from '../../components/ui'
import type { Rider } from '../../data/types'

/**
 * The rider the rider pages act on. Demo: the fictional demo rider. Live: the signed-in user's rider profile.
 * Returns the rider or a gate screen (sign in / apply / waiting for approval).
 */
export function useActiveRider(): { rider: Rider; gate: null } | { rider: null; gate: React.ReactNode } {
  useDbVersion()
  const auth = repo.auth()

  if (repo.mode === 'live' && auth.isAnonymous)
    return {
      rider: null,
      gate: (
        <div className="mx-auto max-w-md p-4 sm:p-8">
          <h1 className="mb-3 text-xl font-extrabold">Rider sign-in</h1>
          <EmailSignIn intro="Sign in with the email you applied with." />
          <p className="mt-4 text-center text-sm">
            New here?{' '}
            <Link to="/rider/apply" className="font-semibold text-brand-700">
              Apply to ride →
            </Link>
          </p>
        </div>
      ),
    }

  const rider = repo.myRider()
  if (!rider)
    return {
      rider: null,
      gate: (
        <EmptyState icon="Discovery" title="No rider profile on this account yet">
          <Link to="/rider/apply" className="font-semibold text-brand-700">
            Apply to ride →
          </Link>
        </EmptyState>
      ),
    }
  if (rider.status !== 'APPROVED')
    return {
      rider: null,
      gate: (
        <EmptyState icon={rider.status === 'PENDING_APPROVAL' ? 'TimeCircle' : 'Danger'} title={rider.status === 'PENDING_APPROVAL' ? 'Application under review' : `Rider account ${rider.status.toLowerCase()}`}>
          {rider.status === 'PENDING_APPROVAL'
            ? "We'll check your ID and give you a quick briefing. You can go online once you're approved."
            : 'Contact Zimbo Eats support for details.'}
        </EmptyState>
      ),
    }
  return { rider, gate: null }
}
