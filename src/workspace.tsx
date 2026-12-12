import { createContext, useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Grip, X } from 'lucide-react';
import { saved } from './layers';

export const panels = {
  intelligence:'AI Intelligence Feed', monitor:'Strumień wydarzeń', markets:'Monitor gospodarczy', maritime:'Monitor morski',
  activity:'Aktywność globalna', energy:'Monitor energii i surowców', timeline:'Oś czasu',
  trade:'Handel i łańcuchy dostaw', sanctions:'Monitor sankcji',sources:'Centrum źródeł', live:'Transmisje informacyjne'
};
export type PanelId=keyof typeof panels;
export const panelOrder=Object.keys(panels) as PanelId[];
export const regions={
  'Świat':{point:[15,8] as [number,number],zoom:2},
  'Europa':{point:[51,14] as [number,number],zoom:4},
  'Polska':{point:[52,19] as [number,number],zoom:6},
  'Ameryka Północna':{point:[42,-99] as [number,number],zoom:3},
  'Ameryka Południowa':{point:[-15,-60] as [number,number],zoom:3},
  'Bliski Wschód':{point:[29,45] as [number,number],zoom:4},
  'Afryka':{point:[5,21] as [number,number],zoom:3},
  'Azja':{point:[34,92] as [number,number],zoom:3},
  'Oceania':{point:[-19,143] as [number,number],zoom:3}
};
export type Region=keyof typeof regions;
export const defaultMarkets=['S&P 500','Nasdaq Composite','Dow Jones','Brent USD','WTI USD','BTC/USD','EUR/PLN'];
export type Preferences={
  order:PanelId[]; hidden:PanelId[]; closed:PanelId[]; density:'Compact'|'Standard'|'Comfortable';
  region:Region; preset:string; markers:'cluster'|'priority'|'points'; markets:string[];
};
export const defaultPrefs:Preferences={order:panelOrder,hidden:[],closed:[],density:'Standard',region:'Świat',
  preset:'Global Overview',markers:'cluster',markets:defaultMarkets};
export function readPreferences():Preferences {
  const x={...defaultPrefs,...saved<Partial<Preferences>>('gp-workspace',{})};
  const order=x.order.filter(id=>panelOrder.includes(id));
  if(!order.includes('intelligence'))order.unshift('intelligence');
  return {...x,order:[...new Set([...order,...panelOrder])]};
}
const PanelContext=createContext<{id:PanelId; closed:boolean; toggle:()=>void; start:()=>void}|null>(null);
export function PanelControls() {
  const ctx=useContext(PanelContext);
  if (!ctx) return null;
  return <span className="work-panel-controls">
    <button className="drag-handle" type="button" draggable title={'Przeciągnij panel: '+panels[ctx.id]}
      aria-label={'Przeciągnij panel '+panels[ctx.id]} onDragStart={e=>{
        e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',ctx.id);ctx.start();
      }}><Grip size={14}/></button>
    <button type="button" aria-expanded={!ctx.closed} aria-label={(ctx.closed?'Rozwiń ':'Zwiń ')+panels[ctx.id]} onClick={ctx.toggle}>
      {ctx.closed?<ChevronDown size={16}/>:<ChevronUp size={16}/>}
    </button>
  </span>;
}
export function PanelHost({id,closed,toggle,onDrop,children}:{id:PanelId;closed:boolean;toggle:()=>void;onDrop:(from:PanelId,to:PanelId)=>void;children:ReactNode}) {
  const [target,setTarget]=useState(false);
  return <div className={'work-panel'+(target?' work-panel-target':'')} data-panel={id}
    onDragOver={e=>{if(e.dataTransfer.types.includes('text/plain')){e.preventDefault();e.dataTransfer.dropEffect='move';setTarget(true);}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setTarget(false);}}
    onDrop={e=>{e.preventDefault();setTarget(false);const from=e.dataTransfer.getData('text/plain') as PanelId;if(panelOrder.includes(from)&&from!==id)onDrop(from,id);}}>
    <PanelContext.Provider value={{id,closed,toggle,start:()=>setTarget(false)}}>
      {closed?<section className="panel"><div className="panel-title"><h2>{panels[id]}</h2><PanelControls/></div></section>:children}
    </PanelContext.Provider>
  </div>;
}
export function PreferencesMenu({prefs,set,close,reset,presetNames,marketSymbols,showLayers}:{prefs:Preferences;set:(v:Preferences)=>void;
  close:()=>void;reset:()=>void;presetNames:string[];marketSymbols:string[];showLayers:()=>void}) {
  const move=(id:PanelId,change:number)=>{
    const order=[...prefs.order],index=order.indexOf(id),other=index+change;
    if(other<0||other>=order.length) return;
    [order[index],order[other]]=[order[other],order[index]];
    set({...prefs,order});
  };
  return <aside className="settings panel" aria-label="Ustawienia dashboardu">
    <div className="panel-title"><h2>Ustawienia dashboardu</h2><button aria-label="Zamknij ustawienia" onClick={close}><X size={17}/></button></div>
    <div className="settings-content">
      <label>Gęstość<select value={prefs.density} onChange={e=>set({...prefs,density:e.target.value as Preferences['density']})}>{['Compact','Standard','Comfortable'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Domyślny region<select value={prefs.region} onChange={e=>set({...prefs,region:e.target.value as Region})}>{Object.keys(regions).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Domyślny preset<select value={prefs.preset} onChange={e=>set({...prefs,preset:e.target.value})}>{presetNames.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Znaczniki wydarzeń<select value={prefs.markers} onChange={e=>set({...prefs,markers:e.target.value as Preferences['markers']})}>
        <option value="cluster">Grupowanie</option><option value="priority">Tylko wysoki priorytet</option><option value="points">Pojedyncze punkty od zoomu 4</option></select></label>
      <button className="outline" onClick={()=>{close();showLayers();}}>Menedżer warstw</button>
      <h3>Widoczność i kolejność paneli</h3>
      {prefs.order.map((id,i)=><div className="settings-panel-row" key={id}><label>
        <input type="checkbox" checked={!prefs.hidden.includes(id)} onChange={()=>set({...prefs,hidden:prefs.hidden.includes(id)?prefs.hidden.filter(x=>x!==id):[...prefs.hidden,id]})}/>{panels[id]}</label>
        <button title="Przenieś w górę" aria-label={'Wyżej '+panels[id]} disabled={!i} onClick={()=>move(id,-1)}><ArrowUp size={14}/></button>
        <button title="Przenieś w dół" aria-label={'Niżej '+panels[id]} disabled={i===prefs.order.length-1} onClick={()=>move(id,1)}><ArrowDown size={14}/></button>
      </div>)}
      <h3>Siedem instrumentów</h3>
      {[...Array(7)].map((_,i)=><label key={i}>Pozycja {i+1}<select value={prefs.markets[i]||''} onChange={e=>{
        const markets=[...prefs.markets];
        const former=markets.indexOf(e.target.value);
        if(former!==-1) [markets[i],markets[former]]=[markets[former],markets[i]];
        else markets[i]=e.target.value;
        set({...prefs,markets});
      }}><option value="">Automatycznie</option>{marketSymbols.map(x=><option key={x}>{x}</option>)}</select></label>)}
      <button className="outline" onClick={reset}>Przywróć ustawienia domyślne</button>
    </div>
  </aside>;
}
