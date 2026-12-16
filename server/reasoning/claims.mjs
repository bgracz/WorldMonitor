import {assessEvidence} from './packet.mjs';

export const claimOptions={
  interpretation:['pomiar','materiał','zmiana','trend','anomalia','rozbieżność','wspólna-encja'],
  summary:['pomiar','materiał','zmiana','trend','anomalia','rozbieżność','wspólna-encja'],
  developments:['pomiar','materiał','zmiana','trend','anomalia','rozbieżność','wspólna-encja'],
  hypotheses:['sprawdzenie-kontynuacji','sprawdzenie-powiązania'],
  watchlist:['sprawdzenie-kontynuacji','sprawdzenie-powiązania','weryfikacja-źródła'],
  uncertainties:['ograniczenie','weryfikacja-źródła']
};
export const factRef=/^F[a-f0-9]{20}$/;
const format=new Intl.NumberFormat('pl-PL',{maximumSignificantDigits:9});
const number=n=>format.format(n);
const date=t=>new Date(t).toISOString().slice(0,10);
const knownPeriod=f=>Number.isSafeInteger(f.period)&&Number.isSafeInteger(f.periodEnd)&&f.periodEnd>f.period;
const interval=f=>date(f.period)+' – '+date(f.periodEnd)+' (bez końca okresu)';
const knownOrigin=f=>f.origin&&f.origin!=='media-origin-undetermined';
const separate=(a,b)=>a.entity===b.entity&&a.evidence!==b.evidence&&knownOrigin(a)&&knownOrigin(b)&&a.origin!==b.origin&&
  a.fingerprint&&b.fingerprint&&a.fingerprint!==b.fingerprint;

export function renderClaim(operation,facts,cutoff){
  if(!facts.length||facts.some(f=>!f||!factRef.test(f.id)||!f.entity||!f.source||
    !Number.isSafeInteger(f.indexed)||[f.indexed,f.fetched,f.available,f.published].some(time=>time!=null&&time>cutoff)))return null;
  const [a,b]=facts;
  const measurement=a.kind==='measurement'&&knownPeriod(a)&&a.periodEnd<=cutoff&&Number.isFinite(a.value)&&a.unit;
  const related=facts.length===2&&separate(a,b);
  if(operation==='wspólna-encja'||operation==='sprawdzenie-powiązania'){
    if(!related||a.kind!=='source-report'||b.kind!=='source-report')return null;
    return operation==='wspólna-encja'?
      'Materiały „'+a.label+'” oraz „'+b.label+'” mają wspólną encję w grafie. Dostępny materiał nie ustala wpływu między zdarzeniami.':
      'Pytanie do weryfikacji: czy dodatkowe, niezależne dowody potwierdzą związek materiałów „'+a.label+'” oraz „'+b.label+'”?';
  }
  if(operation==='rozbieżność'){
    if(!related||!assessEvidence(facts).issues.length)return null;
    if(measurement&&knownPeriod(b)&&Number.isFinite(b.value))return a.label+' · odczyty '+a.source+' i '+b.source+
      ' dla okresu '+interval(a)+' wynoszą '+number(a.value)+' '+a.unit+' oraz '+number(b.value)+' '+b.unit+
      '. Porównywalność metodologii wymaga potwierdzenia.';
    return 'Materiały „'+a.label+'” i „'+b.label+'” różnią się w przypisanym fakcie. Rozbieżność wymaga sprawdzenia u wydawców.';
  }
  if(facts.length!==1)return null;
  if(operation==='zależność-statystyczna'&&a.kind==='statistical-association'){
    if(!knownPeriod(a)||a.periodEnd>cutoff||!['pearson','spearman'].includes(a.method)||
      !Number.isFinite(a.coefficient)||Math.abs(a.coefficient)>1||!Number.isSafeInteger(a.lag)||
      !Number.isSafeInteger(a.sample)||a.sample<2||!Number.isFinite(a.adjusted)||a.adjusted<0||a.adjusted>.05)return null;
    const transform=a.transformation==='frozen-harmonics-residuals'?'dla reszt po zamrożonym preprocessingu':'dla pierwszych różnic';
    return a.label+' · korelacja '+a.method+' '+transform+'. Współczynnik poza próbą odkrywania '+
      number(a.coefficient)+' · liczba par '+number(a.sample)+' · przesunięcie '+number(a.lag)+' okresów · '+interval(a)+
      '. Wynik opisuje współzmienność w badanym okresie.'+(a.study?' Nieobserwowane wspólne czynniki mogą ją wyjaśniać.':'');
  }
  if(operation==='materiał'&&a.kind==='source-report'){
    return 'Źródło '+a.source+' podaje materiał „'+a.label+'”'+(a.published?' z datą publikacji '+date(a.published):'')+'.';
  }
  if(operation==='ograniczenie')
    return a.label+' · '+(a.limits?.length?a.limits.join('. ')+'.':'Pojedynczy dowód ma ograniczony zakres. Wniosek poza tym zakresem wymaga osobnego potwierdzenia.');
  if(operation==='weryfikacja-źródła')return 'Do weryfikacji u źródła '+a.source+' · '+a.label+'.';
  if(!measurement)return null;
  if(operation==='pomiar')return a.label+' · '+number(a.value)+' '+a.unit+' · okres '+interval(a)+'.';
  if(operation==='sprawdzenie-kontynuacji')return 'Do obserwacji: czy kolejne odczyty '+a.label+' potwierdzą utrzymanie wyniku?';
  const analysis=a.comparison;
  if(!analysis?.reference)return null;
  if(operation==='zmiana'&&Number.isFinite(analysis.change)&&analysis.previous?.evidence&&Number.isSafeInteger(analysis.previous.period)){
    const unit=analysis.pp==null?a.unit:'p.p.';
    return a.label+' · zmiana o '+number(analysis.change)+' '+unit+' względem pomiaru z '+date(analysis.previous.period)+
      '. Odczyt '+number(a.value)+' '+a.unit+' w okresie '+interval(a)+'.';
  }
  if(operation==='trend'&&Number.isFinite(analysis.slopePerDay)&&Number.isFinite(analysis.rSquared)&&
    Number.isSafeInteger(analysis.periodStart)){
    return a.label+' · nachylenie w próbie od '+date(analysis.periodStart)+' do '+date(a.period)+': '+
      number(analysis.slopePerDay)+' '+a.unit+'/dzień, R² '+number(analysis.rSquared)+'.';
  }
  if(operation==='anomalia'&&analysis.anomaly&&Number.isFinite(analysis.baseline)){
    return a.label+' · '+number(a.value)+' '+a.unit+' wobec mediany '+number(analysis.baseline)+' '+a.unit+
      ' w oknie '+number(analysis.window)+' odczytów. Sygnał statystyczny z okresu '+interval(a)+'.';
  }
  return null;
}
