// LAB=orig|../lab  node base.ts N from
const lab=process.env.LAB??'../lab'; const { runTown } = await import(`./${lab}/town.ts`); const { madeSky } = await import(`./${lab}/sky.ts`);
const N=+process.argv[2], from=+process.argv[3], skies=(process.argv[4]??'hard').split(',');
const OUT=new Set(['storm','quake','flare','blight','illness','lack','ship','birth','death','break','slept','taken','empty']);
const avg=(x:number[])=>x.length?x.reduce((a,b)=>a+b,0)/x.length:NaN;
function thread(L:any[],id:number,d=0):number{const e=L[id];if(d>0&&OUT.has(e.kind))return d;if(d>8)return -1;let b=-1;for(const c of e.cause){const x=thread(L,c,d+1);if(x>0&&(b<0||x<b))b=x;}return b;}
for(const k of skies){
 let alive=0,yrs=0,falls=0,none=0; const ended:number[]=[]; const thr:any={}; const fw:any={}; const fy:any={},ff:any={}; let mat=0,three=0,wo=0,wf=0,wh=0,cm=0,hc=0; const early:any={}; let tf:number[]=[]; let births=0;
 const g:any={seat:[0,0],sent:[0,0],months:[0,0],weary:[0,0],keeper:[0,0],alone:[0,0],slept:[0,0],taken:[0,0],blamed:[0,0],dead:[0,0],door:[0,0],goer:[0,0]};
 const kids:number[]=[]; const heavy:any={}; let changes=0,joinAfter=[0,0],pop:number[]=[]; let coldTop:number[]=[]; const deaths:any={}; const dyear=new Array(10).fill(0); let failed=0; let maxGap:number[]=[]; let sl=0, bw=0;
 for(let i=0;i<N;i++){const s=from+i; let W:any; const r=runTown({sky:madeSky(k,s),crew:s,luck:s,watch:(t:any)=>{W=t.woman; if(t.m%12===0){for(const p of t.live)if(t.grown(p)){const w=W[p];g.months[w]++;g.weary[w]+=t.weary[p];if(t.trade&&t.trade[p]===1)g.keeper[w]++;if(t.table[p]<0)g.alone[w]++;} for(const q of t.seats.who)g.seat[W[q]]++;}
   if(t.m===359){const v:number[]=[];for(const p of t.live)if(t.grown(p)){let c=0;for(let j=p*t.T;j<p*t.T+t.T;j++)if(t.tw[j]>=0&&t.tv[j]<-.2)c++;v.push(c);}v.sort((a,b)=>b-a);const tot=v.reduce((a,b)=>a+b,0);if(tot>5)coldTop.push(v.slice(0,Math.ceil(v.length/5)).reduce((a,b)=>a+b,0)/tot);}
 }});
 const L=r.log; alive+=+r.alive; const y=r.months/12; yrs+=y; falls+=r.falls; failed+=r.failed; none+=+(r.falls===0); if(!r.alive)ended.push(Math.round(y)); changes+=r.formChanges; pop.push(r.pop);
 for(const [a,b] of Object.entries(r.deaths))deaths[a]=(deaths[a]??0)+(b as number);
 for(const [a,b] of Object.entries(r.forms))fy[a]=(fy[a]??0)+(b as number)/12; for(const e of L)if(e.kind==='fell')ff[e.form]=(ff[e.form]??0)+1;
 for(const e of L){const t=thr[e.kind]??=[0,0];t[1]++;if(thread(L,e.id)>0)t[0]++; if(e.m<16&&e.weight>0&&e.m>0)early[e.kind]=(early[e.kind]??0)+1;
  if(e.kind==='rising'){const c=L[e.cause[0]];const key=c?.kind+(c?.kind==='death'?':'+c.x.why:c?.a!==undefined?':'+c.a:'');fw[key]??=[0,0];fw[key][0]++;if(L.some((x:any)=>x.kind==='fell'&&x.cause[0]===e.id))fw[key][1]++;}
  if(e.first&&e.kind!=='who'&&!e.x?.custom&&e.first.length>2){mat++;const f=e.first.filter((v:number)=>v>=.15*e.n).length;if(f>=3)three++;if(e.x.wins){cm++;wo+=+(e.x.wins.one!==e.x.wins.all);wf+=+(e.x.wins.five!==e.x.wins.all);wh+=+(e.x.wins.hears!==e.x.wins.all);}}
  if(e.kind==='birth'){births++;} if(e.kind==='slept')g.slept[W[e.who[0]]]++; if(e.kind==='taken')g.taken[W[e.who[0]]]++; if(e.kind==='door'){g.door[W[e.by[0]]]++;if(e.x.goer>=0)g.goer[W[e.x.goer]]++;} if(e.kind==='death'){for(const p of e.who)g.dead[W[p]]++; dyear[Math.min(9,Math.floor(e.m/120))]+=e.who.length;}}
 // children of women who landed and reached 42 or died... all women born before month (end-42y) and alive to 42
 {const born:any={};const c:any={};for(const e of L)if(e.kind==='birth'){born[e.who[0]]=e.m;const mo=e.who.find((p:number,ix:number)=>ix===1);c[mo]=(c[mo]??0)+1;}const died:any={};for(const e of L)if(e.kind==='death')for(const p of e.who)died[p]=e.m;for(const q in born)if(W[+q]&&born[q]+42*12<r.months&&!(died[q]<born[q]+42*12))kids.push(c[q]??0);}
 // silence: longest time without an entry of weight 2+
 let last=0,mg=0;for(const e of L)if(e.weight>=2){mg=Math.max(mg,e.m-last);last=e.m;}mg=Math.max(mg,r.months-last);maxGap.push(mg/12);
 const top=L.filter((x:any)=>x.weight>0).sort((a:any,b:any)=>b.weight-a.weight||(b.n??0)-(a.n??0)).slice(0,3);for(const t of top)heavy[t.kind]=(heavy[t.kind]??0)+1;
 }
 const c=yrs/100; console.log(`\n== ${lab} ${k} n=${N} from ${from}: alive ${(100*alive/N).toFixed(0)}% years ${(yrs/N).toFixed(1)} falls/c ${(falls/c).toFixed(2)} none ${(100*none/N).toFixed(0)}% failed/c ${(failed/c).toFixed(1)} form changes/c ${(changes/c).toFixed(1)} median pop ${pop.sort((a,b)=>a-b)[N>>1]}`);
 const b10=new Array(10).fill(0);for(const e of ended)b10[Math.min(9,Math.floor(e/10))]++;console.log('ended by decade',b10.join(' '),'| deaths by decade',dyear.join(' '),'| deaths',JSON.stringify(deaths));
 console.log('falls per century under each form',Object.keys(fy).map(f=>`${f} ${((ff[f]??0)/fy[f]*100).toFixed(1)} (${(fy[f]/yrs*100).toFixed(0)}% of years)`).join(', '));
 console.log('what began risings [risings, falls]',JSON.stringify(fw));
 console.log('thread share by kind',Object.entries(thr).map(([a,b]:any)=>`${a} ${(100*b[0]/b[1]).toFixed(0)}% of ${b[1]}`).join(', '));
 console.log(`matters with votes ${mat}; three answers with 15%+ of first wishes ${(100*three/mat).toFixed(0)}%; another taken than by all: one ${(100*wo/cm).toFixed(0)}% five ${(100*wf/cm).toFixed(0)}% hears ${(100*wh/cm).toFixed(0)}%`);
 console.log('entries with weight in months 1-15, per town',Object.entries(early).map(([a,b]:any)=>a+' '+(b/N).toFixed(2)).join(', '));
 console.log('children of women born here who lived to 42:',avg(kids).toFixed(2),'n',kids.length,'| share of cold ties held by the fifth with most, year 30:',avg(coldTop).toFixed(2));
 const R=(x:number[])=>((x[0]/g.months[0])/(x[1]/g.months[1])).toFixed(2); console.log('men against women per year lived grown:',Object.entries(g).filter(([a])=>a!=='months').map(([a,b]:any)=>`${a} ${R(b)} (${b.map((v:number)=>Math.round(v)).join('/')})`).join(', '));
 console.log('longest silence (weight 2+), years: median',maxGap.sort((a,b)=>a-b)[N>>1].toFixed(0),'heaviest three',Object.entries(heavy).sort((a:any,b:any)=>b[1]-a[1]).map(([a,b]:any)=>a+' '+(100*b/(3*N)).toFixed(0)+'%').join(', '));
}
