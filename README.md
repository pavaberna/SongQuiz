# SongQuiz

Hanggal vezérelt zenei kvíz magyarul és angolul. Az app lejátszik egy 20 másodperces részletet egy dalból, a játékos bemondja az előadót és a címet, a program pedig pontozza a választ.

## Funkciók

- **Hangvezérlés:** a játék felteszi a kérdéseket, a játékosok pedig beszédben válaszolnak. Gombos beállítás is választható.
- **Két játékmód:**
  - **Klasszikus:** évtized és műfaj alapján válogatott dalok, az előadót és a címet kell kitalálni.
  - **Előadó mód:** egyetlen előadó dalai szólnak, csak a címet kell megmondani.
- **Mikrofonpróba:** indulás előtt kiderül, hogy a mikrofon hallja-e a játékost.
- **1-10 játékos**, fejenként 3-10 dallal.
- **Magyar, külföldi vagy vegyes** dalválogatás.
- **Kevés ismétlés:** a legutóbb játszott dalokat az app kerüli.
- **Belépés:** Google-fiókkal, csak az engedélyezett címekkel.

## Pontozás

| Válasz | Klasszikus mód | Előadó mód |
|---|---|---|
| Minden előadó és a teljes cím | 25 pont | - |
| Előadó és cím, de nem hiánytalanul | 20 pont | - |
| Csak az előadó | 10 pont | - |
| Csak a cím | 10 pont | 10 pont |
| Nincs találat vagy passz | 0 pont | 0 pont |

## Hogyan működik

1. **Dallista:** a Gemini a kért évtized és műfaj alapján dalokat javasol.
2. **Videók:** az app minden dalhoz lejátszható YouTube-videót keres. Ha kevés dal marad, újakat kér a Geminitől, végül a saját adatbázisából pótol.
3. **Kör:** elindul a részlet, majd a végén bekapcsol a mikrofon.
4. **Leírás:** az OpenAI beszédfelismerője szöveggé alakítja a választ. A helyes megoldást nem kapja meg, így nem tudja „belehallani" a felvételbe.
5. **Pontozás:**
   - A pontos egyezést maga a program ismeri fel.
   - Más esetben a Gemini dönt, amely a félrehallott neveket is felismeri. Meg kell jelölnie, a játékos mely szavaira ad pontot, és a program ellenőrzi, hogy azok valóban elhangzottak-e.
   - Ha a válasz nem hibátlan, a Gemini a felvételt is meghallgatja. Ez csak javíthat az eredményen.

## Technológia

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4
- **Backend:** Node.js, Express 5, TypeScript, Prisma 7
- **Adatbázis:** PostgreSQL 15
- **Külső szolgáltatások:** Google Gemini, OpenAI (beszédfelismerés és felolvasás), YouTube Data API, Google-belépés
- **Üzemeltetés:** Docker Compose, Caddy

## Fejlesztés

Szükséges hozzá Docker, Node.js 24, valamint Gemini-, OpenAI- és YouTube-kulcs és egy Google OAuth-kliens. A külső API-k használata pénzbe kerülhet.

1. A `backend/.env.example` másolata legyen `backend/.env`, a `frontend/.env.example` másolata `frontend/.env`, kitöltve. A `GOOGLE_CLIENT_ID` és a `VITE_GOOGLE_CLIENT_ID` értéke azonos.
2. A Google OAuth-kliensnél a `http://localhost:5173` legyen engedélyezett JavaScript-eredet.
3. Az adatbázis és a backend indítása (5433-as és 5001-es port):

   ```bash
   docker compose up -d --build
   ```

4. A frontend indítása a `http://localhost:5173` címen:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

Az adatbázis táblái induláskor maguktól létrejönnek. Windowson a backend módosítása után újraindítás kell: `docker compose restart backend`.

### Ellenőrzés

```bash
cd backend
npm run typecheck
npm test
```

```bash
cd frontend
npm run typecheck
npm run lint
npm test
```

A tesztek nem hívnak külső API-t, és adatbázis sem kell hozzájuk. Ugyanezeket a GitHub Actions minden feltöltéskor lefuttatja.

## Éles indítás

Az `.env.production.example` másolata legyen `.env.production`, kitöltve, majd:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

Ha a parancs elé odaírod, hogy `APP_VERSION=$(git rev-parse --short HEAD)`, a hibanapló azt is mutatja, melyik commit futott. Enélkül csak az építés ideje kerül bele.

A Caddy szolgálja ki a frontendet, és az `/api` kéréseket a backendhez továbbítja. A mikrofon és a belépés miatt az oldalnak HTTPS-en kell elérhetőnek lennie.

## Felépítés

```
backend/
  prisma/         adatbázisséma és migrációk
  src/
    config/       játékszabályok, műfajok, belépés
    prompts/      a Gemini és az OpenAI utasításai
    services/     dalválogatás, játékmenet, pontozás, hang
    scripts/      adatbázis-karbantartás
frontend/
  src/
    api/          backendhívások
    audio/        hangfelvétel
    features/     belépés, beállítás, játék
```

## Adatkezelés

A válaszok hangfelvételét az app nem tárolja, de feldolgozásra elküldi az OpenAI-nak, és szükség esetén a Google-nek is. A leiratok, a pontok, a szünetek és a hibák felhasználónként, hibakeresési céllal naplózásra kerülnek.
