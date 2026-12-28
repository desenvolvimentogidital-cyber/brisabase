import React, { useEffect, useState } from 'react';
type Scope={organizationId:string;projectId:string;environmentId:string};
type Worker={id:string;name:string;enrolled_at:string|null;last_seen_at:string|null;revoked_at:string|null;enrollment_expires_at:string|null};
type Enrollment={id:string;enrollmentToken:string;expiresInSeconds:number};
const buttonStyle='rounded border border-slate-700 px-3 py-2 text-sm text-slate-200 disabled:opacity-50';
async function request<T>(scope:Scope,path:string,init?:RequestInit):Promise<T>{
  if(!scope.organizationId||!scope.projectId||!scope.environmentId)throw new Error('Selecione o ambiente.');
  const headers=new Headers(init?.headers);
  headers.set('x-organization-id',scope.organizationId);
  headers.set('x-project-id',scope.projectId);
  headers.set('x-environment-id',scope.environmentId);
  const response=await fetch('/api/infrastructure/central/workers'+path,{...init,headers,cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.error?.message||'Falha na operação do agente.');
  return data as T;
}
function status(w:Worker){
  if(w.revoked_at)return 'Revogado';
  if(!w.enrolled_at)return w.enrollment_expires_at&&Date.parse(w.enrollment_expires_at)<=Date.now()?'Matrícula expirada':'Aguardando matrícula';
  return w.last_seen_at&&Date.now()-Date.parse(w.last_seen_at)<60000?'Contato recente':'Sem contato recente';
}
export function CloudWorkersPanel({scope,canManage}:{scope:Scope;canManage:boolean}){
  const [items,setItems]=useState<Worker[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [enrollment,setEnrollment]=useState<Enrollment|null>(null);
  const refresh=async()=>{try{setItems(await request<Worker[]>(scope,''));setLoaded(true);setError('');}catch(e){setError(e instanceof Error?e.message:'Falha ao carregar agentes.');}};
  useEffect(()=>{void refresh();const timer=window.setInterval(()=>void refresh(),30000);return()=>window.clearInterval(timer);},[scope.organizationId,scope.projectId,scope.environmentId]);
  useEffect(()=>{if(!enrollment)return;const timer=window.setTimeout(()=>setEnrollment(null),enrollment.expiresInSeconds*1000);return()=>window.clearTimeout(timer);},[enrollment]);
  const register=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);setEnrollment(null);try{setEnrollment(await request<Enrollment>(scope,'',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})}));setName('');await refresh();}catch(e){setError(e instanceof Error?e.message:'Falha ao registrar.');}finally{setBusy(false);}};
  const change=async(id:string,operation:'rotate'|'revoke')=>{
    if(busy||!window.confirm(operation==='rotate'?'Invalidar a credencial atual e gerar nova matrícula?':'Revogar permanentemente o acesso deste agente?'))return;
    setBusy(true);setEnrollment(null);try{const result=await request<Enrollment|{revoked:boolean}>(scope,'/'+id+'/'+operation,{method:'POST'});if(operation==='rotate'&&'enrollmentToken' in result)setEnrollment(result);await refresh();}catch(e){setError(e instanceof Error?e.message:'Falha na operação.');}finally{setBusy(false);}
  };
  return <section className="space-y-3 rounded-lg border border-slate-700 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-100">Agentes de infraestrutura</h3><button className={buttonStyle} onClick={()=>void refresh()}>Atualizar agentes</button></div>
    <p className="text-xs text-slate-400">Matrícula e validação de especificações. Nenhum agente executa containers nesta versão.</p>
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {canManage&&<form className="flex flex-wrap items-end gap-2" onSubmit={register}><label className="flex-1 text-sm">Nome do agente<input required maxLength={63} pattern="[a-z0-9][a-z0-9-]*" value={name} onChange={e=>setName(e.target.value)} className="block w-full rounded border border-slate-700 bg-slate-950 p-2" placeholder="vps-principal"/></label><button disabled={busy} className={buttonStyle}>Registrar agente</button></form>}
    {enrollment&&<div className="space-y-2 rounded border border-amber-700 p-3"><p className="text-sm text-amber-300">Credencial de uso único, válida por até 15 minutos. Salve em arquivo privado (0600) para matrícula. Não compartilhe.</p><textarea aria-label="Credencial temporária de matrícula" readOnly rows={5} value={JSON.stringify({id:enrollment.id,enrollmentToken:enrollment.enrollmentToken},null,2)} className="w-full rounded bg-slate-950 p-2 font-mono text-xs"/><button className={buttonStyle} onClick={()=>setEnrollment(null)}>Ocultar credencial</button></div>}
    {loaded&&items.length===0&&<p className="text-sm text-slate-400">Nenhum agente registrado neste ambiente.</p>}
    {items.map(w=><div key={w.id} className="space-y-2 rounded border border-slate-800 p-3"><div><p className="font-medium">{w.name}</p><p className="text-sm text-slate-400">{status(w)}</p>{w.last_seen_at&&<p className="text-xs text-slate-400">Último contato: {new Date(w.last_seen_at).toLocaleString('pt-BR')}</p>}</div>{canManage&&!w.revoked_at&&<div className="flex flex-wrap gap-2"><button disabled={busy} className={buttonStyle} onClick={()=>void change(w.id,'rotate')}>Nova matrícula</button><button disabled={busy} className={buttonStyle} onClick={()=>void change(w.id,'revoke')}>Revogar acesso</button></div>}</div>)}
  </section>;
}
