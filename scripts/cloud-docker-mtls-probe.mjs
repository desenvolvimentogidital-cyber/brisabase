// Operator-only CI probe: executed inside the explicitly scoped gateway.
// No public endpoint; Docker is used for health control, never user data traffic.
import {execFileSync} from 'node:child_process';
const id=/^[a-f0-9]{64}$/,label='io.brisabase.executor.qualification';
export function createDockerMtlsProbe({group,networkId,gatewayId,gatewayImage}){
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
  if(!/^[a-f0-9-]{36}$/.test(group)||!id.test(networkId)||!id.test(gatewayId)||!/^sha256:[a-f0-9]{64}$/.test(gatewayImage))throw new Error('Invalid gateway identity.');
  const run=(args,options={})=>execFileSync('docker',args,{encoding:'utf8',timeout:4000,maxBuffer:1024*1024,stdio:['ignore','pipe','ignore'],...options}).trim();
  return (key,target)=>{
    try{
      const g=JSON.parse(run(['inspect','--type','container',gatewayId]))[0];
      const networks=Object.values(g.NetworkSettings?.Networks||{});
      if(g.Id!==gatewayId||g.Image!==gatewayImage||g.Config.Labels?.[label]!==group||!g.State.Running||networks.length!==1||networks[0].NetworkID!==networkId)return false;
      // Only release ID is passed; the immutable gateway fixture independently
      // reads its operator map and mounted credential bundle.
      if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(key))return false;
      const result=JSON.parse(run(['exec','--user','10001:10001',gatewayId,'node','/app/health-probe.mjs',key]));
      return result.status===200&&result.host===target.host&&result.port===target.port&&result.fingerprint===target.fingerprint;
    }catch{return false;}
  };
}
