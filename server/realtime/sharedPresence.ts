import {postgres} from '../db/postgres';
import {config} from '../config';
import {RealtimeConnection} from './types';
export const sharedPresence={
  async track(c:RealtimeConnection,channel:string,state:Record<string,any>){
    if(config.testMode)return;
    if(Buffer.byteLength(JSON.stringify(state))>2048)throw Error('Presence metadata exceeds 2 KiB.');
    await postgres.transaction(async client=>{
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1),6)",[JSON.stringify([c.projectId,c.environmentId,channel.toLowerCase()])]);
      await client.query('DELETE FROM realtime_presence_leases WHERE project_id=$1 AND environment_id=$2 AND channel=$3 AND expires_at<=now()',[c.projectId,c.environmentId,channel.toLowerCase()]);
      const n=(await client.query('SELECT count(*)::int AS count FROM realtime_presence_leases WHERE project_id=$1 AND environment_id=$2 AND channel=$3 AND connection_id<>$4',[c.projectId,c.environmentId,channel.toLowerCase(),c.id])).rows[0];
      if(n.count>=100)throw Error('Presence channel capacity exceeded.');
      await client.query("INSERT INTO realtime_presence_leases(project_id,environment_id,channel,connection_id,state,expires_at) VALUES($1,$2,$3,$4,$5,LEAST(now()+interval '10 seconds',to_timestamp($6/1000.0))) ON CONFLICT(project_id,environment_id,channel,connection_id) DO UPDATE SET state=EXCLUDED.state,expires_at=EXCLUDED.expires_at",[c.projectId,c.environmentId,channel.toLowerCase(),c.id,JSON.stringify({userId:c.userId||'service',connectionId:c.id,status:'online',metadata:state,joinedAt:new Date().toISOString()}),c.authorizedUntil||0]);
    });
  },
  async renew(c:RealtimeConnection){
    if(config.testMode)return;
    await postgres.execute("UPDATE realtime_presence_leases SET expires_at=LEAST(now()+interval '10 seconds',to_timestamp($2/1000.0)) WHERE connection_id=$1 AND expires_at>now()",[c.id,c.authorizedUntil||0]);
  },
  async remove(c:RealtimeConnection,channel?:string){
    if(config.testMode)return;
    await postgres.execute('DELETE FROM realtime_presence_leases WHERE connection_id=$1 AND ($2::text IS NULL OR channel=$2)',[c.id,channel?.toLowerCase()||null]);
  },
  async sync(c:RealtimeConnection,channel:string){
    const rows=await postgres.query<{state:any}>('SELECT state FROM realtime_presence_leases WHERE project_id=$1 AND environment_id=$2 AND channel=$3 AND expires_at>now() ORDER BY connection_id LIMIT 100',[c.projectId,c.environmentId,channel.toLowerCase()]);
    return rows.map(r=>r.state);
  }
};
