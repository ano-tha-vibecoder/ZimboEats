import { StrictMode } from 'react'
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
import CookOrders from './pages/cook/CookOrders'
import CookMenu from './pages/cook/CookMenu'
import CookEarnings from './pages/cook/CookEarnings'
import CookApply from './pages/cook/CookApply'
import AdminHome from './pages/admin/AdminHome'
import RiderLayout from './pages/rider/RiderLayout'
import RiderHome from './pages/rider/RiderHome'
import RiderEarnings from './pages/rider/RiderEarnings'
import RiderApply from './pages/rider/RiderApply'
import { repo } from './data/repo'

const router = createBrowserRouter([
  { path: '/welcome', element: <Welcome /> },
  { path: '/cook/apply', element: <div className="mx-auto min-h-dvh max-w-2xl bg-canvas sm:py-6"><CookApply /></div> },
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
      { path: '/cook', element: <CookOrders /> },
      { path: '/cook/menu', element: <CookMenu /> },
      { path: '/cook/earnings', element: <CookEarnings /> },
    ],
  },
  { path: '/rider/apply', element: <div className="mx-auto min-h-dvh max-w-2xl bg-canvas sm:py-6"><RiderApply /></div> },
  {
    element: <RiderLayout />,
    children: [
      { path: '/rider', element: <RiderHome /> },
      { path: '/rider/earnings', element: <RiderEarnings /> },
    ],
  },
  { path: '/admin', element: <AdminHome /> },
  { path: '*', element: <Welcome /> },
])

// Live mode: wait for the session + first data load (index.html shows a splash meanwhile).
await repo.ready.catch((e) => console.error('[zimbo] startup failed', e))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
