import { StrictMode } from 'react'
import type React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { BuyerLayout, CookLayout } from './components/Layout'
import Welcome from './pages/customer/Welcome'
import Home from './pages/customer/Home'
import Search from './pages/customer/Search'
import Kitchen from './pages/customer/Kitchen'
import Cart from './pages/customer/Cart'
import Checkout from './pages/customer/Checkout'
import OrderTracking from './pages/customer/OrderTracking'
import Orders from './pages/customer/Orders'
import Me from './pages/customer/Me'
import { repo } from './data/repo'
import { ErrorScreen } from './components/ErrorScreen'
import { reportError, setMonitoringUser, startMonitoring } from './lib/monitoring'

// Cook, rider and admin screens load on demand so buyers on campus data bundles don't download them.
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

const routes = [
  { path: '/welcome', element: <Welcome /> },
  { path: '/cook/apply', lazy: page(() => import('./pages/cook/CookApply').then((m) => ({ default: () => <div className="mx-auto min-h-dvh max-w-2xl bg-canvas sm:py-6"><m.default /></div> }))) },
  {
    element: <BuyerLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/search', element: <Search /> },
      { path: '/kitchen/:id', element: <Kitchen /> },
      { path: '/cart', element: <Cart /> },
      { path: '/checkout', element: <Checkout /> },
      { path: '/order/:id', element: <OrderTracking /> },
      { path: '/orders', element: <Orders /> },
      { path: '/me', element: <Me /> },
    ],
  },
  {
    element: <CookLayout />,
    children: [
      { path: '/cook', lazy: page(() => import('./pages/cook/CookOrders')) },
      { path: '/cook/menu', lazy: page(() => import('./pages/cook/CookMenu')) },
      { path: '/cook/earnings', lazy: page(() => import('./pages/cook/CookEarnings')) },
    ],
  },
  { path: '/rider/apply', lazy: page(() => import('./pages/rider/RiderApply').then((m) => ({ default: () => <div className="mx-auto min-h-dvh max-w-2xl bg-canvas sm:py-6"><m.default /></div> }))) },
  {
    lazy: page(() => import('./pages/rider/RiderLayout')),
    children: [
      { path: '/rider', lazy: page(() => import('./pages/rider/RiderHome')) },
      { path: '/rider/earnings', lazy: page(() => import('./pages/rider/RiderEarnings')) },
    ],
  },
  { path: '/admin', lazy: page(() => import('./pages/admin/AdminHome')) },
  { path: '*', element: <Welcome /> },
]
// Every screen gets a friendly error page instead of a blank screen.
const router = createBrowserRouter([{ errorElement: <ErrorScreen />, children: routes }])

// Live mode: wait for the session + first data load (index.html shows a splash meanwhile).
await repo.ready.catch((e) => reportError(e, { stage: 'startup' }))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)

void startMonitoring(repo.mode).then(() => {
  setMonitoringUser(repo.auth().userId)
  repo.subscribe(() => setMonitoringUser(repo.auth().userId))
})
