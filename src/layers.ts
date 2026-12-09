import { palette, type Category } from './model';
import type { Feature, Geometry } from 'geojson';
export type View={bbox:string;zoom:number};
export type Layer={id:string;title:string;group:string;source:string;count?:number;color:string;zoom?:number;kind:'event'|'static'|'snapshot'};
export type Country={code:string;name:string;region:string;center:number[]};
export type Catalog={layers:Omit<Layer,'kind'>[];providers:Record<string,[string,string,string]>;countries:Country[]};
export type LayerCount={id:string;n:number;updated:number};
export type ReferenceFeatures=Feature<Geometry,{name:string;country:string;detail:string;rank:number}>[];
export type Snapshot={title:string;country:string;ts:number;lat:number;lon:number;value:number;detail:string;url:string};
export type LayerData={features?:ReferenceFeatures;snapshots?:Snapshot[]};
const dynamic=(group:string,ids:Category[]):Layer[]=>ids.map(id=>({id,title:palette(id)[0],color:palette(id)[1],kind:'event',source:'Zdarzenia ze źródeł',group}));
const snapshot=(id:string,title:string,group:string,source:string,color:string):Layer=>({id,title,group,source,color,kind:'snapshot'});
export const dynamicLayers=[
  ...dynamic('geo',['geo','conflict','advisory','humanitarian']),
  ...dynamic('transport',['aviation','maritime']),
  ...dynamic('climate',['earthquake','fire','flood','volcano','disaster','storm','tsunami','warning','temperature','cyclone','drought','landslide','snow']),
  ...dynamic('cyber',['cyber','health']),
  ...dynamic('space',['space']),
  snapshot('flightdensity','Zagęszczenie lotów cywilnych','transport','adsb.lol','#92cafa'),
  snapshot('chokepoints','Cieśniny · dobowe przepływy','transport','IMF PortWatch','#68e5d7'),
  snapshot('temp','Temperatura · °C','climate','Open-Meteo','#ffab79'),
  snapshot('rain','Opady · mm','climate','Open-Meteo','#62c1e7'),
  snapshot('windfield','Wiatr · km/h','climate','Open-Meteo','#70dadd'),
  snapshot('cloud','Zachmurzenie · %','climate','Open-Meteo','#bbd3e1'),
  snapshot('pressure','Ciśnienie przy gruncie · hPa','climate','Open-Meteo','#b3acff'),
  snapshot('pm25','PM2,5 · µg/m³','climate','Copernicus CAMS / Open-Meteo','#d7a1db'),
  snapshot('space-next','Planowane starty cywilne','space','The Space Devs','#efb3ff'),
  snapshot('iss','ISS · pozycja obliczona','space','CelesTrak','#b9acff')
];
export const groupNames:Record<string,string>={geo:'Geopolityka i bezpieczeństwo',transport:'Transport i logistyka',energy:'Energetyka',climate:'Klimat i katastrofy',cyber:'Cyber i zdrowie',space:'Przestrzeń kosmiczna',geography:'Geografia'};
export const presets:Record<string,string[]> = {
  'Global Overview':['earthquake','fire','flood','advisory','ports'],
  'Geopolitics':['advisory','geo','conflict','disputed','humanitarian','capitals'],
  'Transport & Logistics':['airports','ports','flightdensity','chokepoints','aviation','rails'],
  'Energy & Infrastructure':['nuclear','gas','wind','solar','hydro','ports'],
  'Climate & Disasters':['earthquake','fire','flood','tsunami','cyclone','warning'],
  'Cyber & Technology':['cyber','capitals'],
  'Economy':['capitals','urban','chokepoints','ports'],
  'Space':['space','space-next','iss']
};
export function saved<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem(key)||'null')??fallback;} catch {return fallback;}
}
