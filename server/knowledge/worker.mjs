import {summary} from "../data/api.mjs";
import {explore} from './explorer.mjs';
import { parentPort,workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { enforcePageBudget,resourceLimits } from './resources.mjs';
import { reviseTradeMentions } from './corrections.mjs';
import { knowledgeScheduler } from './scheduler.mjs';
import {openEventStudies} from '../statistics/event-jobs.mjs';
import {openStudyPublication} from '../statistics/study-publication.mjs';
import {buildGraph} from './graph.mjs';
import {openProspective} from '../statistics/prospective.mjs';
import { statisticsEngine } from '../statistics/engine.mjs';
import {intelligenceFlags} from '../statistics/policy.mjs';
import { statisticalRead } from '../statistics/api.mjs';

const db=new DatabaseSync(workerData.path);
db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=350; PRAGMA cache_size=-${resourceLimits.workerCache*1024}; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=1048576; PRAGMA temp_store=MEMORY`);
enforcePageBudget(db);
reviseTradeMentions(db);
const flags=intelligenceFlags();
const scheduler=knowledgeScheduler(db,workerData.path,{
  statistics:workerData.statistics?statisticsEngine(db,{dynamic:flags.dynamicCatalog}):null,
  publicationDates:flags.dynamicCatalog,
  eventStudies:flags.eventStudy?openEventStudies(db):null,
  publications:db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_study_publication'").get()?
    openStudyPublication(db,buildGraph(db),{allowPublication:flags.publication}):null,
  discovery:flags.prospective?openProspective(db,{profile:flags.studyProfile}):null
});
parentPort.postMessage({ready:true});
parentPort.on('message',options=>{
  if(options.request){
    let data;
    try{
      if(options.path==='data')data=summary(db);
      else if(options.path.startsWith('stat-'))data=statisticalRead(db,options.path,options.query);
      else data=explore(db,options.path,options.query);
    }catch{}
    parentPort.postMessage({request:options.request,data});return;
  }
  try{parentPort.postMessage({result:scheduler.cycle(options)});}
  catch(error){parentPort.postMessage({error:error.errcode===5?'sqlite-zajęty':error.code||error.name});}
});
