// one great matter turned around, with many more lucks than before. fate: years, people, falls, years under one; also: what a visitor would notice
const lab=process.env.LAB??'../lab'; const { runTown } = await import(`./${lab}/town.ts`); const { madeSky } = await import(`./${lab}/sky.ts`);
const towns=+process.argv[2],Lk=+process.argv[3],from=+process.argv[4]; const avg=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length;const v2=(x:number[])=>{const m=avg(x);return x.reduce((a,b)=>a+(b-m)**2,0)/(x.length-1);};
const keys=['alive','years','people','falls','under one'];const f=(r:any)=>[+r.alive,r.months/12,r.pop,r.falls,(r.forms.one+r.forms.hears)/12];const SETS:any={'alive, years, people':[0,1,2],'falls':[3],'years under one':[4]};
const by:any={},shift:any={},sham:number[]=[],shiftS:number[]=[];let first:any[]=[];
// Holm-free single test: largest |z| over 5 outcomes against permutations
let z0=99;const R=()=>{z0=(Math.imul(z0,1664525)+1013904223)>>>0;return z0/4294967296;};
function p(a:number[][],b:number[][],ds:number[]){const all=[...a,...b],n=a.length;const st=(ix:number[])=>{let mx=0;for(const d of ds){const x=ix.slice(0,n).map(i=>all[i][d]),y=ix.slice(n).map(i=>all[i][d]);const s=Math.sqrt(v2(x)/n+v2(y)/n)||1e9;mx=Math.max(mx,Math.abs(avg(x)-avg(y))/s);}return mx;};const id=all.map((_,i)=>i),real=st(id);let c=0;for(let k=0;k<400;k++){for(let j=id.length-1;j>0;j--){const q=Math.floor(R()*(j+1));[id[j],id[q]]=[id[q],id[j]];}if(st(id)>=real)c++;}return (c+1)/401;}
const put=(k:string,a:number[][],b:number[][])=>{for(const n in SETS){const c=((by[k]??={})[n]??=[0,0]);c[1]++;if(p(a,b,SETS[n])<.05)c[0]++;}};
for(let s=0;s<towns;s++){const sky=madeSky('hard',from+s);const go=(o:any,off:number)=>Array.from({length:Lk},(_,i)=>runTown({sky,crew:from+s,luck:from+1000+off+i,...o}));
 const b0=go({},0),b=b0.map(f);const kind=b0[0].firstMatters;for(let t=0;t<=3;t++){const a=go({turn:t},0).map(f);put(t===0?'who, first evening':(kind[t]?.kind??'-'),b,a);}put('sham',b,go({},5000).map(f));}
for(const k in by)console.log(k.padEnd(20),Object.entries(by[k]).map(([n,c]:any)=>`${n} ${c[0]}/${c[1]}`).join('   '));
