// Shared by the classic service worker and Node tests. History order, not
// string comparison of version numbers, defines the upgrade path.
globalThis.releaseDifference=function(current,releases,previous,hadPrevious=false){
  const end=releases.findIndex(r=>r.version===current.version);
  let start=-1;
  if(previous?.build)start=releases.findIndex(r=>r.builds?.includes(previous.build));
  if(start<0&&previous?.version)start=releases.findIndex(r=>r.version===previous.version&&!r.ambiguousVersion);
  const known=start>=0&&end>=start;
  const selected=known?releases.slice(start+1,end+1):end>=0?releases.slice(0,end+1):[{changes:current.changes}];
  const changes=[...new Set(selected.flatMap(r=>r.changes).filter(v=>typeof v==='string'))];
  if(known&&start===end&&previous?.build!==current.build)changes.push('Poprawki pakietu aplikacji w ramach tej samej wersji.');
  return {changes,fromVersion:previous?.version||null,toVersion:current.version,comparison:known?'known':previous||hadPrevious?'unknown':'first'};
};
