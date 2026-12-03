import test from 'node:test';
import assert from 'node:assert/strict';
import {strengthIndex} from '../src/strength-index.js';
const set=(kg,extra={})=>({esercizio:'Panca',variante:'',kg,reps:5,unita:'totali',note:'',...extra});
const day=(data,...serie)=>({data,serie});
test('index compares best sets, not volume, and leaves source untouched',()=>{
 const journal={sessioni:[day('2026-01-01',set(20)),day('2026-02-01',set(25),set(25),set(10))]};
 const before=structuredClone(journal);
 assert.ok(Math.abs(strengthIndex(journal).percent-25)<1e-8);
 assert.deepEqual(journal,before);
 journal.sessioni[1].serie.push(set(25));
 assert.ok(Math.abs(strengthIndex(journal).percent-25)<1e-8);
});
test('units and variants never cross and multiple sessions on same day are one observation',()=>{
 const index=strengthIndex({sessioni:[day('2026-01-01',set(20)),day('2026-01-01',set(30)),day('2026-02-01',set(40,{unita:'per lato'}),set(30,{variante:'60°'}))]});
 assert.equal(index.percent,null);assert.equal(index.rows.length,3);
});
test('assistance, bodyweight, unspecified and invalid loads do not inflate index',()=>{
 const index=strengthIndex({sessioni:[day('2026-01-01',set(20,{unita:'aiuto'}),set(0,{unita:'corpo libero'}),set(20,{unita:''}),set(20,{reps:13}),set(20,{note:'non sicuro se totale o per lato'}),set(NaN))]});
 assert.equal(index.percent,null);assert.equal(index.excluded,6);
});
test('latest rather than all-time record, chronological baseline and equal geometric weighting',()=>{
 const index=strengthIndex({sessioni:[day('2026-03-01',set(10),set(40,{esercizio:'Rematore'})),day('2026-01-01',set(20),set(20,{esercizio:'Rematore'})),day('2026-02-01',set(50))]});
 assert.equal(index.comparable,2);assert.ok(Math.abs(index.percent)<1e-8);
 assert.equal(index.rows[0].first.date,'2026-01-01');
});
test('empty journal is unavailable, not zero progress',()=>assert.equal(strengthIndex({sessioni:[]}).percent,null));
