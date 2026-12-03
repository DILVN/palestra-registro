#!/usr/bin/env node
// Turns registro.json into a Strong-app workout CSV for Hevy's free
// "Import Strong CSV" (Profile > Settings > Export & Import Data > Import Data).
//
// Format (12 English columns, comma-separated, one row per set):
//   https://github.com/smyrick/sugarwod-to-hevy/blob/main/docs/STRONG_FORMAT.md
// Native Strong export sample:
//   https://github.com/AlexandrosKyriakakis/StrongAppAnalytics/blob/main/Data/strong.csv
// Hevy import rules:
//   https://help.hevyapp.com/hc/en-us/articles/35687878672663-Importing-Strong-Data-into-Hevy
//
// Hevy treats Weight as kilograms. Duration uses Strong tokens like "1h", not HH:MM:SS.
// Unmatched exercise names become custom exercises in Hevy.
// Hevy allows only one Strong CSV import at a time: revert the previous one before re-importing.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const jsonPath = resolve(here, '..', 'src', 'data', 'registro.json');
const outPath = resolve(here, '..', '..', 'hevy-import-strong.csv');

const HEADERS = [
  'Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order',
  'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout Notes', 'RPE',
];

// Library names follow Hevy/Strong English titles where the match is clean.
// Variants the log keeps separate stay separate (custom English names otherwise).
const EXERCISE_MAP = {
  'Panca piana bilanciere': 'Bench Press (Barbell)',
  'Panca manubri': 'Bench Press (Dumbbell)',
  'Panca multipower': 'Bench Press (Smith Machine)',
  'Wide chest press (macchina, dischi)': 'Wide Chest Press (Plate Machine)',
  'Incline chest press (dischi)': 'Incline Chest Press (Plate Machine)',
  'Incline chest press (macchina a perno)': 'Incline Chest Press (Pin Machine)',
  'Chest press': 'Chest Press (Machine)',
  'Pectoral fly': 'Chest Fly (Machine)',
  'Shoulder press': 'Shoulder Press (Machine)',
  'Shoulder press (macchina, dischi)': 'Shoulder Press (Plate Machine)',
  'Lat machine': 'Lat Pulldown (Cable)',
  'Lat pulldown (dischi)': 'Lat Pulldown (Plate Machine)',
  'Rematore da seduto': 'Seated Row (Cable)',
  'Linear leg press': 'Leg Press (Machine)',
  'Curl bicipiti': 'Bicep Curl (Machine)',
  'Curl a martello alla corda': 'Hammer Curl (Cable)',
  'Push down ai cavi': 'Triceps Pushdown',
  'Push down ai cavi a un braccio': 'Triceps Pushdown (Single Arm)',
  'Push down alla corda': 'Triceps Rope Pushdown',
  'Dips (assistite)': 'Chest Dip (Assisted)',
  'Dips (corpo libero)': 'Chest Dip',
  'Trazioni presa larga (assistite)': 'Pull Up (Assisted)',
  'Trazioni presa larga (corpo libero)': 'Wide Pull Up',
  'Trazioni presa normale (assistite)': 'Pull Up (Assisted, Normal Grip)',
  'Trazioni presa normale (corpo libero)': 'Pull Up',
  'Trazioni presa stretta': 'Close Grip Pull Up',
};

const WEEKDAY = /^(lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)\b/i;

function csvField(value, alwaysQuote = false) {
  const s = String(value ?? '');
  if (alwaysQuote || /[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtWeight(kg) {
  const n = Number(kg) || 0;
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

function workoutName(etichetta) {
  const raw = (etichetta || '').trim();
  if (!raw) return 'Allenamento';
  let topic = raw;
  const comma = raw.indexOf(',');
  if (comma >= 0) topic = raw.slice(comma + 1);
  else if (WEEKDAY.test(raw)) return 'Allenamento';
  topic = topic.split(';')[0].trim();
  topic = topic.replace(/^extra:\s*/i, '').replace(/^extra\s+/i, '').trim();
  if (!topic) return 'Allenamento';
  return topic.replace(/(^|[\s/])(\S)/g, (_, p, c) => p + c.toUpperCase());
}

function mapExercise(se) {
  const nome = (se.esercizio || '').trim();
  if (EXERCISE_MAP[nome]) return EXERCISE_MAP[nome];
  throw new Error(`Unmapped exercise: ${JSON.stringify(se)}`);
}

function weightKg(se) {
  const u = se.unita || '';
  const kg = se.kg || 0;
  if (u === 'corpo libero') return 0;
  if (u === 'aiuto') return kg; // Hevy assisted exercises store positive assistance
  if (u === 'per lato') return 2 * kg;
  if (u === 'per manubrio') return kg; // one dumbbell, Strong/Hevy convention
  if (u === 'per braccio') return kg; // cable load on that arm
  return kg;
}

function setNotes(se) {
  const parts = [];
  if (se.note) parts.push(se.note);
  const u = se.unita || '';
  if (u === 'aiuto') parts.push(`${fmtKgIt(se.kg)} kg counterweight assistance`);
  if (u === 'per lato') parts.push(`${fmtKgIt(se.kg)} kg per side`);
  if (u === 'per manubrio') parts.push(`${fmtKgIt(se.kg)} kg each dumbbell`);
  if (u === 'per braccio') parts.push('each arm');
  if (se.esercizio === 'Panca multipower') parts.push('plates only; Smith bar weight unknown');
  if (se.esercizio === 'Linear leg press' && u === 'per lato') parts.push('plates only; sled weight unknown');
  if (se.esercizio === 'Linear leg press' && u === 'corpo libero') parts.push('empty sled');
  // unique, keep order
  const seen = new Set();
  return parts.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).join('; ');
}

function fmtKgIt(n) {
  return String(n).replace('.', ',');
}

function loadData() {
  if (!existsSync(jsonPath)) {
    throw new Error(`Missing ${jsonPath}. Run: node scripts/build-data.mjs`);
  }
  return JSON.parse(readFileSync(jsonPath, 'utf8'));
}

function rowsFromData(data) {
  const rows = [];
  const usedNames = new Map();
  const skipped = [];

  const testsByDate = new Map();
  for (const t of data.test1RM || []) {
    if (!testsByDate.has(t.data)) testsByDate.set(t.data, []);
    testsByDate.get(t.data).push(t);
  }

  for (const sess of data.sessioni || []) {
    const sets = [...(sess.serie || [])];
    const tests = testsByDate.get(sess.data) || [];
    for (const t of tests) {
      sets.push({
        esercizio: t.esercizio,
        variante: '',
        kg: t.kg,
        unita: '',
        reps: 1,
        note: '1RM test',
      });
    }
    if (!sets.length) {
      if ((sess.corse || []).length) skipped.push(`${sess.data}: corsa only, skipped`);
      else skipped.push(`${sess.data}: no sets, skipped`);
      continue;
    }

    const date = `${sess.data} 18:00:00`;
    const name = workoutName(sess.etichetta);
    const duration = '1h';
    const workoutNotes = '';
    const orderByExercise = new Map();

    for (const se of sets) {
      const exercise = mapExercise(se);
      const order = (orderByExercise.get(exercise) || 0) + 1;
      orderByExercise.set(exercise, order);
      usedNames.set(se.esercizio, exercise);
      rows.push({
        date,
        name,
        duration,
        exercise,
        setOrder: order,
        weight: weightKg(se),
        reps: se.reps,
        distance: 0,
        seconds: 0,
        notes: setNotes(se),
        workoutNotes,
        rpe: '',
        _src: { data: sess.data, esercizio: se.esercizio, kg: se.kg, unita: se.unita, reps: se.reps },
      });
    }
  }

  return { rows, usedNames, skipped };
}

function toCsv(rows) {
  const lines = [HEADERS.join(',')];
  for (const r of rows) {
    lines.push([
      csvField(r.date),
      csvField(r.name, true),
      csvField(r.duration),
      csvField(r.exercise, true),
      csvField(r.setOrder),
      csvField(fmtWeight(r.weight)),
      csvField(r.reps),
      csvField(r.distance),
      csvField(r.seconds),
      csvField(r.notes, r.notes.includes(',') || r.notes.includes(';')),
      csvField(r.workoutNotes),
      csvField(r.rpe),
    ].join(','));
  }
  return lines.join('\n') + '\n';
}

const data = loadData();
const { rows, usedNames, skipped } = rowsFromData(data);
writeFileSync(outPath, toCsv(rows), 'utf8');

const workouts = new Map();
for (const r of rows) {
  workouts.set(r.date, r.name);
}
console.log(`OK: ${workouts.size} allenamenti, ${rows.length} serie -> ${outPath}`);
console.log('Nomi Hevy:');
for (const [from, to] of [...usedNames.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  ${from} -> ${to}`);
}
if (skipped.length) {
  console.log('Saltati:');
  for (const s of skipped) console.log(`  ${s}`);
}
