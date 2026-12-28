// Disposable gateway image entrypoint. No Docker socket or host port.
import {createScopedGateway} from './cloud-scoped-gateway.mjs';
import {readFileSync} from 'node:fs';
createScopedGateway({releases:JSON.parse(readFileSync('/operator/releases.json','utf8')),stateFile:'/operator/route.json',requireLease:true,requireTls:true,requireMtls:true,clientIdentityFile:'/client/identity.json',clientPolicyFile:'/operator/client-policy.json'}).listen(8080,'0.0.0.0');
