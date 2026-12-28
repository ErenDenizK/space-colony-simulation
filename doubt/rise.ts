const { runTown } = await import('../lab/town.ts'); const { madeSky } = await import('../lab/sky.ts');
const hF=[0,0,0,0,0],hR=[0,0,0,0,0];let own=0,nf=0,noMark=0,st=0,again:number[]=[],same=0,who=0;let clusters=0,f0=0;const after:any={};
for(let i=0;i<150;i++){const s=41001+i;const r=runTown({sky:madeSky('hard',s),crew:s,luck:s,watch:(t:any)=>{if(t.rising===t.m||t.rising===t.m-1)for(const p of t.live)if(t.stand[p]===2){st++;let has=false;for(let j=p*t.M;j<p*t.M+t.M;j++)if(t.mEv[j]>=0&&t.mName[j]===-2&&t.m-t.mAt[j]<=12)has=true;if(!has)noMark++;}}});
 const L=r.log;let last=-999;for(const e of L){if(e.kind==='fell'){nf++;hF[Math.min(4,Math.floor(5*e.n/e.x.all))]++;const ri=L[e.cause[0]],c=L[ri.cause[0]];if(c&&(c.kind==='taking'||c.kind==='watch')&&c.who[0]===ri.who[0])own++;f0++;if(e.m-last<=36)clusters++;last=e.m;const w=L.find((x:any)=>x.kind==='who'&&x.cause.includes(e.id));if(w){who++;if(w.x.form===w.x.was)same++;}}
  if(e.kind==='rising failed'){const all=1;hR[0]+=all;}}
 // what follows what: next heavy entry within 24 months
 const H=L.filter((e:any)=>e.weight>=1&&['fell','parted','joined','taking','watch','food','empty','craft lost','rising failed','left','death'].includes(e.kind)&&(e.kind!=='death'||e.x.why==='hunger'));for(let j=0;j+1<H.length;j++)if(H[j+1].m-H[j].m<=24){const k=H[j].kind+' > '+H[j+1].kind;after[k]=(after[k]??0)+1;}}
console.log('falls',nf,'share of the town that stood, by fifths',hF.join(' '),'| begun by the one who had been sentenced',(100*own/nf).toFixed(0)+'%','| within 3 years of another fall',(100*clusters/nf).toFixed(0)+'%','| same form of rule chosen again',(100*same/who).toFixed(0)+'%');
console.log('of those who stand in the first two months, no fresh mark (12 months) against the seat of their own:',(100*noMark/st).toFixed(0)+'%');
console.log(Object.entries(after).sort((a:any,b:any)=>b[1]-a[1]).slice(0,14).map(([a,b])=>a+' '+b).join(', '));
