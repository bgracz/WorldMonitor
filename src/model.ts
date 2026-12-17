export const categories = {
  geo: ['Geopolityka','#a5a1ff'], conflict: ['Konflikty','#ff7883'], earthquake: ['Trzęsienia','#ffb768'],
  fire: ['Pożary','#ff895d'], flood: ['Powodzie','#57abff'], volcano: ['Wulkany','#e591ff'],
  disaster: ['Katastrofy','#fcd375'], storm: ['Pogoda ekstremalna','#64d9da'], world: ['Świat','#81b0df'],
  europe: ['Europa','#8c9bef'], poland: ['Polska','#f197b3'], economy: ['Gospodarka','#75d5ad'],
  tech: ['Technologia','#77c1f3'], ai: ['AI','#bba7f6'], science: ['Nauka','#aed878'], security: ['Bezpieczeństwo','#f3ac7f'], politics:['Polityka','#d1b4ff'],
  finance:['Finanse','#9edf93'], energy:['Energetyka','#f7d185'], climate:['Klimat','#8ccfa8'],
  aviation:['Lotnictwo','#91d6f7'], maritime:['Transport morski','#5cb7f0'], transport:['Transport','#81bce5'],
  trade:['Handel','#aedec0'], cyber:['Cyberbezpieczeństwo','#ef9cad'], health:['Zdrowie','#e1b5b4'],
  space:['Przestrzeń kosmiczna','#b5a3f6'], tsunami:['Tsunami','#48c6ee'], warning:['Alerty meteo','#ecae69'],
  temperature:['Ekstremalne temperatury','#ec8b79'], advisory:['Ostrzeżenia podróżne','#e9c68a'],
  humanitarian:['Pomoc humanitarna','#bfc1ed'], cyclone:['Cyklony tropikalne','#6ed5e3'],
  drought:['Susze','#e6bd77'], landslide:['Osuwiska','#d39569'], snow:['Śnieg i lód','#a3eaf7'],
} as const;
export type Category = keyof typeof categories;
export type EventItem = {
  key:string; source:string; ts:number; cat:Category; title:string; url:string; summary:string;
  location:string; lat:number|null; lon:number|null; accuracy:string; detail:string; high:number; country:string; region:string; publisher:string; language:string; verification:string; sourceCount:number;
};
export type Source = {attempts?:number;successes?:number;elapsed?:number;id:string; name:string; last:number|null; count:number; error:string|null; state:'pending'|'error'|'stale'|'ok'|'disabled'; kind?:string; interval:number; provider?:string; country?:string; region?:string; cat?:string};
export type Freshness={state:string;at:number|null;fetched:number|null;cadence:number;policy:string};
export type LiveMarket={symbol:string;source:string;ts?:number;value?:number;freshness:Freshness};
export type Market = {symbol:string; source:string; ts:number; value:number; fetched?:number; freshness?:Freshness; change:number|null; stale:boolean; history:{ts:number;value:number}[]};
export type Dashboard = {
  counts:{n:number;high:number}; previous:number; categories:{cat:Category;n:number}[]; regions:{location:string;n:number}[];
  hourly:{hour:number;n:number}[]; daily:{day:number;n:number;high:number}[]; markets:Market[]; status:Source[];
  liveMarkets?:LiveMarket[]; command?:{alerts:number;ai:string;knowledge:string};
  busy:boolean; lastManual:number; retention:number; diskLow:boolean; version:string;
};
export const layers:Category[]=['geo','conflict','earthquake','fire','flood','volcano','disaster','storm'];
export const sections = {
  news:['world','europe','poland','geo','economy','tech','security','science','ai','conflict','politics','finance','energy','climate','health','transport','maritime','trade','humanitarian','space','cyber','advisory'],
  geo:['geo','conflict','security','advisory','politics','humanitarian'],
  natural:['aviation','earthquake','fire','flood','volcano','disaster','storm','tsunami','warning','temperature','cyclone','drought','landslide','snow'],
  tech:['tech','ai','science','security','cyber','space'],
  cyber:['cyber','security'],
  energy:['energy','economy','trade'],
  all:Object.keys(categories)
} satisfies Record<string,string[]>;
export const periods = [[1,'1 h'],[6,'6 h'],[24,'24 h'],[72,'72 h'],[168,'7 dni'],[720,'30 dni'],[2160,'90 dni']] as const;
export const number = new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2});
export const clock = new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit'});
export const stamp = new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
export const day = new Intl.DateTimeFormat('pl-PL',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
export const palette = (cat:Category) => categories[cat]||[cat,'#8baabc'];
export async function api<T>(url:string, signal?:AbortSignal, body?:object):Promise<T> {
  const request = body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {};
  const res=await fetch(url,{...request,signal});
  if (!res.ok) {
    if (res.status===401 && url!=='/api/login') window.dispatchEvent(new Event('gp-expired'));
    const info=await res.json().catch(()=>({}));
    throw new Error(info.error||'Błąd połączenia ('+res.status+')');
  }
  return res.json();
}
