// Operator-approved synthetic workload, never a production application.
import {createServer} from 'node:https';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
createServer({cert:readFileSync('/identity/cert.pem'),key:readFileSync('/identity/key.pem'),ca:readFileSync('/identity/client-ca.pem'),requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2'},async(req,res)=>{
  try{
    const peer=req.socket.getPeerCertificate(),pins=JSON.parse(readFileSync('/identity/allowed-pins.json','utf8'));
    if(!req.socket.authorized||!peer.raw||!Array.isArray(pins)||!pins.includes(createHash('sha256').update(peer.raw).digest('hex'))){res.writeHead(403);res.end();return;}
    if(req.url==='/health'){res.end('ok');return;}
    if(req.url!=='/echo'||req.method!=='POST'){res.writeHead(404);res.end();return;}
    let n=0;const chunks=[];
    for await(const b of req){n+=b.length;if(n>65536){res.writeHead(413);res.end();return;}chunks.push(b);}
    res.end(Buffer.concat(chunks));
  }catch{if(!res.headersSent)res.writeHead(503);res.end();}
}).listen(8443,'0.0.0.0');
