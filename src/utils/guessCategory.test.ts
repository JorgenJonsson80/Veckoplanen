import { describe, it, expect } from 'vitest'
import { guessCategory } from './guessCategory'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { BAKING_WORDS, GROCERY_WORDS } from '../constants/groceryWords'
import { DEFAULT_RECIPES } from '../constants/recipes'

const guess = (name: string) => guessCategory(name, DEFAULT_CATEGORIES)

const EXPECTED: Record<string, string[]> = {
  gronsaker: ['Bananer', 'äpplen', 'Röd lök', 'purjolök', 'Morötter', 'gurkor', 'Färsk basilika', '2 st paprikor', 'vitlök, finhackad', 'Blomkål', 'Vindruvor', 'hackad gul lök', 'Jordgubbar', 'citroner', 'sötpotatis'],
  mejeri: ['Mjölk', 'mjölk 3%', '2 liter mellanmjölk', 'Havremjölk', 'ägg', 'Vispgrädde', 'Gräddfil', 'Crème fraîche', 'riven ost', 'Färskost', 'smör till stekning', 'Grekisk yoghurt', 'fetaost'],
  kott: ['Kycklingfilé', 'Kycklingfiléer', 'kycklingklubbor', 'nötfärs', 'Blandfärs', 'Falukorv', 'gravlax', 'Räkor', 'bacon', 'Laxfilé', 'Entrecôte', 'gris', 'strimlad kyckling', 'Korvar'],
  brod: ['Knäckebröd', 'Hamburgerbröd', 'tortillabröd', 'Frallor', 'Kanelbullar', 'limpor', 'Pizzadeg'],
  torrvaror: ['Vetemjöl', 'Jasminris', 'strösocker', 'Makaroner', 'Havregryn', 'Müsli', 'Frukostflingor', 'ströbröd', 'röda linser', 'Mandelmjöl'],
  konserver: ['Krossade tomater', 'kokosmjölk', 'Svarta bönor', 'Tonfisk i vatten', 'Kikärtor', 'Hallonsylt', 'jordnötssmör', 'tomatpuré', 'Äppelmos', 'Saltgurka'],
  frys: ['Glass', 'Vaniljglass', 'frysta hallon', 'Fryst spenat', 'Fiskpinnar', 'Gröna ärtor', 'Köttbullar'],
  kryddor: ['Svartpeppar', 'Olivolja', 'Ketchup', 'torkad basilika', 'Torkad timjan', 'Vaniljsocker', 'Buljongtärningar', 'Béarnaisesås', 'Balsamvinäger', 'paprikapulver'],
  dryck: ['Apelsinjuice', 'Läsk', 'bryggkaffe', 'Te', 'grönt te', 'Lättöl', 'rödvin', 'Coca Cola', 'Pepsi Max', 'Kaffebönor'],
  snacks: ['Chips', 'Lösgodis', 'Mjölkchoklad', 'Jordnötter', 'Ostbågar', 'Digestivekex', 'Polkagrisar'],
  hygien: ['Toapapper', 'Hushållspapper', 'Tvättmedel color', 'Diskmedel', 'Tandkräm', 'tandborstar', 'Blöjor', 'Soppåsar', 'fryspåsar', 'Schampo', 'Värmeljus', 'Servetter', 'Batterier'],
  ovrigt: ['Kattmat', 'Present till Lisa', 'xyz', ''],
}

describe('guessCategory', () => {
  it.each(Object.entries(EXPECTED))('sorts common items into %s', (category, names) => {
    expect(names.map(name => `${name} → ${guess(name)}`)).toEqual(names.map(name => `${name} → ${category}`))
  })

  it('agrees with the categories in the built-in recipes', () => {
    const ingredients = DEFAULT_RECIPES.flatMap(r => r.ingredients)
    expect(ingredients.map(i => `${i.name} → ${guess(i.name)}`)).toEqual(ingredients.map(i => `${i.name} → ${i.category}`))
  })

  it('lists every word once and only in categories that exist', () => {
    const words = Object.values(GROCERY_WORDS).flat()
    expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([])
    expect(Object.keys(GROCERY_WORDS).sort()).toEqual(DEFAULT_CATEGORIES.map(c => c.id).sort())
  })

  it('prefers the category the household has used before', () => {
    const history = { Tortillabröd: { lastBought: null, count: 2, cat: 'torrvaror' } }
    expect(guessCategory('tortillabröd', DEFAULT_CATEGORIES, history)).toBe('torrvaror')
  })

  it('does not trust the first category in the history, since it used to be the default', () => {
    const history = { Mjölk: { lastBought: null, count: 2, cat: 'gronsaker' }, Presentkort: { lastBought: null, count: 1, cat: 'gronsaker' } }
    expect(guessCategory('Mjölk', DEFAULT_CATEGORIES, history)).toBe('mejeri')
    expect(guessCategory('Presentkort', DEFAULT_CATEGORIES, history)).toBe('gronsaker')
  })

  it('goes by where the household put the item by hand, also in the first category', () => {
    const history = { Mjölk: { lastBought: null, count: 2, cat: 'mejeri' } }
    expect(guessCategory(' MJÖLK ', DEFAULT_CATEGORIES, history, { mjölk: 'gronsaker' })).toBe('gronsaker')
    expect(guessCategory('Mjölk', DEFAULT_CATEGORIES, history, { mjölk: 'borttagen' })).toBe('mejeri')
  })

  it('only returns categories that exist in the room', () => {
    const categories = [{ id: 'egen', name: 'Egen', emoji: '🛒', shelfLife: 30 }]
    expect(guessCategory('Mjölk', categories, { Mjölk: { lastBought: null, count: 1, cat: 'borttagen' } })).toBe('egen')
  })

  describe('with a category for baking', () => {
    const categories = [...DEFAULT_CATEGORIES, { id: 'egen', name: 'Bakning', emoji: '🥣', shelfLife: 30 }]
    const history = (cat: string) => ({ Vetemjöl: { lastBought: null, count: 2, cat } })

    it('sorts baking ingredients there and nothing else', () => {
      const names = ['Vetemjöl', 'Strösocker', 'Bakpulver', 'Vaniljsocker', 'Kakao', 'Torrjäst', 'Mjölk', 'Smör', 'Sockerärtor', 'Pasta', 'Kanelbullar']
      expect(names.map(name => guessCategory(name, categories))).toEqual([...Array(6).fill('egen'), 'mejeri', 'mejeri', 'gronsaker', 'torrvaror', 'brod'])
    })

    it('moves items there from the standard category, but not from one picked by hand', () => {
      expect(guessCategory('Vetemjöl', categories, history('torrvaror'))).toBe('egen')
      expect(guessCategory('Vetemjöl', categories, history('snacks'))).toBe('snacks')
    })

    it.each([['Bakvaror', true], ['Bak', true], ['Torrt & bakning', true], ['Bröd & bageri', false], ['Bakverk', false], ['Tillbaka', false]])('%s counts as baking: %s', (name, expected) => {
      expect(guessCategory('Mjöl', [...DEFAULT_CATEGORIES, { ...categories[categories.length - 1], name }])).toBe(expected ? 'egen' : 'torrvaror')
    })

    it('only uses words that are known', () => {
      const known = new Set(Object.values(GROCERY_WORDS).flat())
      expect([...BAKING_WORDS].filter(word => !known.has(word))).toEqual([])
    })
  })
})
