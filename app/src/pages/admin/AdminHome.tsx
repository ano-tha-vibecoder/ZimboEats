import { useCallback, useEffect, useState } from 'react'
import { repo, RepoError, useDbVersion, type PendingCook, type PendingRider } from '../../data/repo'
import { prettyPhone, timeAgo } from '../../lib/format'
import { EmailSignIn } from '../../components/EmailSignIn'
import { Badge, Button, EmptyState, PageHeader, inputCls } from '../../components/ui'

/** Minimal admin (A-02): review cook and rider applications. Every decision is audit-logged server-side. */
export default function AdminHome() {
  useDbVersion()
  const auth = repo.auth()
  const [pending, setPending] = useState<PendingCook[] | null>(null)
  const [riders, setRiders] = useState<PendingRider[] | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(() => {
    const onErr = (e: unknown) => setErr(e instanceof RepoError ? e.message : 'Failed to load')
    repo.pendingCooks().then(setPending, onErr)
    repo.pendingRiders().then(setRiders, onErr)
  }, [])
  useEffect(() => {
    if (auth.isAdmin) load()
  }, [auth.isAdmin, load])

  if (repo.mode === 'demo')
    return (
      <Shell>
        <EmptyState icon="ShieldDone" title="Admin needs the live backend" />
      </Shell>
    )
  if (auth.isAnonymous)
    return (
      <Shell>
        <div className="p-4">
          <EmailSignIn intro="Admin sign-in" />
        </div>
      </Shell>
    )
  if (!auth.isAdmin)
    return (
      <Shell>
        <EmptyState icon="Danger" title="Not an admin">
          Signed in as {auth.email}.
        </EmptyState>
      </Shell>
    )

  return (
    <Shell>
      <h2 className="px-4 pt-4 text-sm font-bold uppercase tracking-wide text-stone-500">Cook applications</h2>
      {err && <p className="px-4 text-sm text-red-700">{err}</p>}
      {pending === null ? (
        <p className="p-4 text-sm text-stone-500">Loading…</p>
      ) : pending.length === 0 ? (
        <EmptyState icon="TickSquare" title="No pending applications" />
      ) : (
        <ul className="space-y-3 p-3">
          {pending.map((p) => (
            <Application key={p.cook.id} p={p} onDone={load} />
          ))}
        </ul>
      )}

      <h2 className="px-4 pt-6 text-sm font-bold uppercase tracking-wide text-stone-500">Rider applications</h2>
      {riders === null ? (
        <p className="p-4 text-sm text-stone-500">Loading…</p>
      ) : riders.length === 0 ? (
        <EmptyState icon="TickSquare" title="No pending riders" />
      ) : (
        <ul className="space-y-3 p-3">
          {riders.map((p) => (
            <RiderApplication key={p.rider.id} p={p} onDone={load} />
          ))}
        </ul>
      )}
    </Shell>
  )
}

const vehicle = { FOOT: 'On foot', BICYCLE: 'Bicycle', MOTORBIKE: 'Motorbike' } as const

function RiderApplication({ p, onDone }: { p: PendingRider; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    setBusy(true)
    setErr(null)
    try {
      await repo.reviewRider(p.rider.id, status, note, status === 'APPROVED' && verified)
      onDone()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-bold">{p.rider.displayName}</p>
          <p className="text-xs text-stone-500">
            Applied {timeAgo(p.createdAt)} · {p.rider.campusId.toUpperCase()} · {vehicle[p.rider.vehicle]}
          </p>
        </div>
        {p.rider.isStudent && <Badge tone="blue">Student</Badge>}
      </div>
      <dl className="grid grid-cols-3 gap-x-2 gap-y-1 text-sm">
        <dt className="text-stone-500">Name</dt>
        <dd className="col-span-2">{p.legalName}</dd>
        <dt className="text-stone-500">Phone</dt>
        <dd className="col-span-2">{p.phone ? prettyPhone(p.phone) : '—'}</dd>
        {p.studentNumber && (
          <>
            <dt className="text-stone-500">Student no.</dt>
            <dd className="col-span-2">{p.studentNumber}</dd>
          </>
        )}
      </dl>
      <input className={inputCls} placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-brand-600" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
        ID / student card checked
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button tone="danger" disabled={busy} onClick={() => decide('REJECTED')}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide('APPROVED')}>
          Approve
        </Button>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </li>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-3xl bg-canvas">
      <PageHeader title="Zimbo Eats admin" back />
      {children}
    </div>
  )
}

function Application({ p, onDone }: { p: PendingCook; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    setBusy(true)
    setErr(null)
    try {
      await repo.reviewCook(p.cook.id, status, note, status === 'APPROVED' && verified)
      onDone()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-bold">{p.cook.displayName}</p>
          <p className="text-xs text-stone-500">Applied {timeAgo(p.createdAt)} · {p.cook.campusId.toUpperCase()}</p>
        </div>
        {p.cook.isStudent && <Badge tone="blue">Student</Badge>}
      </div>
      <dl className="grid grid-cols-3 gap-x-2 gap-y-1 text-sm">
        <dt className="text-stone-500">Name</dt>
        <dd className="col-span-2">{p.legalName}</dd>
        <dt className="text-stone-500">Phone</dt>
        <dd className="col-span-2">{p.phone ? prettyPhone(p.phone) : '—'}</dd>
        {p.studentNumber && (
          <>
            <dt className="text-stone-500">Student no.</dt>
            <dd className="col-span-2">{p.studentNumber}</dd>
          </>
        )}
        <dt className="text-stone-500">Cooks</dt>
        <dd className="col-span-2">{p.whatYouCook || '—'}</dd>
        <dt className="text-stone-500">Pickup</dt>
        <dd className="col-span-2">{p.cook.pickupSpot || '—'}</dd>
      </dl>
      <input className={inputCls} placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-brand-600" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
        ID / student card checked (shows ✓ Verified)
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button tone="danger" disabled={busy} onClick={() => decide('REJECTED')}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide('APPROVED')}>
          Approve
        </Button>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </li>
  )
}
