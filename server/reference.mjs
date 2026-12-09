import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const directory=process.env.GP_REFERENCE||'reference';
function read(name,fallback) {
  try {return JSON.parse(readFileSync(join(directory,name+'.json'),'utf8'));}
  catch (error) {if (error.code==='ENOENT') return fallback; throw error;}
}
const allCountries=read('countries',[]);
export const countries=new Map(allCountries.map(c=>[c.code,c]));
export const reference=read('catalog',{providers:{},layers:[]});
export const world=read('world',null);
const polygons=[];
function contains(ring,x,y) {
  let inside=false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    if ((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) inside=!inside;
  }
  return inside;
}
function bounds(coordinates,out=[180,90,-180,-90]) {
  if (typeof coordinates[0]==='number') {
    const [x,y]=coordinates;
    out[0]=Math.min(out[0],x);out[1]=Math.min(out[1],y);
    out[2]=Math.max(out[2],x);out[3]=Math.max(out[3],y);
  } else for (const coordinatesPart of coordinates) bounds(coordinatesPart,out);
  return out;
}
for (const f of world?.features||[]) {
  if (!f.properties.country) continue;
  const rings=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
  for (const [outer,...holes] of rings) polygons.push({outer,holes,bbox:bounds(outer),code:f.properties.country});
}
export function within(bbox,viewport) {
  if (!viewport) return true;
  const [west,south,east,north]=viewport;
  return bbox[3]>=south&&bbox[1]<=north&&(west<=east?bbox[2]>=west&&bbox[0]<=east:bbox[2]>=west||bbox[0]<=east);
}
export function countryAt(x,y) {
  for (const {bbox,outer,holes,code} of polygons) {
    if (within(bbox,[x,y,x,y])&&contains(outer,x,y)&&!holes.some(ring=>contains(ring,x,y))) return code;
  }
  return '';
}
const cache=new Map();
export function features(id) {
  if (!reference.layers.some(l=>l.id===id)) return [];
  let layer=cache.get(id);
  if (!layer) layer=read(id,[]).map(feature=>({feature,bbox:bounds(feature.geometry.coordinates)}));
  cache.delete(id);cache.set(id,layer);
  if (cache.size>4) cache.delete(cache.keys().next().value);
  return layer;
}
export function layerFeatures(id,viewport,zoom) {
  const definition=reference.layers.find(l=>l.id===id);
  if (!definition||zoom<definition.zoom) return [];
  return features(id).filter(({bbox,feature})=>within(bbox,viewport) && (zoom>=5||feature.properties.rank<=5))
    .sort((a,b)=>a.feature.properties.rank-b.feature.properties.rank)
    .slice(0,zoom>=5?1100:350).map(({feature})=>feature);
}
export function findPlaces(query) {
  const norm=s=>s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  const q=norm(query);
  if (q.length<2) return [];
  return ['capitals','cities','airports'].flatMap(id=>features(id)
    .filter(({feature:f})=>norm(f.properties.name).includes(q))
    .slice(0,12).map(({feature:f})=>({id,name:f.properties.name,country:f.properties.country,point:f.geometry.coordinates}))).slice(0,20);
}
export function countryInfrastructure(code) {
  const available=reference.layers.filter(l=>['airports','regional','ports','nuclear','hydro','wind','solar','gas','coal'].includes(l.id));
  const result=[];
  for (const def of available) {
    const points=features(def.id).filter(({feature,bbox})=>(feature.properties.country||(def.id==='ports'&&countryAt(bbox[0],bbox[1])))===code);
    if (points.length) result.push({name:def.title,count:points.length,examples:points.slice(0,8).map(x=>x.feature.properties.name)});
  }
  return result;
}
const sampleCodes='PL GB ES FR DE NO FI UA TR EG ZA NG KE MA SA AE IL US CA MX BR AR CL CO PE IN PK BD KZ CN JP KR ID TH VN PH SG AU NZ FJ'.split(' ');
export const weatherPoints=features('capitals').map(x=>x.feature).filter(f=>sampleCodes.includes(f.properties.country));
