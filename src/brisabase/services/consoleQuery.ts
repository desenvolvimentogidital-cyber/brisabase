import {useEffect,useState} from 'react';
import {useApp} from '../../context/AppContext';
export type ConsoleScope={organizationId:string;projectId:string;environmentId:string};
export function useConsoleScope(){const {activeOrganizationId,activeProjectId,activeEnvironmentId,scopePending,runtimeMode}=useApp();const scope={organizationId:activeOrganizationId,projectId:activeProjectId||'',environmentId:activeEnvironmentId};return {scope,ready:runtimeMode==='real'&&!scopePending&&Boolean(scope.organizationId&&scope.projectId&&scope.environmentId),runtimeMode};}
export async function consoleRequest<T>(scope:ConsoleScope,path:string,init:RequestInit={}):Promise<T>{
  if(!scope.organizationId||!scope.projectId||!scope.environmentId||!path.startsWith('/api/'))throw new Error('Escopo do console não disponível.');
  const headers=new Headers(init.headers);headers.set('x-organization-id',scope.organizationId);headers.set('x-project-id',scope.projectId);headers.set('x-environment-id',scope.environmentId);
  const response=await fetch(path,{...init,headers,cache:'no-store'});if(!response.ok)throw new Error('Consulta indisponível (HTTP '+response.status+').');return response.status===204?undefined as T:await response.json() as T;
}
type Snapshot<T>={key:string;data:T|null;error:string;updatedAt:string;loading:boolean};
export function useConsoleQuery<T>(path:string|null,intervalMs=0){
  const {scope,ready}=useConsoleScope();const {organizationId,projectId,environmentId}=scope;
  const key=ready&&path?JSON.stringify([organizationId,projectId,environmentId,path]):'';
  const [version,setVersion]=useState(0);const [snapshot,setSnapshot]=useState<Snapshot<T>>({key:'',data:null,error:'',updatedAt:'',loading:false});
  useEffect(()=>{
    if(!key||!path)return;
    let disposed=false,timer:number|undefined,active:AbortController|undefined;
    const captured={organizationId,projectId,environmentId};
    const load=async()=>{
      if(disposed)return;
      if(document.visibilityState==='hidden'){if(intervalMs)timer=window.setTimeout(()=>void load(),intervalMs);return;}
      active=new AbortController();const controller=active;
      setSnapshot(old=>old.key===key?{...old,loading:true}:{key,data:null,error:'',updatedAt:'',loading:true});
      try{const data=await consoleRequest<T>(captured,path,{signal:controller.signal});if(!disposed)setSnapshot({key,data,error:'',updatedAt:new Date().toISOString(),loading:false});}
      catch(error){if(!disposed&&!controller.signal.aborted)setSnapshot({key,data:null,error:error instanceof Error?error.message:'Falha na consulta.',updatedAt:'',loading:false});}
      finally{active=undefined;if(!disposed&&intervalMs)timer=window.setTimeout(()=>void load(),intervalMs);}
    };
    void load();
    const visible=()=>{if(document.visibilityState==='visible'&&!active){if(timer!==undefined)window.clearTimeout(timer);void load();}};
    document.addEventListener('visibilitychange',visible);
    return()=>{disposed=true;active?.abort();if(timer!==undefined)window.clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  },[key,path,organizationId,projectId,environmentId,intervalMs,version]);
  return {...(key&&snapshot.key===key?snapshot:{key,data:null,error:'',updatedAt:'',loading:Boolean(key)}),refresh:()=>setVersion(v=>v+1),ready};
}
