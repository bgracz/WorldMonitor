import {franc} from 'franc-min';

const isEnglishTag=value=>/^en(?:g|[-_][a-z]{2})?$/i.test(String(value||'').trim());
const excerpt=value=>String(value||'').replace(/https?:\/\/\S+/g,' ').replace(/[^\p{L}'’-]+/gu,' ').trim().slice(0,480);

// Source metadata gates the result. Both the headline and a substantial
// description are independently checked for language switches.
export function englishArticle(title, summary='', declared='en') {
  if (!isEnglishTag(declared)) return false;
  const headline=excerpt(title),description=excerpt(summary);
  if (headline.length<16||franc(headline,{minLength:16})!=='eng') return false;
  return description.length<45||franc(description,{minLength:45})==='eng';
}
