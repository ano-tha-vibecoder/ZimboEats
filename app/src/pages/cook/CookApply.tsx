import { useState } from 'react'
import { Link } from 'react-router'
import { campuses } from '../../data/seed'
import { normaliseZwPhone } from '../../lib/format'
import { Button, Field, PageHeader, inputCls } from '../../components/ui'

/**
 * Cook application (PRD M-01, adapted for student/home cooks).
 * PROTOTYPE: saves on this device only. In Stage 4b it writes a PENDING_APPROVAL cook row + ID upload to Supabase.
 */
export default function CookApply() {
  const [f, setF] = useState({
    kitchenName: '',
    fullName: '',
    phone: '',
    campusId: 'cut',
    isStudent: true,
    studentNumber: '',
    whatYouCook: '',
    pickupSpot: '',
    ecocash: '',
    hygiene: false,
    terms: false,
  })
  const [touched, setTouched] = useState(false)
  const [done, setDone] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))

  const phoneOk = !!normaliseZwPhone(f.phone)
  const ecoOk = !f.ecocash || !!normaliseZwPhone(f.ecocash)
  const valid = f.kitchenName.trim() && f.fullName.trim() && phoneOk && ecoOk && f.whatYouCook.trim() && f.pickupSpot.trim() && f.hygiene && f.terms && (!f.isStudent || f.studentNumber.trim())

  if (done)
    return (
      <div>
        <PageHeader title="Application sent" back />
        <div className="p-6 text-center">
          <div className="text-6xl">🎉</div>
          <p className="mt-3 text-lg font-bold">Thanks, {f.fullName.split(' ')[0]}!</p>
          <p className="mt-2 text-sm text-stone-700">
            Next we check your ID{f.isStudent ? ' and student card' : ''}, then do a quick taste test and kitchen check. Once you're approved, you can set your menu and start
            taking orders.
          </p>
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Prototype: this application is saved on this device only. It is not sent anywhere yet.</p>
          <Link to="/" className="mt-6 inline-block font-semibold text-brand-700">
            Back home
          </Link>
        </div>
      </div>
    )

  const err = (bad: boolean, msg: string) => (touched && bad ? msg : null)

  return (
    <div className="pb-10">
      <PageHeader title="Sell food on Zimbo Eats" back />
      <section className="bg-amber-50 p-4 text-sm">
        <p className="font-semibold">How it works</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-stone-700">
          <li>You cook at home or in your hostel kitchen and set your own prices.</li>
          <li>Each day, post how many plates you've made.</li>
          <li>Deliver around campus, or let buyers collect.</li>
          <li>Buyers pay you directly. Zimbo Eats takes 10% of food sales only, and drop-off fees are 100% yours.</li>
        </ol>
      </section>

      <form
        className="space-y-3 bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault()
          setTouched(true)
          if (!valid) return
          const apps = JSON.parse(localStorage.getItem('ze.applications') ?? '[]')
          apps.push({ ...f, phone: normaliseZwPhone(f.phone), submittedAt: new Date().toISOString(), status: 'PENDING_APPROVAL' })
          localStorage.setItem('ze.applications', JSON.stringify(apps))
          setDone(true)
        }}
      >
        <Field label="Kitchen name" hint="What buyers will see, e.g. “Chef Kuda's Rice Bowls”" error={err(!f.kitchenName.trim(), 'Required')}>
          <input className={inputCls} value={f.kitchenName} onChange={(e) => set('kitchenName', e.target.value)} />
        </Field>
        <Field label="Your full name (as on ID)" error={err(!f.fullName.trim(), 'Required')}>
          <input className={inputCls} value={f.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" />
        </Field>
        <Field label="WhatsApp number" error={err(!phoneOk, 'Enter a valid Zim number')}>
          <input className={inputCls} value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" placeholder="077 123 4567" />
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-5 accent-brand-600" checked={f.isStudent} onChange={(e) => set('isStudent', e.target.checked)} />
          I'm a registered student here
        </label>
        {f.isStudent && (
          <Field label="Student number" hint="We verify it against your student card" error={err(!f.studentNumber.trim(), 'Required for student cooks')}>
            <input className={inputCls} value={f.studentNumber} onChange={(e) => set('studentNumber', e.target.value)} />
          </Field>
        )}
        <Field label="What do you cook?" error={err(!f.whatYouCook.trim(), 'Tell us a few dishes')}>
          <textarea className={inputCls} rows={2} value={f.whatYouCook} onChange={(e) => set('whatYouCook', e.target.value)} placeholder="e.g. sadza & stew, rice & chicken, muffins" />
        </Field>
        <Field label="Where can buyers collect from you?" error={err(!f.pickupSpot.trim(), 'Required')}>
          <input className={inputCls} value={f.pickupSpot} onChange={(e) => set('pickupSpot', e.target.value)} placeholder="e.g. Main gate, or Block C hostels" />
        </Field>
        <Field label="EcoCash number to receive payments (optional)" hint="Leave blank to accept cash only" error={err(!ecoOk, 'Enter a valid number or leave blank')}>
          <input className={inputCls} value={f.ecocash} onChange={(e) => set('ecocash', e.target.value)} inputMode="tel" />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 accent-brand-600" checked={f.hygiene} onChange={(e) => set('hygiene', e.target.checked)} />
          <span>I'll cook in a clean space, keep food covered, and pack it in clean, sealed containers.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 accent-brand-600" checked={f.terms} onChange={(e) => set('terms', e.target.checked)} />
          <span>I agree to pay the 10% Zimbo Eats fee on completed food orders, settled weekly.</span>
        </label>
        {touched && (!f.hygiene || !f.terms) && <p className="text-xs text-red-700">Please tick both boxes.</p>}
        <Button type="submit" block>
          Submit application
        </Button>
      </form>
    </div>
  )
}
