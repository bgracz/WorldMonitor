import {evidenceFromPacket,reasoningPacket} from './packet.mjs';

const questions={
  morning:'Co zmieniło się od wieczornego raportu? Wybierz zmiany i anomalie do dzisiejszej obserwacji.',
  evening:'Jakie zmiany dnia mają poparcie w danych? Oceń powiązania i otwarte obszary obserwacji.',
  weekly:'Co zmieniło się względem wcześniejszego tygodnia? Wybierz porównanie okresów, trend, odchylenia i luki.'
};

export function briefingPacket(db,spec,statisticalEvidence=false) {
  const cutoff=spec.end;
  const question=questions[spec.scope]??questions.morning;
  const topics=spec.sections?.group??[];
  const selected=new Map();
  for(const g of topics){
    if(selected.size>=5)break;
    if(!selected.has(g.cat))selected.set(g.cat,g);
  }
  const packet=reasoningPacket(db,{groups:[...selected.values()],question,cutoff,overview:true,weekly:spec.scope==='weekly',statisticalEvidence});
  const evidence=evidenceFromPacket(packet).map(e=>({...e,id:e.fact.id}));
  const comparison=spec.sections?.comparison;
  const sessionQuestion=comparison?.end?
    question+' Poprzedni raport kończy się '+new Date(comparison.end).toISOString().slice(0,10)+'.':question;
  return {...spec,packet,job:{...spec.job,payload:{...spec.job.payload,question:sessionQuestion}},
    evidence:[...spec.evidence,...evidence],
    sections:{...spec.sections,version:'brief-2',reasoning:{version:packet.version,cutoff,
      changes:packet.changes,historical:packet.historical,links:packet.links,issues:packet.issues,gaps:packet.gaps,
      associations:statisticalEvidence?packet.associations:null,
      statistical:evidence.filter(e=>e.fact.comparison).map(e=>({ref:e.id,label:e.title,unit:e.fact.unit,
        period:e.fact.period,periodEnd:e.fact.periodEnd,value:e.fact.value,change:e.fact.comparison.change,
        previous:e.fact.comparison.previous,baseline:e.fact.comparison.baseline,anomaly:e.fact.comparison.anomaly,
        qualification:e.fact.qualification})),question:sessionQuestion}}};
}
