import { tradeTopic,themes,normalize } from './normalization.mjs';
import { state,VERSION,transaction } from './storage.mjs';

export function reviseTradeMentions(db,now=Date.now()) {
  const meta=state(db);
  if(meta.get('trade-context-v2'))return 0;
  return transaction(db,()=>{
    const match=db.prepare(`SELECT m.subject,e.title FROM kg_mentions m JOIN kg_evidence e ON e.id=m.evidence
      WHERE m.entity=?`).all(themes.trade.id);
    const detach=db.prepare('DELETE FROM kg_mentions WHERE entity=? AND subject=?');
    const invalid=db.prepare(`SELECT id,updated,components FROM kg_relations WHERE
      (a=? AND b=? AND type='MENTIONED_IN') OR
      ((a=? OR b=?) AND type IN ('SAME_TOPIC','RELATED_TO') AND reason=?)`);
    const remove=db.prepare(`UPDATE kg_relations SET status='nieaktualna',quality=0,updated=?,version=?
      WHERE id=? AND status<>'nieaktualna'`);
    const history=db.prepare('INSERT OR IGNORE INTO kg_revisions VALUES(?,?,?,?,?,?)');
    let corrected=0;
    for(const entry of match) {
      if(tradeTopic(entry.title))continue;
      detach.run(themes.trade.id,entry.subject);
      for(const row of invalid.all(themes.trade.id,entry.subject,entry.subject,entry.subject,
        'Oba materiały jawnie wskazują: '+themes.trade.name+'.')) {
        const updated=Math.max(now,row.updated+1);
        corrected+=Number(remove.run(updated,VERSION,row.id).changes);
        history.run(row.id,updated,'nieaktualna',0,row.components,VERSION);
      }
    }
    const label=themes.sanctions;
    db.prepare('UPDATE kg_entities SET name=?,norm=? WHERE id=? AND name<>?').run(label.name,normalize(label.name),label.id,label.name);
    db.prepare("DELETE FROM kg_aliases WHERE entity=? AND norm=?").run(label.id,normalize('Sankcje i ograniczenia handlu'));
    db.prepare(`INSERT OR IGNORE INTO kg_aliases SELECT ?,id,?,'kg',confidence FROM kg_entities WHERE id=?`)
      .run(normalize(label.name),label.name,label.id);
    db.prepare(`UPDATE kg_relations SET reason=replace(reason,?,?) WHERE reason=?`)
      .run('Sankcje i ograniczenia handlu',label.name,'Oba materiały jawnie wskazują: Sankcje i ograniczenia handlu.');
    meta.set('trade-context-v2',{at:now,corrected});
    return corrected;
  });
}
