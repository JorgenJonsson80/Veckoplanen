# Veckoplanen – iPhone-prototyp

En första version av Veckoplanen som riktig app, byggd med Expo (React Native).
Den använder samma databas och samma rum som webbappen, så det du bockar av här
syns direkt i webbappen och tvärtom.

| Flik      | Vad den gör |
| --------- | ----------- |
| Matsedel  | Veckans middagar, med dagens dag markerad, "åt ute" och önskemål |
| Handla    | Handlingslistan per kategori i butikens ordning. Tryck på en vara för att bocka av den |
| Mer       | Rum, konto, byt rum, logga ut och länk till webbappen |

Inloggning sker med Apple, Google eller e-post och lösenord. Ett konto som inte är med
i något rum går med via rumskoden, som står under Inställningar i webbappen.
Recept, egna varor, kategorier och notiser finns bara i webbappen än så länge.

### Google-inloggning

Google-inloggningen öppnas i ett Safari-fönster och skickar sedan tillbaka till appen.
Supabase skickar bara tillbaka till adresser som finns under **Authentication → URL
Configuration → Redirect URLs**, så de här två behöver finnas där (utöver webbappens):

- `exp://**/--/auth` för Expo Go, oavsett vilken adress datorn har
- `veckoplanen://auth` för en byggd app, till exempel via TestFlight

Saknas adressen hamnar man på webbappen i inloggningsfönstret i stället för i appen.

Supabase skyddar inloggningen med webbläsarens WebCrypto, som React Native saknar.
`src/lib/webCrypto.ts` fyller i den med `expo-crypto`, annars skickas koden i klartext.

### Apple-inloggning

Apple-inloggningen är inbyggd i iOS och ger en token som Supabase kontrollerar direkt.
Under **Authentication → Sign In / Providers → Apple** ska Apple vara påslaget, med
de här under **Client IDs**:

- `host.exp.Exponent` – Expo Go, som appen körs i under utvecklingen
- appens eget bundle-id när den byggs, till exempel för TestFlight

Den hemliga nyckeln behövs inte för inloggning i appen. Väljer man att dölja sin
e-postadress blir det ett nytt konto, som går med i familjens rum med rumskoden.

## Kör appen på din telefon

```bash
cd mobile
npm install
cp .env.example .env   # fyll i samma värden som VITE_SUPABASE_URL och VITE_SUPABASE_ANON_KEY
npx expo start
```

Skanna QR-koden med iPhonens kamera, så öppnas appen i **Expo Go**. Telefonen och
datorn måste vara på samma wifi.

## Hur den hänger ihop med webbappen

Appen återanvänder webbappens logik i `../src` direkt (rummets schema,
sammanslagning av ändringar, kategorier, recept och ingredienser). `metro.config.js`
gör att Metro hittar de filerna och att paket som zod hämtas från `mobile/node_modules`.

Tre saker finns i webbappen som React-hooks och är därför speglade i
`src/lib/shoppingList.ts`: receptlistan, hur handlingslistan byggs och avbockningen.
Ändrar du någon av dem i webbappen, ändra här också.

`src/lib/roomSync.ts` sparar med samma regler som webbappen: en ändring sparas bara
om ingen annan har sparat sedan, annars slås deras ändring ihop med din först.
Till skillnad från webbappen sparar prototypen inget på telefonen, så en ändring
som görs utan nät försvinner om appen stängs innan den hunnit sparas.

## Kontroller

```bash
npx tsc --noEmit   # typkontroll
npx expo lint      # lint
```

Logiken testas tillsammans med webbappens tester: kör `npx vitest run` i repots rot.
