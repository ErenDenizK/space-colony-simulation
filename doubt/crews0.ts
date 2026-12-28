const lab=process.env.LAB??'../lab'; const { runTown } = await import(`./${lab}/town.ts`); const { madeSky } = await import(`./${lab}/sky.ts`); const { MATTERS } = await import(`./${lab}/matters.ts`);
const G=12,Lk=10,from=+process.argv[2]; const avg=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length;
function icc(g:number[][]){const k=g.length,n=g[0].length,all=avg(g.flat());const b=g.reduce((s,x)=>s+n*(avg(x)-all)**2,0)/(k-1),w=g.reduce((s,x)=>s+x.reduce((a,v)=>a+(v-avg(x))**2,0),0)/(k*(n-1));const sb=Math.max(0,(b-w)/n);return sb+w>0?sb/(sb+w):0;}
let z=7;const R=()=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296;};
const names=['years','people','falls','years under one','months apart','splits','sentences','share','hand','dare','here','built','customs'];
const per:number[][]=names.map(()=>[]);let odd=0,oddn=0,odd2=0; const boots:number[][]=names.map(()=>[]);
for(let sk=0;sk<4;sk++){const sky=madeSky('hard',from+sk*17);const T:number[][][]=[];
 for(let c=0;c<G;c++){T.push([]);for(let l=0;l<Lk;l++){const r=runTown({sky,center:[0,0,0,0],crew:from+100*sk+c,luck:from+500+l});const y=r.months/12;const lean=[0,1,2,3].map(d=>{let s=0,n=0;for(const [k,v] of Object.entries(r.taken) as any)if(k!=='who')v.forEach((x:number,i:number)=>{s+=x*MATTERS[k].answers[i].lean[d];n+=x;});return n?s/n:0;});T[c].push([y,r.pop,r.falls,(r.forms.one+r.forms.hears)/12,r.partedMonths,r.parted,r.sentences,...lean,r.bench/y*10,r.customs]);}}
 names.forEach((_,d)=>{per[d].push(icc(T.map(x=>x.map(v=>v[d]))));for(let b=0;b<100;b++){const pick=Array.from({length:G},()=>T[Math.floor(R()*G)].map(v=>v[d]));boots[d].push(icc(pick));}});
 // odd one out: two towns of one crew, one of another; which pair is most alike? features: all, standardized. odd2: only what a visitor could see (years, people, falls, under one, apart, splits, sentences)
 const all=T.flat(),sd=names.map((_,d)=>{const m=avg(all.map(v=>v[d]));return Math.sqrt(avg(all.map(v=>(v[d]-m)**2)))||1;});const D=(a:number[],b:number[],dims:number[])=>dims.reduce((s,d)=>s+((a[d]-b[d])/sd[d])**2,0);
 for(let i=0;i<4000;i++){const c=Math.floor(R()*G);let e=Math.floor(R()*(G-1));if(e>=c)e++;const a=Math.floor(R()*Lk);let b=Math.floor(R()*(Lk-1));if(b>=a)b++;const x=T[c][a],y=T[c][b],o=T[e][Math.floor(R()*Lk)];const full=names.map((_,d)=>d),vis=[0,1,2,3,4,5,6,11];oddn++;if(D(x,y,full)<Math.min(D(x,o,full),D(y,o,full)))odd++;if(D(x,y,vis)<Math.min(D(x,o,vis),D(y,o,vis)))odd2++;}}
console.log(lab,'4 hard skies x 12 crews x 10 lucks, spread explained by who landed: per sky, mean, 80% range by redrawing crews');
names.forEach((n,d)=>{const b=boots[d].sort((a,b)=>a-b);console.log(n.padEnd(16),per[d].map(v=>(100*v).toFixed(0)).join(' ').padEnd(14),(100*avg(per[d])).toFixed(0)+'%',`${(100*b[40]).toFixed(0)}-${(100*b[360]).toFixed(0)}`);});
console.log('odd one out of three towns (chance 33): all numbers',(100*odd/oddn).toFixed(0),'only what one can see from outside',(100*odd2/oddn).toFixed(0));
