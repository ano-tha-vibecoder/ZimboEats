/**
 * Picks the backend: live Supabase when VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY are set,
 * otherwise the localStorage demo. The Supabase client is only loaded in live mode.
 */
import { useSyncExternalStore } from 'react'
import { localRepo } from './localRepo'
import type { Repo } from './repoTypes'

export { RepoError } from './repoTypes'
export type {
  AdminRider,
  CommissionMethod,
  CommissionRow,
  CommissionStatement,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  CookApplication,
  PendingCook,
  PendingRider,
  RiderApplication,
  TrackingLink,
} from './repoTypes'

const live = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

export const repo: Repo = live ? (await import('./supabaseRepo')).supabaseRepo : localRepo

/** Re-render when the data cache changes. Use with plain repo reads in the component body. */
export function useDbVersion() {
  return useSyncExternalStore(repo.subscribe, repo.version)
}
