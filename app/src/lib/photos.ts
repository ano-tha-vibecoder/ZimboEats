/**
 * Food photography.
 * A cook's own uploaded photo always wins. Until a cook uploads one, dishes get a licensed sample photo
 * (Wikimedia Commons, see data/photoCredits.ts):
 *  - Demo mode: matched to the seed dish.
 *  - Live mode: matched by keyword and flagged `sample: true`, so the UI labels it "Sample photo"
 *    and never passes a stock picture off as a real cook's food.
 */
import { repo } from '../data/repo'
import type { Cook, MenuItem } from '../data/types'

export type Photo = { src: string; sample: boolean }
const p = (name: string) => `/food/${name}.jpg`

const demoDish: Record<string, string> = {
  m1: 'sadza-beef-stew', m2: 'sadza-chicken', m3: 'sadza-matemba', m4: 'orange-drink', m5: 'rice-chicken', m6: 'beef-pasta',
  m7: 'burger-chips', m8: 'veg-rice', m9: 'magwinya', m10: 'choc-muffin', m11: 'scones', m12: 'chips-russian', m13: 'chips-wings',
}
const demoCook: Record<string, string> = { c1: 'spread-sadza', c2: 'jollof-spread', c3: 'scones-cream', c4: 'chips-plate' }

const keywords: [RegExp, string][] = [
  [/wing/i, 'chips-wings'],
  [/russian|sausage|vienna/i, 'chips-russian'],
  [/burger/i, 'burger-chips'],
  [/chip|fries/i, 'chips-plate'],
  [/sadza.*(chicken|huku)/i, 'sadza-chicken'],
  [/matemba|kapenta|fish/i, 'sadza-matemba'],
  [/sadza|stew|beef|nyama|covo|rape/i, 'sadza-beef-stew'],
  [/pasta|spaghetti|macaroni/i, 'beef-pasta'],
  [/rice.*(chicken)|jollof/i, 'rice-chicken'],
  [/rice|bean|veg/i, 'veg-rice'],
  [/chicken|huku/i, 'fried-chicken'],
  [/magwinya|fat ?cake|vetkoek|doughnut/i, 'magwinya'],
  [/muffin|cupcake|cake/i, 'choc-muffin'],
  [/scone|bread|bun/i, 'scones'],
  [/mazoe|juice|drink|cordial|soda|water|maheu/i, 'orange-drink'],
]
const byCategory: Record<MenuItem['category'], string> = {
  Meals: 'sadza-greens',
  'Fast food': 'fried-chicken',
  Snacks: 'magwinya',
  Baked: 'muffins',
  Drinks: 'orange-drink',
}

export function dishPhoto(item: Pick<MenuItem, 'id' | 'name' | 'category'> & { photoUrl?: string | null }): Photo {
  if (item.photoUrl) return { src: item.photoUrl, sample: false }
  if (repo.mode === 'demo' && demoDish[item.id]) return { src: p(demoDish[item.id]), sample: false }
  const hit = keywords.find(([re]) => re.test(item.name))
  return { src: p(hit ? hit[1] : byCategory[item.category] ?? 'sadza-greens'), sample: true }
}

/** Order lines keep the dish id when it still exists (for the cook's photo), else match by name. */
export function linePhoto(name: string, menuItemId?: string): Photo {
  const item = menuItemId ? findItem(menuItemId) : undefined
  return item ? dishPhoto(item) : dishPhoto({ id: '', name, category: 'Meals' })
}

function findItem(id: string): MenuItem | undefined {
  for (const c of repo.campuses()) {
    const hit = repo.allMenuForCampus(c.id).find((m) => m.id === id)
    if (hit) return hit
  }
  return undefined
}

export function cookPhoto(cook: Cook): Photo {
  if (cook.coverUrl) return { src: cook.coverUrl, sample: false }
  const menu = repo.menuFor(cook.id)
  const own = menu.find((m) => m.photoUrl)
  if (own) return dishPhoto(own)
  if (repo.mode === 'demo' && demoCook[cook.id]) return { src: p(demoCook[cook.id]), sample: false }
  return menu[0] ? dishPhoto(menu[0]) : { src: p('spread-sadza'), sample: true }
}

export const categoryPhoto: Record<MenuItem['category'] | 'All', string> = {
  All: p('spread-sadza'),
  Meals: p('sadza-greens'),
  'Fast food': p('fried-chicken'),
  Snacks: p('magwinya'),
  Baked: p('muffins'),
  Drinks: p('orange-drink'),
}

export const scenePhoto = {
  cookFire: p('cook-fire'),
  cookPot: p('cook-pot'),
  spread: p('jollof-spread'),
  rice: p('rice-plantain'),
  pasta: p('spaghetti'),
}
