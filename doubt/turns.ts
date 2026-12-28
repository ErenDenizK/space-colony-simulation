// one great matter turned around, with many more lucks than before. fate: years, people, falls, years under one; also: what a visitor would notice
const lab=process.env.LAB??'../lab'; const { runTown } = await import(`./${lab}/town.ts`); const { madeSky } = await import(`./${lab}/sky.ts`);
const towns=+process.argv[2],Lk=+process.argv[3],from=+process.argv[4]; const avg=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length;const v2=(x:number[])=>{const m=avg(x);return x.reduce((a,b)=>a+(b-m)**2,0)/(x.length-1);};
const keys=['alive','years','people','falls','under one'];const f=(r:any)=>[+r.alive,r.months/12,r.pop,r.falls,(r.forms.one+r.forms.hears)/12];
const by:any={},shift:any={},sham:number[]=[],shiftS:number[]=[];let first:any[]=[];
// Holm-free single test: largest |z| over 5 outcomes against permutations
let z0=99;const R=()=>{z0=(Math.imul(z0,1664525)+1013904223)>>>0;return z0/4294967296;};
function p(a:number[][],b:number[][]){const D=5,all=[...a,...b],n=a.length;const st=(ix:number[])=>{let mx=0;for(let d=0;d<D;d++){const x=ix.slice(0,n).map(i=>all[i][d]),y=ix.slice(n).map(i=>all[i][d]);const s=Math.sqrt(v2(x)/n+v2(y)/n)||1e9;mx=Math.max(mx,Math.abs(avg(x)-avg(y))/s);}return mx;};const id=all.map((_,i)=>i),real=st(id);let c=0;for(let k=0;k<400;k++){for(let j=id.length-1;j>0;j--){const q=Math.floor(R()*(j+1));[id[j],id[q]]=[id[q],id[j]];}if(st(id)>=real)c++;}return (c+1)/401;}
for(let s=0;s<towns;s++){const sky=madeSky('hard',from+s);const go=(o:any,off:number)=>Array.from({length:Lk},(_,i)=>{const r=runTown({sky,crew:from+s,luck:from+1000+off+i,...o});return r;});
 const b0=go({},0),b=b0.map(f);const kind=b0[0].firstMatters;
 for(let t=1;t<=3;t++){const a=go({turn:t},0).map(f);const k=kind[t]?.kind??'-';const q=p(b,a);(by[k]??=[0,0])[1]++;if(q<.05)by[k][0]++;(shift[k]??=[]).push(avg(a.map(x=>x[1]))-avg(b.map(x=>x[1])));}
 const c=go({},5000).map(f);sham.push(+(p(b,c)<.05));shiftS.push(avg(c.map(x=>x[1]))-avg(b.map(x=>x[1])));
 const w=go({turnKind:'who'},0).map(f);(by['WHO always']??=[0,0])[1]++;if(p(b,w)<.05)by['WHO always'][0]++;
 const n=go({n:30},0).map(f);(by['ten fewer']??=[0,0])[1]++;if(p(b,n)<.05)by['ten fewer'][0]++;
}
console.log(lab,towns,'towns',Lk,'lucks a side; [differs at 5%, tried]',JSON.stringify(by),'sham',sham.reduce((a,b)=>a+b,0)+'/'+towns);
const sdv=(x:number[])=>Math.sqrt(avg(x.map(v=>v*v)));for(const k in shift)console.log('mean shift in years lived, root mean square',k,sdv(shift[k]).toFixed(1));console.log('sham',sdv(shiftS).toFixed(1));
