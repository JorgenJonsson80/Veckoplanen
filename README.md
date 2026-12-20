# Veckoplanen

En app för att planera veckans middagar och handla till dem, ensam eller tillsammans med familjen. Rätterna du väljer blir en handlingslista sorterad efter butikens avdelningar, och alla i hushållet ser samma matsedel och lista i realtid.

Appen är en webbapp (PWA) som kan läggas på hemskärmen. Det finns också skal för iOS och Android, men de är inte färdiga (se [Mobilappar](#mobilappar)).

## Funktioner

- **Matsedel:** välj en rätt per dag, med förslag från egna och inbyggda recept. Recept kan importeras från en länk.
- **Handlingslista:** ingredienserna samlas och skalas efter antal portioner. Varorna sorteras i butikens ordning och bockas av medan man handlar.
- **Automatisk kategori:** nya varor hamnar i rätt avdelning, utifrån tidigare köp och en svensk ordlista.
- **Familjerum:** flera personer delar ett rum via en inbjudningslänk. Ändringar som görs samtidigt slås ihop i stället för att skriva över varandra.
- **Enkelt läge:** visar bara "Önska mat" och "Handla det här", till exempel för barn. Önskningar blir förslag som den som planerar kan välja eller avböja.
- **Övrigt:** "köp igen"-förslag, budget, sparade veckor och favoritveckor, middagsnotis, ett läge som håller skärmen tänd i butiken, samt mörkt och ljust tema.

## Teknik

| Del | Verktyg |
| --- | --- |
| Gränssnitt | React 19, TypeScript, Vite, Tailwind CSS 4, lucide-react, dnd-kit |
| Data och inloggning | Supabase (Postgres med radnivåsäkerhet, Auth, Realtime) |
| Serverfunktioner | Vercel Functions i `api/` |
| Validering | zod |
| Tester | Vitest, Testing Library, jsdom |
| Mobilappar | Capacitor 8 |

## Kom igång

Du behöver Node 20.19 eller senare (eller 22.12 och senare) och ett Supabase-projekt (se [Supabase](#supabase)).

```sh
npm ci
cp .env.example .env   # fyll i dina värden
npm run dev
```

Appen fungerar inte utan Supabase, eftersom man måste logga in.

`npm run dev` kör inte serverfunktionerna i `api/`. Receptimport och notiser fungerar därför bara när appen körs på Vercel, eller lokalt med `vercel dev`.

## Kommandon

| Kommando | Gör |
| --- | --- |
| `npm run dev` | Startar utvecklingsservern |
| `npm run build` | Bygger appen till `dist/` |
| `npm run preview` | Visar det byggda resultatet |
| `npm test` | Kör testerna och fortsätter bevaka ändringar |
| `npx vitest run` | Kör testerna en gång |
| `npx tsc --noEmit` | Typkontrollerar `src/` (`api/` ingår inte) |
| `npm run lint` | Kör ESLint, som i dag bara kontrollerar `.js`-filer |

## Miljövariabler

| Variabel | Används av | Vad |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Appen | Adressen till Supabase-projektet |
| `VITE_SUPABASE_ANON_KEY` | Appen | Supabase publika nyckel (anon) |
| `VITE_VAPID_PUBLIC_KEY` | Appen och `api/notify-dinner` | Publik nyckel för webbnotiser |
| `VAPID_PRIVATE_KEY` | `api/notify-dinner` | Privat nyckel för webbnotiser |
| `VAPID_EMAIL` | `api/notify-dinner` | Kontaktadress som skickas med notiserna |
| `SUPABASE_URL` | `api/` | Samma adress som `VITE_SUPABASE_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/` | Supabase servicenyckel. Den kringgår radnivåsäkerheten, så den får aldrig hamna i appen |
| `CRON_SECRET` | `api/notify-dinner` | Delad hemlighet som Vercel skickar med det schemalagda anropet |

Variabler som börjar med `VITE_` byggs in i appen och syns för alla användare. Resten är bara för serverfunktionerna och läggs in under projektets inställningar i Vercel.

VAPID-nycklar skapas med `npx web-push generate-vapid-keys`.

## Supabase

1. Kör [`supabase/schema.sql`](supabase/schema.sql) i projektets SQL-editor. Filen skapar tabeller, funktioner och regler för radnivåsäkerhet, och den är källan till sanningen om databasen. Ändrar du något i Supabase-panelen ska filen uppdateras också.
2. Slå på inloggning med e-post och med Google under Authentication.
3. Lägg in appens adress som Site URL och som tillåten omdirigering, både för produktion och för `http://localhost:5173`.

Allt som tillhör appen har prefixet `veckoplanen_`, så schemat kan köras i ett Supabase-projekt som delas med en annan app. Användarkontona delas då mellan apparna.

Databasen begränsar varje användare till 5 rum och varje rum till 20 medlemmar.

## Driftsättning

Projektet ligger på Vercel och är kopplat till GitHub:

- En push till `main` publiceras direkt i produktion.
- Andra grenar får en egen förhandsversion.

[`vercel.json`](vercel.json) skickar alla adresser till appen, så att inbjudningslänkar som `/join/KOD` fungerar. Den schemalägger också `api/notify-dinner` med [Vercel Schedules](https://vercel.com/docs/schedules) varje dag kl. 16:30 svensk tid, både sommar och vinter. På Vercels gratisplan kan anropet komma upp till 15 minuter senare.

Behåll namnet `notify-dinner` på schemat. Byter man namn skapar Vercel ett nytt schema och historiken över tidigare körningar försvinner.

Service workern i [`public/sw.js`](public/sw.js) får byggets commit-hash vid varje bygge, så att telefoner hämtar den nya versionen. Hashen syns i `sw.js` på den publicerade sidan, vilket är ett enkelt sätt att se vilken version som är live.

## Så fungerar datan

Varje rum är en rad i `veckoplanen_rooms`. Hela rummets innehåll (matsedel, lista, recept, historik med mera) ligger som ett JSON-objekt i kolumnen `state`, och varje sparning skriver hela objektet.

För att två personer inte ska skriva över varandra gäller följande:

- Varje sparning får ett nytt versionsnummer (`rev`). Sparningen går bara igenom om ingen annan har sparat sedan senast.
- Har någon annan hunnit spara slås ändringarna ihop i tre steg ([`src/utils/mergeRoomState.ts`](src/utils/mergeRoomState.ts)), och sedan görs ett nytt försök.
- Ändringar som inte har hunnit sparas, till exempel utan nätverk, ligger kvar i telefonen och skickas när anslutningen är tillbaka.

Synkningen finns i [`src/hooks/useSharedState.ts`](src/hooks/useSharedState.ts).

### Lägga till ett nytt fält i rummet

Det som läses från databasen kontrolleras mot ett zod-schema, och **fält som inte finns i schemat tas bort tyst**. Ett nytt fält behöver därför läggas in på tre ställen:

1. Typen `RoomState` i [`src/types.ts`](src/types.ts)
2. `RoomStateSchema` i [`src/schemas.ts`](src/schemas.ts)
3. `LIST_KEYS` i [`src/utils/mergeRoomState.ts`](src/utils/mergeRoomState.ts), om fältet är en lista där posterna har ett eget id. Annars kan två personer som lägger till poster samtidigt skriva över varandra.

## Mappar

```
api/                Serverfunktioner: receptimport, notiser
public/             Ikoner, manifest och service worker
src/components/     Vyer och komponenter
src/constants/      Inbyggda recept, kategorier och ordlistan för automatisk kategori
src/hooks/          Appens tillstånd, synkning, matsedel och handlingslista
src/utils/          Sammanslagning, validering, datum med mera
src/test/           Låtsas-Supabase för tester
supabase/           Databasschema
ios/, android/      Capacitor-projekt
```

## Tester

Testerna ligger bredvid koden de testar (`*.test.ts` och `*.test.tsx`). Synkningen testas mot en låtsas-Supabase i [`src/test/fakeSupabase.ts`](src/test/fakeSupabase.ts). Den kan simulera samtidiga sparningar, avbrott i nätverket och ändringar från en annan telefon.

## Mobilappar

```sh
npm run build
npx cap sync
npx cap open ios       # eller android
```

Skalen för iOS och Android är inte klara att använda. Appen anropar serverfunktionerna med relativa adresser (`/api/...`) och bygger inbjudningslänkar från sidans egen adress. Inget av det fungerar när appen körs från telefonen i stället för från webben. Inloggning med Google och notiser är inte heller anpassade för mobilapparna.

Fram till dess är det enklast att lägga in webbappen på hemskärmen.
