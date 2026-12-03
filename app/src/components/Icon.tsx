/**
 * Iconly (v2) icons with app defaults.
 * Use `set="bold"` for active/selected states and the default `light` set elsewhere, like most food apps.
 * Icons are imported by name so the bundle only ships the ones we use.
 */
import type { ComponentType } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bag,
  Bag2,
  Buy,
  Call,
  Category,
  Chart,
  Chat,
  ChevronDown,
  ChevronRight,
  CloseSquare,
  Danger,
  Delete,
  Discount,
  Discovery,
  Document,
  Edit,
  Filter,
  Heart,
  Home,
  InfoCircle,
  Location,
  Lock,
  Logout,
  Message,
  Notification,
  Paper,
  People,
  Plus,
  Search,
  Send,
  Setting,
  ShieldDone,
  Star,
  Swap,
  TickSquare,
  Ticket,
  TimeCircle,
  User,
  Wallet,
  Work,
} from 'react-iconly'

const icons = {
  ArrowLeft,
  ArrowRight,
  Bag,
  Bag2,
  Buy,
  Call,
  Category,
  Chart,
  Chat,
  ChevronDown,
  ChevronRight,
  CloseSquare,
  Danger,
  Delete,
  Discount,
  Discovery,
  Document,
  Edit,
  Filter,
  Heart,
  Home,
  InfoCircle,
  Location,
  Lock,
  Logout,
  Message,
  Notification,
  Paper,
  People,
  Plus,
  Search,
  Send,
  Setting,
  ShieldDone,
  Star,
  Swap,
  TickSquare,
  Ticket,
  TimeCircle,
  User,
  Wallet,
  Work,
}

type IconlyProps = {
  set?: 'light' | 'bold' | 'two-tone' | 'bulk' | 'broken' | 'curved'
  size?: number
  primaryColor?: string
  secondaryColor?: string
  stroke?: 'light' | 'regular' | 'bold'
}

export type IconName = keyof typeof icons

export function Icon({
  name,
  set = 'light',
  size = 22,
  stroke = 'regular',
  className = '',
  color,
  label,
}: {
  name: IconName
  set?: IconlyProps['set']
  size?: number
  stroke?: IconlyProps['stroke']
  className?: string
  color?: string
  label?: string
}) {
  const C = icons[name] as unknown as ComponentType<IconlyProps>
  return (
    <span className={`iconly inline-flex shrink-0 ${className}`} aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      <C set={set} size={size} stroke={stroke} primaryColor={color ?? 'currentColor'} secondaryColor={color ?? 'currentColor'} />
    </span>
  )
}
