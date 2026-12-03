// Imported history stays immutable. Browser entries live in a separate namespace.
export const STORAGE_KEY = 'palestra-registro:entries:v1';
export function readEntries(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const data = JSON.parse(raw);
  if (!Array.isArray(data) || data.some(e => !e.id || !['workout', 'weight'].includes(e.type) || !e.value)) {
    throw new Error('Dati locali non riconosciuti. Non sono stati modificati.');
  }
  return data;
}
export function appendEntry(storage, entry) {
  const entries = readEntries(storage);
  if (!entries.some(e => e.id === entry.id)) entries.push(entry);
  storage.setItem(STORAGE_KEY, JSON.stringify(entries));
  return entries;
}
export function mergeJournal(base, entries) {
  const result = structuredClone(base);
  for (const entry of entries) {
    const value = structuredClone(entry.value);
    if (entry.type === 'weight') (result.pesi ||= []).push(value);
    else {
      const existing = result.sessioni.find(s => s.data === value.data);
      if (existing) {
        existing.serie.push(...value.serie);
        existing.corse.push(...value.corse);
        existing.altro.push(...value.altro);
        if (value.etichetta) existing.altro.push(value.etichetta);
      } else result.sessioni.push(value);
    }
  }
  result.sessioni.sort((a,b)=>a.data.localeCompare(b.data));
  result.pesi?.sort((a,b)=>a.data.localeCompare(b.data));
  return result;
}
