const M=require('./model.js'),fs=require('fs'),d=JSON.parse(fs.readFileSync('./data.json'));const now=Date.parse(d.updated),D=M.DEFAULTS;let bad=0;
const ok=(n,c,x='')=>{console.log(c?'ok  ':'FAIL',n,x);if(!c)bad++};
// 1 mean against the closed form (rate x lognormal mean), no caps, no penalties, small spread
{const Y=400000,r=M.run(D,null,Y,{noCap:1,noPenalty:1,now}),s=r.setup;let e=0;for(const k in s.rate)e+=k==='duty'?s.rate[k]*.25*Math.exp((Math.log(12)/1.6448536)**2/2):s.rate[k]*s.median*s.scale[k]*Math.exp(s.sig**2/2);ok('mean matches formula within 4%',Math.abs(r.mean/e-1)<.04,r.mean.toFixed(3)+' vs '+e.toFixed(3));
 const L=Object.values(s.rate).reduce((a,b)=>a+b,0);ok('chance of any incident',Math.abs(r.hit-(1-Math.exp(-L)))<.003,r.hit.toFixed(4)+' vs '+(1-Math.exp(-L)).toFixed(4))}
// 2 sector rate reproduced at average controls and no live signals
{const s=M.setup(D,null);const L=['ransom','theft','supplier','insider','ai'].reduce((a,k)=>a+s.rate[k],0);ok('sector chance reproduced',Math.abs(1-Math.exp(-L)-.068)<1e-9)}
// 3 direction
const base=M.run(D,null,40000,{now}),st=x=>M.run({...D,controls:Object.fromEntries(Object.keys(D.controls).map(k=>[k,x]))},null,40000,{now});
ok('strong < partial < none',st(1).mean<base.mean&&base.mean<st(0).mean,[st(1).mean,base.mean,st(0).mean].map(x=>x.toFixed(2)).join(' < '));
const g=M.gains(D,null,40000,{now});ok('every control saves something',g.every(x=>x.saves>=0),g.map(x=>x.c+' '+x.saves.toFixed(3)).join(', '));
// 4 law
ok('no penalty before the law starts',M.run(D,null,20000,{now:Date.UTC(2025,0,1)}).penalties===0);
const f=M.run({...D,period:'full'},null,40000,{now});ok('full year has more penalties than next 12 months',f.penalties>base.penalties,`${f.penalties.toFixed(3)} > ${base.penalties.toFixed(3)}`);
{const r=M.run({...D,turnover:2e6,board:.95,period:'full'},null,40000,{now,noCap:1});ok('law starts share of year',Math.abs(base.lawFrom-(Date.UTC(2027,4,13)-now)/(365.25*864e5))<1e-9,base.lawFrom.toFixed(3));}
// MSME class: both limits count, and the limit itself is inside the class
for(const[tn,inv,want]of[[5,0,'micro'],[10,2.5,'micro'],[10.01,0,'small'],[5,2.6,'small'],[100,25,'small'],[5,30,'medium'],[500,125,'medium'],[500.01,0,'large'],[5,126,'large']])ok(`class at turnover ${tn}, investment ${inv}`,M.sizeOf(tn,inv)===want,M.sizeOf(tn,inv));
{const e=[5,50,250,2000].map(turnover=>M.run({...D,turnover},null,40000,{now}).mean);ok('average loss rises with size',e.every((x,i)=>!i||x>e[i-1]-1e-9),e.map(x=>x.toFixed(2)).join(' < '))}
// 5 live
const l=M.live(d,.3);ok('weight 0 gives no change',Object.values(M.live(d,0).factors).every(x=>x===1));console.log(l.factors);for(const x of Object.values(l.signals))console.log(' ',x.name,x.now,x.was,x.factor.toFixed(3));
const L=M.run(D,l.factors,40000,{now});
// 6 stability and time
const a=[20000,40000,160000].map(n=>{const t=Date.now(),r=M.run(D,l.factors,n,{now});return[n,r.mean.toFixed(2),r.q(.9).toFixed(2),r.q(.95).toFixed(2),r.q(.99).toFixed(2),(Date.now()-t)+'ms'].join(' ')});console.log(a.join('\n'));
console.log({hit:L.hit,fined:L.fined,pen:L.penalties,by:L.by,median:L.setup.median,sig:L.setup.sig,meanLoss:L.setup.median*Math.exp(L.setup.sig**2/2)});
for(const[t,p]of[[20,5e4],[500,1e6],[5000,5e7],[80000,3e8]]){const r=M.run({...D,turnover:t,people:p,period:'full'},l.factors,40000,{now});console.log(t,'mean',r.mean.toFixed(2),'p95',r.q(.95).toFixed(1),'p99',r.q(.99).toFixed(1),'pen',r.penalties.toFixed(3),'fined',r.fined.toFixed(4))}
process.exit(bad)
