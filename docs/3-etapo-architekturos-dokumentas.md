# Architektūros dokumentas

**Projektas** ROOMAPP – namų ruošos darbų sekimo sistema su QR kodais. Bendrai gyvenantys žmonės ant buitinių prietaisų (skalbimo mašina, indaplovė, šiukšlių dėžė) priklijuoja QR kodą; jį nuskenavus telefonu vienu mygtuku pažymima nauja prietaiso būsena, o visi namų ūkio nariai mato, kokia dabartinė būsena, kas ir kada ją pakeitė.

## Projektavimas galutinėje sistemoje

**Naudotojo veiksmas** Namų ūkio narys atšaukia savo ką tik atliktą stotelės būsenos pakeitimą (pvz., per klaidą paspaudė „Įkrauta“). Atšaukimą atlieka prisijungęs namų ūkio narys stotelės puslapyje (`/s/<slug>`, jį atidaro QR kodas), paspaudęs „Atšaukti „Įkrauta“ (N s)“. Įvestis: veiksmo (įvykio) ID ir stotelės versija, kurią naudotojas matė. Rezultatas: stotelė grąžinama į ankstesnę būseną, jos versija padidėja vienetu, įvykis pažymimas kaip atšauktas ir dingsta iš istorijos. Atšaukti leidžiama tik per **namų ūkio nustatytą laiką** (III etapo kliento konfigūracija, numatyta 60 s), tik paskutinį stotelės veiksmą ir tik tam pačiam žmogui arba namų ūkio savininkui.

### Sistemos schema

```mermaid
flowchart LR
    U[Naudotojas<br/>telefonas / naršyklė] -- "paspaudžia „Atšaukti“" --> UI[Sąsaja<br/>StationPage.jsx]
    UI -- "POST /api/stations/:slug/undo<br/>{ eventId, version } + sesijos slapukas" --> API[API<br/>routes/stations.js]
    API -- "requireAuth → requireStationAccess<br/>(prisijungimas, narystė, rolė)" --> SVC[Servisas<br/>undoStation()]
    SVC -- "įvykis, paskutinio įvykio ID,<br/>namų ūkio undoWindowSeconds" --> DB[(PostgreSQL)]
    SVC -- "stotelė, įvykis, veikėjas,<br/>dabartinis laikas, langas" --> ENG[[Pagrindinis modulis<br/>planUndo()<br/>⟵ taisyklė: ≤ N s, paskutinis,<br/>tas pats žmogus ar OWNER]]
    ENG -- "{ to, nextVersion } arba klaida 403/409" --> SVC
    SVC -- "transakcija: UPDATE … WHERE version = matyta,<br/>įvykis undone = true" --> DB
    SVC -- "nauja stotelės būsena + istorija" --> UI
```

| Komponentas schemoje | Atsakomybė šiame scenarijuje | Vieta galutiniame kode |
|---|---|---|
| Sąsaja | Rodo „Atšaukti (N s)“ tik paskutiniam savo veiksmui, kol nesibaigė namų ūkio laikas; siunčia įvykio ID ir matytą versiją; 403/409 atveju parodo priežastį ir įkelia naują būseną | [`client/src/pages/StationPage.jsx`](../client/src/pages/StationPage.jsx#L45) `undo()`, mygtukas [L91](../client/src/pages/StationPage.jsx#L91) |
| API | Tikrina prisijungimą (sesija iš DB) ir narystę stotelės namų ūkyje; ne narys gauna 404; perduoda naudotojo ID ir rolę servisui | [`server/src/routes/stations.js`](../server/src/routes/stations.js#L15) `requireStationAccess`, maršrutas [L36](../server/src/routes/stations.js#L36) |
| Servisas | Įkelia įvykį, paskutinio neatšaukto įvykio ID ir namų ūkio `undoWindowSeconds`, kviečia variklį, įrašo rezultatą viena transakcija | [`server/src/services/stations.js`](../server/src/services/stations.js#L167) `undoStation()` |
| Pagrindinis modulis | Sprendžia: ar tai paskutinis veiksmas, ar ne per vėlu (`now − createdAt ≤ N s`), ar veikėjas tas pats žmogus ar OWNER, ar versija nepasikeitė; grąžina naują būseną ir versiją arba klaidą | [`server/src/domain/stationEngine.js`](../server/src/domain/stationEngine.js#L68) `planUndo()` |
| Duomenų saugykla | Saugo stotelę su versija, įvykius (`undone`), namų ūkio nustatymą; `UPDATE … WHERE version` užtikrina, kad vienu metu pavyktų tik vienas pakeitimas | [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) `Household.undoWindowSeconds`, `Station.version`, `Event.undone` |

**Pasirinkimas ir jo pagrindimas** Verslo taisyklės iškeltos į atskirą modulį be duomenų bazės ir HTTP – [`stationEngine.js`](../server/src/domain/stationEngine.js). `planUndo()` yra gryna funkcija: visus duomenis, **įskaitant dabartinį laiką (`now`)**, gauna parametrais ir grąžina sprendimą. Tai išsprendė dvi problemas. (1) *Testuojamumas:* laiko taisyklę („per 60 s“) galima tikrinti tiksliai ties riba (60 s leidžiama, 61 s – ne) be laukimo ir be duomenų bazės – testai trunka milisekundes. (2) *Priklausomybių kryptis:* taisyklės nepriklauso nuo Prisma ar Express; servisas ([`services/stations.js`](../server/src/services/stations.js)) priklauso nuo variklio, o ne atvirkščiai. Keičiant duomenų bazę ar API, taisyklių failas nesikeičia. Tai *vienos atsakomybės* (SRP) ir *priklausomybių inversijos* principų taikymas be papildomų klasių ar sąsajų – JavaScript moduliai su funkcijomis čia paprastesni. Antras sprendimas – versijos tikrinimas kartojamas pačiame `UPDATE … WHERE version = …` ([L192](../server/src/services/stations.js#L192)): variklio patikra atmeta pasenusias užklausas, o DB sąlyga – tas, kurios atėjo tą pačią milisekundę (žr. kokybės atributą).

**Nedidelis pakeitimas ir testas** Dabar atšaukimo laiko riba *imtinai*: kai langas 60 s, veiksmą, atliktą 12:00:00, galima atšaukti 12:01:00, bet ne 12:01:01. Jei reikėtų ribos *neimtinai* (12:01:00 jau per vėlu), [`planUndo()`](../server/src/domain/stationEngine.js#L77) pakeisčiau palyginimą `secondsPassed > windowSeconds` į `secondsPassed >= windowSeconds`. Testas [`stationEngine.test.js` L73](../server/test/stationEngine.test.js#L73) tada turėtų tikėtis: `now = 12:00:59` – atšaukimas pavyksta (būsena „Iškrauta“, versija 11); `now = 12:01:00` – atmetama su 409 „Atšaukti galima tik per 60 s“. Kitų failų keisti nereikėtų – riba apibrėžta vienoje vietoje.

Per gynimą paleidžiami visi testai (`npm test`, 21 testas, iš jų 8 – II etapo). Šį sprendimą tiesiogiai tikrina: ribos testas [L73](../server/test/stationEngine.test.js#L73), I etapo scenarijus „12:01:05 per vėlu“ [L79](../server/test/stationEngine.test.js#L79), kito nario draudimas ir savininko leidimas [L91](../server/test/stationEngine.test.js#L91), tik paskutinis veiksmas [L96](../server/test/stationEngine.test.js#L96), ir per API – skirtingi namų ūkių nustatymai [`saas.test.js` L63](../server/test/saas.test.js#L63).

## Pagrindinis kokybės atributas

**Atributas ir įgyvendintas sprendimas** *Patikimumas – duomenų vientisumas, kai keli žmonės vienu metu keičia tą pačią stotelę* (I etapo dokumento 4 skyrius). Tą patį prietaisą naudoja keli žmonės ir jie dažnai nuskenuoja kodą vienu metu; jei pavyktų abu pakeitimai, stotelė „peršoktų“ būseną, o istorija ir statistika būtų klaidingos. Sprendimas – **optimistinis užraktas**: kiekviena stotelė turi versiją; klientas siunčia matytą versiją; variklis ([`planAdvance()`](../server/src/domain/stationEngine.js#L36)) atmeta pasenusią, o įrašymas ([`advanceStation()`](../server/src/services/stations.js#L147)) atliekamas viena transakcija su sąlyga `UPDATE … WHERE id = ? AND version = matyta`. Jei tarp patikros ir įrašymo kitas žmogus jau pakeitė stotelę, `UPDATE` paveikia 0 eilučių → 409, ir įvykis neįrašomas.

**Pakartojamas bandymas** Automatinis testas [`server/test/concurrency.test.js`](../server/test/concurrency.test.js). Aplinka: vietinis kompiuteris, PostgreSQL 16 „Docker“ konteineryje, atskira testų DB `roomapp_test`, Express serveris paleidžiamas testo viduje tikru HTTP prievadu. Pradiniai duomenys: testas pats sukuria namų ūkį su 5 nariais ir stotele „Skalbimo mašina“ (3 būsenos). Veiksmas: 50 lygiagrečių `POST /api/stations/:slug/advance` užklausų (po 10 nuo kiekvieno iš 5 narių), visos su ta pačia matyta versija; kartojama 20 kartų. Komanda: `npm test` (arba tik šis testas: `cd server && node --env-file=.env.test --test test/concurrency.test.js`). Tas pats testas paleidžiamas „GitHub Actions“ kiekvienam pull request.

| Sėkmės kriterijus | Faktinis rezultatas | Išvada ir įrodymas |
|---|---|---|
| Kiekviename iš 20 bandymų: lygiai 1 užklausa pavyksta (200), 49 gauna konfliktą (409), įvykių +1, versija +1. Per 20 bandymų – nė vieno nukrypimo | 20/20 bandymų: `ok = 1`, `conflicts = 49`, `versionDelta = 1`, `eventDelta = 1` (lentelė spausdinama testo išvestyje, ~4 s) | **Pasiekta.** Kontrolinis bandymas: laikinai pašalinus `version` sąlygą iš `UPDATE`, tas pats testas krenta – kiekviename bandyme **50 sėkmių ir 50 įvykių** (stotelė „peršoka“). Tai įrodo, kad vientisumą užtikrina būtent DB lygio užraktas, o ne atsitiktinumas. Testo kodas – [`concurrency.test.js`](../server/test/concurrency.test.js); asertai – kiekvienam raundui atskirai |

I etapo kriterijuje buvo ir „suplanuotų priminimų +N“. Priminimai (laikmačiai) neįgyvendinti (žr. „Kas pasikeitė“), todėl ši kriterijaus dalis netikrinama.

## SaaS veikimas ir paleidimas

**Prisijungimas ir klientų izoliacija** Klientas – namų ūkis. Prisijungimas: [`authenticate`](../server/src/middleware/auth.js#L7) kiekvienai užklausai iš `httpOnly` slapuko `sid` suranda sesiją DB ir nustato `req.user`; [`requireAuth`](../server/src/middleware/auth.js#L25) neprisijungusiam grąžina 401. Teisė skaityti ir keisti: maršrutams su namų ūkio ID – [`requireMembership`](../server/src/middleware/membership.js#L13), su stotelės QR slug – [`requireStationAccess`](../server/src/routes/stations.js#L15); abu tikrina narystę DB. Kai A namų ūkio naudotojas nurodė B namų ūkio ID ar B stotelės slug ir bandė skaityti (`GET /api/households/:B`, `/stations`, `/events`, `/api/stations/:slugB`) bei keisti (`advance`, nauja stotelė, `undo`, `settings`), visur gavo **404** – tą patį kaip neegzistuojančiam įrašui, todėl jis net nesužino, kad B egzistuoja. Po bandymų DB B stotelės būsena, versija, įvykių ir stotelių skaičius bei nustatymai nepakito. Įrodymas: [`tenantIsolation.test.js` L39](../server/test/tenantIsolation.test.js#L39), [`saas.test.js` L80](../server/test/saas.test.js#L80); naršyklėje – prisijungus `jonas` ir atidarius `/s/demo-skalbykle` rodoma „Stotelė nerasta“.

**Rolės** Veiksmas – namų ūkio nustatymų keitimas (`PATCH /api/households/:id/settings`). Rolė tikrinama serveryje maršrute [`households.js` L47](../server/src/routes/households.js#L47) per [`requireRole('OWNER')`](../server/src/middleware/membership.js#L26), po narystės patikros. Su OWNER role (`tomas`) – **200**, nustatymas pakeistas; su MEMBER role (`ieva`) – **403** „Neturi teisės: reikia rolės OWNER“, reikšmė DB nepakito. Sąsajoje narys mato reikšmę tik skaitymui, bet apsauga – serveryje (patikrinta ir tiesiogine API užklausa). Testas: [`saas.test.js` L49](../server/test/saas.test.js#L49). Ta pati rolė lemia ir atšaukimą: kito nario veiksmą atšaukti gali tik OWNER ([`planUndo()`](../server/src/domain/stationEngine.js#L68)).

**Kliento konfigūracija** Nustatymas – atšaukimo laikas `Household.undoWindowSeconds` (10–300 s, numatyta 60 s), saugomas kiekvieno namų ūkio eilutėje. A namų ūkyje jis pakeistas į 120 s, B paliktas 60 s. Tas pats veiksmas abiejuose: narys perjungia stotelę ir bando atšaukti po 90 s. A – **200**, stotelė grąžinta į ankstesnę būseną; B – **409** „Atšaukti galima tik per 60 s“, B stotelė nepakito. Kad pakeitimas paveikė tik A, rodo tai, kad B reikšmė DB liko 60, o [`updateSettings()`](../server/src/services/households.js#L108) atnaujina tik nurodyto namų ūkio eilutę; variklis gauna langą iš stotelės namų ūkio, ne iš globalaus nustatymo. Testas: [`saas.test.js` L63](../server/test/saas.test.js#L63).

**API užklausa** `POST /api/stations/:slug/undo`. Visus reikalingus duomenis API gauna iš užklausos ir duomenų bazės: kas naudotojas – iš slapuko `sid` → lentelė `Session` ([`validateSession`](../server/src/services/sessions.js#L25)); stotelė, jos versija ir namų ūkio nustatymas – pagal `:slug` iš DB; narystė ir rolė – iš `Membership`; atšaukiamas įvykis ir paskutinio įvykio ID – iš `Event`; matyta versija ir įvykio ID – iš užklausos kūno; laikas – serverio laikrodis. Serverio procesas atmintyje tarp užklausų nieko nelaiko (nei sesijų, nei stotelių būsenų), todėl užklausą gali aptarnauti bet kuris kitas to paties vaizdo procesas, prijungtas prie tos pačios DB. Konfliktus tarp procesų sprendžia DB (`UPDATE … WHERE version`), ne proceso atmintis.

**Vietinis paleidimas** Komanda: `docker compose up --build` (README skyrius „Paleidimas konteineriuose“). Paruošimas aprašytas tame pačiame skyriuje: įjungti „Docker Desktop“ ir `cp .env.example .env`. [`compose.yaml`](../compose.yaml) paleidžia du konteinerius – `db` (PostgreSQL 16, atskiras tomas) ir `app` (vienas [`Dockerfile`](../Dockerfile) vaizdas: Express API + sukompiliuota React sąsaja). Konfigūracija: „Compose“ perskaito `.env` ir per `environment:` perduoda `app` konteineriui `DATABASE_URL`, `APP_URL`, `COOKIE_SECURE`, `SEED_DEMO`, `PORT`; serveris juos skaito per `process.env` (pvz., [`sessionCookie.js` `cookieSecure()`](../server/src/lib/sessionCookie.js#L8), [`app.js` `STATIC_DIR`](../server/src/app.js#L33)). Paleidžiant [`docker-start.sh`](../server/docker-start.sh) pritaiko migracijas ir įkelia demo duomenis. Sistema – <http://localhost:8080>.

## Architektūros dokumentas ir AI

### Kas pasikeitė nuo I etapo ir kodėl

**Pradinis projektas** [I etapo projektavimo dokumentas](../1-etapo-projektavimo-dokumentas.md), skyriai „3. Pagrindinis modulis“ ir „4. Kokybės atributas“.

| I etapo planas | Galutinis sprendimas | Pakeitimo priežastis ir pasekmė |
|---|---|---|
| Atšaukimas per fiksuotas 60 s (taisyklė 6) | Laikas – namų ūkio nustatymas `undoWindowSeconds` (10–300 s, numatyta 60), keičia tik OWNER | III etapui reikėjo kliento konfigūracijos; atšaukimo laikas natūraliai skiriasi tarp namų ūkių. Pasekmė: variklis gauna langą parametru, todėl taisyklė liko viena, o testai tikrina abu atvejus |
| Laikmačiai ir priminimai per naršyklės pranešimus (taisyklės 4–5, foninis procesas, „Web Push“) | Neįgyvendinta | Reikalauja foninio proceso, VAPID raktų ir HTTPS telefone; dėl terminų pirmenybė teikta pagrindiniam moduliui, testams ir SaaS reikalavimams. Pasekmė: kokybės atributo kriterijus netikrina „priminimų +N“ dalies |
| Savaitinė statistika (taisyklė 7) | Neįgyvendinta; rodoma istorija (paskutiniai pakeitimai) | Ta pati priežastis – apimtis. Atšauktas veiksmas istorijoje nerodomas, todėl statistiką būtų galima skaičiuoti iš neatšauktų įvykių be schemos keitimo |
| Pagrindinis modulis atskirtas nuo sąsajos ir DB | Įgyvendinta taip, kaip planuota: [`domain/stationEngine.js`](../server/src/domain/stationEngine.js) – grynos funkcijos, laikas perduodamas parametru | Pasiteisino: atšaukimo laiko ribą pavyko ištestuoti tiksliai ir greitai |
| Optimistinis užraktas + transakcija | Įgyvendinta taip, kaip planuota; papildomai versija tikrinama ir pačiame `UPDATE` | Lygiagretumo testas parodė, kad be DB sąlygos vientisumas neužtikrinamas (50 sėkmių vietoje 1) |
| QR lipdukų lapas spausdinimui | QR kodas rodomas stotelės kortelėje | Apimtis; didesnis spausdinimo vaizdas su instrukcijomis – tolesnis darbas |
| — | Pridėta: tamsus režimas, klaidos prie konkretaus formos lauko, išsiskleidžiančios stotelių kortelės | Naudotojų sąsajos patogumas, atsiradęs kuriant |

### AI panaudojimas

| Įrankis ir užduotis | Kas sugeneruota ir panaudota | Ką atmetėte ar perrašėte ir kodėl | Kaip patikrinote |
|---|---|---|---|
| Claude Code (Anthropic) – serverio ir sąsajos kodas II–III etapuose | Variklio funkcijos (`planAdvance`, `planUndo`), servisai, maršrutai, React puslapiai, „Dockerfile“, `compose.yaml`, `render.yaml` | Stotelių kortelių elgsena pakeista mano sprendimu: būsena keičiama tik stotelės puslapyje (per QR), kortelė – tik informacija; tamsaus režimo spalvos pakeistos į neutralias pilkas; atšaukimo lango riba palikta imtinai, kaip I etapo scenarijuje | Visi 21 testai; rankinis patikrinimas naršyklėje (perjungimas, atšaukimas, nustatymai, kito namų ūkio stotelė) konteineriuose |
| Claude Code – testai | Testų failai `stationEngine`, `tenantIsolation`, `saas`, `concurrency` | Testų scenarijai paimti iš I etapo dokumento (Ona, Jonas, 12:01:05), o ne sugalvoti iš naujo | „Mutacijų“ patikra: laikinai sugadinus narystės patikrą, versijos patikrą ir DB užraktą, atitinkami testai krenta |
| Claude Code – dokumentacija | README, šio dokumento juodraštis | Faktai (rezultatai, eilučių nuorodos) sutikrinti su kodu ir testų išvestimi | Kiekviena nuoroda atidaryta; testų rezultatai perkelti iš tikros išvesties |

**AI kaip sistemos funkcija** Netaikoma – sistema AI nenaudoja.

## Papildomų balų įrodymai

**Diegimas debesyje** – Konfigūracija paruošta: [`render.yaml`](../render.yaml) (Render „Blueprint“) sukuria PostgreSQL DB ir „Docker“ žiniatinklio paslaugą iš to paties [`Dockerfile`](../Dockerfile), su `COOKIE_SECURE=true` (HTTPS); QR kodai automatiškai rodo į debesies adresą (`RENDER_EXTERNAL_URL`, [`qr.js`](../server/src/lib/qr.js)). Diegimo pakartojimas: Render → New → Blueprint → pasirinkti šią repozitoriją; vėliau – kiekvienas `git push` į pasirinktą šaką arba „Manual deploy“. Demonstruojamas scenarijus: telefonu nuskenuoti debesyje veikiančios stotelės QR kodą → „Pažymėti“ → tą pačią stotelę kitame telefone paspausti su sena versija → konfliktas → „Atšaukti“ per nustatytą laiką. *Faktinis rezultatas ir adresas: [įrašyti po diegimo – URL, `GET /api/health` atsakymas, ekrano nuotrauka iš telefono].*
