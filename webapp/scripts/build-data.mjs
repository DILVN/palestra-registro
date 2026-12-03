// Legge ../registro.md e genera src/data/registro.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '..', '..', 'registro.md');
const out = resolve(here, '..', 'src', 'data', 'registro.json');

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (s) => parseFloat(String(s).replace(',', '.'));
const UNITA = ['per lato', 'per braccio', 'per manubrio', 'totali'];
const setRe = /^(\d+(?:[.,]\d+)?)\s*kg(?:\s+(per lato|per braccio|per manubrio|totali|aiuto))?\s*x\s*(\d+)(?:\s+(per lato|per braccio|per manubrio))?\s*(?:\((.*)\))?\s*$/i;

const sessioni = [];
const test1RM = [];
const misure = [];
const pesi = [];
const avvisi = [];
const obiettivi = [];
let cur = null;
let modoObiettivi = false;

// varianti che indicano una macchina diversa: restano nel nome, così l'esercizio è separato
const DISTINTE = ['macchina a perno', 'dischi', 'macchina, dischi', 'assistite', 'corpo libero', 'presa stretta'];
const chiaveEsercizio = (nomeRaw) => {
  const variante = (nomeRaw.match(/\(([^)]*)\)/) || [])[1] || '';
  return DISTINTE.includes(variante.toLowerCase()) ? nomeRaw.trim() : nomeRaw.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
};
// obiettivo: "- Nome esercizio: 17,5 kg per manubrio x 10 (nota)" oppure "- Trazioni (corpo libero): corpo libero x 10"
const obRe = /^(?:(corpo libero)|(\d+(?:[.,]\d+)?)\s*kg(?:\s+(per lato|per braccio|per manubrio|totali|aiuto))?)\s*x\s*(\d+)\s*(?:\((.*)\))?\s*$/i;

for (const raw of readFileSync(src, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line) continue;
  if (/^##\s+obiettivi\b/i.test(line)) { modoObiettivi = true; cur = null; continue; }
  const h = line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s*(?:\((.*)\))?/);
  if (h) { modoObiettivi = false; cur = { data: h[1], etichetta: h[2] || '', serie: [], corse: [], altro: [] }; sessioni.push(cur); continue; }
  if (modoObiettivi && line.startsWith('-')) {
    const b = line.replace(/^-\s*/, '');
    const c = b.indexOf(':');
    const mo = c > 0 ? b.slice(c + 1).trim().match(obRe) : null;
    if (!mo) { avvisi.push(`obiettivo non riconosciuto: ${b}`); continue; }
    const nome = b.slice(0, c).trim();
    obiettivi.push({ nome, esercizio: chiaveEsercizio(nome), kg: mo[1] ? 0 : num(mo[2]), unita: mo[1] ? 'corpo libero' : (mo[3] || '').toLowerCase(), reps: +mo[4], nota: (mo[5] || '').trim() });
    continue;
  }
  if (!line.startsWith('-') || !cur) continue;
  const body = line.replace(/^-\s*/, '');
  // il nome può contenere ":" dentro parentesi (es. orario "18:42"): cerca ":" fuori dalle parentesi
  let depth = 0, cut = -1;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '(') depth++; else if (c === ')') depth--; else if (c === ':' && depth === 0) { cut = i; break; }
  }
  if (/^riscaldamento/i.test(body)) { cur.altro.push(body); continue; }
  if (cut < 0) { cur.altro.push(body); avvisi.push(`${cur.data}: riga non riconosciuta: ${body}`); continue; }
  const nomeRaw = body.slice(0, cut).trim();
  const resto = body.slice(cut + 1).trim();

  if (/^misura\s+/i.test(nomeRaw)) {
    const parte = nomeRaw.replace(/^misura\s+/i, '').trim();
    const mm = resto.match(/^(\d+(?:[.,]\d+)?)\s*cm(?:\s*\((.+)\))?\s*$/i);
    if (mm) {
      misure.push({ data: cur.data, parte: cap(parte), cm: num(mm[1]), nota: (mm[2] || '').trim() });
      continue;
    }
  }

  if (/^peso corporeo$/i.test(nomeRaw)) {
    const pc = resto.match(/(\d+(?:[.,]\d+)?)\s*kg(?:\s*\((.+)\))?/i);
    cur.pesoCorporeo = pc ? num(pc[1]) : null;
    cur.altro.push(body);
    pesi.push({ data: cur.data, kg: cur.pesoCorporeo, nota: (pc?.[2] || '').trim() });
    continue;
  }

  const rm = resto.match(/1RM\s+(\d+(?:[.,]\d+)?)\s*kg/i);
  if (rm) { test1RM.push({ data: cur.data, esercizio: cap(nomeRaw.replace(/^Test\s+/i, '')), kg: num(rm[1]) }); continue; }

  // "X km in MM:SS ..." (Strava) oppure "X km" senza tempo, solo se il nome è una corsa
  const run = resto.match(/^(\d+(?:[.,]\d+)?)\s*km(?:\s+in\s+([\d:]+))?/i);
  if (run && /^corsa\b/i.test(nomeRaw)) {
    const passo = resto.match(/passo medio\s+([\d:]+\/km)/i);
    const disl = resto.match(/dislivello\s+(\d+)\s*m/i);
    const kcal = resto.match(/(\d+)\s*kcal/i);
    const note = resto.includes(';')
      ? resto.split(';').slice(1).join(';').trim()
      : resto.slice(run[0].length).replace(/^[,\s]+/, '').trim();
    cur.corse.push({ nome: nomeRaw, km: num(run[1]), tempo: run[2] || '', passo: passo?.[1] || '', dislivello: disl ? +disl[1] : null, kcal: kcal ? +kcal[1] : null, note });
    continue;
  }

  const variante = (nomeRaw.match(/\(([^)]*)\)/) || [])[1] || '';
  const esercizio = chiaveEsercizio(nomeRaw);
  for (const parte of resto.split(/,\s*poi\s+/i)) {
    const cl = parte.trim().match(/^corpo libero\s*x\s*(\d+)\s*(?:\((.*)\))?\s*$/i);
    if (cl) { cur.serie.push({ esercizio, variante, kg: 0, unita: 'corpo libero', reps: +cl[1], note: cl[2] || '' }); continue; }
    const m = parte.trim().match(setRe);
    if (!m) {
      // kg senza "x reps" in testa: nota, non serie (un "x N" in una nota non conta come reps)
      if (!/^\d+(?:[.,]\d+)?\s*kg(?:\s+(?:per lato|per braccio|per manubrio|totali|aiuto))?\s*x\s*\d+/i.test(parte.trim())) { cur.altro.push(body); continue; }
      cur.altro.push(body); avvisi.push(`${cur.data}: serie non riconosciuta: ${body}`); break;
    }
    cur.serie.push({ esercizio, variante, kg: num(m[1]), unita: (m[2] || m[4] || '').toLowerCase(), reps: +m[3], note: m[5] || '' });
  }
}

sessioni.sort((a, b) => a.data.localeCompare(b.data));
misure.sort((a, b) => a.data.localeCompare(b.data) || a.parte.localeCompare(b.parte));
pesi.sort((a, b) => a.data.localeCompare(b.data));
// Solo serie, corsa o test 1RM contano come allenamento: un giorno con solo peso o misure no.
const conAllenamento = sessioni.filter((s) => s.serie.length || s.corse.length || test1RM.some((t) => t.data === s.data));
writeFileSync(out, JSON.stringify({ generato: new Date().toISOString(), sessioni: conAllenamento, test1RM, misure, pesi, obiettivi }, null, 2));
console.log(`OK: ${conAllenamento.length} sessioni, ${conAllenamento.reduce((n, s) => n + s.serie.length, 0)} serie, ${test1RM.length} test 1RM, ${misure.length} misure, ${pesi.length} pesi, ${obiettivi.length} obiettivi -> ${out}`);
for (const a of avvisi) console.warn('ATTENZIONE ' + a);
