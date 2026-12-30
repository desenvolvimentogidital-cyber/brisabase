// Isolated upstream for the Caddy edge contract. No application data or secrets.
import {createServer} from 'node:http';
import {URL} from 'node:url';
if(process.env.BRISABASE_DISPOSABLE_CADDY_FIXTURE!=='true')throw new Error('Disposable fixture only.');
const allowed='verified-host.contract.invalid';
createServer((req,res)=>{
  const url=new URL(req.url,'http://fixture.invalid');
  const host=String(req.headers.host||'').toLowerCase().replace(/:\d+$/,'');
  const edge=req.headers['x-brisabase-public-edge']==='1';
  const hosting=req.headers['x-brisabase-hosting-only']==='1';
  const reply=(status,body)=>{res.writeHead(status,{'content-type':'text/plain'});res.end(body);};
  if(url.pathname==='/internal/hosting/domain-authorized'){
    if(edge||hosting||url.searchParams.get('token')!=='disposable-fixture-value')return reply(403,'fixture authorization denied');
    return reply(url.searchParams.get('domain')===allowed?200:404,'fixture domain decision');
  }
  if(host==='app.contract.invalid'&&edge&&!hosting&&url.pathname==='/health/required')return reply(200,'platform healthy');
  if(host===allowed&&edge&&hosting&&url.pathname==='/index.html'&&!req.headers.cookie&&!req.headers.authorization)return reply(200,'isolated hosting fixture');
  return reply(404,'not found');
}).listen(3000,'0.0.0.0');
