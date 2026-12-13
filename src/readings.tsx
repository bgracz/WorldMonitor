import {useId} from 'react';
import {number,stamp,type Freshness,type Market} from './model';

const tone:Record<string,string>={
  'aktualne':'good','rynek zamknięty':'neutral','oczekiwanie na publikację':'neutral',
  'opóźnione':'warn','nieaktualne':'warn','błąd źródła':'bad','brak dostępu':'neutral'
};
export function Fresh({value,period=false}:{value?:Freshness;period?:boolean}){
  if(!value)return null;
  const cadence=value.cadence/60_000;
  const interval=cadence>=1440?number.format(cadence/1440)+' dni':cadence>=60?number.format(cadence/60)+' h':cadence+' min';
  return <span className={'reading-status '+tone[value.state]}
    title={['Pomiar '+(value.at?period?new Date(value.at).toISOString().slice(0,10):stamp.format(value.at):'—'),
      'Udane pobranie '+(value.fetched?stamp.format(value.fetched):'—'),'Rytm danych '+interval].join(' · ')}>
    <i aria-hidden="true"/>{value.state}
  </span>;
}
export function TraceChart({rows,unit,label}:{rows:Market['history'];unit?:string;label:string}){
  const id=useId();
  if(rows.length<2)return <p className="empty">Za mało pomiarów do wykresu.</p>;
  const points=rows.filter((_,i)=>i===0||i===rows.length-1||i%Math.max(1,Math.ceil(rows.length/140))===0);
  const low=Math.min(...rows.map(p=>p.value)),high=Math.max(...rows.map(p=>p.value));
  const first=rows[0].ts,last=rows.at(-1)!.ts;
  const x=(t:number)=>45+(t-first)*311/(last-first||1);
  const y=(n:number)=>92-(n-low)*76/(high-low||1);
  return <figure className="reading-chart" aria-labelledby={id}>
    <svg viewBox="0 0 360 110" role="img" aria-label={'Historia · '+label}>
      {[low,(low+high)/2,high].filter((v,i,a)=>a.indexOf(v)===i).map(n=><g key={n}><line x1="45" x2="356" y1={y(n)} y2={y(n)}/><text x="0" y={y(n)+3}>{number.format(n)}</text></g>)}
      <polyline points={points.map(p=>x(p.ts)+','+y(p.value)).join(' ')}/>
      {points.map(p=><circle key={p.ts} cx={x(p.ts)} cy={y(p.value)} r="3"><title>{stamp.format(p.ts)} · {number.format(p.value)} {unit}</title></circle>)}
    </svg>
    <figcaption id={id}><span>{new Date(first).toLocaleDateString('pl-PL')}</span><span>{number.format(low)}–{number.format(high)} {unit}</span><span>{new Date(last).toLocaleDateString('pl-PL')}</span></figcaption>
  </figure>;
}
