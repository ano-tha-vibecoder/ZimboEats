import { useState } from 'react'
import { Link } from 'react-router'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { Rider } from '../../data/types'
import { EmailSignIn } from '../../components/EmailSignIn'
import { normaliseZwPhone } from '../../lib/format'
import { Button, Field, PageHeader, inputCls } from '../../components/ui'
import { Icon } from '../../components/Icon'

/**
 * Rider application. Live: email sign-in, then apply_as_rider() creates a PENDING_APPROVAL rider.
 * Demo: saved on this device only.
 */
export default function RiderApply() {
  useDbVersion()
  const campuses = repo.campuses()
  const auth = repo.auth()
  const [submitErr, setSubmitErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  const [done, setDone] = useState(false)
  const [f, setF] = useState({
    displayName: '',
    fullName: '',
    phone: '',
    campusId: 'cut',
    vehicle: 'FOOT' as Rider['vehicle'],
    isStudent: true,
    studentNumber: '',
    ecocash: '',
    terms: false,
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const phoneOk = !!normaliseZwPhone(f.phone)
  const ecoOk = !f.ecocash || !!normaliseZwPhone(f.ecocash)
  const valid = f.fullName.trim().length >= 3 && phoneOk && ecoOk && f.terms && (!f.isStudent || f.studentNumber.trim())
  const err = (bad: boolean, msg: string) => (touched && bad ? msg : null)

  if (done)
    return (
      <div>
        <PageHeader title="Application sent" back />
        <div className="p-6 text-center">
          <div className="mx-auto grid size-20 animate-pop place-items-center rounded-full bg-brand-600 text-white shadow-brand">
            <Icon name="TickSquare" set="bold" size={40} />
          </div>
          <p className="mt-3 text-lg font-bold">Thanks, {f.fullName.split(' ')[0]}!</p>
          <p className="mt-2 text-sm text-stone-700">
            We'll check your ID{f.isStudent ? ' and student card' : ''} and give you a short briefing. Once you're approved, go online in the rider app and start taking jobs.
          </p>
          {repo.mode === 'demo' && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Demo mode: this application is saved on this device only.</p>}
          <Link to="/rider" className="mt-6 inline-block font-semibold text-brand-700">
            Go to the rider app
          </Link>
        </div>
      </div>
    )

  return (
    <div className="pb-10">
      <PageHeader title="Ride with Zimbo Eats" back />
      <section className="bg-brand-50 p-4 text-sm">
        <p className="font-semibold">How it works</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-stone-700">
          <li>Go online when you're free between lectures.</li>
          <li>When a cook asks for a rider, the job shows on your screen. First to accept gets it.</li>
          <li>Collect the food from the kitchen and take it to the buyer's hostel or spot. The buyer can follow you on the map.</li>
          <li>You keep the whole drop-off fee. The buyer pays it to you directly.</li>
        </ol>
      </section>

      {repo.mode === 'live' && auth.isAnonymous ? (
        <div className="p-4">
          <EmailSignIn intro="First, sign in with your email. You'll use it to go online and take jobs." />
        </div>
      ) : (
        <form
          className="space-y-3 bg-white p-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setTouched(true)
            if (!valid) return
            setBusy(true)
            setSubmitErr(null)
            try {
              await repo.applyAsRider(f)
              setDone(true)
            } catch (e2) {
              setSubmitErr(e2 instanceof RepoError ? e2.message : 'Could not submit. Check your connection.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="Your full name (as on ID)" error={err(f.fullName.trim().length < 3, 'Required')}>
            <input className={inputCls} value={f.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Name buyers see" hint="Optional. Defaults to your first name">
            <input className={inputCls} value={f.displayName} onChange={(e) => set('displayName', e.target.value)} maxLength={40} />
          </Field>
          <Field label="WhatsApp number" hint="Buyers and cooks call you on this during a delivery" error={err(!phoneOk, 'Enter a valid Zim number')}>
            <input className={inputCls} value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" placeholder="078 123 4567" />
          </Field>
          <Field label="Campus">
            <select className={inputCls} value={f.campusId} onChange={(e) => set('campusId', e.target.value)}>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}: {c.name}
                  {c.isLive ? '' : ' (coming soon)'}
                </option>
              ))}
            </select>
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">How do you get around?</legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['FOOT', 'On foot'],
                  ['BICYCLE', 'Bicycle'],
                  ['MOTORBIKE', 'Motorbike'],
                ] as const
              ).map(([v, label]) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => set('vehicle', v)}
                  aria-pressed={f.vehicle === v}
                  className={`rounded-2xl py-3 text-sm font-bold ring-1 transition ${f.vehicle === v ? 'bg-ink text-white ring-ink' : 'bg-white ring-stone-200 hover:bg-stone-50'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-brand-600" checked={f.isStudent} onChange={(e) => set('isStudent', e.target.checked)} />
            I'm a registered student here
          </label>
          {f.isStudent && (
            <Field label="Student number" hint="We verify it against your student card" error={err(!f.studentNumber.trim(), 'Required for student riders')}>
              <input className={inputCls} value={f.studentNumber} onChange={(e) => set('studentNumber', e.target.value)} />
            </Field>
          )}
          <Field label="EcoCash number for drop-off fees (optional)" hint="Shown to the buyer on your jobs. Leave blank for cash only" error={err(!ecoOk, 'Enter a valid number or leave blank')}>
            <input className={inputCls} value={f.ecocash} onChange={(e) => set('ecocash', e.target.value)} inputMode="tel" />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-5 accent-brand-600" checked={f.terms} onChange={(e) => set('terms', e.target.checked)} />
            <span>I'll keep food sealed and upright, hand it over the same way I got it, and share my location while delivering.</span>
          </label>
          {touched && !f.terms && <p className="text-xs text-red-700">Please tick the box.</p>}
          {submitErr && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {submitErr}
            </p>
          )}
          <Button type="submit" block disabled={busy}>
            {busy ? 'Submitting…' : 'Submit application'}
          </Button>
        </form>
      )}
    </div>
  )
}
