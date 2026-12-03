import { useEffect, useRef, useState } from 'react';
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Rome'}).format(new Date());
const emptySet = () => ({esercizio:'',variante:'',kg:'',reps:'8',unita:'',note:''});
const number = value => Number(String(value).replace(',', '.'));
export default function EntrySheet({onClose,onSave,names}) {
  const dialog=useRef(null);
  const [type,setType]=useState('workout');
  const [date,setDate]=useState(today);
  const [kind,setKind]=useState('Full body');
  const [sets,setSets]=useState([emptySet()]);
  const [weight,setWeight]=useState('');
  const [note,setNote]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    const previous=document.activeElement, overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';dialog.current.showModal();
    return ()=>{document.body.style.overflow=overflow;previous?.focus()};
  },[]);
  const update=(index,key,value)=>setSets(old=>old.map((s,i)=>i===index?{...s,[key]:value}:s));
  function submit(e) {
    e.preventDefault();setError('');
    if(!date || date>today()) {setError('Scegli una data valida, fino a oggi.');return;}
    let value;
    if(type==='weight') {
      const kg=number(weight);
      if(!weight.trim() || !Number.isFinite(kg) || kg<=0 || kg>500) {setError('Inserisci un peso corporeo valido.');return;}
      value={data:date,kg,nota:note.trim()};
    } else {
      if(sets.some(s=>!s.esercizio.trim() || (s.unita!=='corpo libero' && (!s.kg.trim() || !Number.isFinite(number(s.kg)) || number(s.kg)<0)) || !Number.isInteger(number(s.reps)) || number(s.reps)<1 || number(s.reps)>1000)) {
        setError('Completa esercizio, carico e ripetizioni per ogni serie.');return;
      }
      value={data:date,etichetta:kind,corse:[],altro:note.trim()?[note.trim()]:[],serie:sets.map(s=>({...s,esercizio:s.esercizio.trim(),kg:s.unita==='corpo libero'?0:number(s.kg),reps:number(s.reps),variante:s.variante.trim(),note:s.note.trim()}))};
    }
    try {onSave({id:crypto.randomUUID(),type,value});} catch {setError('Salvataggio non riuscito. I dati precedenti sono intatti; mantieni aperto questo modulo e riprova.');}
  }
  return <dialog ref={dialog} className="entry-sheet" onCancel={e=>{e.preventDefault();onClose()}} aria-labelledby="entry-title">
    <div className="sheet-handle"/><header className="sheet-header"><h2 id="entry-title">Nuova registrazione</h2><button type="button" className="sheet-close" aria-label="Chiudi" onClick={onClose}>×</button></header>
    <form onSubmit={submit}>
      <div className="entry-tabs" role="group" aria-label="Tipo di registrazione">{[['workout','Allenamento'],['weight','Peso corporeo']].map(([id,label])=><button type="button" key={id} aria-pressed={type===id} onClick={()=>setType(id)}>{label}</button>)}</div>
      <label className="field">Data<input required type="date" value={date} max={today()} onChange={e=>setDate(e.target.value)}/></label>
      {type==='weight'?<label className="field weight-entry">Peso <span>kg</span><input autoComplete="off" inputMode="decimal" placeholder="68,5" value={weight} onChange={e=>setWeight(e.target.value)}/></label>:<>
        <label className="field">Sessione<select value={kind} onChange={e=>setKind(e.target.value)}>{['Full body','Push','Pull','Legs','Altro'].map(k=><option key={k}>{k}</option>)}</select></label>
        <datalist id="exercise-names">{names.map(n=><option key={n} value={n}/>)}</datalist>
        {sets.map((s,i)=><fieldset className="set-editor" key={i}><legend>Serie {i+1}</legend>
          <label className="field">Esercizio<input list="exercise-names" required value={s.esercizio} onChange={e=>update(i,'esercizio',e.target.value)} placeholder="Cerca o scrivi un esercizio"/></label>
          <label className="field">Variante<input value={s.variante} onChange={e=>update(i,'variante',e.target.value)} placeholder="Es. 60°, presa neutra, macchina…"/></label>
          <div className="set-numbers"><label className="field">Carico · kg<input aria-label={`Carico serie ${i+1}`} inputMode="decimal" disabled={s.unita==='corpo libero'} value={s.unita==='corpo libero'?'0':s.kg} onChange={e=>update(i,'kg',e.target.value)} placeholder="0"/></label><label className="field">Ripetizioni<input aria-label={`Ripetizioni serie ${i+1}`} inputMode="numeric" value={s.reps} onChange={e=>update(i,'reps',e.target.value)}/></label></div>
          <label className="field">Unità<select aria-label={`Unità serie ${i+1}`} value={s.unita} onChange={e=>update(i,'unita',e.target.value)}>{[['','Non specificata (kg)'],['totali','Totali'],['per lato','Per lato'],['per manubrio','Per manubrio'],['per braccio','Per braccio'],['corpo libero','Corpo libero'],['aiuto','Contrappeso / aiuto']].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          <label className="field">Nota della serie<input value={s.note} onChange={e=>update(i,'note',e.target.value)} placeholder="Presa, variante, sensazioni…"/></label>
          {sets.length>1&&<button type="button" className="remove-set" onClick={()=>setSets(old=>old.filter((_,k)=>k!==i))}>Rimuovi questa serie dalla bozza</button>}
        </fieldset>)}
        <button type="button" className="secondary-action" onClick={()=>setSets(old=>[...old,{...old.at(-1)}])}>＋ Aggiungi serie</button>
      </>}
      <label className="field">Note<textarea value={note} onChange={e=>setNote(e.target.value)} rows="3" placeholder="Come è andata?"/></label>
      <p className="storage-hint">Salvato su questo dispositivo. Esporta una copia per conservare i nuovi inserimenti anche altrove.</p>
      {error&&<p role="alert" className="entry-error">{error}</p>}
      <button className="save-entry" type="submit">Salva {type==='weight'?'peso':'allenamento'}</button>
    </form>
  </dialog>;
}
