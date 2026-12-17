import { palette, type Category } from './model';
import type { Feature, Geometry } from 'geojson';
export type View={bbox:string;zoom:number};
export type Layer={id:string;title:string;group:string;source:string;count?:number;color:string;zoom?:number;description?:string;kind:'event'|'static'|'snapshot'|'area'};
export type Country={code:string;name:string;region:string;center:number[]};
export type Catalog={layers:Omit<Layer,'kind'>[];providers:Record<string,[string,string,string]>;countries:Country[]};
export type LayerCount={id:string;n:number;updated:number;reason?:string};
export type ReferenceFeatures=Feature<Geometry,{name:string;country:string;detail:string;rank:number;value?:number;ts?:number;source?:string;url?:string}>[];
export type Snapshot={key?:string;title:string;country:string;ts:number;lat:number;lon:number;value:number;detail:string;url:string;bearing?:number;groupId?:string;eventKey?:string};
export type LayerData={features?:ReferenceFeatures;snapshots?:Snapshot[]};
const dynamic=(group:string,source:string,ids:Category[]):Layer[]=>ids.map(id=>({id,title:palette(id)[0],color:palette(id)[1],kind:'event',source,group}));
const snapshot=(id:string,title:string,group:string,source:string,color:string,description:string,zoom=.5):Layer=>({id,title,group,source,color,description,kind:'snapshot',zoom});
export const dynamicLayers:Layer[]=[
  snapshot('intel-events','Ważne zdarzenia · Intelligence','intel','GlobalPulse Intelligence','#bcafff','Wybrane grupy z punktami opisanymi przez źródło.'),
  snapshot('intel-alerts','Nieprzeczytane alerty analityczne','intel','GlobalPulse Intelligence','#ffb579','Priorytet z metadanych. Punkt pochodzi z wydarzenia źródłowego.'),
  ...dynamic('geo','UN News, FCDO, U.S. State Department',['geo','advisory']),
  ...dynamic('conflicts','Doniesienia geolokalizowane',['conflict','humanitarian']),
  {id:'conflict-areas',title:'Konflikty · obszary państw',group:'conflicts',source:'UCDP GED 26.1',color:'#e88179',kind:'area',
    description:'Zdarzenia udokumentowane w 2025 r. Granice państw jako jednostki agregacji.'},
  {id:'displacement',title:'Przesiedlenia wg kraju pochodzenia',group:'conflicts',source:'UNHCR',color:'#c6a5ff',kind:'area',
    description:'Roczny stan uchodźców, osób ubiegających się o azyl i przesiedleń wewnętrznych.'},
  ...dynamic('aviation','FAA NAS Status',['aviation']),
  ...dynamic('maritime','IMF PortWatch',['maritime']),
  ...dynamic('disasters','USGS / EMSC / EONET / GDACS / NOAA',['earthquake','fire','flood','volcano','disaster','storm','tsunami','warning','temperature','cyclone','drought','landslide','snow']),
  ...dynamic('cyber','IODA, CISA, NVD i raporty usług',['cyber']),
  ...dynamic('geography','WHO i raporty zdrowotne',['health']),
  ...dynamic('space','The Space Devs / NOAA SWPC',['space']),
  snapshot('flightdensity','Zagęszczenie lotów cywilnych','aviation','adsb.lol','#92cafa','Siatka 0,5° dla wybranych linii i sześciu węzłów, aktualizowana rotacyjnie.'),
  snapshot('port-activity','Ruch portowy · zawinięcia','maritime','IMF PortWatch','#68e5d7','Opublikowane dobowe zawinięcia statków. Kliknij port, aby zobaczyć podział floty.'),
  snapshot('chokepoints','Cieśniny · dobowe przepływy','maritime','IMF PortWatch','#75b8ff','Zagregowane przejścia statków z datą opublikowanego odczytu.'),
  snapshot('navigation-warnings','Ostrzeżenia nawigacyjne','maritime','NGA','#f3ce79','Aktywne ostrzeżenia z jednym jednoznacznym punktem geograficznym.'),
  snapshot('ais','Zagęszczenie statków cywilnych','maritime','Open Waters / Kystverket / Digitraffic','#8de5e0','Próbka wybranych stref w siatce 0,1°.',5),
  snapshot('temp','Temperatura · °C','climate','Open-Meteo','#ffab79','Próbki modelu dla wybranych miast.'),
  snapshot('rain','Opady · mm','climate','Open-Meteo','#62c1e7','Próbki modelu dla wybranych miast.'),
  snapshot('windfield','Wiatr · km/h','climate','Open-Meteo','#70dadd','Próbki modelu dla wybranych miast.'),
  snapshot('cloud','Zachmurzenie · %','climate','Open-Meteo','#bbd3e1','Próbki modelu dla wybranych miast.'),
  snapshot('pressure','Ciśnienie przy gruncie · hPa','climate','Open-Meteo','#b3acff','Próbki modelu dla wybranych miast.'),
  snapshot('pm25','PM2,5 · µg/m³','climate','Copernicus CAMS / Open-Meteo','#d7a1db','Model jakości powietrza dla wybranych miast.'),
  snapshot('space-next','Planowane starty cywilne','space','The Space Devs','#efb3ff','Harmonogram podany przez dostawcę, podlega zmianom.'),
  snapshot('iss','ISS · pozycja obliczona','space','CelesTrak','#b9acff','Pozycja obliczona z elementów orbitalnych.')
];
export const groupNames:Record<string,string>={geo:'Geopolityka i bezpieczeństwo',conflicts:'Konflikty i kryzysy',maritime:'Transport morski',
  aviation:'Lotnictwo',intel:'AI Intelligence',infrastructure:'Infrastruktura',energy:'Energetyka',climate:'Pogoda i klimat',disasters:'Katastrofy naturalne',
  cyber:'Cyberbezpieczeństwo',economy:'Gospodarka',space:'Przestrzeń kosmiczna',geography:'Pozostałe'};
export function referenceGroup(layer:Catalog['layers'][number]) {
  const groups:Record<string,string>={ports:'maritime',straits:'maritime',airports:'aviation',regional:'aviation',
    roads:'infrastructure',rails:'infrastructure',capitals:'economy',urban:'economy'};
  return groups[layer.id]||layer.group;
}
export const presets:Record<string,string[]> = {
  'Global Overview':['conflict-areas','earthquake','fire','flood','port-activity'],
  'Geopolitics':['conflict-areas','displacement','advisory','disputed','geo','conflict','humanitarian'],
  'Maritime':['port-activity','chokepoints','ports','straits','maritime','navigation-warnings'],
  'Aviation':['airports','regional','flightdensity','aviation'],
  'Infrastructure':['ports','airports','rails','roads','urban'],
  'Energy':['nuclear','gas','wind','solar','hydro','ports'],
  'Natural Disasters':['earthquake','fire','flood','tsunami','cyclone','warning'],
  'Climate':['temp','rain','windfield','pm25','glaciers'],
  'Cyber':['cyber','capitals'],
  'Economy':['capitals','urban','chokepoints','port-activity'],
  'Space':['space','space-next','iss']
};
export function saved<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem(key)||'null')??fallback;} catch {return fallback;}
}
