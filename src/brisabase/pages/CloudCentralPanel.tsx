import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CloudWorkersPanel } from './CloudWorkersPanel';
import { QuotaBar } from '../components/common/ConsoleStatus';

type Workload = {id:string;name:string;image:string;cpu_millis:number;memory_mib:number;port:number;status:string;qualification_status:string;qualification_attempts:number};
type Central = {catalog:{id:string;name:string;path:string|null;mode:string}[];workloads:Workload[];usage:{workloads:number;cpuMillis:number;memoryMiB:number};limits:{workloads:number;cpuMillis:number;memoryMiB:number};canManage:boolean;executionEnabled:boolean};
async function scopedApi<T>(scope:{organizationId:string;projectId:string;environmentId:string},path:string,init?:RequestInit):Promise<T>{
  if(!scope.organizationId||!scope.projectId||!scope.environmentId)throw new Error('Selecione um projeto e ambiente.');
  const headers=new Headers(init?.headers);
  headers.set('x-organization-id',scope.organizationId);headers.set('x-project-id',scope.projectId);headers.set('x-environment-id',scope.environmentId);
  const response=await fetch('/api/infrastructure/central'+path,{...init,headers});
  const data=await response.json().catch(()=>null);
  if(!response.ok) throw new Error(data?.error?.message||'Falha ao consultar infraestrutura.');
  return data as T;
}
export function CloudCentralPanel(){
  const {activeOrganizationId,activeProjectId,activeEnvironmentId}=useApp();
  const scope={organizationId:activeOrganizationId,projectId:activeProjectId||'',environmentId:activeEnvironmentId};
  return <CloudCentralScope key={JSON.stringify(scope)} scope={scope}/>;
}
function CloudCentralScope({scope}:{scope:{organizationId:string;projectId:string;environmentId:string}}){
  const api=<T,>(path:string,init?:RequestInit)=>scopedApi<T>(scope,path,init);
  const [data,setData]=useState<Central|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [name,setName]=useState('');
  const [image,setImage]=useState('');
  const [key,setKey]=useState('');
  const refresh=async()=>{try{setData(await api<Central>(''));setError('');}catch(e){setError(e instanceof Error?e.message:'Falha ao consultar.');}};
  useEffect(()=>{void refresh();},[]);
  const create=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);const requestKey=key||crypto.randomUUID();setKey(requestKey);try{await api('/workloads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestKey,name,image,cpuMillis:500,memoryMiB:512,port:8080})});setName('');setImage('');setKey('');await refresh();}catch(e){setError(e instanceof Error?e.message:'Falha ao registrar.');}finally{setBusy(false);}};
  const cancel=async(id:string)=>{if(busy)return;setBusy(true);try{await api('/workloads/'+id+'/cancel',{method:'POST'});await refresh();}catch(e){setError(e instanceof Error?e.message:'Falha ao cancelar.');}finally{setBusy(false);}};
  return <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-slate-100">Central de infraestrutura própria</h2><button onClick={()=>void refresh()} className="rounded border border-slate-700 px-3 py-2 text-sm">Atualizar</button></div>
    <p className="text-sm text-slate-400">Solicitações registradas no projeto e ambiente selecionados. Execução em containers ainda desabilitada; nenhuma contratação externa automática.</p>
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {!data?<p className="text-sm text-slate-400">Aguardando dados do servidor.</p>:<>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{data.catalog.map(s=><div key={s.id} className="rounded border border-slate-700 p-3"><p className="font-medium">{s.name}</p><p className="text-xs text-slate-400">{s.mode==='existing-engine'?'Módulo existente':s.mode==='disabled'?'Desabilitado':'Aguardando agente'}</p></div>)}</div>
      <div className="grid gap-3 sm:grid-cols-3"><QuotaBar label="Reservas do projeto" used={data.usage.workloads} limit={data.limits.workloads}/><QuotaBar label="CPU reservada" unit="mCPU" used={data.usage.cpuMillis} limit={data.limits.cpuMillis}/><QuotaBar label="Memória reservada" unit="MiB" used={data.usage.memoryMiB} limit={data.limits.memoryMiB}/></div>
      {data.canManage&&<form onSubmit={create} className="grid gap-2"><label className="text-sm">Nome<input required maxLength={63} pattern="[a-z0-9][a-z0-9-]*" value={name} onChange={e=>{setName(e.target.value);setKey('');}} className="block w-full rounded border border-slate-700 bg-slate-950 p-2"/></label><label className="text-sm">Imagem imutável (digest SHA-256)<input required maxLength={512} value={image} onChange={e=>{setImage(e.target.value);setKey('');}} placeholder="repositorio/imagem@sha256:..." className="block w-full rounded border border-slate-700 bg-slate-950 p-2"/></label><p className="text-xs text-slate-400">Reserva: 0,5 vCPU, 512 MiB, porta interna 8080. Não inicia container.</p><button disabled={busy} className="rounded bg-purple-600 px-3 py-2 font-medium text-white disabled:opacity-50">Registrar solicitação</button></form>}
      <div className="space-y-2">{data.workloads.length===0&&<p className="text-sm text-slate-400">Nenhuma solicitação registrada neste ambiente.</p>}{data.workloads.map(w=><div key={w.id} className="rounded border border-slate-700 p-3"><p className="font-medium">{w.name} · {w.status==='cancelled'?'Cancelada':'Aguardando agente'}</p><p className="break-all text-xs text-slate-400">{w.image}</p><p className="text-xs">{w.cpu_millis} mCPU · {w.memory_mib} MiB · porta {w.port}</p>{w.status!=='cancelled'&&<p className="text-xs text-slate-400">Qualificação: {({pending:'Pendente',leased:'Em análise',qualified:'Especificação aprovada',rejected:'Rejeitada',exhausted:'Tentativas esgotadas'} as Record<string,string>)[w.qualification_status]||w.qualification_status} · {w.qualification_attempts}/3 tentativas</p>}{data.canManage&&w.status==='pending_worker'&&<button disabled={busy} onClick={()=>{if(window.confirm('Cancelar a reserva '+w.name+'?'))void cancel(w.id);}} className="mt-2 rounded border border-slate-600 px-3 py-1 text-sm">Cancelar reserva</button>}</div>)}</div>
      <CloudWorkersPanel scope={scope} canManage={data.canManage}/>
    </>}
  </section>;
}
