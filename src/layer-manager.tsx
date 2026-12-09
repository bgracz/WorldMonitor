import { useState } from 'react';
import { Anchor, ChevronDown, Circle, Droplet, Flame, Globe2, Layers3, Plane, Search, Shield, Star, X, Zap } from 'lucide-react';
import { number, stamp, type Source } from './model';
import { groupNames, type Catalog, type Layer, type LayerCount } from './layers';

const icons={geo:Globe2,conflicts:Shield,maritime:Anchor,aviation:Plane,infrastructure:Layers3,energy:Zap,climate:Droplet,disasters:Flame,cyber:Shield};
type Props={layers:Layer[];enabled:string[];counts:LayerCount[];catalog:Catalog|null;sources:Source[];zoom:number;
  setEnabled:(ids:string[])=>void;defaults:string[];favorites:string[];setFavorites:(ids:string[])=>void;
  opacity:Record<string,number>;setOpacity:(v:Record<string,number>)=>void;savePreset:()=>void;close:()=>void};
export function LayerManager(props:Props) {
  const {layers,enabled,counts,catalog,sources,zoom,setEnabled,defaults,favorites,setFavorites,opacity,setOpacity,savePreset,close}=props;
  const [query,setQuery]=useState('');
  const [onlyFavorites,setOnlyFavorites]=useState(false);
  const [showUnavailable,setShowUnavailable]=useState(false);
  const [expanded,setExpanded]=useState<string[]>(['conflicts','maritime','disasters']);
  const metrics=new Map(counts.map(x=>[x.id,x]));
  const total=(layer:Layer)=>layer.count??metrics.get(layer.id)?.n??0;
  const available=layers.filter(x=>total(x)>0).length;
  const relevant=layers.filter(layer=>(showUnavailable||total(layer)>0||enabled.includes(layer.id))&&(!onlyFavorites||favorites.includes(layer.id))&&
    [layer.title,layer.source,groupNames[layer.group]].join(' ').toLowerCase().includes(query.toLowerCase()));
  function toggle(ids:string[]) {
    setEnabled(ids.every(id=>enabled.includes(id))?enabled.filter(x=>!ids.includes(x)):[...new Set([...enabled,...ids])]);
  }
  return <aside className="layer-manager panel" aria-label="Menedżer warstw">
    <div className="panel-title"><h2><Layers3 size={15}/>Menedżer warstw</h2><span className="layer-tally">{enabled.filter(id=>layers.some(x=>x.id===id&&total(x)>0)).length} / {available}</span><button aria-label="Zamknij warstwy" onClick={close}><X size={18}/></button></div>
    <div className="layer-management">
      <label className="search"><Search size={15}/><input aria-label="Szukaj warstwy" placeholder="Szukaj warstwy…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="layer-commands"><button onClick={()=>setEnabled([])}>Wyłącz</button><button onClick={()=>setEnabled(defaults)}>Domyślne</button><button onClick={savePreset}>Zapisz Custom</button></div>
      <div className="layer-commands"><button aria-pressed={onlyFavorites} onClick={()=>setOnlyFavorites(!onlyFavorites)}><Star size={13}/> Ulubione</button>
        <button aria-pressed={showUnavailable} onClick={()=>setShowUnavailable(!showUnavailable)}>Pokaż niedostępne</button></div>
    </div>
    <div className="layer-scroll">{Object.entries(groupNames).map(([group,label])=>{
      const rows=relevant.filter(x=>x.group===group);
      if(!rows.length) return null;
      const active=rows.filter(x=>enabled.includes(x.id)&&total(x)>0).length;
      const ids=rows.filter(x=>total(x)>0).map(x=>x.id);
      const open=Boolean(query)||onlyFavorites||expanded.includes(group);
      const Icon=icons[group as keyof typeof icons]||Circle;
      return <section className="layer-group" key={group}>
        <div className="layer-group-head">
          <button aria-expanded={open} onClick={()=>setExpanded(old=>old.includes(group)?old.filter(x=>x!==group):[...old,group])}>
            <Icon size={14}/>{label}<ChevronDown size={13}/></button>
          <button className="group-toggle" disabled={!ids.length} aria-label={'Przełącz grupę '+label} onClick={()=>toggle(ids)}>{active}/{ids.length}</button>
        </div>
        {open&&rows.map(x=>{
          const stat=metrics.get(x.id),current=total(x),selected=enabled.includes(x.id);
          const source=catalog?.providers[x.source]?.[0]??x.source;
          const error=sources.find(s=>s.error&&s.name.toLowerCase().startsWith(source.toLowerCase()))?.error;
          const history=x.id==='conflict-areas'||x.id==='displacement';
          const status=x.kind==='static'?'Referencyjne':history&&stat?.updated?'Roczne · '+new Date(stat.updated).getUTCFullYear():stat?.updated?((x.id==='port-activity'||x.id==='chokepoints')?'Opóźnione · ':'')+stamp.format(stat.updated):stat?.reason||error||'Brak odczytu w tym zakresie';
          const icon=x.kind==='area'?'▰':x.kind==='snapshot'?'◉':x.kind==='static'?'◆':'●';
          return <div key={x.id} className={'layer-option'+(selected?' is-on':'')}>
            <button type="button" className="layer-switch" aria-pressed={selected} disabled={!current&&!selected} onClick={()=>toggle([x.id])}>
              <span className="layer-glyph" style={{color:x.color}}>{icon}</span><span>{x.title}<small>{source} · {status}</small></span><b>{number.format(current)}</b>
            </button>
            <button className="layer-star" aria-label={(favorites.includes(x.id)?'Usuń z ulubionych ':'Dodaj do ulubionych ')+x.title}
              aria-pressed={favorites.includes(x.id)} onClick={()=>setFavorites(favorites.includes(x.id)?favorites.filter(id=>id!==x.id):[...favorites,x.id])}><Star size={14}/></button>
            {selected&&current>0&&<div className="layer-info"><small>{x.description||('Obiekty '+(x.kind==='static'?'referencyjne':'z wybranego okresu'))}{x.zoom&&x.zoom>zoom?' · od zoomu '+x.zoom:''}</small>
              <input aria-label={'Przezroczystość '+x.title} type="range" min="0.2" max="1" step="0.1" value={opacity[x.id]??1} onChange={e=>setOpacity({...opacity,[x.id]:Number(e.target.value)})}/></div>}
          </div>;
        })}
      </section>;
    })}{!relevant.length&&<p className="empty">Brak pasujących warstw.</p>}</div>
  </aside>;
}
