import { BAKING_WORDS, GROCERY_WORDS } from '../constants/groceryWords'
import type { Category, PurchaseRecord } from '../types'

const CATEGORY_BY_WORD = new Map(
  Object.entries(GROCERY_WORDS).flatMap(([categoryId, words]) => words.map(word => [word, categoryId] as const))
)
const PHRASES = [...CATEGORY_BY_WORD.keys()].filter(word => word.includes(' '))

/** Where items go when nothing else fits. It can be renamed but not deleted. */
export const FALLBACK_CATEGORY = 'ovrigt'

// There's no built-in category for baking, but households add their own
const BAKING_CATEGORY = /(^|[^a-zåäö])bak(a|ning|varor|hylla|hyllan|saker|grejer|ingredienser)?($|[^a-zåäö])/i

const FROZEN = /(^| )(djup)?(fryst|frysta|frusen|frusna)( |$)/
const DRIED_HERB = /(^| )(torkad|torkade|malen|mald|malet|malda) (\S+ )?(basilika|timjan|rosmarin|koriander|persilja|dill|mynta|chili|lök|vitlök|paprika)$/

// "te" and "öl" end too many other words ("vete") to be looked for in compounds
const MIN_COMPOUND_PART = 3
const MIN_COMPOUND_START = 4

function normalize(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFC').replace(/[^a-zåäö\s]/g, char => char.normalize('NFD').replace(/\p{M}/gu, ''))
    .replace(/\(.*?\)/g, ' ')
    // What follows describes the item: "vitlök, finhackad", "smör till stekning"
    .replace(/(,| till | att | eller | i (?!bit)| från ).*$/, ' ')
    .replace(/[^a-zåäö' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function singularForms(word: string): string[] {
  const forms = [word]
  if (word.endsWith('or')) forms.push(`${word.slice(0, -2)}a`)
  if (/(er|ar|en|et)$/.test(word)) forms.push(word.slice(0, -2))
  if (word.endsWith('ar')) forms.push(`${word.slice(0, -2)}e`)
  if (/[rn]$/.test(word)) forms.push(word.slice(0, -1))
  return forms
}

function matchWord(word: string): string | undefined {
  const forms = singularForms(word)
  for (let start = 0; start <= word.length - MIN_COMPOUND_PART; start += 1) {
    for (const form of forms) {
      const part = form.slice(start)
      if (start > 0 && part.length < MIN_COMPOUND_PART) continue
      if (CATEGORY_BY_WORD.has(part)) return part
    }
  }
  return CATEGORY_BY_WORD.has(word) ? word : undefined
}

// "kycklingklubba" says nothing at the end, but does at the beginning
function matchStart(word: string): string | undefined {
  for (let end = word.length - 1; end >= MIN_COMPOUND_START; end -= 1) {
    const part = word.slice(0, end)
    if (CATEGORY_BY_WORD.has(part)) return part
  }
  return undefined
}

// The known grocery word that a name boils down to
function findWord(text: string): string | undefined {
  const phrase = PHRASES.find(p => ` ${text} `.includes(` ${p} `))
  if (phrase) return phrase
  // The noun tends to come last: "riven ost", "strimlad kyckling"
  const words = text.split(' ').reverse()
  for (const match of [matchWord, matchStart]) {
    for (const word of words) {
      const found = match(word)
      if (found) return found
    }
  }
  return undefined
}

function lookUp(name: string): { category?: string; isBaking?: boolean } {
  const text = normalize(name)
  if (FROZEN.test(text)) return { category: 'frys' }
  if (DRIED_HERB.test(text)) return { category: 'kryddor' }
  const word = findWord(text)
  return word ? { category: CATEGORY_BY_WORD.get(word), isBaking: BAKING_WORDS.has(word) } : {}
}

/** How an item is looked up among the categories the household picked by hand. */
export function itemKey(name: string): string {
  return name.trim().toLowerCase()
}

export function fallbackCategory(categories: Category[]): string {
  return categories.some(c => c.id === FALLBACK_CATEGORY) ? FALLBACK_CATEGORY : categories[0]?.id ?? FALLBACK_CATEGORY
}

/**
 * Picks a category for an item: where the household put it by hand, else what
 * it used before, else a guess from its name.
 */
export function guessCategory(
  name: string,
  categories: Category[],
  history: Record<string, PurchaseRecord> = {},
  chosen: Record<string, string> = {},
): string {
  const exists = (id: string | undefined): id is string => categories.some(c => c.id === id)
  const fallback = fallbackCategory(categories)
  const key = itemKey(name)
  if (!key) return fallback
  if (exists(chosen[key])) return chosen[key]

  const { category: standard, isBaking } = lookUp(name)
  const guess = (isBaking ? categories.find(c => BAKING_CATEGORY.test(c.name))?.id : undefined) ?? standard

  const earlier = (history[name.trim()] ?? Object.entries(history).find(([n]) => n.toLowerCase() === key)?.[1])?.cat
  // New items used to end up in the first category, so that one may just be
  // the old default and not something anybody chose. The same goes for the
  // standard category, which flour had before there was one for baking.
  if (exists(earlier) && earlier !== categories[0]?.id && earlier !== standard) return earlier

  if (exists(guess)) return guess
  return exists(earlier) ? earlier : fallback
}
