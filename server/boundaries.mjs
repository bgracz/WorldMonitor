// Initial URLs are application configuration. Only same-origin relative redirects
// and explicitly admitted public aliases are allowed. Never carry credentials.
export function redirectTarget(initial,current,location){
  const first=new URL(initial),next=new URL(location,current);
  const pair=first.hostname+'>'+next.hostname;
  if(!location||next.username||next.password||next.protocol!=='https:'||next.port||
    (next.origin!==first.origin&&![
      'feeds.bbci.co.uk>www.bbc.com','www.premiumtimesng.com>premiumtimesng.com',
      'www.nasa.gov>www.nasa.gov','rss.cnn.com>feeds.feedburner.com'
    ].includes(pair)))throw Error('Przekierowanie poza dozwolony zakres');
  return next;
}
export async function fetchSource(url,headers){
  const signal=AbortSignal.timeout(20000);
  let current=url;
  for(let i=0;i<4;i++){
    const response=await fetch(current,{signal,headers:i?{Accept:'*/*'}:headers,redirect:'manual'});
    if(![301,302,303,307,308].includes(response.status))return response;
    await response.body?.cancel();
    current=redirectTarget(url,current,response.headers.get('location'));
  }
  throw Error('Limit przekierowań');
}
export function publicError(e){
 if(e.name==='TimeoutError'||e.name==='AbortError')return 'Timeout';
 if(e instanceof SyntaxError)return 'Nieprawidłowa odpowiedź';
 if(/^HTTP [1-5]\d\d$/.test(e.message)||['Przekierowanie poza dozwolony zakres','Limit przekierowań','Nieprawidłowy RSS/Atom',
  'RSS · HTML zamiast kanału','Zapis wstrzymany · Storage Guard','Limit wydarzeń · wymagane zwiększenie pojemności',
  'NGA · niepełny wykaz aktywnych ostrzeżeń','NGA · nieprawidłowy identyfikator lub data ostrzeżenia','NGA · duplikat identyfikatora ostrzeżenia',
  'FRED · nieprawidłowy CSV frachtu','FRED · brak odczytów frachtu',
  'PortWatch · niespójny tranzyt','PortWatch · powtórzona strona tranzytów','PortWatch · niekompletna strona tranzytów',
  'PortWatch · brak daty tranzytów','PortWatch · brak danych najnowszej doby',
  'PortWatch · nieprawidłowy CSV Hub','PortWatch · niekompletny CSV Hub','PortWatch · oczekiwanie na eksport CSV Hub',
  'AIS · Open Waters v0 wymaga tokenu','AIS · Open Waters v0 bez atrybucji rekordu',
  'AIS · Timeout Open Waters','AIS · Open Waters odrzucił subskrypcję','AIS · Błąd połączenia Open Waters','AIS · Open Waters zamknął sesję',
  'AIS · Timeout Kystverket','AIS · Błąd połączenia Kystverket','AIS · Pusta sesja Kystverket','AIS · Nieprawidłowy format Kystverket',
  'AIS · Nieprawidłowy zbiór Digitraffic','Przekroczony limit odpowiedzi','PortWatch · błąd ArcGIS','PortWatch · nieprawidłowe rekordy','NVD · niespójna strona','NVD · brak ID lub daty'].includes(e.message))return e.message;
 if(e.code==='ERR_SQLITE_ERROR')return 'SQLite · zapis '+Number(e.errcode||0);
 return 'Sieć lub schemat dostawcy';
}

// Reserve a small independent retry pool for browsers previously authenticated
// in this process. This cookie never authorizes an API request.
export function admission(){
 const returning=new Map(),normal=[],reserved=[];
 function take(key,t){
  const bucket=returning.get(key)>t?reserved:normal;
  while(bucket.length&&bucket[0]<=t-900000)bucket.shift();
  if(bucket.length>=(bucket===reserved?3:8))return false;
  bucket.push(t);
  return true;
 }
 function remember(key,t){
  if(returning.size>=32)returning.delete(returning.keys().next().value);
  returning.set(key,t+7*86400000);
 }
 return {take,remember};
}
