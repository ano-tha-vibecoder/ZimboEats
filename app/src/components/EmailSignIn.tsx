import { useEffect, useRef, useState } from 'react'
import { repo, RepoError } from '../data/repo'
import { captchaEnabled, mountCaptcha } from '../lib/turnstile'
import { resyncPush } from '../lib/push'
import { Button, Field, inputCls } from './ui'

/** Invisible-unless-needed Turnstile widget. Hands back a fresh single-use token. */
function Captcha({ onToken, resetSignal }: { onToken: (t: string | null) => void; resetSignal: number }) {
  const el = useRef<HTMLDivElement>(null)
  const handle = useRef<{ reset: () => void; remove: () => void } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    if (el.current)
      mountCaptcha(el.current, onToken, setErr).then(
        (h) => (alive ? (handle.current = h) : h.remove()),
        (e: Error) => setErr(e.message),
      )
    return () => {
      alive = false
      handle.current?.remove()
    }
  }, [onToken])
  useEffect(() => {
    if (resetSignal) {
      onToken(null)
      handle.current?.reset()
    }
  }, [resetSignal, onToken])
  return (
    <>
      <div ref={el} />
      {err && <p className="text-xs text-red-700">{err}</p>}
    </>
  )
}

/** Two-step email sign-in: we email a code (the email also has a link that signs you in on this phone). */
export function EmailSignIn({ intro, compact }: { intro?: string; compact?: boolean }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [resetSignal, setResetSignal] = useState(0)
  const needCaptcha = captchaEnabled()
  const captchaReady = !needCaptcha || !!token

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof RepoError ? friendly(e.message) : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
      setResetSignal((n) => n + 1) // tokens are single-use
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200'}>
      {intro && <p className="text-sm text-stone-700">{intro}</p>}
      {!sent ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              await repo.sendEmailCode(email.trim().toLowerCase(), token ?? undefined)
              setSent(true)
            })
          }}
        >
          <Field label="Email">
            <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@gmail.com" />
          </Field>
          {needCaptcha && <Captcha key="send" onToken={setToken} resetSignal={resetSignal} />}
          <Button type="submit" block disabled={busy || !email.includes('@') || !captchaReady}>
            {busy ? 'Sending…' : !captchaReady ? 'Checking you’re human…' : 'Email me a sign-in code'}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              await repo.verifyEmailCode(email.trim().toLowerCase(), code, token ?? undefined)
              void resyncPush()
            })
          }}
        >
          <p className="text-sm">
            We sent a code to <b>{email}</b>. Enter it below, or tap the link in the email. Check spam if it's not there in a minute.
          </p>
          <Field label="Code from the email">
            <input
              className={`${inputCls} tracking-[0.3em]`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          {needCaptcha && <Captcha key="verify" onToken={setToken} resetSignal={resetSignal} />}
          <Button type="submit" block disabled={busy || code.replace(/\s/g, '').length < 6 || !captchaReady}>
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

function friendly(msg: string) {
  if (/rate limit|security purposes|only request this after/i.test(msg)) return 'Too many codes requested. Wait a minute and try again.'
  if (/expired|invalid/i.test(msg) && /token|otp|code/i.test(msg)) return 'That code is wrong or has expired. Check the latest email, or request a new code.'
  if (/captcha/i.test(msg)) return 'Security check failed. Try again.'
  return msg
}
