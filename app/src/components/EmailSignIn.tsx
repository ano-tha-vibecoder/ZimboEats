import { useState } from 'react'
import { repo, RepoError } from '../data/repo'
import { Button, Field, inputCls } from './ui'

/** Two-step email sign-in: we email a 6-digit code (the email also has a magic link). */
export function EmailSignIn({ intro }: { intro?: string }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      {intro && <p className="text-sm text-stone-700">{intro}</p>}
      {!sent ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              await repo.sendEmailCode(email.trim())
              setSent(true)
            })
          }}
        >
          <Field label="Email">
            <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Button type="submit" block disabled={busy || !email.includes('@')}>
            {busy ? 'Sending…' : 'Email me a sign-in code'}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => repo.verifyEmailCode(email.trim(), code))
          }}
        >
          <p className="text-sm">
            We sent a code to <b>{email}</b>. Enter it below, or tap the link in the email.
          </p>
          <Field label="Code from the email">
            <input className={inputCls} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Button type="submit" block disabled={busy || code.trim().length < 6}>
            {busy ? 'Checking…' : 'Sign in'}
          </Button>
          <button type="button" className="w-full text-sm text-stone-500" onClick={() => setSent(false)}>
            Use a different email
          </button>
        </form>
      )}
      {err && (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      )}
    </div>
  )
}
