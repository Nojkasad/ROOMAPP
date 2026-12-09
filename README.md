# Namų ruošos darbų sekimo sistema su QR kodais

Kursinio darbo projektas.

- I etapas – projektavimo dokumentas: [1-etapo-projektavimo-dokumentas.md](1-etapo-projektavimo-dokumentas.md)
- II etapas – veikiantis prototipas: žyma `v0.2-etapas2` (žr. „II ir III etapo pristatymas atskirai“)
- **III etapas – architektūros dokumentas: [docs/3-etapo-architekturos-dokumentas.md](docs/3-etapo-architekturos-dokumentas.md)**
- III etapas debesyje (veikianti kopija): <https://roomapp-h1tm.onrender.com> – pirmas atidarymas gali užtrukti ~1 min.

## Kodo gavimas

| Etapas | Kur kode | Atsisiuntimas | Paleidžiama |
|---|---|---|---|
| III etapas (dabartinė versija) | šaka `main`, žyma `v0.3-etapas3` | `git clone https://github.com/Nojkasad/ROOMAPP.git roomapp-etapas3` | konteineriuose – <http://localhost:8080> („Paleidimas konteineriuose“) |
| II etapas | žyma `v0.2-etapas2` | `git clone -b v0.2-etapas2 https://github.com/Nojkasad/ROOMAPP.git roomapp-etapas2` | Node.js + DB konteineris – <http://localhost:5173> („Paleidimas“) |

Abu aplankai nepriklausomi, abu etapai gali veikti vienu metu. II etapo aplanke „Git“ praneša „detached HEAD“ – tai normalu: kodas užfiksuotas žyma ir skirtas tik peržiūrai.

## III etapo papildymai

- **Veiksmo atšaukimas:** per namų ūkio nustatytą laiką galima atšaukti paskutinį stotelės veiksmą (savo arba – savininkui – bet kurio nario). Taisyklės – `planUndo()` faile `server/src/domain/stationEngine.js`.
- **Kliento konfigūracija:** kiekvienas namų ūkis nusistato atšaukimo laiką (10–300 s, numatyta 60 s).
- **Rolės:** nustatymus keisti gali tik savininkas (OWNER); narys gauna 403.
- **Kokybės atributas (patikimumas):** 50 lygiagrečių užklausų × 20 kartų – kiekvieną kartą pavyksta lygiai viena (`server/test/concurrency.test.js`).
- **Konteineriai:** visa sistema paleidžiama `docker compose up --build`; konfigūracija – aplinkos kintamieji (`.env`).
- **Namų ūkio palikimas:** mygtukas „Palikti namų ūkį“. Savininkui išėjus, savininku tampa anksčiausiai prisijungęs narys; paskutiniam išėjus, namų ūkis ištrinamas kartu su stotelėmis ir istorija (`leaveHousehold()` faile `server/src/services/households.js`).
- **QR skaitytuvas programoje:** didelis mygtukas „📷 Skenuoti QR kodą“ pradiniame puslapyje (`/scan`) – kamera atpažįsta stotelės QR kodą ir atidaro stotelės puslapį. Tiesioginė kamera veikia tik per HTTPS (debesyje) arba `localhost`; kitaip – „Nufotografuoti kodą“. Veikia ir „iPhone“ Safari.
- **Debesis:** `render.yaml` – diegimas į Render su HTTPS.

## Patobulinimai po kursinio darbo

- **Stotelės redagavimas ir trynimas:** atidarytoje stotelės kortelėje – „✎ Redaguoti stotelę“. Kurti, redaguoti ir trinti stoteles gali tik savininkas (narys gauna 403); nariai stoteles naudoja ir spausdina jų QR kodus. Galima pakeisti pavadinimą, ikoną ir būsenas (pervadinti, pridėti, pašalinti); dabartinės būsenos pašalinti negalima, o pašalintos būsenos archyvuojamos, todėl istorija lieka. Redaguojama su tuo pačiu versijos užraktu kaip perjungimas (`planCycleEdit()` faile `server/src/domain/stationEngine.js`). Ištrinant stotelė dingsta kartu su istorija.
- **QR lipdukai spausdinimui:** paspaudus QR kodą stotelės kortelėje arba „🖨 Spausdinti QR“ atsidaro didelis lipdukas su instrukcija; „🖨 Visų QR kodai“ – visos namų ūkio stotelės viename lape (po du eilutėje). Spausdinant lieka tik lipdukai (`client/src/pages/QrPrintPage.jsx`).

## Kas veikia

Pagrindinis modulis – **stotelės būsenų variklis** (`server/src/domain/stationEngine.js`): nuskenavus QR kodą atidaromas stotelės puslapis, mygtukas perjungia stotelę į kitą ciklo būseną, pakeitimas įrašomas į istoriją.

- **Verslo taisyklės:** ciklas turi 2–10 būsenų; perjungiama visada į kitą būseną (po paskutinės – vėl pirma); perjungti galima tik su ta versija, kurią matė naudotojas (optimistinis užraktas), sėkmingai perjungus versija +1.
- **Konfliktas:** du žmonės vienu metu spaudžia tą pačią stotelę → antrasis gauna **409** ir pranešimą, stotelė nepraleidžia būsenos.
- **Klientų (namų ūkių) atskyrimas:** kiekvienas namų ūkis, stotelė ir įvykis priklauso vienam namų ūkiui. Serveris kiekvienoje užklausoje tikrina narystę (`server/src/middleware/membership.js`); ne narys gauna **404**, net jei žino stotelės nuorodą.

Kodo sluoksniai: `routes/` (HTTP) → `services/` (duomenų bazė, Prisma) → `domain/` (verslo taisyklės be DB ir HTTP). Sąsaja – `client/` (React).

## Paleidimas

**Reikia:**

| Įrankis | Versija |
|---|---|
| Node.js | ≥ 22.18 (išbandyta su 22 LTS ir 24) |
| npm | ≥ 10 (ateina su Node.js) |
| Docker Desktop | bet kuri dabartinė (PostgreSQL 16 konteineris) |

Duomenų bazė („Docker“ konteineryje) pasiekiama per prievadą **5433**, kad nesikirstų su kompiuteryje įdiegtu PostgreSQL (5432). Išorinių paslaugų ir API raktų nereikia.

**Pirmą kartą** (įjungtas Docker Desktop):

```bash
npm install
```

```bash
npm run setup
```

`setup` sukuria `server/.env` iš `server/.env.example` (jei jo dar nėra), paleidžia duomenų bazę, pritaiko migracijas ir įkelia demonstracinius duomenis.

**Paleidimas (viena komanda):**

```bash
npm run dev
```

Atidaryti <http://localhost:5173>. Serveris (API) veikia <http://localhost:3000>, sveikatos patikra – <http://localhost:3000/api/health>.

**Testai:**

```bash
npm test
```

Testai naudoja atskirą duomenų bazę `roomapp_test` (`server/.env.test`), kuri sukuriama automatiškai – demonstraciniai duomenys nepaliečiami. Tie patys testai (serverio ir sąsajos) paleidžiami „GitHub Actions“ kiekvienam pull request ir kiekvienam `push` į `dev` ir `main`.

| Testų failas | Ką tikrina |
|---|---|
| `server/test/stationEngine.test.js` | Įprastas perjungimas (versija 7 → 8), ribinis atvejis (po paskutinės būsenos – pirma), konfliktas (pasenusi versija → 409), klaida (be versijos → 400), ciklo taisyklės (2–10 būsenų) |
| `server/test/tenantIsolation.test.js` | Klientų izoliavimas: A namų ūkio narys negali perskaityti ar pakeisti B duomenų (404), o B duomenys DB lieka nepakitę; perjungimas per API ir konfliktas 409; neprisijungus – 401 |
| `server/test/stationEngine.test.js` (III etapas) | Atšaukimas: per laiką pavyksta; riba (60 s – leidžiama, 61 s – ne); I etapo scenarijus „12:01:05 per vėlu“; kitas narys – 403, savininkas – leidžiama; tik paskutinis veiksmas |
| `server/test/saas.test.js` (III etapas) | Rolės (MEMBER – 403, OWNER – 200), kliento konfigūracija (tas pats atšaukimas po 90 s: A su 120 s – pavyksta, B su 60 s – 409), izoliacija nustatymams ir atšaukimui |
| `server/test/concurrency.test.js` (III etapas) | Kokybės atributas: 5 naudotojai, 50 lygiagrečių paspaudimų, 20 kartų – kiekvieną kartą 1 sėkmė, 49 konfliktai, versija ir įvykiai +1 |
| `server/test/leaveHousehold.test.js` (III etapas) | Namų ūkio palikimas: narys netenka prieigos (404), jo istorija lieka; savininko teisės pereina anksčiausiai prisijungusiam; paskutiniam išėjus namų ūkis ištrinamas; ne narys – 404; du paskutiniai išeina vienu metu – namų ūkis ištrinamas, ne paliekamas be narių |
| `server/test/stationEdit.test.js` | Stotelės redagavimas: naujas ciklas veikia, pašalinta būsena archyvuojama ir lieka istorijoje; dabartinės būsenos pašalinti negalima; redagavimas ir 9 paspaudimai vienu metu – pavyksta lygiai viena užklausa (10 kartų); kurti, redaguoti ir trinti gali tik savininkas (narys – 403); kito namų ūkio stotelės – 404 |
| `client/test/stationLink.test.js` (III etapas) | QR skaitytuvo nuorodos patikra: iš `…/s/<kodas>` paimamas stotelės kodas nepriklausomai nuo adreso; kitų svetainių, kitų programos puslapių, `javascript:` ir paprasto teksto kodai atmetami |

## Paleidimas konteineriuose (III etapas)

Visa sistema (PostgreSQL + serveris su sukompiliuota sąsaja) – dviejuose konteineriuose. Reikia tik „Docker Desktop“ (Node.js nebūtinas).

**Paruošimas (vieną kartą):**

```bash
cp .env.example .env
```

`.env` – visa konteinerių konfigūracija (DB naudotojas ir slaptažodis, prievadas, `APP_URL`, `COOKIE_SECURE`, `SEED_DEMO`). Pavyzdinės reikšmės tinka vietiniam paleidimui.

**Paleidimas (viena komanda):**

```bash
docker compose up --build
```

Atidaryti <http://localhost:8080>. Paleidžiant automatiškai pritaikomos migracijos ir įkeliami demo duomenys (žr. žemiau). Sustabdyti: `Ctrl+C` arba `docker compose down` (duomenys lieka tome; ištrinti kartu su jais – `docker compose down -v`).

Konteinerių DB atskira nuo kūrimo DB (`docker-compose.dev.yml`, prievadas 5433), todėl abu būdai vienas kitam netrukdo.

**Duomenys ir kopija.** Duomenys saugomi tome `db-data`: jie išlieka perkompiliavus (`docker compose up --build`), atnaujinus kodą ir paleidus iš naujo. **Juos ištrina tik `docker compose down -v`.** „Git“ saugo tik kodą, ne duomenis. Kopiją prireikus galima pasidaryti ranka (pvz., prieš didesnį atnaujinimą); komandos veikia ir „PowerShell“, ir „bash“:

```bash
# Kopija -> roomapp.sql šiame aplanke
docker compose exec db pg_dump -U roomapp --clean --if-exists -f /tmp/roomapp.sql roomapp
docker compose cp db:/tmp/roomapp.sql ./roomapp.sql

# Atkūrimas iš roomapp.sql (programa sustabdoma, kad niekas nerašytų tuo metu)
docker compose stop app
docker compose cp ./roomapp.sql db:/tmp/roomapp.sql
docker compose exec db psql -U roomapp -d roomapp -q -f /tmp/roomapp.sql
docker compose start app
```

Jei `.env` pakeistas DB naudotojas ar pavadinimas, komandose `roomapp` pakeisti atitinkamai. Kopijos failai (`*.sql`) į „Git“ nekeliami.

**Telefonu tame pačiame Wi-Fi:** `.env` nustatyti `APP_URL=http://<kompiuterio IP>:8080` ir paleisti iš naujo – QR kodai rodys į šį adresą.

## Diegimas debesyje (Render)

1. Repozitorija turi būti „GitHub“ (šaka su `render.yaml`).
2. <https://render.com> → **New → Blueprint** → pasirinkti repozitoriją ir šaką → **Apply**. Render sukuria PostgreSQL DB ir paslaugą iš to paties `Dockerfile`.
3. Po kelių minučių programa veikia `https://<paslauga>.onrender.com` (HTTPS). QR kodai automatiškai rodo į šį adresą.
4. Pakartotinis diegimas – kiekvienas `git push` į tą šaką arba **Manual Deploy**.

Nemokamas planas: paslauga „užmiega“ po 15 min. be lankytojų (pirmas atidarymas trunka ~1 min.), nemokama DB galioja 30 dienų.

## Pavyzdiniai duomenys

Visų demo naudotojų slaptažodis: `demo1234`. Duomenis galima įkelti iš naujo: `npm run db:seed` (perrašomi tik demo duomenys).

| Namų ūkis (klientas) | Pakvietimo kodas | Naudotojai | Stotelės |
|---|---|---|---|
| „Demo namai“ | `DEMO2026` | `tomas` (savininkas), `ieva` (narė) | `/s/demo-skalbykle` (Įkrauta → Skalbia → Iškrauta), `/s/demo-indaplove` (Nešvarūs → Plauna → Švarūs → Iškrauti) |
| „Bendrabutis 204“ | `DEMO2027` | `jonas` (savininkas), `ona` (narė) | `/s/demo-siuksles` (Pilna → Išnešta), `/s/demo-katinas` (Nepašertas → Pašertas) |

Kiti veiksmai: `npm run db:studio` (lentelių peržiūra naršyklėje), `npm run db:reset` (ištrina viską, iš naujo pritaiko migracijas ir įkelia demo duomenis).

## Demonstravimo žingsniai

1. **Pagrindinis scenarijus.** Prisijungti kaip `tomas` → „Demo namai“ → paspausti stotelės kortelę (matoma būsena ir istorija). Atidaryti <http://localhost:5173/s/demo-skalbykle> (tą patį atidaro QR kodas) → „Pažymėti: …“ → būsena pasikeičia, įrašas atsiranda istorijoje.
2. **Konfliktas.** Tą pačią stotelę atidaryti dviejuose skirtukuose. Pirmame paspausti „Pažymėti“, tada antrame → rodomas pranešimas „Kažkas ką tik pakeitė šią stotelę“, įkeliama nauja būsena, žingsnis nepraleidžiamas.
3. **Klaida.** Atsijungti → „Registruokis“ → slaptažodis `abc` → laukas pažymimas raudonai su paaiškinimu.
4. **Klientų atskyrimas.** Prisijungti kaip `jonas` → matomas tik „Bendrabutis 204“. Atidaryti <http://localhost:5173/s/demo-skalbykle> (Tomo namų ūkio stotelė) → „Stotelė nerasta arba tu nesi šio namų ūkio narys“. Tas pats tiesiogiai per API grąžina 404.
5. **Testai.** `npm test` → visi testai praeina.

### III etapo demonstravimas

Paleisti konteineriuose (`docker compose up --build`) ir atidaryti <http://localhost:8080>.

1. **Atšaukimas.** `tomas` → <http://localhost:8080/s/demo-skalbykle> → „Pažymėti“ → atsiranda „Atšaukti … (N s)“ su atgaline atskaita → paspausti → būsena grįžta, įrašas dingsta iš istorijos.
2. **Kliento konfigūracija.** `tomas` → „Demo namai“ → „Nustatymai“ → 120 → „Išsaugoti“. Prisijungus `jonas`, „Bendrabutis 204“ lieka 60 s. Įrodymas testu – `saas.test.js`.
3. **Rolės.** `ieva` (narė) → „Demo namai“ → nustatymai tik skaitymui; tiesioginė API užklausa `PATCH /api/households/1/settings` → 403.
4. **Izoliacija.** `jonas` → <http://localhost:8080/s/demo-skalbykle> → „Stotelė nerasta“.
5. **QR skaitytuvas (telefonu, per HTTPS – debesies adresu).** Prisijungti → „📷 Skenuoti QR kodą“ (pradiniame puslapyje) → leisti naudoti kamerą → nukreipti į stotelės QR kodą (pvz., kitame ekrane atidarytą stotelės kortelę) → atsidaro stotelės puslapis. Kito QR kodo atveju – „Tai ne ROOMAPP stotelės kodas“. Per `http://` (be HTTPS) – „Nufotografuoti kodą“.
6. **Namų ūkio palikimas.** Sukurti bandomąjį namų ūkį (`tomas`), prisijungti prie jo kitu naudotoju su pakvietimo kodu → „Palikti namų ūkį“ (puslapio apačioje) → patvirtinimas pasako, kas nutiks → grąžinama į namų ūkių sąrašą. Išėjus savininkui – savininku tampa anksčiausiai prisijungęs narys; išėjus paskutiniam – namų ūkis ištrinamas. Demo namų ūkių geriau nepalikti (jie atkuriami tik `npm run db:seed` arba paleidus iš naujo su `SEED_DEMO=true`).
7. **Kokybės atributas ir II etapo veikimas.** `npm test` (reikia Node.js ir kūrimo DB: `npm install`, tada `npm run setup` – žr. „Paleidimas“; jei `roomapp-db` jau sukurtas, žr. pastabą skyriuje „II ir III etapo pristatymas atskirai“) → visi serverio ir sąsajos testai praeina, `concurrency.test.js` išspausdina 20 bandymų lentelę.

## II ir III etapo pristatymas atskirai

Kiekvienas etapas – savo aplanke (žr. „Kodo gavimas“). Naujame kompiuteryje:

**III etapas** (reikia tik „Docker Desktop“):

```bash
git clone https://github.com/Nojkasad/ROOMAPP.git roomapp-etapas3
cd roomapp-etapas3
cp .env.example .env
docker compose up --build
```

→ <http://localhost:8080>

**II etapas** (kitame terminale; reikia Node.js ir „Docker Desktop“):

```bash
git clone -b v0.2-etapas2 https://github.com/Nojkasad/ROOMAPP.git roomapp-etapas2
cd roomapp-etapas2
npm install
npm run setup
npm run dev
```

→ <http://localhost:5173>. Testai šiame aplanke: `npm test` (8 II etapo testai).

Abu etapai gali veikti kartu: III etapo konteineriai turi atskirą DB, o II etapas naudoja kūrimo DB konteinerį `roomapp-db` (prievadas 5433).

**Pastaba apie `roomapp-db`.** Kūrimo DB konteinerį `roomapp-db` kuria `npm run setup` bet kuriame aplanke (II etapo arba III etapo testams). Jis gali būti tik vienas, todėl antrame aplanke `setup` baigiasi klaida „container name "/roomapp-db" is already in use“. Tai nekenkia – DB jau veikia; tame aplanke vietoje `setup` užtenka:

```bash
cp server/.env.example server/.env
npm run db:seed
```

**Tame pačiame kompiuteryje, jau turint šią repozitoriją,** II etapą galima išskleisti ir be naujo atsisiuntimo: `git worktree add ../ROOMAPP-etapas2 v0.2-etapas2`.

## Darbo eiga (šakos)

```
feature/...  →  dev  →  main
 (užduotis)   (testavimas)  (stabili versija)
```

| Šaka | Paskirtis |
|---|---|
| `main` | Tik stabilios, veikiančios versijos. Ši šaka pateikiama atsiskaitymui. |
| `dev` | Baigtos funkcijos sujungiamos ir testuojamos kartu. |
| `feature/<pavadinimas>` | Viena užduotis, pvz., `feature/state-engine`. Kuriama iš `dev`, po sujungimo ištrinama. |

**Nauja užduotis:**

```bash
git checkout dev
git pull
git checkout -b feature/state-engine
# ... darbas, commit ...
git push -u origin feature/state-engine
```

Tada „GitHub“ sukuriamas pull request į `dev`. Automatiniai testai (`.github/workflows/ci.yml`) paleidžiami kiekvienam pull request; sujungiama tik jiems praėjus.

**Išleidimas:** kai `dev` stabili (pvz., prieš atsiskaitymą), sukuriamas pull request `dev → main`, o sujungus pažymima versija (kiekvienam etapui – sava žyma):

```bash
git checkout main
git pull
git tag -a v0.3-etapas3 -m "III etapas"
git push origin v0.3-etapas3
```

| Žyma | Etapas |
|---|---|
| `v0.2-etapas2` | II etapas – veikiantis prototipas |
| `v0.3-etapas3` | III etapas – atšaukimas, nustatymai, rolės, konteineriai, namų ūkio palikimas, QR skaitytuvas, diegimas debesyje |
