import { runTown } from './town.ts'; import { madeSky } from './sky.ts';
for (const k of ['mild','hard','thin']) for (let s=1;s<=6;s++){ const r=runTown({sky:madeSky(k,s),crew:s,luck:s}); const c=(x:string)=>r.log.filter(e=>e.kind===x);
 const y=(l:any[])=>[0,1,2,3,4].map(i=>l.filter(e=>Math.floor(e.m/240)===i).length).join('/');
 console.log(k,s,r.alive?'alive':'end '+Math.round(r.months/12),r.popAt.join('/'),'births',y(c('birth')),'pairs',y(c('pair')),'falls',r.falls,'failed',r.failed,Object.values(r.forms).map(x=>Math.round(x/12)).join('/'),'m',r.matters,'part',r.parted+':'+r.joined,JSON.stringify(r.deaths),JSON.stringify(r.losses)); }
