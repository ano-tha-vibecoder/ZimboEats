// DEMO SEED DATA. Cooks and menus below are fictional placeholders for the prototype.
// Drop-spot names for CUT are generic and must be confirmed on the ground before launch.
import type { Campus, Cook, DropSpot, MenuItem } from './types'

export const campuses: Campus[] = [
  { id: 'cut', shortName: 'CUT', name: 'Chinhoyi University of Technology', town: 'Chinhoyi', isLive: true },
  { id: 'msu', shortName: 'MSU', name: 'Midlands State University', town: 'Gweru', isLive: false },
  { id: 'uz', shortName: 'UZ', name: 'University of Zimbabwe', town: 'Harare', isLive: false },
  { id: 'buse', shortName: 'BUSE', name: 'Bindura University of Science Education', town: 'Bindura', isLive: false },
  { id: 'nust', shortName: 'NUST', name: 'National University of Science and Technology', town: 'Bulawayo', isLive: false },
  { id: 'hit', shortName: 'HIT', name: 'Harare Institute of Technology', town: 'Harare', isLive: false },
  { id: 'gzu', shortName: 'GZU', name: 'Great Zimbabwe University', town: 'Masvingo', isLive: false },
  { id: 'muast', shortName: 'MUAST', name: 'Marondera University of Agricultural Sciences and Technology', town: 'Marondera', isLive: false },
]

export const dropSpots: DropSpot[] = [
  { id: 'cut-gate', campusId: 'cut', name: 'Main gate', kind: 'ON_CAMPUS' },
  { id: 'cut-library', campusId: 'cut', name: 'Library entrance', kind: 'ON_CAMPUS' },
  { id: 'cut-hostels', campusId: 'cut', name: 'On-campus hostels', kind: 'ON_CAMPUS' },
  { id: 'cut-lecture', campusId: 'cut', name: 'Lecture theatres', kind: 'ON_CAMPUS' },
  { id: 'cut-sports', campusId: 'cut', name: 'Sports grounds', kind: 'ON_CAMPUS' },
  { id: 'chi-coldstream', campusId: 'cut', name: 'Cold Stream (off-campus)', kind: 'OFF_CAMPUS' },
  { id: 'chi-orangegrove', campusId: 'cut', name: 'Orange Grove (off-campus)', kind: 'OFF_CAMPUS' },
  { id: 'chi-cbd', campusId: 'cut', name: 'Chinhoyi CBD', kind: 'OFF_CAMPUS' },
]

const allSpots = (fee: number, eta: number) =>
  dropSpots
    .filter((s) => s.campusId === 'cut')
    .map((s) => ({ dropSpotId: s.id, fee: s.kind === 'ON_CAMPUS' ? fee : fee + 0.5, etaMinutes: s.kind === 'ON_CAMPUS' ? eta : eta + 10 }))

export const cooks: Cook[] = [
  {
    id: 'c1', campusId: 'cut', displayName: "Mai Tino's Kitchen", ownerFirstName: 'Tino',
    bio: 'Home-style sadza, stews and greens. Cooked fresh every day, big portions.',
    emoji: '🍲', isStudent: false, isVerified: true, status: 'APPROVED', acceptingOrders: true,
    servesFrom: '11:30', servesUntil: '20:00', pickupSpot: 'Near the main gate (ask for Mai Tino)', allowsPickup: true,
    delivery: allSpots(0.5, 20), paymentMethods: ['CASH', 'ECOCASH_DIRECT'], ecocashNumber: '+263770000001',
    whatsapp: '+263770000001', ratingSum: 46, ratingCount: 10, tags: ['Sadza', 'Traditional'], commissionRate: 0.1,
  },
  {
    id: 'c2', campusId: 'cut', displayName: 'Chef Kuda (Yr 3 Hospitality)', ownerFirstName: 'Kuda',
    bio: 'Hospitality student. Rice bowls, pasta and Friday burgers. Delivered to your hostel.',
    emoji: '🍛', isStudent: true, isVerified: true, status: 'APPROVED', acceptingOrders: true,
    servesFrom: '12:00', servesUntil: '21:00', pickupSpot: 'On-campus hostels, ground floor', allowsPickup: true,
    delivery: allSpots(0.3, 15), paymentMethods: ['CASH', 'ECOCASH_DIRECT', 'INNBUCKS_DIRECT'],
    ecocashNumber: '+263770000002', innbucksNumber: '+263770000002',
    whatsapp: '+263770000002', ratingSum: 38, ratingCount: 8, tags: ['Rice', 'Pasta', 'Burgers'], commissionRate: 0.1,
  },
  {
    id: 'c3', campusId: 'cut', displayName: 'Rudo Bakes', ownerFirstName: 'Rudo',
    bio: 'Muffins, scones and magwinya for lectures and late study nights.',
    emoji: '🧁', isStudent: true, isVerified: false, status: 'APPROVED', acceptingOrders: true,
    servesFrom: '07:00', servesUntil: '22:00', pickupSpot: 'Library entrance', allowsPickup: true,
    delivery: allSpots(0.3, 10), paymentMethods: ['CASH', 'ECOCASH_DIRECT'], ecocashNumber: '+263770000003',
    whatsapp: '+263770000003', ratingSum: 27, ratingCount: 6, tags: ['Snacks', 'Baked'], commissionRate: 0.1,
  },
  {
    id: 'c4', campusId: 'cut', displayName: 'Chips Spot by Tafadzwa', ownerFirstName: 'Tafadzwa',
    bio: 'Chips, russians and wings. Late-night orders until 11pm.',
    emoji: '🍟', isStudent: false, isVerified: true, status: 'APPROVED', acceptingOrders: false,
    servesFrom: '16:00', servesUntil: '23:00', pickupSpot: 'Cold Stream shops', allowsPickup: true,
    delivery: allSpots(0.5, 25), paymentMethods: ['CASH'],
    whatsapp: '+263770000004', ratingSum: 41, ratingCount: 9, tags: ['Fast food', 'Late night'], commissionRate: 0.1,
  },
]

export const menuItems: MenuItem[] = [
  { id: 'm1', cookId: 'c1', name: 'Sadza & beef stew', description: 'With covo/rape and a generous stew.', price: 2.5, emoji: '🍖', category: 'Meals', available: true, platesLeft: 12 },
  { id: 'm2', cookId: 'c1', name: 'Sadza & road-runner chicken', description: 'Free-range chicken, slow cooked.', price: 3.5, emoji: '🍗', category: 'Meals', available: true, platesLeft: 5 },
  { id: 'm3', cookId: 'c1', name: 'Sadza & matemba', description: 'Fried kapenta with tomato & onion.', price: 2, emoji: '🐟', category: 'Meals', available: true, platesLeft: 8 },
  { id: 'm4', cookId: 'c1', name: 'Mazoe (500ml)', description: 'Orange crush, cold.', price: 0.5, emoji: '🧃', category: 'Drinks', available: true, platesLeft: null },
  { id: 'm5', cookId: 'c2', name: 'Rice & chicken bowl', description: 'Jollof-style rice, grilled chicken, coleslaw.', price: 3, emoji: '🍛', category: 'Meals', available: true, platesLeft: 10 },
  { id: 'm6', cookId: 'c2', name: 'Beef pasta', description: 'Mince bolognese with spaghetti.', price: 2.5, emoji: '🍝', category: 'Meals', available: true, platesLeft: 6 },
  { id: 'm7', cookId: 'c2', name: 'Friday burger + chips', description: 'Beef patty, cheese, chips. Fridays only.', price: 4, emoji: '🍔', category: 'Fast food', available: false, platesLeft: 0 },
  { id: 'm8', cookId: 'c2', name: 'Veg rice bowl', description: 'Rice, beans, chakalaka.', price: 2, emoji: '🥗', category: 'Meals', available: true, platesLeft: 7 },
  { id: 'm9', cookId: 'c3', name: 'Magwinya (x4)', description: 'Fresh fat cakes.', price: 0.5, emoji: '🥯', category: 'Snacks', available: true, platesLeft: 30 },
  { id: 'm10', cookId: 'c3', name: 'Chocolate muffin', description: 'Big, soft, still warm in the morning.', price: 0.5, emoji: '🧁', category: 'Baked', available: true, platesLeft: 20 },
  { id: 'm11', cookId: 'c3', name: 'Scones (x3) + jam', description: 'Study-night fuel.', price: 1, emoji: '🍪', category: 'Baked', available: true, platesLeft: 12 },
  { id: 'm12', cookId: 'c4', name: 'Chips & russian', description: 'Large chips with a russian sausage.', price: 2, emoji: '🌭', category: 'Fast food', available: true, platesLeft: null },
  { id: 'm13', cookId: 'c4', name: 'Chips & wings (6)', description: 'Peri-peri or BBQ wings.', price: 3.5, emoji: '🍗', category: 'Fast food', available: true, platesLeft: null },
]
