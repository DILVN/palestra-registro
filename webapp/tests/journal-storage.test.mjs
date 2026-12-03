import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendEntry,mergeJournal,readEntries,STORAGE_KEY} from '../src/journal-storage.js';
const base=JSON.parse(readFileSync(new URL('../src/data/registro.json',import.meta.url)));
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
test('adds a same-day session and weight without changing original records or notes',()=>{
 const before=JSON.stringify(base),last=base.sessioni.at(-1),entries=[{id:'one',type:'workout',value:{data:last.data,etichetta:'Pull',serie:[{esercizio:'Lat machine',kg:42.5,reps:8,unita:'totali',variante:'',note:'Nuova nota'}],corse:[],altro:['Nota sessione']}},{id:'two',type:'weight',value:{data:last.data,kg:68.75,nota:'Nota peso'}}];
 const merged=mergeJournal(base,entries);
 assert.equal(JSON.stringify(base),before);
 for(const session of base.sessioni){const target=merged.sessioni.find(s=>s.data===session.data);assert.deepEqual(target.serie.slice(0,session.serie.length),session.serie);assert.deepEqual(target.altro.slice(0,session.altro.length),session.altro);assert.deepEqual(target.corse,session.corse);}
 assert.deepEqual(merged.pesi.filter(p=>p.nota!=='Nota peso'),base.pesi);
 for(const key of ['test1RM','misure','obiettivi'])assert.deepEqual(merged[key],base[key]);
 assert.equal(merged.sessioni.at(-1).serie.at(-1).note,'Nuova nota');
});
test('persists and deduplicates entries, retaining writes from another tab',()=>{
 const s=storage(),one={id:'a',type:'weight',value:{data:'2026-12-03',kg:68.5}};
 appendEntry(s,one);appendEntry(s,one);appendEntry(s,{...one,id:'b'});
 assert.equal(readEntries(s).length,2);
});
test('malformed local data is never overwritten',()=>{
 const s=storage();s.setItem(STORAGE_KEY,'{broken');assert.throws(()=>appendEntry(s,{id:'a'}));assert.equal(s.getItem(STORAGE_KEY),'{broken');
});
test('storage failures propagate instead of falsely confirming a save',()=>{
 assert.throws(()=>appendEntry({getItem:()=>null,setItem:()=>{throw Error('quota')}},{id:'a',type:'weight',value:{kg:68}}));
});
