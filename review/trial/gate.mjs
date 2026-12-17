import http from 'node:http';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
process.umask(0o077);
const rand=()=>randomBytes(32).toString('base64url');
const entry=rand(),session=rand(),test=rand(),testSession=rand();
const end=Date.now()+2*3600000;
let origin='',child, testUntil=Date.now()+15*60000;
const invite=JSON.parse(fs.readFileSync('../phone/.private/invites.json','utf8'));
const equal=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/style.css',['style.css','text/css']],['/bundle.js',['bundle.js','application/javascript']],['/course.svg',['course.svg','image/svg+xml']]]);
const allowed=['/api/enroll/options','/api/enroll','/api/login/options','/api/login','/api/pick/options','/api/pick'];
const gateScript=`(async()=>{const code=location.hash.slice(1);history.replaceState(null,'','/');if(!code)return;document.querySelector('p').textContent='Opening your practice round…';try{const r=await fetch('/enter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});if(r.ok){location.replace('/');return}}catch{}document.querySelector('p').textContent='Unable to start this session. Scan the current code again.';})();`;
const srv=http.createServer(async(req,res)=>{
 const deny=(code=403)=>{res.writeHead(code);res.end('Private practice')};
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Permissions-Policy','camera=(),microphone=(),geolocation=(),publickey-credentials-create=(self),publickey-credentials-get=(self)');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://api.drand.sh https://api2.drand.sh https://api3.drand.sh; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
 try{
 if(!origin||Date.now()>=end||req.headers.host!==new URL(origin).host)return deny();
 if(req.headers['x-forwarded-proto']!=='https')return deny();
 const cookie=(req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith('__Host-od='))?.slice(10);
 const canTest=Date.now()<testUntil&&!fs.existsSync('testing-done');
 const testUser=canTest&&equal(cookie,testSession);
 const auth=equal(cookie,session)||testUser;
 const post=req.method==='POST',path=req.url;
 if(post&&(req.headers.origin!==origin||req.headers['content-type']!=='application/json'))return deny();
 if(!post&&req.method!=='GET')return deny(405);
 if(!post&&path==='/enter.js'){res.setHeader('Content-Type','application/javascript');return res.end(gateScript)}
 if(!auth&&!post&&path==='/'){
 res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private practice</title><p>Scan the private QR code to open practice.</p><script src="/enter.js"></script></html>')}
 if(!auth&&path!=='/enter')return deny();
 if(auth&&!post&&assets.has(path)){
 const [file,mime]=assets.get(path);res.setHeader('Content-Type',mime);return res.end(fs.readFileSync('../phone/public/'+file));
 }
 let body='';
 if(post){
  for await (const chunk of req){body+=chunk.toString();if(body.length>24576)return deny(413)}
  if(path==='/enter'){
   const code=JSON.parse(body).code;
   const val=equal(code,entry)?session:canTest&&equal(code,test)?testSession:null;
   if(!val)return deny();
   res.setHeader('Set-Cookie','__Host-od='+val+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.max(0,Math.floor((end-Date.now())/1000)));
   res.writeHead(204);return res.end();
  }
  if(!allowed.includes(path))return deny(404);
  if(path==='/api/enroll/options')body=JSON.stringify({invite:invite[testUser?'p02':'p01']});
 }else if(!/^\/api\/board(\?slot=\d{7})?$/.test(path))return deny(404);
 const api=await fetch('http://127.0.0.1:18793'+path,{method:req.method,headers:{'Content-Type':'application/json','Origin':origin},body:post?body:undefined,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!(api.headers.get('content-type')||'').startsWith('application/json'))return deny(502);
 res.setHeader('Content-Type','application/json');res.writeHead(api.status);res.end(await api.text());
 }catch{if(!res.headersSent)deny(503);else res.end()}
});
function stop(){child?.kill('SIGTERM');srv.close();setTimeout(()=>process.exit(0),800).unref()}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
srv.listen(18792,'127.0.0.1',()=>{
 child=spawn('./cloudflared',['tunnel','--no-autoupdate','--url','http://127.0.0.1:18792'],{env:{PATH:process.env.PATH,HOME:process.env.HOME}});
 for(const pipe of [child.stdout,child.stderr]) pipe.on('data',d=>{
 const msg=d.toString();const m=msg.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
 if(m&&!origin){
  origin=m[0];fs.writeFileSync('connection.json',JSON.stringify({origin,end,entry,test,pid:process.pid}),{mode:0o600});
  console.log('Tunnel assigned',origin,'expires',new Date(end));
 }
 if(/quick Tunnel|Registered tunnel connection/i.test(msg))console.log('Tunnel connection registered.');
 if(/ ERR |failed|error=/i.test(msg))console.log(msg.replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,450));
 });
 child.on('exit',code=>{console.log('Tunnel closed',code);process.exit(code??0)});
});
setTimeout(stop,Math.max(0,end-Date.now()));
