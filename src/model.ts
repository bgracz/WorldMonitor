export const categories = {
  geo: ['Geopolityka','#a5a1ff'], conflict: ['Konflikty','#ff7883'], earthquake: ['Trzęsienia','#ffb768'],
  fire: ['Pożary','#ff895d'], flood: ['Powodzie','#57abff'], volcano: ['Wulkany','#e591ff'],
  disaster: ['Katastrofy','#fcd375'], storm: ['Pogoda ekstremalna','#64d9da'], world: ['Świat','#81b0df'],
  europe: ['Europa','#8c9bef'], poland: ['Polska','#f197b3'], economy: ['Gospodarka','#75d5ad'],
  tech: ['Technologia','#77c1f3'], ai: ['AI','#bba7f6'], science: ['Nauka','#aed878'], security: ['Bezpieczeństwo','#f3ac7f'],
} as const;
export type Category = keyof typeof categories;
export type EventItem = {
  key:string; source:string; ts:number; cat:Category; title:string; url:string; summary:string;
  location:string; lat:number|null; lon:number|null; accuracy:string; detail:string; high:number;
};
export type Source = {id:string; name:string; last:number|null; count:number; error:string|null; state:'pending'|'error'|'stale'|'ok'};
export type Market = {symbol:string; source:string; ts:number; value:number; change:number|null; stale:boolean; history:{ts:number;value:number}[]};
export type Dashboard = {
  counts:{n:number;high:number}; previous:number; categories:{cat:Category;n:number}[]; regions:{location:string;n:number}[];
  hourly:{hour:number;n:number}[]; daily:{day:number;n:number;high:number}[]; markets:Market[]; status:Source[];
  busy:boolean; lastManual:number; retention:number; diskLow:boolean; version:string;
};
export const layers:Category[]=['geo','conflict','earthquake','fire','flood','volcano','disaster','storm'];
export const sections = {
  news:['world','europe','poland','geo','economy','tech','security','science','ai','conflict'],
  geo:['geo','conflict','security'],
  natural:['earthquake','fire','flood','volcano','disaster','storm'],
  tech:['tech','ai','science','security'],
  all:Object.keys(categories)
} satisfies Record<string,string[]>;
export const periods = [[1,'1 h'],[6,'6 h'],[24,'24 h'],[72,'72 h'],[168,'7 dni'],[720,'30 dni']] as const;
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
