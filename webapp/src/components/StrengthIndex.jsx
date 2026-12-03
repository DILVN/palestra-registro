import { strengthIndex } from '../strength-index';
const percent = value => `${value > 0 ? '+' : ''}${value.toLocaleString('it-IT',{maximumFractionDigits:1})}%`;
const date = value => new Date(`${value}T12:00:00`).toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'});
const setLabel = set => `${set.kg.toLocaleString('it-IT')} kg × ${set.reps}`;
export default function StrengthIndex({journal}) {
  const index = strengthIndex(journal);
  return <section className="card strength-index" aria-labelledby="strength-title">
    <p className="occhiello">Progressi personali</p>
    <h2 id="strength-title">Indice di forza</h2>
    <p className="strength-value">{index.percent===null?'—':percent(index.percent)}</p>
    <p className="strength-caption">{index.comparable ? `Ultima seduta rispetto alla prima, per ${index.comparable} esercizi e varianti confrontabili.` : 'Servono almeno due date con lo stesso esercizio, variante e unità di carico.'}</p>
    <p className="nota">Una stima dalle serie registrate. Fare più serie aumenta il volume, non questo indice.</p>
    <details><summary>Come viene calcolato</summary>
      <p>Per ogni esercizio, variante e unità teniamo la migliore serie di ogni giorno. Usiamo solo carichi espliciti e serie da 1 a 12 ripetizioni: carico × (1 + ripetizioni / 30); una singola ripetizione usa il carico registrato.</p>
      <p>Confrontiamo l’ultima data con la prima disponibile per ciascuna combinazione. La media geometrica dei rapporti dà la percentuale complessiva: ogni combinazione pesa uguale. Non è un massimale misurato né una variazione settimanale.</p>
      <p>Corpo libero, aiuto, unità non dichiarate e serie non idonee restano nello storico e fuori da questo calcolo ({index.excluded} serie). Le varianti scritte solo nelle note non vengono riconosciute automaticamente: verifica le note del confronto.</p>
      <p>Gli esercizi con una sola data attendono un confronto. La composizione dell’indice cambia quando si aggiungono esercizi confrontabili; le date possono essere diverse o lontane nel tempo.</p>
    </details>
    <details><summary>Esplora i confronti · {index.comparable}</summary>
      <ul className="strength-list">{index.rows.map(row=><li key={row.key}>
        <div className="strength-row"><strong>{row.name}</strong><span>{row.ratio===null?'In attesa':percent((row.ratio-1)*100)}</span></div>
        <p>{[row.variant,`kg ${row.unit}`].filter(Boolean).join(' · ')}</p>
        <p>{date(row.first.date)} · {setLabel(row.first)}{row.first.note&&` · ${row.first.note}`}</p>
        {row.ratio!==null&&<p>{date(row.last.date)} · {setLabel(row.last)}{row.last.note&&` · ${row.last.note}`}</p>}
      </li>)}</ul>
      {!index.rows.length&&<p>Nessun carico confrontabile. Continua a registrare carico, ripetizioni, unità e variante.</p>}
    </details>
  </section>;
}
