import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const target=process.argv[2]||'/etc/globalpulse/login.json';
const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
if (password.length<16||password.length>256) throw Error('Hasło musi mieć od 16 do 256 znaków.');
const salt=randomBytes(16);
const hash=scryptSync(password,salt,64);
const temporary=target+'.'+randomBytes(8).toString('hex');
writeFileSync(temporary,JSON.stringify({salt:salt.toString('hex'),hash:hash.toString('hex')})+'\n',{mode:0o600,flag:'wx'});
renameSync(temporary,target);
