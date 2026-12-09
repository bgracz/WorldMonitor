import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { palette, type EventItem } from './model';

export function WorldMap({items,selected,focus,onPick}:{items:EventItem[];selected:EventItem|null;focus:number;onPick:(event:EventItem)=>void}) {
  const host=useRef<HTMLDivElement>(null);
  const instance=useRef<L.Map|null>(null);
  const clusters=useRef<L.MarkerClusterGroup|null>(null);
  const selection=useRef<L.CircleMarker|null>(null);
  const pick=useRef(onPick);
  const [baseError,setBaseError]=useState(false);
  pick.current=onPick;
  useEffect(()=>{
    if (!host.current) return;
    const map=L.map(host.current,{minZoom:1,maxZoom:9,zoomControl:false,worldCopyJump:false,preferCanvas:true,
      maxBounds:L.latLngBounds([-85,-205],[85,205]),maxBoundsViscosity:0.65,attributionControl:true});
    instance.current=map;
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>');
    L.control.zoom({position:'topright',zoomInTitle:'Przybliż',zoomOutTitle:'Oddal'}).addTo(map);
    map.setView([18,10],host.current.clientWidth>=650?2:1);
    const group=L.markerClusterGroup({maxClusterRadius:42,showCoverageOnHover:false,chunkedLoading:false,
      iconCreateFunction(cluster){
        const members=cluster.getAllChildMarkers(), severity=members.some(m=>m.options.alt==='Wysoki priorytet');
        return L.divIcon({className:severity?'cluster critical':'cluster',html:String(cluster.getChildCount()),iconSize:[32,32]});
      }});
    clusters.current=group.addTo(map);
    const controller=new AbortController();
    fetch('/world.geojson',{signal:controller.signal}).then(response=>{
      if (!response.ok) throw Error();
      return response.json();
    }).then(data=>{
      if (!controller.signal.aborted) L.geoJSON(data,{interactive:false,style:{fillColor:'#142637',fillOpacity:1,color:'#2a455a',opacity:1,weight:.65}}).addTo(map);
    }).catch(()=>{if (!controller.signal.aborted) setBaseError(true);});
    const observer=new ResizeObserver(()=>map.invalidateSize());
    observer.observe(host.current);
    return ()=>{observer.disconnect();controller.abort();map.remove();instance.current=null;clusters.current=null;selection.current=null;};
  },[]);
  useEffect(()=>{
    const group=clusters.current;
    if (!group) return;
    group.clearLayers();
    const markers=items.flatMap(item=>{
      if (item.lat===null||item.lon===null) return [];
      const marker=L.marker([item.lat,item.lon],{alt:item.high?'Wysoki priorytet':'Wydarzenie',title:item.title,
        icon:L.divIcon({className:'marker'+(item.high?' critical':''),iconSize:[14,14],html:'<span style="--event-color:'+palette(item.cat)[1]+'"></span>'})});
      marker.on('click',()=>pick.current(item));
      return [marker];
    });
    group.addLayers(markers);
  },[items]);
  useEffect(()=>{
    const map=instance.current;
    if (!map) return;
    selection.current?.remove();
    selection.current=null;
    if (!selected || selected.lat===null||selected.lon===null) return;
    const point:L.LatLngTuple=[selected.lat,selected.lon];
    selection.current=L.circleMarker(point,{radius:13,color:'#e8fbff',weight:2,fill:false,interactive:false}).addTo(map);
    if (focus) map.flyTo(point,Math.max(map.getZoom(),4),{duration:.5});
  },[selected,focus]);
  return <div className="map-host"><div className="worldmap" ref={host} aria-label="Interaktywna mapa świata"/>{baseError&&<span className="map-error">Granice państw są chwilowo niedostępne.</span>}</div>;
}
