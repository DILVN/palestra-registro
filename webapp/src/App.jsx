import { useEffect, useMemo, useState } from 'react';
import Calendar from './components/Calendar';
import EntrySheet from './components/EntrySheet';
import { readEntries, appendEntry, mergeJournal, STORAGE_KEY } from './journal-storage';
import './lorenzo-theme.css';
import { StackedBars } from './components/StackedBars';
import StrengthIndex from './components/StrengthIndex';
import originalData from './data/registro.json';

// ---------- utilità ----------
const fmt = (n) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
const giornoLungo = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const giornoBreve = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const oggiParigi = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const d2n = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const lunediDi = (iso) => { const n = d2n(iso); return n - ((new Date(n * 864e5).getUTCDay() + 6) % 7); };
const UNITA = { 'per lato': '/lato', 'per braccio': '/braccio', 'per manubrio': '/manubrio', totali: ' tot', aiuto: ' aiuto' };
const assistito = (s) => s.unita === 'aiuto';
const corpo = (s) => s.unita === 'corpo libero';
const pesoTxt = (s) => (corpo(s) ? 'Corpo libero' : `${fmt(s.kg)} kg${UNITA[s.unita] || ''}`);
const setTxt = (s) => `${pesoTxt(s)} × ${s.reps}`;
const nomeBreve = (n) => n.replace('Incline chest press', 'Incline').replace(' (macchina a perno)', ' (perno)').replace('Push down ai cavi a un braccio', 'Push down').replace('Panca piana bilanciere', 'Panca piana').replace('Trazioni presa normale (corpo libero)', 'Trazioni normale').replace('Trazioni presa normale (assistite)', 'Trazioni normale (assistite)').replace('Trazioni presa larga (assistite)', 'Trazioni larga (assistite)').replace('Lat pulldown (dischi)', 'Lat pulldown').replace('Trazioni presa larga (corpo libero)', 'Trazioni larga').replace('Linear leg press', 'Leg press').replace('Pectoral fly (macchina)', 'Pectoral fly');

const GRUPPI = [
  ['Petto', /panca|incline|chest press|dips|pectoral fly/i], ['Schiena', /lat machine|lat pulldown|trazioni|rematore/i], ['Spalle', /shoulder/i],
  ['Bicipiti', /curl/i], ['Tricipiti', /push ?down/i], ['Gambe', /squat|leg |leg press|affondi|stacco|linear leg/i],
];

function createJournalView(dati) {
// Derived records are recomputed only after a successful local save.
// ---------- dati derivati ----------
const sessioni = dati.sessioni;
const esercizi = (() => {
  const m = new Map();
  for (const s of sessioni) for (const se of s.serie) {
    if (!m.has(se.esercizio)) m.set(se.esercizio, []);
    m.get(se.esercizio).push({ ...se, data: s.data });
  }
  return [...m].map(([nome, serie]) => {
    const bw = serie.every(corpo);
    const ass = serie.every(assistito); // contrappeso: meno kg = meglio
    const migliore = serie.reduce((a, b) => (ass ? (b.kg < a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a) : bw ? (b.reps > a.reps ? b : a) : (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a)));
    const perData = [...new Set(serie.map((x) => x.data))].map((d) => {
      const ss = serie.filter((x) => x.data === d);
      return { data: d, valore: ass ? Math.min(...ss.map((x) => x.kg)) : bw ? Math.max(...ss.map((x) => x.reps)) : Math.max(...ss.map((x) => x.kg)), serie: ss };
    });
    const precedenti = serie.filter((x) => x.data < migliore.data);
    const precedente = precedenti.length
      ? precedenti.reduce((a, b) => (ass ? (b.kg < a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a) : bw ? (b.reps > a.reps ? b : a) : (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a)))
      : null;
    let delta = null;
    if (precedente) {
      if (bw && migliore.reps !== precedente.reps) { const d = migliore.reps - precedente.reps; delta = `${d > 0 ? '+' : ''}${d} ${Math.abs(d) === 1 ? 'rep' : 'reps'}`; }
      else if (ass && migliore.kg !== precedente.kg) delta = `${migliore.kg < precedente.kg ? '−' : '+'}${fmt(Math.abs(migliore.kg - precedente.kg))} kg aiuto`;
      else if (!bw && !ass && migliore.kg !== precedente.kg) delta = `${migliore.kg > precedente.kg ? '+' : '−'}${fmt(Math.abs(migliore.kg - precedente.kg))} kg`;
      else if (migliore.reps !== precedente.reps) { const d = migliore.reps - precedente.reps; delta = `${d > 0 ? '+' : ''}${d} ${Math.abs(d) === 1 ? 'rep' : 'reps'}`; }
    }
    const oggiBest = d2n(oggiParigi()) - d2n(migliore.data) <= 6;
    const ultimoGym = sessioni.filter((s) => s.serie.length).at(-1)?.data;
    const nuovo = oggiBest && (!!precedente || migliore.data === ultimoGym);
    return { nome, bw, ass, migliore, perData, ultima: perData.at(-1).data, precedente, delta, nuovo };
  }).sort((a, b) => b.ultima.localeCompare(a.ultima));
})();

const settimana = (() => {
  const lun = lunediDi(oggiParigi());
  const ss = sessioni.filter((s) => d2n(s.data) >= lun && d2n(s.data) <= lun + 6);
  const gruppi = GRUPPI.map(([g, re]) => [g, ss.reduce((n, s) => n + s.serie.filter((x) => re.test(x.esercizio)).length, 0)]).filter(([, n]) => n > 0);
  return {
    allenamenti: ss.filter((s) => s.serie.length || s.corse.length).length,
    set: ss.reduce((n, s) => n + s.serie.length, 0),
    km: ss.reduce((n, s) => n + s.corse.reduce((k, c) => k + c.km, 0), 0),
    gruppi,
  };
})();


const GRUPPI_NOMI = GRUPPI.map(([g]) => g);
const isoUTC = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const labelGiorno = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });

const volume = (() => {
  const oggi = oggiParigi();
  const ultima = sessioni.reduce((a, s) => (s.data > a ? s.data : a), oggi);
  const fine = ultima > oggi ? ultima : oggi;
  const fineN = d2n(fine);
  const byDate = new Map(sessioni.map((s) => [s.data, s]));
  const sessioniDi = (dates) => dates.map((d) => byDate.get(d)).filter(Boolean);
  const valsFor = (ss) => GRUPPI.map(([, re]) => ss.reduce((n, s) => n + s.serie.filter((x) => re.test(x.esercizio)).length, 0));
  const kmFor = (ss) => ss.reduce((n, s) => n + s.corse.reduce((k, c) => k + c.km, 0), 0);

  const dayData = [];
  for (let i = 20; i >= 0; i--) {
    const d = isoUTC(fineN - i);
    const ss = sessioniDi([d]);
    const label = labelGiorno(d);
    dayData.push({ vals: valsFor(ss), esc: kmFor(ss), label, short: label });
  }

  const prima = sessioni.reduce((a, s) => (s.data < a ? s.data : a), fine);
  const firstMon = lunediDi(prima);
  const lastMon = lunediDi(fine);
  const weekData = [];
  for (let mon = firstMon; mon <= lastMon; mon += 7) {
    const start = isoUTC(mon);
    const end = isoUTC(mon + 6);
    const ss = sessioniDi(Array.from({ length: 7 }, (_, k) => isoUTC(mon + k)));
    const sM = new Date(start + 'T12:00:00Z');
    const eM = new Date(end + 'T12:00:00Z');
    const label = sM.getUTCMonth() === eM.getUTCMonth()
      ? `${labelGiorno(start)} – ${eM.getUTCDate()}`
      : `${labelGiorno(start)} – ${labelGiorno(end)}`;
    weekData.push({ vals: valsFor(ss), esc: kmFor(ss), label, short: labelGiorno(start) });
  }
  if (weekData.length < 2) {
    const mon = firstMon - 7;
    const start = isoUTC(mon);
    weekData.unshift({ vals: valsFor([]), esc: 0, label: labelGiorno(start), short: labelGiorno(start) });
  }
  return { dayData, weekData };
})();


const gruppoDi = (nome) => {
  if (/curl|push ?down/i.test(nome)) return 'Braccia';
  const g = GRUPPI.find(([, re]) => re.test(nome));
  return g ? g[0] : 'Altro';
};
const ORDINE_GRUPPI = ['Petto', 'Schiena', 'Spalle', 'Braccia', 'Gambe', 'Altro'];

const recordPerGruppo = ORDINE_GRUPPI
  .map((g) => [g, esercizi.filter((e) => gruppoDi(e.nome) === g).sort((a, b) => Number(b.nuovo) - Number(a.nuovo) || b.ultima.localeCompare(a.ultima))])
  .filter(([, el]) => el.length);

const settimaneFila = (() => {
  const fine = lunediDi(oggiParigi());
  let n = 0;
  for (let mon = fine, guard = 0; guard < 30; mon -= 7, guard++) {
    const ok = sessioni.some((s) => d2n(s.data) >= mon && d2n(s.data) <= mon + 6 && s.serie.length);
    if (!ok) {
      if (mon === fine) continue;
      break;
    }
    n += 1;
  }
  return n;
})();

const pesi = (dati.pesi && dati.pesi.length)
  ? dati.pesi.map((p) => ({ data: p.data, valore: p.kg, nota: p.nota || '' }))
  : sessioni.flatMap((s) => (s.altro || []).map((a) => {
    const m = a.match(/Peso corporeo:\s*([\d,]+)\s*kg(?:\s*\((.+)\))?/i);
    return m ? { data: s.data, valore: +m[1].replace(',', '.'), nota: (m[2] || '').trim() } : null;
  }).filter(Boolean));


const misure = dati.misure || [];
const partiMisure = [...new Set(misure.map((m) => m.parte))].map((parte) => {
  const el = misure.filter((m) => m.parte === parte);
  return { parte, el, ultima: el.at(-1), prima: el[0] };
});

const pesoVicino = (iso) => {
  if (!pesi.length) return 69;
  const ranked = pesi.map((p) => ({
    valore: p.valore,
    dist: Math.abs(d2n(p.data) - d2n(iso)),
    passato: p.data <= iso ? 0 : 1,
  }));
  ranked.sort((a, b) => a.dist - b.dist || a.passato - b.passato);
  return ranked[0].valore;
};

/* carico di una serie: kg × reps. "per lato"/"per braccio"/"per manubrio" = 2·X;
   corpo libero (trazioni/dips) = peso corporeo più vicino (fallback 69);
   assistito = peso corporeo − contrappeso; leg press a vuoto = 0 (solo slitta). */
const caricoKg = (se, iso) => {
  const u = se.unita || '';
  const kg = se.kg || 0;
  if (u === 'per lato' || u === 'per braccio' || u === 'per manubrio') return 2 * kg;
  if (u === 'corpo libero') {
    if (/leg press|linear leg/i.test(se.esercizio)) return 0;
    return pesoVicino(iso);
  }
  if (u === 'aiuto') return Math.max(0, pesoVicino(iso) - kg);
  return kg;
};

const tonnellaggio = (s) => (s.serie || []).reduce((n, se) => n + caricoKg(se, s.data) * se.reps, 0);
const fmtKg = (n) => Math.round(n).toLocaleString('it-IT');

const indice = (() => {
  const lunOggi = lunediDi(oggiParigi());
  const gym = sessioni.filter((s) => s.serie.length);
  const prima = gym[0] ? lunediDi(gym[0].data) : lunOggi;
  const ultimaGym = gym.at(-1);
  const lastMon = Math.max(lunOggi, ultimaGym ? lunediDi(ultimaGym.data) : lunOggi);
  const settimanaDi = (lun) => {
    const ss = sessioni.filter((s) => d2n(s.data) >= lun && d2n(s.data) <= lun + 6);
    const start = isoUTC(lun);
    const end = isoUTC(lun + 6);
    const sM = new Date(start + 'T12:00:00Z');
    const eM = new Date(end + 'T12:00:00Z');
    const periodo = sM.getUTCMonth() === eM.getUTCMonth()
      ? `${labelGiorno(start)} – ${eM.getUTCDate()}`
      : `${labelGiorno(start)} – ${labelGiorno(end)}`;
    return { lun, kg: ss.reduce((n, s) => n + tonnellaggio(s), 0), periodo, short: labelGiorno(start) };
  };
  const settimane = [];
  for (let lun = prima; lun <= lastMon; lun += 7) settimane.push(settimanaDi(lun));
  const questa = settimanaDi(lunOggi);
  const scorsa = settimanaDi(lunOggi - 7);
  const featured = questa.kg > 0 ? questa : (scorsa.kg > 0 ? scorsa : [...settimane].reverse().find((w) => w.kg > 0) || questa);
  const precedente = settimanaDi(featured.lun - 7);
  const deltaPct = precedente.kg > 0 ? ((featured.kg - precedente.kg) / precedente.kg) * 100 : null;
  const etichetta = featured.lun === lunOggi ? 'Questa settimana' : `Ultima settimana · ${featured.periodo}`;
  const sedute = gym.map((s) => ({ chiave: s.data, valore: tonnellaggio(s), short: labelGiorno(s.data) }));
  const settimaneChart = settimane.map((w) => ({ chiave: isoUTC(w.lun), valore: w.kg, short: w.short }));
  return {
    etichetta,
    settimana: featured.kg,
    precedente: precedente.kg,
    deltaPct,
    ultima: ultimaGym ? { data: ultimaGym.data, kg: tonnellaggio(ultimaGym) } : null,
    settimane: settimaneChart,
    sedute,
    evidenziata: isoUTC(featured.lun),
  };
})();

const topSet = (sets, e) => sets.reduce((a, b) => (e.ass ? (b.kg < a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a) : e.bw ? (b.reps > a.reps ? b : a) : (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a)));

const setSolido = (sets, e) => {
  const ok = e.ass ? sets.filter((x) => x.reps >= 6) : e.bw ? sets.filter((x) => x.reps >= 5) : sets.filter((x) => x.reps >= 6);
  return ok.length ? topSet(ok, e) : topSet(sets, e);
};

const suggerimento = (e) => {
  const last = e.perData.at(-1);
  if (!last) return null;
  const top = topSet(last.serie, e);
  const prev = e.perData.length > 1 ? topSet(e.perData.at(-2).serie, e) : null;
  const dettaglio = `ultima: ${setTxt(top)}`;
  if (e.bw) {
    const rif = (prev && prev.reps > top.reps + 1) ? prev.reps : top.reps;
    if (prev && prev.reps > top.reps + 1) return { testo: `${rif} reps`, dettaglio: `ultima: ${top.reps} reps` };
    if (top.reps >= 6) return { testo: `${top.reps + 1} reps`, dettaglio };
    return { testo: `${top.reps + 1} reps`, dettaglio };
  }
  if (e.ass) {
    if (top.reps >= 6 && top.kg >= 2.5) return { testo: `${fmt(top.kg - 2.5)} kg aiuto × ${top.reps}`, dettaglio };
    if (top.reps >= 6) return { testo: `Corpo libero × ${Math.max(5, top.reps - 2)}`, dettaglio };
    return { testo: `${fmt(top.kg)} kg aiuto × ${top.reps + 1}`, dettaglio };
  }
  if (top.reps >= 8) return { testo: `${pesoTxt({ ...top, kg: top.kg + 2.5 })} × 8`, dettaglio };
  if (top.reps >= 3) return { testo: `${pesoTxt(top)} × ${top.reps + 1}`, dettaglio };
  const solido = setSolido(last.serie, e);
  if (solido !== top && solido.reps >= 6) return { testo: `${pesoTxt({ ...solido, kg: solido.kg + 2.5 })} × 8`, dettaglio: `ultima solida: ${setTxt(solido)}` };
  return { testo: `${pesoTxt(top)} × ${Math.max(5, top.reps + 1)}`, dettaglio };
};

const prossima = (() => {
  const gym = sessioni.filter((s) => s.serie.length);
  const ultima = gym.at(-1);
  if (!ultima) return { titolo: 'Schiena', data: null, voci: [] };
  const nPetto = ultima.serie.filter((x) => gruppoDi(x.esercizio) === 'Petto').length;
  const nSchiena = ultima.serie.filter((x) => gruppoDi(x.esercizio) === 'Schiena').length;
  const next = nPetto >= nSchiena ? 'Schiena' : 'Petto';
  const prec = [...gym].reverse().find((s) => s.serie.some((x) => gruppoDi(x.esercizio) === next)) || ultima;
  const nomi = [];
  for (const se of prec.serie) if (!nomi.includes(se.esercizio) && (gruppoDi(se.esercizio) === next || gruppoDi(se.esercizio) === 'Braccia' || gruppoDi(se.esercizio) === 'Spalle' || gruppoDi(se.esercizio) === 'Gambe')) nomi.push(se.esercizio);
  const voci = nomi.map((nome) => {
    const e = esercizi.find((x) => x.nome === nome);
    return e ? { e, sug: suggerimento(e) } : null;
  }).filter((v) => v && v.sug);
  return { titolo: next, data: prec.data, voci };
})();

// ---------- componenti ----------
function Grafico({ punti, unita, alto = 180, mini = false }) {
  const W = 340, H = alto, P = mini ? { l: 4, r: 4, t: 6, b: 6 } : { l: 14, r: 14, t: 34, b: 30 };
  const v = punti.map((p) => p.valore);
  let min = Math.min(...v), max = Math.max(...v);
  if (max === min) { min -= 1; max += 1; }
  const pad = (max - min) * 0.15; min -= pad; max += pad;
  const x = (i) => (punti.length === 1 ? W / 2 : P.l + (i / (punti.length - 1)) * (W - P.l - P.r));
  const y = (val) => P.t + (1 - (val - min) / (max - min)) * (H - P.t - P.b);
  const d = punti.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valore)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="grafico" preserveAspectRatio="none">
      {punti.length > 1 && <path d={`${d} L${x(punti.length - 1)},${H} L${x(0)},${H} Z`} className="area" />}
      <path d={d} className="linea" vectorEffect="non-scaling-stroke" />
      {!mini && punti.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.valore)} r="5" className="punto" />
          <text x={x(i)} y={y(p.valore) - 12} textAnchor="middle" className="val">{fmt(p.valore)} {unita}</text>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="data">{giornoBreve(p.data)}</text>
        </g>
      ))}
      {mini && <circle cx={x(punti.length - 1)} cy={y(v.at(-1))} r="4" className="punto" />}
    </svg>
  );
}

function GraficoPeso({ punti, at, onPick, alto = 220 }) {
  const W = 340, H = alto, P = { l: 18, r: 18, t: 30, b: 32 };
  const v = punti.map((p) => p.valore);
  let min = Math.min(...v), max = Math.max(...v);
  if (max === min) { min -= 1; max += 1; }
  const pad = (max - min) * 0.22;
  min -= pad; max += pad;
  const x = (i) => (punti.length === 1 ? W / 2 : P.l + (i / (punti.length - 1)) * (W - P.l - P.r));
  const y = (val) => P.t + (1 - (val - min) / (max - min)) * (H - P.t - P.b);
  const d = punti.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valore)}`).join(' ');
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0, dist = Infinity;
    for (let i = 0; i < punti.length; i++) {
      const dx = Math.abs(x(i) - px);
      if (dx < dist) { dist = dx; best = i; }
    }
    onPick(best);
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="grafico peso-chart" onPointerDown={pick} onPointerMove={(e) => { if (e.buttons) pick(e); }}>
      {punti.length > 1 && <path d={`${d} L${x(punti.length - 1)},${H - P.b} L${x(0)},${H - P.b} Z`} className="area" />}
      <path d={d} className="linea" vectorEffect="non-scaling-stroke" />
      {punti.map((p, i) => (
        <g key={p.data}>
          <circle cx={x(i)} cy={y(p.valore)} r={at === i ? 7 : 5} className={at === i ? 'punto on' : 'punto'} />
          <text x={x(i)} y={y(p.valore) - 14} textAnchor="middle" className="val">{fmt(p.valore)}</text>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="data">{giornoBreve(p.data)}</text>
        </g>
      ))}
    </svg>
  );
}

function PesoDettaglio({ indietro }) {
  const [at, setAt] = useState(Math.max(0, pesi.length - 1));
  const ultimo = pesi.at(-1);
  const primo = pesi[0];
  const delta = ultimo && primo ? ultimo.valore - primo.valore : 0;
  const cur = pesi[at];
  return (
    <>
      <header className="testa">
        <button className="indietro" onClick={indietro}>‹ Esercizi</button>
        <h1>Peso corporeo</h1>
      </header>
      <section className="card peso-dettaglio">
        <p className="grande">{fmt(ultimo.valore)}<small> kg</small></p>
        {primo && pesi.length > 1 && (
          <p className={delta === 0 ? 'nota stretto' : (delta > 0 ? 'delta' : 'delta giu')}>
            {delta === 0 ? 'Stabile' : `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))} kg`} dal {giornoBreve(primo.data)}
          </p>
        )}
        {pesi.length > 1 && <GraficoPeso punti={pesi} at={at} onPick={setAt} />}
        {cur && (
          <div className="peso-tip">
            <div className="peso-tip-head">
              <span className="cap">{giornoLungo(cur.data)}</span>
              <b>{fmt(cur.valore)} kg</b>
            </div>
            {cur.nota && <p className="nota stretto">{cur.nota}</p>}
          </div>
        )}
      </section>
      <h2 className="sez">Rilevamenti</h2>
      <ul className="lista card peso-lista">
        {pesi.slice().reverse().map((p) => (
          <li key={p.data}>
            <button type="button" data-on={p.data === cur?.data || undefined} onClick={() => setAt(pesi.findIndex((x) => x.data === p.data))}>
              <span className="nome cap">{giornoLungo(p.data)}{p.nota && <small>{p.nota}</small>}</span>
              <span className="best">{fmt(p.valore)} kg</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="nota peso-avviso">Ti pesi vestito: le differenze dipendono anche da scarpe e pantaloni.</p>
    </>
  );
}

function MisureDettaglio({ indietro }) {
  return (
    <>
      <header className="testa">
        <button className="indietro" onClick={indietro}>‹ Esercizi</button>
        <h1>Misure</h1>
      </header>
      {partiMisure.map(({ parte, el, ultima, prima }) => {
        const delta = ultima.cm - prima.cm;
        return (
          <section key={parte} className="card peso-dettaglio">
            <p className="occhiello">{parte}</p>
            <p className="grande">{fmt(ultima.cm)}<small> cm</small></p>
            {el.length > 1
              ? <p className={delta === 0 ? 'nota stretto' : (delta > 0 ? 'delta' : 'delta giu')}>{delta === 0 ? 'Stabile' : `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))} cm`} dal {giornoBreve(prima.data)}</p>
              : <p className="nota stretto">Prima misura, {giornoBreve(ultima.data)}</p>}
            <GraficoPeso punti={el.map((m) => ({ data: m.data, valore: m.cm }))} at={el.length - 1} onPick={() => {}} alto={180} />
            {ultima.nota && <p className="nota stretto">{ultima.nota}</p>}
          </section>
        );
      })}
      <p className="nota peso-avviso">Misura sempre nello stesso punto, ogni 2–4 settimane.</p>
      <h2 className="sez">Rilevamenti</h2>
      <ul className="lista card peso-lista">
        {misure.slice().reverse().map((m, i) => (
          <li key={i}>
            <button type="button">
              <span className="nome cap">{m.parte} · {giornoLungo(m.data)}{m.nota && <small>{m.nota}</small>}</span>
              <span className="best">{fmt(m.cm)} cm</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function GraficoForza({ settimane, sedute, evidenziata }) {
  const [modo, setModo] = useState('settimana');
  const punti = modo === 'settimana' ? settimane : sedute;
  const max = Math.max(...punti.map((p) => p.valore), 1);
  const W = 320, H = 128, L = 2, R = 2, T = 10, B = 26;
  const slot = punti.length ? (W - L - R) / punti.length : W;
  const gap = Math.min(8, Math.max(3, slot * 0.28));
  const barW = Math.max(6, slot - gap);
  return (
    <div className="forza-graf">
      <div className="forza-ctl" data-mode={modo} role="tablist">
        <span className="forza-thumb" aria-hidden />
        {[['settimana', 'Settimana'], ['seduta', 'Seduta']].map(([id, nome]) => (
          <button key={id} type="button" role="tab" aria-selected={modo === id} data-on={modo === id || undefined} onClick={() => setModo(id)}>{nome}</button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="forza-chart" aria-hidden>
        {punti.map((p, i) => {
          const h = p.valore > 0 ? Math.max(3, (p.valore / max) * (H - T - B)) : 0;
          const x = L + i * slot + (slot - barW) / 2;
          const on = modo === 'settimana' ? p.chiave === evidenziata : (indice.ultima && p.chiave === indice.ultima.data);
          return (
            <g key={p.chiave}>
              <rect x={x} y={H - B - h} width={barW} height={h} rx="4" fill={on ? 'var(--acc)' : 'rgba(208, 208, 212, .28)'} />
              <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="forza-tick">{p.short}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Anello({ valore, obiettivo, etichetta }) {
  const r = 36, circ = 2 * Math.PI * r;
  const pct = obiettivo > 0 ? Math.min(1, valore / obiettivo) : 0;
  return (
    <div className="anello">
      <svg viewBox="0 0 88 88" aria-hidden>
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--linea)" strokeWidth="7" />
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--acc)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} transform="rotate(-90 44 44)" />
      </svg>
      <div className="anello-txt">
        <strong>{fmt(valore)}<span> / {obiettivo}</span></strong>
        <em>{etichetta}</em>
      </div>
    </div>
  );
}

// Obiettivi: definiti nel blocco "## Obiettivi" di registro.md; l'avanzamento si calcola dal record (carico più alto, poi ripetizioni) dello stesso esercizio e della stessa unità: (kg/obiettivo) × (ripetizioni/obiettivo).
const obiettivi = (dati.obiettivi || []).map((o) => {
  const serie = sessioni.flatMap((s) => s.serie.filter((x) => x.esercizio === o.esercizio && (x.unita || '') === (o.unita || '')).map((x) => ({ ...x, data: s.data })));
  // riferimento = il record dell'esercizio: carico più alto, a parità più ripetizioni (corpo libero: più ripetizioni)
  let best = null;
  for (const x of serie) {
    if (!best || x.kg > best.kg || (x.kg === best.kg && (x.reps > best.reps || (x.reps === best.reps && x.data > best.data)))) best = x;
  }
  const score = best ? (o.kg > 0 ? Math.min(1, best.kg / o.kg) : 1) * Math.min(1, best.reps / o.reps) : 0;
  const mancano = [];
  if (best) {
    if (o.kg > 0 && best.kg < o.kg) mancano.push(`${fmt(o.kg - best.kg)} kg`);
    if (best.reps < o.reps) mancano.push(`${o.reps - best.reps} rip.`);
  }
  return { ...o, best, score, mancano: mancano.join(' e '), esiste: esercizi.some((e) => e.nome === o.esercizio) };
});
const txtObiettivo = (o) => `${o.unita === 'corpo libero' ? 'Corpo libero' : `${fmt(o.kg)} kg${UNITA[o.unita] || ''}`} × ${o.reps}`;

function Home({ apri }) {
  const test = dati.test1RM.filter((t) => t.esercizio === 'Chest press');
  const ultimo = test.at(-1), diff = test.length > 1 ? ultimo.kg - test[0].kg : 0;
  const peso = pesi.at(-1);
  const pesoPrev = pesi.length > 1 ? pesi.at(-2) : null;
  const pesoDelta = peso && pesoPrev ? peso.valore - pesoPrev.valore : 0;
  return (
    <>
      <header className="testa">
        <p className="occhiello">{giornoLungo(oggiParigi())}</p>
        <h1>Ciao Dilan</h1>
      </header>

      <h2 className="sez">Questa settimana</h2>
      <section className="card sett">
        <div className="sett-anelli">
          <Anello valore={settimana.allenamenti} obiettivo={3} etichetta="allenamenti" />
          <Anello valore={Math.round(settimana.km * 10) / 10} obiettivo={15} etichetta="km di corsa" />
        </div>
        <div className="sett-punti" aria-label={`${settimana.allenamenti} di 3 allenamenti`}>
          {[0, 1, 2].map((i) => <i key={i} className={i < settimana.allenamenti ? 'on' : ''} />)}
        </div>
        {settimana.allenamenti >= 3
          ? <p className="sett-ok">Obiettivo raggiunto</p>
          : <p className="nota stretto">Ancora {3 - settimana.allenamenti} {3 - settimana.allenamenti === 1 ? 'allenamento' : 'allenamenti'} sul piano lun-mer-ven.</p>}
        {settimaneFila >= 2 && <p className="sett-fila">{settimaneFila} settimane di fila</p>}
      </section>

      {obiettivi.length > 0 && (
        <>
          <h2 className="sez">Obiettivi</h2>
          <section className="card obiettivi">
            <ul className="ob-lista">
              {obiettivi.map((o) => {
                const pct = Math.round(o.score * 100);
                const corpoInner = (
                  <>
                    <span className="ob-testa">
                      <span className="nome">{o.nome}</span>
                      <span className="best">{pct >= 100 ? 'Raggiunto' : `${pct}%`}</span>
                    </span>
                    <span className="ob-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${o.nome}: ${pct}%`}><i style={{ width: `${pct}%` }} /></span>
                    <span className="ob-righe">
                      <span>Ora: {o.best ? `${setTxt(o.best)} · ${giornoBreve(o.best.data)}` : 'nessuna serie ancora'}</span>
                      <span>Obiettivo: {txtObiettivo(o)}{o.mancano ? ` · mancano ${o.mancano}` : ''}</span>
                      {o.nota && <small>{o.nota}</small>}
                    </span>
                  </>
                );
                return (
                  <li key={o.nome}>
                    {o.esiste ? <button type="button" className="ob-voce" onClick={() => apri(o.esercizio)}>{corpoInner}</button> : <div className="ob-voce">{corpoInner}</div>}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <StrengthIndex journal={dati} />
      <h2 className="sez">Volume di allenamento</h2>
      <p className="sez-sub">Carico × ripetizioni di ogni serie, riscaldamento compreso. I dischi per lato e i manubri valgono il doppio; trazioni e dips a corpo libero usano il peso corporeo. La corsa non conta.</p>
      <section className="card forza">
        <p className="occhiello">{indice.etichetta}</p>
        <p className="grande">{fmtKg(indice.settimana)}<small> kg</small></p>
        {indice.deltaPct != null && (
          <p className={indice.deltaPct >= 0 ? 'delta' : 'delta giu'}>
            {indice.deltaPct >= 0 ? '+' : '−'}{Math.abs(indice.deltaPct).toLocaleString('it-IT', { maximumFractionDigits: 0 })}% rispetto alla settimana prima
          </p>
        )}
        {indice.ultima && (
          <p className="nota stretto">Ultima seduta, {giornoBreve(indice.ultima.data)}: {fmtKg(indice.ultima.kg)} kg</p>
        )}
        <GraficoForza settimane={indice.settimane} sedute={indice.sedute} evidenziata={indice.evidenziata} />
      </section>

      <h2 className="sez">Record</h2>
      {recordPerGruppo.map(([g, el]) => (
        <section key={g} className="card rec-gruppo">
          <p className="occhiello">{g}</p>
          <ul className="rec-lista">
            {el.map((e) => (
              <li key={e.nome}>
                <button onClick={() => apri(e.nome)}>
                  <span className="nome">
                    {nomeBreve(e.nome)}
                    {e.nuovo && <b className="badge">Nuovo record</b>}
                    {e.delta && <small className={e.delta.startsWith('−') && !e.ass ? 'delta giu' : 'delta'}>{e.delta}</small>}
                  </span>
                  <span className="best">{setTxt(e.migliore)}</span>
                  <span className="freccia">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {ultimo && (
        <section className="card record rm">
          <div>
            <p className="occhiello">Test 1RM</p>
            <p className="grande">{fmt(ultimo.kg)}<small> kg</small></p>
            <p className="nota stretto">Chest press</p>
            {test.length > 1 && <p className="delta">+{fmt(diff)} kg dal {giornoBreve(test[0].data)}</p>}
          </div>
          <div className="spark"><Grafico punti={test.map((t) => ({ data: t.data, valore: t.kg }))} alto={80} mini /></div>
        </section>
      )}

      <h2 className="sez">Prossima volta</h2>
      <p className="sez-sub">{prossima.titolo}{prossima.data ? `, come l’ultima del ${giornoBreve(prossima.data)}` : ''}. Se l’ultima serie ha chiuso le reps, sale il carico o si aggiunge una ripetizione.</p>
      <section className="card next">
        <ul className="rec-lista">
          {prossima.voci.map(({ e, sug }) => (
            <li key={e.nome}>
              <button onClick={() => apri(e.nome)}>
                <span className="nome">{nomeBreve(e.nome)}<small>{sug.dettaglio}</small></span>
                <span className="best sug">{sug.testo}</span>
                <span className="freccia">›</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {peso && (
        <>
          <h2 className="sez">Peso corporeo</h2>
          <section className="card record peso">
            <button type="button" className="peso-apri" onClick={() => apri('peso')}>
              <div>
                <p className="grande">{fmt(peso.valore)}<small> kg</small></p>
                {pesoPrev && (
                  <p className={pesoDelta === 0 ? 'nota stretto' : (pesoDelta > 0 ? 'delta' : 'delta giu')}>
                    {pesoDelta === 0 ? 'Stabile' : `${pesoDelta > 0 ? '+' : '−'}${fmt(Math.abs(pesoDelta))} kg`} dal {giornoBreve(pesoPrev.data)}
                  </p>
                )}
                <p className="nota stretto peso-cta">Vedi il grafico e lo storico</p>
              </div>
              {pesi.length > 1 && <div className="spark"><Grafico punti={pesi} alto={80} mini /></div>}
              <span className="freccia">›</span>
            </button>
          </section>
        </>
      )}

      {partiMisure.length > 0 && (
        <>
          <h2 className="sez">Misure</h2>
          <section className="card record peso">
            <button type="button" className="peso-apri" onClick={() => apri('misure')}>
              <div>
                {partiMisure.map(({ parte, ultima }) => (
                  <p key={parte} className="grande">{fmt(ultima.cm)}<small> cm · {parte.toLowerCase()}</small></p>
                ))}
                <p className="nota stretto peso-cta">Vedi il grafico e lo storico</p>
              </div>
              <span className="freccia">›</span>
            </button>
          </section>
        </>
      )}

      <h2 className="sez">Serie per muscolo</h2>
      <p className="sez-sub">Quante serie hai fatto per Petto, Schiena, Spalle, braccia e gambe. Sotto la linea, i chilometri di corsa.</p>
      <div data-stroke="on">
        <StackedBars
          colour="Colour"
          title="Serie per muscolo"
          unit="set"
          dayData={volume.dayData}
          weekData={volume.weekData}
          categories={GRUPPI_NOMI}
          belowLabel="Corsa"
          belowUnit="km"
          modeLabels={['Giorno', 'Settimana']}
          locale="it-IT"
          subDay={`Ultimi ${volume.dayData.length} giorni`}
          subWeek={`Ultime ${volume.weekData.length} settimane`}
          restLabel="Riposo"
          legend
        />
      </div>
    </>
  );
}

function Esercizi({ sel, apri }) {
  if (sel === 'peso') return <PesoDettaglio indietro={() => apri(null)} />;
  if (sel === 'misure') return <MisureDettaglio indietro={() => apri(null)} />;
  const e = esercizi.find((x) => x.nome === sel);
  if (!e) return (
    <>
      <header className="testa"><h1>Esercizi</h1></header>
      <ul className="lista card">
        {pesi.length > 0 && (
          <li>
            <button type="button" onClick={() => apri('peso')}>
              <span className="nome">Peso corporeo<small>{pesi.length} {pesi.length === 1 ? 'rilevamento' : 'rilevamenti'}</small></span>
              <span className="best">{fmt(pesi.at(-1).valore)} kg</span>
              <span className="freccia">›</span>
            </button>
          </li>
        )}
        {misure.length > 0 && (
          <li>
            <button type="button" onClick={() => apri('misure')}>
              <span className="nome">Misure<small>{misure.length} {misure.length === 1 ? 'rilevamento' : 'rilevamenti'}</small></span>
              <span className="best">{partiMisure.map((m) => `${fmt(m.ultima.cm)} cm`).join(' · ')}</span>
              <span className="freccia">›</span>
            </button>
          </li>
        )}
        {esercizi.map((x) => (
          <li key={x.nome}><button onClick={() => apri(x.nome)}>
            <span className="nome">{nomeBreve(x.nome)}<small>{x.perData.length} {x.perData.length === 1 ? 'sessione' : 'sessioni'}</small></span>
            <span className="freccia">›</span>
          </button></li>
        ))}
      </ul>
    </>
  );
  const unita = e.ass ? 'kg aiuto' : e.bw ? 'reps' : 'kg';
  return (
    <>
      <header className="testa">
        <button className="indietro" onClick={() => apri(null)}>‹ Esercizi</button>
        <h1>{nomeBreve(e.nome)}</h1>
      </header>
      <section className="card">
        <p className="occhiello">Migliore serie</p>
        <p className="grande">{setTxt(e.migliore)}</p>
        {e.perData.length > 1
          ? <><Grafico punti={e.perData} unita={unita} /><p className="nota">{e.ass ? 'Aiuto minimo per sessione (meno kg = più difficile)' : e.bw ? 'Ripetizioni migliori per sessione' : 'Peso massimo per sessione'}</p></>
          : <p className="nota">Prima sessione registrata: il grafico appare dalla prossima.{e.ass && ' Assistita: meno kg di aiuto = più difficile.'}</p>}
      </section>
      {e.perData.slice().reverse().map((d) => (
        <section className="card" key={d.data}>
          <p className="occhiello cap">{giornoLungo(d.data)}</p>
          <SerieLista serie={d.serie} />
        </section>
      ))}
    </>
  );
}

function SerieLista({ serie }) {
  return (
    <ul className="serie">
      {serie.map((s, i) => (
        <li key={i}><span>{pesoTxt(s)}</span><b>× {s.reps}</b>{s.note && <em>{s.note}</em>}</li>
      ))}
    </ul>
  );
}

function Sessione({ s, aperta, toggle }) {
  const gruppi = [];
  for (const se of s.serie) { const l = gruppi.at(-1); if (l && l.nome === se.esercizio) l.serie.push(se); else gruppi.push({ nome: se.esercizio, serie: [se] }); }
  const test = dati.test1RM.filter((t) => t.data === s.data);
  const km = s.corse.reduce((k, c) => k + c.km, 0);
  const riassunto = [s.serie.length && `${s.serie.length} set`, km && `${fmt(km)} km`, test.length && '1RM'].filter(Boolean).join(' · ');
  const extra = s.etichetta.replace(/^(lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)\s*,?\s*/i, '');
  return (
    <section className={'card sessione' + (aperta ? ' aperta' : '')}>
      <button className="riga" onClick={toggle}>
        <span><b className="cap">{giornoLungo(s.data)}</b>{extra && <small className="cap">{extra}</small>}</span>
        <span className="riass">{riassunto}<i>{aperta ? '−' : '+'}</i></span>
      </button>
      {aperta && (
        <div className="corpo-sess">
          {s.corse.map((c, i) => (
            <div key={i} className="corsa">
              <p className="occhiello">Corsa</p>
              <div className="numeri piccoli">
                <div><strong>{fmt(c.km)}</strong><span>km</span></div>
                <div><strong>{c.passo.replace('/km', '')}</strong><span>min/km</span></div>
                <div><strong>{c.tempo}</strong><span>tempo</span></div>
              </div>
              {c.note && <p className="nota">{c.note}</p>}
            </div>
          ))}
          {gruppi.map((g, i) => (
            <div key={i} className="gruppo"><h3>{nomeBreve(g.nome)}</h3><SerieLista serie={g.serie} /></div>
          ))}
          {test.map((t) => <div key={t.esercizio} className="gruppo"><h3>Test 1RM · {t.esercizio}</h3><p className="grande piccolo">{fmt(t.kg)} kg</p></div>)}
          {s.altro.map((a, i) => <p key={i} className="nota">{a}</p>)}
        </div>
      )}
    </section>
  );
}

function Storico() {
  const [selected,setSelected] = useState(null);
  const lista = sessioni.slice().reverse().filter(s=>!selected||s.data===selected);
  const [aperta, setAperta] = useState(lista[0]?.data);
  return (
    <>
      <header className="testa"><h1>Storico</h1></header>
      <Calendar dates={sessioni.map(s=>s.data)} selected={selected} onSelect={date=>{setSelected(date);setAperta(date)}}/>
      {selected && !lista.length && <p className="nota">Nessun allenamento registrato in questa data.</p>}
      {lista.map((s) => <Sessione key={s.data} s={s} aperta={aperta === s.data} toggle={() => setAperta(aperta === s.data ? null : s.data)} />)}
    </>
  );
}

const TAB = [['home', 'Home', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'], ['esercizi', 'Esercizi', 'M2 10h3v4H2zM19 10h3v4h-3zM5 7h3v10H5zM16 7h3v10h-3zM8 11h8v2H8z'], ['storico', 'Storico', 'M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7zm-1 4h2v5l4 2-1 1.7-5-2.7z']];

function JournalView() {
  const h = decodeURIComponent(window.location.hash.slice(1)).split('/');
  const [tab, setTab] = useState(TAB.some(([id]) => id === h[0]) ? h[0] : 'home');
  const [sel, setSel] = useState(h[0] === 'esercizi' ? h[1] || null : null);
  const vai = (t, s = null) => { setTab(t); setSel(s); window.history.replaceState(null, '', '#' + t + (s ? '/' + encodeURIComponent(s) : '')); window.scrollTo(0, 0); };
  return (
    <div className="app">
      <main>
        {tab === 'home' && <Home apri={(n) => vai('esercizi', n)} />}
        {tab === 'esercizi' && <Esercizi sel={sel} apri={(n) => vai('esercizi', n)} />}
        {tab === 'storico' && <Storico />}
      </main>
      <nav className="tabbar">
        {TAB.map(([id, nome, d]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => vai(id)}>
            <svg viewBox="0 0 24 24"><path d={d} /></svg><span>{nome}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

return JournalView;
}

export default function App() {
  const [entries,setEntries]=useState([]);
  const [error,setError]=useState('');
  const [sheet,setSheet]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    const sync=()=>{try{setEntries(readEntries(localStorage));setError('')}catch{setError('Impossibile leggere i dati locali. Non verranno sovrascritti.')}};
    sync();
    const onStorage=e=>{if(e.key===STORAGE_KEY)sync()};
    window.addEventListener('storage',onStorage);return ()=>window.removeEventListener('storage',onStorage);
  },[]);
  const merged=useMemo(()=>mergeJournal(originalData,entries),[entries]);
  const View=useMemo(()=>createJournalView(merged),[merged]);
  const names=useMemo(()=>[...new Set(merged.sessioni.flatMap(s=>s.serie.map(x=>x.esercizio)))].sort(),[merged]);
  function save(entry) {
    const next=appendEntry(localStorage,entry);setEntries(next);setSheet(false);setNotice('Registrazione salvata su questo dispositivo.');
  }
  function download() {
    const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),journal:merged,localEntries:entries},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='palestra-registro-'+oggiParigi()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <>
    <div className="journal-tools"><button onClick={download} aria-label="Esporta tutti i dati">Esporta ↗</button><button className="new-entry" disabled={!!error} onClick={()=>{setNotice('');setSheet(true)}}>＋ Registra</button></div>
    {error&&<p className="journal-notice" role="alert">{error}</p>}
    {notice&&<p className="journal-notice" role="status">{notice}</p>}
    <View/>
    {sheet&&<EntrySheet onClose={()=>setSheet(false)} onSave={save} names={names}/>}
  </>;
}
