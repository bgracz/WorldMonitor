import {createHash} from 'node:crypto';
import {fiscalFields,fiscalJob,point} from '../data/public.mjs';

export const DAY=86_400_000;
export const STAT_VERSION='statistics-v1';
export const dimensions=['target','source','metric','unit','currency','frequency'];
export const seriesId=s=>'series:'+createHash('sha256').update(JSON.stringify(dimensions.map(k=>s[k]??null))).digest('hex').slice(0,32);

export function intelligenceFlags(env=process.env) {
  const statistics=env.GP_STATISTICS==='1';
  const reasoning=statistics&&env.GP_REASONING==='1';
  const evidence=reasoning&&env.GP_STRUCTURED_EVIDENCE==='1';
  const dynamicCatalog=statistics&&env.GP_DYNAMIC_STATISTICS==='1';
  const advanced=dynamicCatalog&&env.GP_ADVANCED_STATISTICS==='1';
  const prospective=advanced;
  const studyProfile=env.GP_STATISTICAL_PROFILE==='STANDARD'?'STANDARD':'LONG-TERM';
  // This release records holdout results in observation mode only.
  const publication=false;
  return {statistics,reasoning,evidence,dynamicCatalog,advanced,prospective,studyProfile,publication,
    statisticalEvidence:publication&&evidence&&env.GP_AI_STATISTICAL_EVIDENCE==='1',
    eventStudy:dynamicCatalog&&env.GP_EVENT_STUDIES==='1',
    briefing:evidence&&env.GP_BRIEFING_V031==='1'};
}

// Provider identifiers, presentation labels and duration policies are separate.
const entry=(target,source,metric,unit,currency,frequency,calendar,freshDays)=>({
  target,source,metric,unit,currency,frequency,calendar,freshDays
});
const fx=(base,source)=>entry('nbp:'+base+'/PLN',source,'fx-fixing','PLN/'+base,'PLN','daily','weekday',7);
const index=(target,source)=>entry('fred:'+target,source,'index','index-point',null,'daily','weekday',7);
const oil=(target,source)=>entry('fred:'+target,source,'spot-price','USD/bbl','USD','daily','weekday',12);
const dx=(id,source,metric,unit,frequency,freshDays,currency=null)=>entry(
  'dx:'+id,source,metric,unit,currency,frequency,frequency,freshDays);
const fiscalSeries=Object.entries(fiscalFields).map(([field,metric])=>{
  const observation=point(fiscalJob,'2000-01-03',metric,0,'USD','US',{field,valuation:'nominal'},'official');
  return entry(observation.entity.id,fiscalJob.source,metric,observation.unit,observation.currency,'daily','weekday',8);
});

export const catalog=[
  fx('EUR','nbp-eur'),fx('USD','nbp-usd'),fx('CHF','nbp-chf'),
  index('SP500','fred-sp'),index('DJIA','f-djia'),index('NASDAQCOM','fred-nasdaq'),
  oil('DCOILBRENTEU','fred-brent'),oil('DCOILWTICO','f-dcoilwtico'),
  dx('25f91d6727f93ac70ae0fbb0759c581f','EIA','Ropa komercyjna','MBBL','weekly',21),
  dx('379c19ea4991b7e27510c7c59103ef53','EIA','Wykorzystanie rafinerii','%','weekly',21),
  dx('06d0adc0298982247f5265f4faedfa9d','GIE AGSI','AGSI gasInStorage','TWh','daily',8),
  dx('f4ebff786e70bdec38d45a3034ed7432','GIE ALSI','ALSI dtmi.lng','10³ m³/d','daily',8),
  dx('58c7f41ffcc772c8ba2346d657b14d91','IMF PortWatch','n_total','tranzyty','daily',16),
  dx('16a799380b2d0f929cb74aad2fd18ef3','IMF PortWatch','n_tanker','tranzyty','daily',16),
  dx('24be1e1c788cde1539b5ff102848b7a1','Eurostat','HICP r/r','%','monthly',65),
  dx('debf051561f253c6dda4b4e159271e98','NY Fed','GSCPI','σ','monthly',65),
  dx('03126012a5fecaac80c997c9a3ec37e2','UN Comtrade','M H6 27 → partner 0','USD','monthly',120,'USD'),
  ...fiscalSeries
].map(s=>Object.freeze({...s,id:seriesId(s)}));

export const frequency={
  daily:{window:30,min:30,compare:5},
  weekly:{window:26,min:26,compare:4},
  monthly:{window:18,min:18,compare:3},
  quarterly:{window:12,min:12,compare:4}
};
