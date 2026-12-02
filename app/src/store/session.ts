import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** Device-local buyer profile. Becomes a Supabase profile once auth (phone OTP) is wired. */
interface SessionState {
  campusId: string | null
  dropSpotId: string | null
  dropDetails: string
  buyerName: string
  buyerPhone: string
  myOrderIds: string[]
  waitlist: string[] // campus ids the user asked to be notified about
  demoCookId: string // which demo cook the cook dashboard acts as
  setCampus: (id: string) => void
  setDrop: (spotId: string | null, details?: string) => void
  setBuyer: (name: string, phone: string) => void
  addOrder: (id: string) => void
  joinWaitlist: (campusId: string) => void
  setDemoCook: (id: string) => void
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      campusId: null,
      dropSpotId: null,
      dropDetails: '',
      buyerName: '',
      buyerPhone: '',
      myOrderIds: [],
      waitlist: [],
      demoCookId: 'c1',
      setCampus: (campusId) => set({ campusId, dropSpotId: null }),
      setDrop: (dropSpotId, dropDetails) => set({ dropSpotId, dropDetails: dropDetails ?? get().dropDetails }),
      setBuyer: (buyerName, buyerPhone) => set({ buyerName, buyerPhone }),
      addOrder: (id) => set({ myOrderIds: [id, ...get().myOrderIds.filter((x) => x !== id)] }),
      joinWaitlist: (id) => set({ waitlist: [...new Set([...get().waitlist, id])] }),
      setDemoCook: (demoCookId) => set({ demoCookId }),
    }),
    { name: 'ze.session.v1' },
  ),
)
