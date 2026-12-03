# Come aggiornare l'app "Registro palestra"

Progetto Vercel: **palestra-registro** (team `hello-4672s-projects`, id `prj_UmagO0U2snmqdM1ARaEhneC3MBGn`)
URL (pubblico, senza login): https://palestra-registro.vercel.app

Protezione: **nessuna**. Vercel Authentication è disattivata (scelta di Dilan, 27/10/2026):
chiunque abbia il link può vedere l'app e i dati. Per renderla di nuovo privata, riattiva
Vercel Authentication (Deployment Protection) nelle impostazioni del progetto.

## 1. Aggiorna il registro
Modifica `/workspace/palestra/registro.md` mantenendo il formato:

```
## 2026-10-30 (giovedì, nota facoltativa)
- Lat machine: 40 kg x 8 (nota facoltativa)
- Incline chest press: 20 kg per lato x 8
- Push down ai cavi a un braccio: 5 kg x 10 per braccio
- Curl bicipiti (macchina): 12,5 kg totali x 6
- Lat machine: 30 kg x 5, poi 40 kg x 6      ← più serie su una riga
- Test chest press: 1RM 60 kg                 ← test massimale
- Corsa (Strava): 5,2 km in 35:10, passo medio 6:46/km, dislivello 30 m, 380 kcal; note
```

Il testo tra parentesi nel nome (es. "(macchina)") è la variante; l'esercizio è raggruppato per nome senza parentesi.

## 2. Rigenera i dati e la build
```
cd /workspace/palestra/webapp
npm install          # solo la prima volta
npm run build        # = node scripts/build-data.mjs + vite build → dist/
```
Lo script stampa `OK: N sessioni, …` e un `ATTENZIONE …` per ogni riga non riconosciuta
(quelle righe compaiono comunque nella vista "Storico" come nota).
Anteprima locale facoltativa: `npx vite preview`.

## Obiettivi (sezione "Obiettivi" in Home)
Gli obiettivi si definiscono nel blocco `## Obiettivi` in cima a `/workspace/palestra/registro.md`
(prima della prima data). Una riga per obiettivo, stesso formato di una serie:

```
## Obiettivi
- Curl manubri: 17,5 kg per manubrio x 10 (nota facoltativa)
- Trazioni (corpo libero): corpo libero x 10 (in una serie)
- Rematore da seduto: 60 kg x 10
- Curl bicipiti (macchina, preacher): 40 kg totali x 8
```

- Il nome deve corrispondere all'esercizio del registro, con le stesse regole di raggruppamento delle serie
  (il testo tra parentesi è ignorato, tranne varianti come `(corpo libero)`, `(dischi)`, `(assistite)`, che restano separate).
- L'unità (`per manubrio`, `per lato`, `totali`, …) deve essere la stessa usata nelle serie di quell'esercizio.
- L'avanzamento è automatico: si prende il record dell'esercizio (carico più alto, a parità più ripetizioni;
  per le trazioni a corpo libero le ripetizioni) e la barra è (kg / kg obiettivo) × (reps / reps obiettivo).
- Il testo tra parentesi è una nota mostrata sotto l'obiettivo. Per togliere un obiettivo cancella la riga.
- Righe non valide: `npm run build` stampa `ATTENZIONE obiettivo non riconosciuto`.
Poi build e ripubblica come sopra.

## 3. Ripubblica
**Opzione A (consigliata): chiedi a Grok Bot** "ripubblica palestra-registro": usa il connettore Vercel
(`create_deployment`, team `team_Wc4fJMGTRsUdcG32qzEZJcdn`, project `palestra-registro`, `target: production`,
`projectSettings: {framework: null, buildCommand: "", installCommand: "", outputDirectory: "."}`)
caricando i file di `dist/` (index.html, robots.txt, assets/*) con encoding utf-8.

**Opzione B: Vercel CLI** (dopo `npx vercel login` con il tuo account):
```
cd /workspace/palestra/webapp
VERCEL_ORG_ID=team_Wc4fJMGTRsUdcG32qzEZJcdn VERCEL_PROJECT_ID=prj_UmagO0U2snmqdM1ARaEhneC3MBGn \
  npx vercel deploy dist --prod --yes
```

## 4. Verifica che sia online (sito pubblico)
```
curl -s -o /dev/null -w "%{http_code}\n" https://palestra-registro.vercel.app/
```
Deve rispondere `200` con l'HTML dell'app (titolo "Palestra – Registro"), senza login.
Se risponde `302` verso `https://vercel.com/sso-api…`, la protezione è stata riattivata.

## Interfaccia e nuovi inserimenti (dicembre 2026)

Il tema in `src/lorenzo-theme.css` riprende la palette e i componenti dell'app
[LvelaCOQ/workout-journal](https://github.com/LvelaCOQ/workout-journal): superfici
scure, tipografia chiara, navigazione flottante, calendario e moduli dal basso.
Il salvataggio server e il diario inizialmente vuoto di quel progetto **non** sono
stati importati. Registro, unità di carico, note e calcoli precedenti restano la base.

**Registra** aggiunge allenamenti (più serie, unità e note) oppure peso corporeo.
I nuovi dati sono salvati soltanto nel browser/dispositivo corrente, nella chiave
`palestra-registro:entries:v1`; non sono sincronizzati con GitHub o altri dispositivi.
**Esporta** scarica il registro completo, più le nuove registrazioni con i loro ID.
Conservare questa copia prima di cambiare dispositivo o cancellare i dati del browser.
Non esiste un reset automatico, né un comando per eliminare lo storico importato.

`registro.md` resta la fonte degli aggiornamenti condivisi pubblicati tramite build.
Per integrare gli inserimenti locali nello storico condiviso occorre riconciliare
l'esportazione e gli ID: non ricopiare gli stessi inserimenti due volte.

Verifica: `npm test`, `npm run lint`, `npm run build`. Con Playwright e i browser
Chromium/WebKit disponibili, `node tests/browser.cjs http://127.0.0.1:5174`
verifica inserimento, note, ricaricamento ed esportazione in contesti isolati.

### Indice di forza

La home distingue volume (calcolo precedente invariato) e indice di forza stimato.
L'indice usa la migliore serie giornaliera da 1–12 ripetizioni, separando esercizio,
variante e unità esplicita. Confronta ultima e prima data di ogni combinazione e
calcola la media geometrica dei rapporti. Una sola data non produce un confronto.
Corpo libero, aiuto, unità non specificate e dati non idonei rimangono nel diario,
ma sono esclusi dall'indice. Non vengono ricostruite varianti dalle note.
Le date e le note delle due serie sono consultabili in home. La copertura cambia
con gli esercizi: il numero non rappresenta una variazione settimanale o un test 1RM.
Il modulo mantiene ora anche una variante esplicita; le vecchie note non vengono
spostate o riscritte. Nessuna migrazione o modifica ai dati storici.

Revisione Interface Craft: la card usa un solo numero principale, superfici e
spaziatura coerenti con il tema, spiegazione e confronti apribili su richiesta.
Nel contesto della palestra la priorità è leggere il risultato rapidamente e
poterne verificare le basi senza riempire la schermata di formule.
