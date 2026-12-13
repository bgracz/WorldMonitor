import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.heat';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { api, number, palette, stamp, type EventItem } from './model';
import type { Layer, LayerData, View } from './layers';

const worldBounds:L.LatLngBoundsExpression=[[-57,-174],[76,177]];
const label=(text:string)=>{
  const span=document.createElement('span');
  span.textContent=text;
  return span;
};
const popup=(text:string,source:string,url?:string)=>{
  const box=document.createElement('div'), title=document.createElement('strong');
  title.textContent=text;
  box.append(title,document.createElement('br'),document.createTextNode(source));
  if (url&&/^https?:/.test(url)) {
    const link=document.createElement('a');
    link.textContent='Źródło';link.href=url;link.target='_blank';link.rel='noopener noreferrer';
    box.append(document.createElement('br'),link);
  }
  return box;
};
function renderOverlay(item:Layer,result:LayerData,view:View,alpha:number,onCountry:(code:string)=>void,onIntel:(id:string)=>void) {
  const group=L.layerGroup(),regional=item.kind==='area';
  if (result.features) L.geoJSON(result.features,{
    style:f=>regional?{color:item.color,weight:1.2,opacity:.82*alpha,
      fillOpacity:(.12+Math.min(.44,Math.log10(1+(f?.properties.value||0))*.105))*alpha}:
      {color:item.color,weight:1.2,opacity:.82*alpha,fillOpacity:.15*alpha},
    pointToLayer:(_,p)=>L.circleMarker(p,{radius:view.zoom>=5?4.5:3,color:item.color,weight:1,opacity:alpha,fillOpacity:.82*alpha}),
    onEachFeature(f,layer){
      layer.bindTooltip(label(f.properties.name+(regional?' · '+f.properties.detail:'')),{direction:'top',sticky:regional});
      if(regional) layer.on('click',()=>onCountry(f.properties.country));
      else layer.bindPopup(popup(f.properties.name,[f.properties.detail,item.title].filter(Boolean).join(' · ')));
    }
  }).addTo(group);
  const points=result.snapshots||[];
  const heat=(item.id==='port-activity'||item.id==='flightdensity')&&view.zoom<4;
  if (heat&&points.length) {
    const samples=points.map(x=>[x.lat,x.lon,Math.min(1,Math.sqrt(x.value)/(item.id==='port-activity'?9:4))] as L.HeatLatLngTuple);
    const field=L.heatLayer(samples,{radius:view.zoom<2?15:20,blur:16,minOpacity:.12*alpha,max:1,maxZoom:3,
      gradient:{0.16:'#2c5175',0.46:'#9c4fc4',0.72:'#df7caa',1:'#ffdc99'}}) as L.HeatLayer&{_canvas?:HTMLCanvasElement;_redraw:()=>void};
    const draw=field._redraw.bind(field);
    // Leaflet.heat can get a pending frame during mobile resize or fullscreen changes.
    field._redraw=()=>{if(field._canvas?.isConnected&&field._canvas.width&&field._canvas.height)draw();};
    field.addTo(group);
  }
  const visible=heat?[...points].sort((a,b)=>b.value-a.value).slice(0,35):points;
  const weather=['temp','rain','windfield','cloud','pressure','pm25'].includes(item.id);
  const bands=item.id==='temp'?[-10,5,20,30,40]:item.id==='pressure'?[940,960,980,1000,1030]:item.id==='cloud'?[0,25,50,75,100]:[0,5,15,30,60];
  for (const x of visible) {
    const level=bands.filter(b=>x.value>=b).length;
    const color=weather?['#587ef0','#5ba8e9','#76d6c8','#f1d17c','#fd976f','#f56f7a'][level]:item.color;
    const radius=weather?10:item.id==='flightdensity'?Math.min(16,3+x.value*1.6):item.id==='port-activity'?Math.min(11,3+Math.sqrt(x.value)):5.5;
    const marker=item.id==='ais'&&Number.isFinite(x.bearing)?L.marker([x.lat,x.lon],{
      icon:L.divIcon({className:'vessel-marker',iconSize:[15,15],html:'<i style="transform:rotate('+Number(x.bearing)+'deg);opacity:'+alpha+'"></i>'})}):
      L.circleMarker([x.lat,x.lon],{radius,color,weight:1.1,opacity:alpha,fillOpacity:(weather?.52:.75)*alpha});
    const text=x.title+(x.groupId?'':' · '+number.format(x.value));
    const details=popup(text,x.detail+' · '+stamp.format(x.ts),x.url);
    if(x.groupId) {
      const button=document.createElement('button');button.textContent='Analiza grupy';button.className='outline';
      button.onclick=()=>onIntel(x.groupId!);
      details.append(document.createElement('br'),button);
    }
    marker.bindTooltip(label(text),{direction:'top'}).bindPopup(details).addTo(group);
  }
  return group;
}
type Props={items:EventItem[];selected:EventItem|null;focus:number;onPick:(event:EventItem)=>void;onCountry:(code:string)=>void;onView:(view:View)=>void;
  view:View|null;overlays:Layer[];revision:number;target:{point:[number,number];label:string;zoom?:number}|null;
  opacity:Record<string,number>;hours:number;onIntel:(id:string)=>void;markers:'cluster'|'priority'|'points'};
export function WorldMap({items,selected,focus,onPick,onCountry,onView,view,overlays,revision,target,opacity,markers,hours,onIntel}:Props) {
  const host=useRef<HTMLDivElement>(null);
  const instance=useRef<L.Map|null>(null);
  const clusters=useRef<L.MarkerClusterGroup|null>(null);
  const selection=useRef<L.CircleMarker|null>(null);
  const callbacks=useRef({onPick,onCountry,onView,onIntel});
  const extras=useRef(new Map<string,{key:string;layer:L.Layer}>());
  const [baseError,setBaseError]=useState(false);
  callbacks.current={onPick,onCountry,onView,onIntel};
  useEffect(()=>{
    if (!host.current) return;
    const map=L.map(host.current,{minZoom:.5,maxZoom:10,zoomSnap:.25,zoomDelta:1,zoomControl:false,worldCopyJump:false,preferCanvas:true,
      maxBounds:L.latLngBounds([-85,-205],[85,205]),maxBoundsViscosity:0.65,attributionControl:true});
    instance.current=map;
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>');
    L.control.zoom({position:'topright',zoomInTitle:'Przybliż',zoomOutTitle:'Oddal'}).addTo(map);
    map.fitBounds(worldBounds,{padding:[6,6],maxZoom:2,animate:false});
    const update=()=>{
      const b=map.getBounds();
      const bounds=[Math.max(-180,b.getWest()),Math.max(-90,b.getSouth()),Math.min(180,b.getEast()),Math.min(90,b.getNorth())];
      callbacks.current.onView({bbox:bounds.map(x=>x.toFixed(2)).join(','),zoom:map.getZoom()});
    };
    map.on('moveend',update);update();
    const group=L.markerClusterGroup({maxClusterRadius:zoom=>zoom<2.5?54:zoom<4?43:32,showCoverageOnHover:false,
      chunkedLoading:false,disableClusteringAtZoom:7,iconCreateFunction(cluster){
        const severity=cluster.getAllChildMarkers().some(m=>m.options.alt==='Wysoki priorytet');
        return L.divIcon({className:severity?'cluster critical':'cluster',html:String(cluster.getChildCount()),iconSize:[31,31]});
      }});
    clusters.current=group.addTo(map);
    const controller=new AbortController();
    fetch('/world.geojson',{signal:controller.signal}).then(response=>{
      if (!response.ok) throw Error();
      return response.json();
    }).then(data=>{
      if (controller.signal.aborted) return;
      L.geoJSON(data,{style:{fillColor:'#17242a',fillOpacity:1,color:'#55727b',opacity:.86,weight:.78},onEachFeature(feature,layer) {
        const {country,name}=feature.properties;
        layer.bindTooltip(label(name||''),{sticky:true,direction:'top'});
        if (country) layer.on('click',()=>callbacks.current.onCountry(country));
      }}).addTo(map).bringToBack();
    }).catch(()=>{if (!controller.signal.aborted) setBaseError(true);});
    const observer=new ResizeObserver(()=>{
      if (instance.current===map&&host.current?.clientWidth&&host.current.clientHeight) map.invalidateSize();
    });
    observer.observe(host.current);
    const cache=extras.current;
    return ()=>{observer.disconnect();controller.abort();map.remove();cache.clear();instance.current=null;clusters.current=null;selection.current=null;};
  },[]);
  useEffect(()=>{
    const group=clusters.current,map=instance.current;
    if (!group||!map) return;
    group.clearLayers();
    const ungrouped=markers==='points'&&Boolean(view&&view.zoom>=4);
    if (ungrouped) group.remove();
    else if (!map.hasLayer(group)) group.addTo(map);
    const list=items.flatMap(item=>{
      if (item.lat===null||item.lon===null||(markers==='priority'&&!item.high)) return [];
      const marker=L.marker([item.lat,item.lon],{alt:item.high?'Wysoki priorytet':'Wydarzenie',title:item.title,
        icon:L.divIcon({className:'marker'+(item.high?' critical':''),iconSize:item.high?[17,17]:[11,11],
          html:'<span style="--event-color:'+palette(item.cat)[1]+';opacity:'+Number(opacity[item.cat]??1)+'"></span>'})});
      marker.on('click',()=>callbacks.current.onPick(item));
      marker.bindTooltip(label(item.title),{direction:'top',offset:[0,-4]});
      return [marker];
    });
    if (ungrouped) for (const marker of list) marker.addTo(map);
    else group.addLayers(list);
    return ()=>{if(ungrouped)for(const marker of list)marker.remove();};
  },[items,markers,view?.zoom,opacity]);
  useEffect(()=>{
    const map=instance.current;
    if (!map||!view) return;
    const cache=extras.current, active=new Set(overlays.filter(x=>(x.zoom??.5)<=view.zoom).map(x=>x.id));
    for (const [id,{layer}] of cache) if (!active.has(id)) {layer.remove();cache.delete(id);}
    const controller=new AbortController();
    for (const item of overlays) {
      if (!active.has(item.id)) continue;
      const params=new URLSearchParams({bbox:view.bbox,zoom:String(view.zoom),...(item.id.startsWith('intel-')?{hours:String(hours)}:{})});
      const alpha=opacity[item.id]??1;
      const key=[params,alpha,item.kind==='static'||item.id==='conflict-areas'?0:revision].join('|');
      if (cache.get(item.id)?.key===key) continue;
      api<LayerData>('/api/layers/'+item.id+'?'+params,controller.signal).then(result=>{
        if (controller.signal.aborted) return;
        cache.get(item.id)?.layer.remove();
        const layer=renderOverlay(item,result,view,alpha,code=>callbacks.current.onCountry(code),id=>callbacks.current.onIntel(id)).addTo(map);
        cache.set(item.id,{key,layer});
      }).catch(()=>{});
    }
    return ()=>controller.abort();
  },[view,overlays,revision,opacity,hours]);
  useEffect(()=>{
    const map=instance.current;
    if (!map) return;
    selection.current?.remove();selection.current=null;
    if (!selected || selected.lat===null||selected.lon===null) return;
    const point:L.LatLngTuple=[selected.lat,selected.lon];
    selection.current=L.circleMarker(point,{radius:13,color:'#e8fbff',weight:2,fill:false,interactive:false}).addTo(map);
    if (focus) map.flyTo(point,Math.max(map.getZoom(),4),{duration:.5});
  },[selected,focus]);
  useEffect(()=>{
    if (!target||!instance.current) return;
    if (target.label==='Świat') instance.current.flyToBounds(worldBounds,{padding:[6,6],maxZoom:2,duration:.5});
    else instance.current.flyTo(target.point,target.zoom??Math.max(4,instance.current.getZoom()),{duration:.5});
  },[target]);
  return <div className="map-host"><div className="worldmap" ref={host} aria-label="Interaktywna mapa świata"/>{baseError&&<span className="map-error">Granice państw są chwilowo niedostępne.</span>}</div>;
}
