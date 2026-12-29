import {postgres} from '../db/postgres';
import {config} from '../config';
import {RealtimeCdcEvent,RealtimeConnection} from './types';

const RETAIN=10000;
const MAX_EVENT_BYTES=64*1024;
export class ReplayGap extends Error {}
export const deliveryJournal={
  async append(event:RealtimeCdcEvent):Promise<boolean>{
    if(config.testMode)return true;
    const json=JSON.stringify(event);
    if(Buffer.byteLength(json)>MAX_EVENT_BYTES)throw new Error('CDC payload exceeds durable event limit.');
    return postgres.transaction(async client=>{
      const scope=await client.query('SELECT 1 FROM projects p JOIN project_environments e ON e.project_id=p.id WHERE p.id=$1 AND e.id=$2 AND p.organization_id=$3',[event.projectId,event.environmentId,event.organizationId]);
      if(scope.rowCount!==1)throw Error('Invalid CDC scope.');
      const args=[event.projectId,event.environmentId,event.organizationId];
      await client.query('INSERT INTO realtime_delivery_heads(project_id,environment_id,organization_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',args);
      const row=(await client.query('SELECT head,floor FROM realtime_delivery_heads WHERE project_id=$1 AND environment_id=$2 AND organization_id=$3 FOR UPDATE',args)).rows[0];
      if(!row)throw Error('Invalid journal scope.');
      if((await client.query('SELECT 1 FROM realtime_delivery_events WHERE project_id=$1 AND environment_id=$2 AND event_id=$3',[event.projectId,event.environmentId,event.eventId])).rowCount)return false;
      const seq=BigInt(row.head)+1n,floor=seq>BigInt(RETAIN)?seq-BigInt(RETAIN):0n;
      await client.query('INSERT INTO realtime_delivery_events(project_id,environment_id,sequence,event_id,event) VALUES($1,$2,$3,$4,$5)',[event.projectId,event.environmentId,seq.toString(),event.eventId,json]);
      await client.query('UPDATE realtime_delivery_heads SET head=$4,floor=$5 WHERE project_id=$1 AND environment_id=$2 AND organization_id=$3',[...args,seq.toString(),floor.toString()]);
      if(floor>BigInt(row.floor))await client.query('DELETE FROM realtime_delivery_events WHERE project_id=$1 AND environment_id=$2 AND sequence<=$3',[event.projectId,event.environmentId,floor.toString()]);
      return true;
    });
  },
  async head(c:RealtimeConnection):Promise<string>{
    const rows=await postgres.query<{head:string}>('SELECT head FROM realtime_delivery_heads WHERE project_id=$1 AND environment_id=$2 AND organization_id=$3',[c.projectId,c.environmentId,c.organizationId]);
    return rows[0]?.head||'0';
  },
  async read(c:RealtimeConnection,cursor:string):Promise<{cursor:string;events:RealtimeCdcEvent[]}>{
    if(!/^\d{1,19}$/.test(cursor)||BigInt(cursor)>9223372036854775807n)throw new ReplayGap('Invalid replay cursor.');
    return postgres.transaction(async client=>{
      const row=(await client.query('SELECT head,floor FROM realtime_delivery_heads WHERE project_id=$1 AND environment_id=$2 AND organization_id=$3 FOR SHARE',[c.projectId,c.environmentId,c.organizationId])).rows[0];
      const head=BigInt(row?.head||0),floor=BigInt(row?.floor||0);
      if(BigInt(cursor)<floor||BigInt(cursor)>head)throw new ReplayGap('Cursor outside retained history; reload authoritative data.');
      const rows=(await client.query('SELECT sequence,event FROM realtime_delivery_events WHERE project_id=$1 AND environment_id=$2 AND sequence>$3 AND sequence<=$4 ORDER BY sequence LIMIT 8',[c.projectId,c.environmentId,cursor,head.toString()])).rows;
      return {cursor:rows.length?String(rows[rows.length-1].sequence):cursor,events:rows.map(r=>r.event as RealtimeCdcEvent)};
    });
  },
  async stats(projectId:string,environmentId:string,organizationId:string){
    const rows=await postgres.query<{head:string;floor:string}>('SELECT head,floor FROM realtime_delivery_heads WHERE project_id=$1 AND environment_id=$2 AND organization_id=$3',[projectId,environmentId,organizationId]);
    const head=rows[0]?.head||'0',floor=rows[0]?.floor||'0';
    return {head,floor,retainedEvents:Number(BigInt(head)-BigInt(floor)),retentionLimit:RETAIN};
  }
};
