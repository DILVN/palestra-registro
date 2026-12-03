// A read-only view: never convert or rewrite the recorded loads.
const units = new Set(['totali', 'per lato', 'per manubrio', 'per braccio']);
const normalize = value => String(value || '').trim().toLocaleLowerCase('it-IT');
export function strengthIndex(journal) {
  const groups = new Map();
  let excluded = 0;
  for (const session of journal.sessioni || []) {
    for (const set of session.serie || []) {
      if (!units.has(set.unita) || !Number.isFinite(set.kg) || set.kg <= 0 || !Number.isInteger(set.reps) || set.reps < 1 || set.reps > 12 || /non sicuro|incerto|non ricordo/i.test(set.note || '')) { excluded++; continue; }
      const key = JSON.stringify([normalize(set.esercizio), normalize(set.variante), set.unita]);
      if (!groups.has(key)) groups.set(key, {key, name:set.esercizio, variant:set.variante, unit:set.unita, days:new Map()});
      const group = groups.get(key);
      // Single reps are direct observations; other sets use the Epley proxy.
      const estimate = set.kg * (set.reps === 1 ? 1 : 1 + set.reps / 30);
      const previous = group.days.get(session.data);
      if (!previous || estimate > previous.estimate) group.days.set(session.data, {date:session.data, kg:set.kg, reps:set.reps, note:set.note, estimate});
    }
  }
  const rows = [...groups.values()].map(({days,...group}) => {
    const ordered = [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
    const first = ordered[0], last = ordered.at(-1);
    return {...group, first, last, sessions:ordered.length, ratio:ordered.length > 1 ? last.estimate / first.estimate : null};
  }).sort((a,b)=>a.name.localeCompare(b.name,'it'));
  const comparable = rows.filter(row=>row.ratio !== null);
  const ratio = comparable.length ? Math.exp(comparable.reduce((sum,row)=>sum+Math.log(row.ratio),0)/comparable.length) : null;
  return {rows, comparable:comparable.length, excluded, percent:ratio===null?null:(ratio-1)*100};
}
