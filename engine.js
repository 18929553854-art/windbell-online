function match24(teams,kind,now){
 return {teams,kind,active:[0,0],shields:kind===8&&teams.every(a=>a.length>=4)?[4,4]:[2,kind===6?3:2],swap:[0,0],fast:[now+1100,now+1100],hits:[0,0],started:now,phase:'intro',until:now+950,win:null}
}
function actor24(s,j){return s.teams[j][s.active[j]]}
function damage24(s,w,k){
 const a=actor24(s,w),b=actor24(s,1-w),m=a.moves[k]
 return Math.floor(.65*a.atk/b.def*m.p*m.mult[s.active[1-w]])+1
}
function command24(s,w,a,now){
 if(s.win!==null)return
 let m=actor24(s,w),k=a.k
 if(a.op==='quit'){s.win=1-w;return}
 if(s.phase==='charge'){
  if(s.w===w&&a.op==='power'&&Number.isInteger(k))s.power=Math.max(s.power,Math.min(8,k))
  if(s.w!==w&&a.op==='shield'&&now<s.until&&s.shields[w]>0&&s.block===null)s.block=!!k
  return
 }
 if(s.phase!=='fight')return
 if(a.op==='swap'&&Number.isInteger(k)&&k!==s.active[w]&&s.teams[w][k]?.hp>0&&now>=s.swap[w]){
 s.active[w]=k;s.swap[w]=now+45000;s.fast[w]=now+500
 }
 if(a.op==='charge'&&(k===1||k===2)&&m.energy>=m.moves[k].e){
 m.energy-=m.moves[k].e
 Object.assign(s,{phase:'charge',until:now+4000,w,k,power:0,block:null})
 }
}
function advance24(s,now){
 if(s.win!==null)return
 if(s.phase==='intro'&&now>=s.until)s.phase='fight'
 if(s.phase==='charge'&&now>=s.until){
 const defender=1-s.w
 s.block=s.block===true&&s.shields[defender]>0
 s.shields[defender]=Math.max(0,s.shields[defender]-(s.block?1:0))
 s.phase='burst';s.until=now+1550
 }else if(s.phase==='burst'&&now>=s.until){
 const m=actor24(s,1-s.w)
 m.hp=Math.max(0,m.hp-(s.block?1:Math.ceil(damage24(s,s.w,s.k)*(.5+s.power/16))))
 s.phase='fight';s.fast=[now+430,now+430]
 }
 if(s.phase!=='fight')return
 for(const w of [0,1]){
 const m=actor24(s,w)
 if(!m.hp){
 let n=s.teams[w].findIndex(x=>x.hp>0)
 if(n<0){s.win=s.teams[1-w].some(x=>x.hp>0)?1-w:2;return}
 s.active[w]=n;s.fast[w]=now+700
 }
 }
 if(s.kind!==8&&now-s.started>=(s.kind===6?150000:90000)){s.win=1;return}
 if(s.kind!==8){
 let m=actor24(s,1),k=[1,2].filter(k=>m.energy>=m.moves[k].e).sort((a,b)=>damage24(s,1,b)-damage24(s,1,a))[0]
 if(k){command24(s,1,{op:'charge',k},now);s.power=8;return}
 }
 let hits=[0,0]
 for(let w of [0,1])if(now>=s.fast[w]){
 let m=actor24(s,w),move=m.moves[0]
 m.energy=Math.min(100,m.energy+move.e);s.fast[w]=now+move.ms;s.hits[w]++;hits[1-w]=damage24(s,w,0)
 }
 for(let j of [0,1]){let m=actor24(s,j);m.hp=Math.max(0,m.hp-hits[j])}
}
if(typeof module!=='undefined')module.exports={match24,advance24,command24}
