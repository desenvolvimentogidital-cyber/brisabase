// Disposable Docker qualification only. Gateway itself never calls Docker.
import {createScopedGateway} from './cloud-scoped-gateway.mjs';
import {readFileSync} from 'node:fs';
if(process.env.BRISABASE_DISPOSABLE_GATEWAY!=='true')throw new Error('Qualification only');
const releases=JSON.parse(readFileSync('/operator/releases.json','utf8'));
createScopedGateway({releases,stateFile:'/operator/route.json',requireLease:true}).listen(8080,'0.0.0.0');
