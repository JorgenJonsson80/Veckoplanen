// Swedish grocery words per built-in category, used to sort new items.
// Lowercase and without accents, apart from å, ä and ö (filé → file, müsli → musli).
//
// A word also matches as the end of a compound: "mjölk" covers "lättmjölk".
// The longest match wins, so exceptions are simply listed: "kokosmjölk" is
// canned goods. Regular plurals ("tomater", "gurkor") are handled in code.
export const GROCERY_WORDS: Record<string, string[]> = {
  gronsaker: [
    'grönsak', 'grönsaker', 'frukt', 'bär', 'tomat', 'gurka', 'sallad', 'sallat', 'isberg', 'rucola', 'ruccola', 'spenat', 'lök', 'schalottenlök',
    'purjo', 'potatis', 'morot', 'morötter', 'palsternacka', 'rödbeta', 'rotselleri', 'selleri', 'kål', 'kålrot', 'broccoli', 'brysselkål',
    'paprika', 'chili', 'chilifrukt', 'zucchini', 'squash', 'aubergine', 'avokado', 'majskolv', 'pumpa', 'sparris', 'svamp', 'champinjon',
    'kantarell', 'sockerärta', 'gröna bönor', 'haricots verts', 'böngroddar', 'rädisa', 'rädisor', 'fänkål', 'dill', 'persilja', 'basilika', 'koriander',
    'mynta', 'timjan', 'rosmarin', 'örter', 'citron', 'lime', 'apelsin', 'clementin', 'satsuma', 'grapefrukt', 'äpple', 'äpplen', 'päron', 'banan',
    'druva', 'vindruva', 'melon', 'kiwi', 'mango', 'ananas', 'persika', 'nektarin', 'plommon', 'jordgubbe', 'jordgubbar', 'hallon', 'blåbär',
    'granatäpple', 'tofu', 'grönsallad', 'sötpotatis', 'pak choi', 'färsk ingefära',
  ],
  mejeri: [
    'mjölk', 'fil', 'yoghurt', 'yogurt', 'kvarg', 'kefir', 'smör', 'bregott', 'margarin', 'lätta', 'grädde', 'creme fraiche', 'cremefraiche', 'ost',
    'keso', 'kesella', 'mozzarella', 'parmesan', 'halloumi', 'feta', 'ricotta', 'mascarpone', 'philadelphia', 'brie', 'cheddar', 'ägg',
    'havredryck', 'sojadryck', 'mandeldryck', 'oatly', 'risifrutti', 'jäst', 'smetana', 'cottage cheese',
  ],
  kott: [
    'kött', 'färs', 'file', 'kyckling', 'kalkon', 'gris', 'fläsk', 'fläskskiva', 'bacon', 'skinka', 'korv', 'falukorv', 'salami', 'biff', 'entrecote',
    'kotlett', 'karre', 'högrev', 'lamm', 'kassler', 'stek', 'pålägg', 'leverpastej', 'prosciutto', 'chorizo', 'fisk', 'lax', 'torsk', 'sej', 'sill', 'räka', 'skaldjur',
    'kaviar', 'kräfta', 'hamburgare', 'revbensspjäll', 'grillspett', 'pulled pork',
  ],
  brod: [
    'bröd', 'limpa', 'baguette', 'bulle', 'fralla', 'tortilla', 'pitabröd', 'naan', 'bagel', 'croissant', 'kaka', 'tårta', 'tårtbotten', 'deg', 'skorpa',
    'skorpor', 'muffins', 'wienerbröd', 'semla', 'lussekatt', 'pepparkaka', 'grova',
  ],
  torrvaror: [
    'pasta', 'spagetti', 'spaghetti', 'makaroner', 'penne', 'fusilli', 'lasagneplattor', 'tagliatelle', 'nudlar', 'ris', 'couscous', 'bulgur', 'quinoa', 'matvete',
    'linser', 'mjöl', 'maizena', 'majsstärkelse', 'ströbröd', 'panko', 'havregryn', 'gryn', 'musli', 'granola', 'flingor', 'cornflakes', 'socker', 'sirap',
    'bakpulver', 'bikarbonat', 'kakao', 'gelatin', 'tacoskal', 'nachos', 'mannagryn', 'russin', 'potatismos', 'pannkaksmix', 'solrosfrö', 'solrosfrön', 'sesamfrö',
    'sesamfrön', 'linfrö', 'linfrön', 'chiafrön', 'pumpafrön', 'mandelmjöl', 'risoni', 'torrjäst', 'strössel', 'glasyr', 'kristyr', 'mandelmassa', 'marsipan', 'hjorthornssalt', 'muffinsform', 'muffinsformar',
  ],
  konserver: [
    'krossade tomater', 'hela tomater', 'passerade tomater', 'crushade tomater', 'inlagd sill', 'körsbärstomater på burk', 'soltorkade tomater', 'tomatpure', 'tomatsås', 'pastasås', 'gräddsås', 'salsa', 'kokosmjölk',
    'kokosgrädde', 'bönor', 'kikärta', 'kikärter', 'majs', 'tonfisk', 'makrill', 'sardin', 'ansjovis', 'oliver', 'kapris', 'ättiksgurka', 'saltgurka', 'smörgåsgurka', 'bostongurka', 'inlagd gurka',
    'inlagda rödbetor', 'sylt', 'marmelad', 'mos', 'honung', 'nutella', 'jordnötssmör', 'soppa', 'ravioli', 'jalapeno',
  ],
  frys: [
    'glass', 'glasspinne', 'glasspinnar', 'fiskpinne', 'fiskpinnar', 'pommes', 'pommes frites', 'köttbulle', 'ärta', 'ärter', 'wokmix', 'fryspizza', 'quorn', 'isbitar', 'vegobulle',
  ],
  kryddor: [
    'krydda', 'salt', 'peppar', 'kryddpeppar', 'chilikrydda', 'chiliflakes', 'currypasta', 'curry', 'spiskummin', 'kanel', 'kardemumma', 'pepparkakskrydda', 'oregano', 'paprikapulver',
    'vitlökspulver', 'lökpulver', 'muskot', 'nejlika', 'saffran', 'ingefära', 'gurkmeja', 'lagerblad', 'buljong', 'buljongtärning', 'fond', 'olja', 'vinäger', 'ättika',
    'soja', 'sojasås', 'sås', 'ketchup', 'senap', 'majonnäs', 'dressing', 'pesto', 'sriracha', 'tabasco', 'sambal', 'vaniljsocker', 'miso', 'tahini', 'aioli', 'pepparrot', 'herbamare',
  ],
  dryck: [
    'juice', 'läsk', 'saft', 'vatten', 'mineralvatten', 'öl', 'lättöl', 'folköl', 'starköl', 'pepsi', 'shot', 'vin', 'cider', 'kaffe', 'kaffebönor', 'te', 'tepåsar', 'cola', 'fanta', 'sprite', 'loka', 'ramlösa',
    'energidryck', 'dryck', 'glögg', 'julmust', 'must', 'smoothie', 'oboy', "o'boy",
  ],
  snacks: [
    'chips', 'godis', 'choklad', 'chokladkaka', 'blockchoklad', 'bakchoklad', 'popcorn', 'kex', 'nöt', 'nötter', 'jordnöt', 'mandel', 'lakrits', 'ostbåge', 'ostbågar', 'tuggummi', 'polkagris', 'snacks', 'dipp', 'dippmix',
    'kolor', 'marshmallows', 'halstablett', 'riskaka', 'riskakor', 'proteinbar', 'gelehallon',
  ],
  hygien: [
    'papper', 'toapapper', 'toalettpapper', 'servett', 'tvättmedel', 'color', 'diskmedel', 'medel', 'sköljmedel', 'maskindisktablett', 'disktablett', 'tvål', 'schampo', 'shampoo', 'balsam', 'duschgel',
    'duschkräm', 'duschcreme', 'deodorant', 'deo', 'tandkräm', 'tandpasta', 'tandborste', 'tandborstar', 'tandtråd', 'munskölj', 'handkräm', 'hudkräm', 'solkräm', 'blöja', 'våtservett', 'binda',
    'trosskydd', 'tampong', 'rakhyvel', 'rakhyvlar', 'rakblad', 'raklödder', 'tops', 'bomull', 'plåster', 'påse', 'påsar', 'folie', 'plastfolie', 'disktrasa', 'disksvamp', 'trasa', 'värmeljus', 'ljus',
    'batteri', 'glödlampa', 'glödlampor', 'alvedon', 'ipren', 'klorin', 'ajax',
  ],
  ovrigt: ['kattmat', 'hundmat', 'kattsand', 'djurmat', 'blomma', 'blommor', 'tändstickor', 'tidning'],
}

// Words from the list above that belong together in a category for baking, in
// households that have one.
export const BAKING_WORDS = new Set([
  'mjöl', 'mandelmjöl', 'maizena', 'majsstärkelse', 'socker', 'vaniljsocker', 'sirap', 'bakpulver', 'bikarbonat', 'torrjäst', 'kakao', 'gelatin', 'strössel',
  'glasyr', 'kristyr', 'mandelmassa', 'marsipan', 'hjorthornssalt', 'muffinsform', 'muffinsformar', 'kardemumma', 'pepparkakskrydda', 'blockchoklad', 'bakchoklad',
])
