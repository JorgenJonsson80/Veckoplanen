import { GROCERY_WORDS } from '../constants/groceryWords'
import type { Category, PurchaseRecord } from '../types'

const CATEGORY_BY_WORD = new Map(
  Object.entries(GROCERY_WORDS).flatMap(([categoryId, words]) => words.map(word => [word, categoryId] as const))
)
const PHRASES = [...CATEGORY_BY_WORD.keys()].filter(word => word.includes(' '))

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
      const category = CATEGORY_BY_WORD.get(part)
      if (category) return category
    }
  }
  return CATEGORY_BY_WORD.get(word)
}

// "kycklingklubba" says nothing at the end, but does at the beginning
function matchStart(word: string): string | undefined {
  for (let end = word.length - 1; end >= MIN_COMPOUND_START; end -= 1) {
    const category = CATEGORY_BY_WORD.get(word.slice(0, end))
    if (category) return category
  }
  return undefined
}

function lookUp(name: string): string | undefined {
  const text = normalize(name)
  if (FROZEN.test(text)) return 'frys'
  if (DRIED_HERB.test(text)) return 'kryddor'
  const phrase = PHRASES.find(p => ` ${text} `.includes(` ${p} `))
  if (phrase) return CATEGORY_BY_WORD.get(phrase)
  // The noun tends to come last: "riven ost", "strimlad kyckling"
  const words = text.split(' ').reverse()
  for (const match of [matchWord, matchStart]) {
    for (const word of words) {
      const category = match(word)
      if (category) return category
    }
  }
  return undefined
}

/** Picks a category for an item: what the household used before, else a guess from its name. */
export function guessCategory(name: string, categories: Category[], history: Record<string, PurchaseRecord> = {}): string {
  const exists = (id: string | undefined): id is string => categories.some(c => c.id === id)
  const fallback = exists('ovrigt') ? 'ovrigt' : categories[0]?.id ?? 'ovrigt'
  const key = name.trim().toLowerCase()
  if (!key) return fallback

  const earlier = (history[name.trim()] ?? Object.entries(history).find(([n]) => n.toLowerCase() === key)?.[1])?.cat
  // New items used to end up in the first category, so that one may just be
  // the old default and not something anybody chose.
  if (exists(earlier) && earlier !== categories[0]?.id) return earlier

  const guess = lookUp(name)
  if (exists(guess)) return guess
  return exists(earlier) ? earlier : fallback
}
