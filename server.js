const {WebSocketServer}=require('ws'),http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto')
const {match24,advance24,command24}=require('./engine')
const rooms=new Map(),server=http.createServer((q,r)=>{
 if(q.url==='/health'){r.writeHead(200,{'Content-Type':'application/json'});return r.end(JSON.stringify({ok:true,version:37}))}
 if((q.url==='/'||q.url==='/index.html')&&fs.existsSync(__dirname+'/index.html')){r.setHeader('content-type','text/html;charset=utf-8');return fs.createReadStream(__dirname+'/index.html').pipe(r)}
 if(q.url==='/'&&fs.existsSync(__dirname+'/client.1')&&fs.existsSync(__dirname+'/client.2')){
 r.setHeader('content-type','text/html;charset=utf-8')
 fs.createReadStream(__dirname+'/client.1').on('end',()=>fs.createReadStream(__dirname+'/client.2').pipe(r)).pipe(r,{end:false});return
 }
 r.end('Windbell room service v37')
})
const ws=new WebSocketServer({server,maxPayload:32768})
function send(p,t,v){if(p?.s?.readyState===1&&p.s.bufferedAmount<500000)p.s.send(JSON.stringify({t,v,now:Date.now()}))}
function cast(r,t,v){for(let p of r.users)send(p,t,v)}
const receipts=new Map()
function resetTrade(r,why=''){
 r.rev=crypto.randomUUID();r.why=why
 for(const q of r.users){q.ok=false;q.offer=null}
}
function tradeList(r){
 cast(r,'trade',{code:r.code,rev:r.rev,why:r.why,users:r.users.map(q=>({id:q.id,name:q.name,on:!!q.s,ok:!!q.ok,offer:q.offer}))})
}
function trade(p,t,v){
 const r=p.r
 if(t==='offer35'&&v&&JSON.stringify(v).length<2000&&/^[a-f0-9]{32}$/.test(v.id)){
   p.offer=v;r.rev=crypto.randomUUID();r.why=''
   for(const q of r.users)q.ok=false
 }else if(t==='cancel35')resetTrade(r,p.id)
 else if(t==='yes35'&&v===r.rev&&r.users.length===2&&r.users.every(q=>q.offer&&q.s?.readyState===1)&&r.users[0].offer.id!==r.users[1].offer.id){
   p.ok=true
   if(r.users.every(q=>q.ok)){
    for(const q of r.users){
     const receipt={out:q.offer.id,incoming:r.users.find(x=>x!==q).offer,rev:r.rev}
     const key=q.key+':'+r.rev
     receipts.set(key,receipt);setTimeout(()=>receipts.delete(key),3600000).unref()
     send(q,'done35',receipt)
    }
    resetTrade(r,'done')
   }
 }
 tradeList(r)
}
function list(r){if(r.trade)return tradeList(r);cast(r,'room',{code:r.code,arena:!!r.arena,mins:r.mins,start:r.start,seed:r.seed,users:r.users.map(p=>({id:p.id,name:p.name,role:p.role,on:!!p.s}))})}
function courts(r){
 cast(r,'courts',[...r.pairs].filter(d=>d.game).map(d=>({id:d.id,field:d.field,names:d.players.map(p=>p.name)})))
}
function finishWatch(d){
 for(const q of d.r.users)if(q.watch===d){send(q,'watchEnd',{id:d.id,win:d.game.win});q.watch=null}
 courts(d.r)
}
function clearPair(d,msg){
 d.r.pairs.delete(d);if(d.game)finishWatch(d)
 for(let p of d.players){p.pair=null;p.pad=null;send(p,'out',msg)}
}
function drop(p){
 let r=p.r;if(!rooms.has(r.code))return
 if(p===r.users[0]){rooms.delete(r.code);cast(r,'closed','房主已解散房间');for(let q of r.users)q.s?.close();return}
 if(p.lock&&r.claims.get(p.lock)?.owner===p.id){r.claims.delete(p.lock);cast(r,'claim',[p.lock,'',0]);p.lock=null}
 if(p.pair)clearPair(p.pair,'对方已退出')
 r.users=r.users.filter(q=>q!==p);if(r.trade)resetTrade(r,"left");list(r)
}
function sync(r){cast(r,'claims',[...r.claims].map(([id,v])=>[id,v.owner,v.until]))}
function valid(a){return Array.isArray(a)&&a.length&&a.length<=6&&a.every(x=>Number.isInteger(x.i)&&x.i>=0&&x.i<277&&Number.isInteger(x.cp)&&x.cp>0&&Array.isArray(x.moves)&&x.moves.length===3&&x.moves.every(m=>typeof m.name==='string'&&/^[\p{L}\p{N} ·・－-]{1,30}$/u.test(m.name)&&Number.isFinite(m.p)&&m.p>0&&m.p<500&&Number.isFinite(m.e)&&m.e>0&&m.e<=100&&Array.isArray(m.mult)&&m.mult.every(n=>n>0&&n<=4))&&x.max>0&&x.max<=500&&x.atk>0&&x.def>0)}
ws.on('connection',s=>{
 let p,count=0,last=Date.now()
 function err(v){send({s},'error',v)}
 s.on('message',buf=>{try{
 let {t,v}=JSON.parse(buf),now=Date.now()
 if(now-last>1000){count=0;last=now}
 if(++count>70)return s.close()
 if(!p){
 if(t==='receipt35')return send({s},'receipt35',receipts.get(v)||null)
 let r=rooms.get(v.code)
 if(t==='rejoin36'){
 const q=r?.users.find(u=>u.key===v.key&&u.id===v.id)
 if(!q||r.trade||!r.start||r.seed!==v.seed)return err('该局已结束或重返凭据失效')
 if(q.s?.readyState===1)return err('原设备仍在线，请先关闭旧页面，稍后重试')
 p=q;p.s=s
 if(p.pair)clearPair(p.pair,'对方重新进入了房间，请重新站位')
 p.pad=null
 }else if(t==='resume'){
 p=r?.users.find(q=>q.key===v.key&&!q.s)
 if(!p)return err('房间已关闭或重连过期')
 p.s=s
 }else{
 const arena=t==='arenaCreate'||t==='arenaJoin'
 if(!['tradeCreate','create','join','arenaCreate','arenaJoin'].includes(t)||typeof v.name!=='string'||!/^[-_\p{L}\p{N}]{2,12}$/u.test(v.name))return err('请填写 2–12 位中文、字母、数字或下划线')
 if(t==='tradeCreate'||t==='create'||t==='arenaCreate'){
 let code;do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code))
 r={code,trade:t==="tradeCreate",rev:crypto.randomUUID(),arena,users:[],mins:arena?0:15,start:arena?now-1:0,seed:crypto.randomInt(1,999999999),claims:new Map(),pairs:new Set()};rooms.set(code,r)
 }
 if(!r)return err('房间不存在或已关闭')
 if(r.trade&&(arena||r.users.length>=2))return err(arena?'请从首页加入交换房':'交换房已满，最多两人')
 if(r.arena&&!arena)return send({s},'arenaRedirect',r.code)
 if(!r.arena&&arena)return err('这是探索房，请从首页加入')
 if(r.start&&!r.arena)return err('该探索房已开局')
 if(r.users.some(q=>q.name===v.name))return err('房间内已有同名玩家')
 p={id:crypto.randomUUID(),key:crypto.randomUUID(),s,r,role:Number.isInteger(v.role)&&v.role>=0&&v.role<86?v.role:0,name:v.name};r.users.push(p)
 }
 send(p,'id',{id:p.id,key:p.key,code:r.code});list(r);sync(r);courts(r);return
 }
 const r=p.r,host=p===r.users[0],d=p.pair,end=r.start+r.mins*60000
 if(t==='leave'){drop(p);s.close();return}
 if(r.trade)return trade(p,t,v)
 if(!r.start){
 if(host&&t==='duration'&&Number.isSafeInteger(v)&&v>=3&&v<Number.MAX_SAFE_INTEGER/60000)r.mins=v
 if(host&&t==='start')r.start=now+3000
 list(r);return
 }
 if(t==='pos'&&[v.x,v.y,v.area,v.dir].every(Number.isFinite)){
 const bounded=(a,max)=>Number.isInteger(a)&&a>=0&&a<=max?a:0
 p.pos={x:v.x,y:v.y,dir:bounded(v.dir,3),area:v.area,sex:v.sex===1?1:0,role:v.role===undefined?(v.sex===1?1:0):bounded(v.role,85),
   zone:bounded(v.zone??v.area,8),task:bounded(v.task,10),target:bounded(v.target,276),
   court:p.watch?.field||d?.field||bounded(v.court,5),inside:v.area===-1?[Math.min(215,Math.max(25,+v.ix||120)),Math.min(1,Math.max(0,+v.iy||.75))]:undefined}
 }
 if(t==='take'&&(r.arena||now<r.start))return send(p,'busy',v)
 if(t==='take'&&typeof v==='string'&&/^[0-7]:(wild|5|6|1|2|3):[0-9]+:[0-9]+$/.test(v)&&now<=end){
 let old=r.claims.get(v),type=v.split(':')[1],delay={1:120000,2:70000,3:60000}[type]
 if(old&&old.until>now)return send(p,'busy',v)
 if(!delay&&p.lock)return send(p,'busy',v)
 if(!delay)p.lock=v
 let record={owner:delay?'':p.id,until:delay?now+delay:9e15}
 r.claims.set(v,record);cast(r,'claim',[v,record.owner,record.until]);send(p,'taken',v)
 }
 if((t==='release'||t==='consume')&&p.lock&&v===p.lock){
 p.lock=null
 if(t==='release')r.claims.delete(v);else r.claims.set(v,{owner:'',until:9e15})
 cast(r,'claim',[v,'',t==='release'?0:9e15])
 }
 if(now<end)return
 if(t==='take')return send(p,'busy',v)
 if(t==='unwatch'){p.watch=null;return}
 if(t==='watch'&&!d){
 const game=[...r.pairs].find(a=>a.game&&a.id===v&&a.game.win===null)
 if(!game)return send(p,'watchEnd',{id:v,win:null})
 p.pad=null;p.watch=game;return
 }
 if(p.watch)return
 if(t==='pad'&&!d){
 if(v&&[...r.pairs].some(a=>a.field===1+(v.n>>1)))return send(p,'out','场地正在使用')
 p.pad=null
 if(v===null)return
 if(!Number.isInteger(v.n)||v.n<0||v.n>9||!Array.isArray(v.team)||!v.team.length||v.team.length>6||!v.team.every(x=>Number.isInteger(x.i)&&x.i>=0&&x.i<277))return
 if(r.users.some(q=>q.pad===v.n&&q.s))return send(p,'out','站位已有人')
 p.pad=v.n;p.team=v.team.map(x=>({i:x.i}))
 let other=r.users.find(q=>q.s&&!q.pair&&q.pad===(v.n^1))
 if(!other)return
 let pair={r,players:v.n%2?[other,p]:[p,other],until:now+15000,field:1+(v.n>>1)}
 r.pairs.add(pair)
 for(let q of pair.players){q.pair=pair;q.ready=false;q.squad=null;let op=q===p?other:p;send(q,'ask',{other:op.name,team:op.team,until:pair.until,field:pair.field})}
 }
 if(!d)return
 let w=d.players.indexOf(p)
 if(t==='cancel'&&!d.game)return clearPair(d,'本次对战已取消')
 if(t==='ready'&&!d.game&&valid(v)){
 p.ready=true;p.squad=v;send(d.players[1-w],'confirmed',true)
 if(d.players.every(q=>q.ready)){
 let teams=d.players.map(q=>q.squad)
 if(!teams.every((a,j)=>a.every(x=>x.moves.every(m=>m.mult.length===teams[1-j].length))))return clearPair(d,'阵容已更改')
 d.game=match24(teams,8,now);d.id=crypto.randomUUID();courts(r);d.players.forEach((q,j)=>send(q,'duel',{w:j,field:d.field}))
 }}
 if(t==='act'&&d.game)command24(d.game,w,v,now)
 }catch{err('请求无效')}})
 s.on('close',()=>{if(!p||s!==p.s)return;p.watch=null;p.s=null;if(p.r.trade)resetTrade(p.r,"lost");p.lost=Date.now();if(!p.pair)p.pad=null;list(p.r)})
})
let n=0
setInterval(()=>{
 n++;let now=Date.now()
 for(let r of rooms.values()){
 for(let q of [...r.users])if(!q.s&&q.lock&&now-q.lost>60000&&r.claims.get(q.lock)?.owner===q.id){
 r.claims.delete(q.lock);cast(r,'claim',[q.lock,'',0]);q.lock=null
 }
 for(let q of [...r.users])if(!q.s&&now-q.lost>(r.start?1800000:60000)){
 drop(q)
 }
 if(!r.start)continue
 if(n%3===0)cast(r,'map',r.users.filter(q=>q.s&&q.pos).map(q=>({...q.pos,id:q.id,name:q.name})))
 for(let d of r.pairs){
 if(!d.game){if(now>=d.until)clearPair(d,'确认超时');continue}
 advance24(d.game,now)
 if(n%2===0||d.game.win!==null)d.players.forEach(q=>send(q,'battle',d.game))
 if(n%2===0&&d.game.win===null)for(const q of r.users)if(q.watch===d)send(q,'watchFrame',{id:d.id,state:d.game})
 if(d.game.win!==null){r.pairs.delete(d);finishWatch(d);for(let q of d.players){q.pair=null;q.pad=null}}
 }
 }
},50)
const port=Number(process.env.PORT)||8080
server.listen(port,'0.0.0.0',()=>{
 console.log('Windbell V37  |  Keep this window open.  Local: http://localhost:'+port)
 try{
 for(const a of Object.values(require('node:os').networkInterfaces()).flat())
 if(!a.internal&&a.family==='IPv4')console.log('Wi-Fi: http://'+a.address+':'+port)
 }catch{console.log("Find your PC IPv4 address with ipconfig.")}
})
