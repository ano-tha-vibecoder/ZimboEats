import { useEffect } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router'
import { reportError } from '../lib/monitoring'

/** Shown instead of a blank page when a screen crashes. The error is reported if monitoring is on. */
export function ErrorScreen() {
  const err = useRouteError()
  const notFound = isRouteErrorResponse(err) && err.status === 404
  // A new deploy can remove the old JS chunks a long-open tab still asks for: reloading fixes it.
  const staleChunk = err instanceof Error && /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(err.message)
  useEffect(() => {
    if (staleChunk && !sessionStorage.getItem('ze.reloaded')) {
      sessionStorage.setItem('ze.reloaded', '1')
      location.reload()
      return
    }
    if (!notFound) reportError(err, { screen: location.pathname })
  }, [err, notFound, staleChunk])
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-6 text-center">
      <div className="max-w-sm">
        <p className="text-5xl">🍲</p>
        <h1 className="mt-3 text-xl font-extrabold">{notFound ? 'Page not found' : 'Something went wrong'}</h1>
        <p className="mt-2 text-sm text-stone-600">{notFound ? "That link doesn't go anywhere." : "We've been told about it. Your cart and orders are safe."}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="rounded-2xl bg-brand-600 px-5 py-3 font-bold text-white" onClick={() => location.reload()}>
            Try again
          </button>
          <a className="rounded-2xl bg-white px-5 py-3 font-bold ring-1 ring-stone-200" href="/">
            Home
          </a>
        </div>
      </div>
    </div>
  )
}
