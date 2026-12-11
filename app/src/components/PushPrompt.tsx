import { useEffect, useState } from 'react'
import { repo, RepoError, useDbVersion } from '../data/repo'
import { disablePush, enablePush, pushState, type PushState } from '../lib/push'
import { Icon } from './Icon'
import { Button } from './ui'

/** "Turn on alerts" card. Renders nothing when push isn't possible here or the person isn't signed in. */
export function PushPrompt({ title, body, compact }: { title: string; body: string; compact?: boolean }) {
  useDbVersion()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const signedIn = !repo.auth().isAnonymous

  useEffect(() => {
    void pushState().then(setState)
  }, [signedIn])

  if (!signedIn || state === null || state === 'unsupported') return null
  if (compact && state === 'on') return null

  const run = async (fn: () => Promise<PushState>) => {
    setBusy(true)
    setErr(null)
    try {
      setState(await fn())
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : "Couldn't turn on alerts on this phone. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`flex items-start gap-3 rounded-2xl p-4 ring-1 ${state === 'on' ? 'bg-brand-50 ring-brand-200' : 'bg-amber-50 ring-amber-200'}`}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl text-white ${state === 'on' ? 'bg-brand-600' : 'bg-amber-500'}`}>
        <Icon name="Notification" set="bold" size={20} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-extrabold">{state === 'on' ? 'Alerts are on for this phone' : title}</p>
        <p className="mt-0.5 text-stone-700">
          {state === 'needs-install'
            ? 'On iPhone: tap Share → "Add to Home Screen", open Zimbo Eats from your home screen, then turn alerts on.'
            : state === 'denied'
              ? 'Notifications are blocked for this site. Allow them in your browser settings (site settings → Notifications).'
              : state === 'on'
                ? "We'll alert you even when the app is closed."
                : body}
        </p>
        {err && <p className="mt-1 text-red-700">{err}</p>}
        {state === 'off' && (
          <Button size="sm" className="mt-2" disabled={busy} onClick={() => run(enablePush)}>
            {busy ? 'Turning on…' : 'Turn on alerts'}
          </Button>
        )}
        {state === 'on' && !compact && (
          <button className="mt-1 text-xs font-bold text-stone-500 underline" disabled={busy} onClick={() => run(disablePush)}>
            Turn off on this phone
          </button>
        )}
      </div>
    </div>
  )
}
