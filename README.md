# Namų ruošos darbų sekimo sistema su QR kodais

Kursinio darbo projektas. Projektavimo dokumentas: [1-etapo-projektavimo-dokumentas.md](1-etapo-projektavimo-dokumentas.md).

## Kas veikia (II etapas)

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

Testai naudoja atskirą duomenų bazę `roomapp_test` (`server/.env.test`), kuri sukuriama automatiškai – demonstraciniai duomenys nepaliečiami. Tie patys testai paleidžiami „GitHub Actions“ kiekvienam pull request.

| Testų failas | Ką tikrina |
|---|---|
| `server/test/stationEngine.test.js` | Įprastas perjungimas (versija 7 → 8), ribinis atvejis (po paskutinės būsenos – pirma), konfliktas (pasenusi versija → 409), klaida (be versijos → 400), ciklo taisyklės (2–10 būsenų) |
| `server/test/tenantIsolation.test.js` | Klientų izoliavimas: A namų ūkio narys negali perskaityti ar pakeisti B duomenų (404), o B duomenys DB lieka nepakitę; perjungimas per API ir konfliktas 409; neprisijungus – 401 |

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

**Išleidimas:** kai `dev` stabili (pvz., prieš atsiskaitymą), sukuriamas pull request `dev → main`, o sujungus pažymima versija:

```bash
git checkout main
git pull
git tag v0.2-etapas2
git push origin v0.2-etapas2
```
