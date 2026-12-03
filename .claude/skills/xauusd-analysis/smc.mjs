let raw=''; for await (const c of process.stdin) raw+=c;
const b=JSON.parse(raw).bars, n=b.length-1, r=x=>+x.toFixed(2);
const tr=b.map((x,i)=>i?Math.max(x.high-x.low,Math.abs(x.high-b[i-1].close),Math.abs(x.low-b[i-1].close)):x.high-x.low);
let a=tr.slice(1,15).reduce((s,v)=>s+v,0)/14; for(let i=15;i<=n;i++)a=(a*13+tr[i])/14;
// FVG unfilled (last ~120 bars)
const fvg=[];
for(let i=Math.max(1,n-120);i<n;i++){
  if(b[i+1].low>b[i-1].high){const lo=b[i-1].high,hi=b[i+1].low; if(!b.slice(i+2).some(x=>x.low<=lo)) fvg.push({t:'bull',low:r(lo),high:r(hi),ago:n-i, partially:b.slice(i+2).some(x=>x.low<hi)});}
  if(b[i+1].high<b[i-1].low){const hi=b[i-1].low,lo=b[i+1].high; if(!b.slice(i+2).some(x=>x.high>=hi)) fvg.push({t:'bear',low:r(lo),high:r(hi),ago:n-i, partially:b.slice(i+2).some(x=>x.high>lo)});}
}
// swings (3 each side), liquidity pools
const sw=[];for(let i=3;i<=n-3;i++){let h=1,l=1;for(let j=1;j<=3;j++){if(b[i].high<=b[i-j].high||b[i].high<b[i+j].high)h=0;if(b[i].low>=b[i-j].low||b[i].low>b[i+j].low)l=0;}
 if(h)sw.push({i,t:'H',p:b[i].high});if(l)sw.push({i,t:'L',p:b[i].low});}
const swept=s=>s.t==='H'?b.slice(s.i+1).some(x=>x.high>s.p):b.slice(s.i+1).some(x=>x.low<s.p);
const unswept=sw.filter(s=>!swept(s)).slice(-6).map(s=>({t:s.t==='H'?'buy-side liq (high)':'sell-side liq (low)',p:r(s.p),ago:n-s.i}));
const eq=[];for(const t of['H','L']){const s=sw.filter(x=>x.t===t).slice(-8);for(let i=0;i<s.length;i++)for(let j=i+1;j<s.length;j++)if(Math.abs(s[i].p-s[j].p)<=0.15*a)eq.push({t:t==='H'?'equal highs':'equal lows',p:r((s[i].p+s[j].p)/2)});}
// recent sweeps: wick beyond a prior swing then close back inside (last 12 bars)
const sweeps=[];for(let k=n-12;k<=n;k++)for(const s of sw){if(s.i>=k-1)continue;
 if(s.t==='H'&&b[k].high>s.p&&b[k].close<s.p&&!b.slice(s.i+1,k).some(x=>x.high>s.p))sweeps.push({ago:n-k,type:'buy-side sweep',level:r(s.p)});
 if(s.t==='L'&&b[k].low<s.p&&b[k].close>s.p&&!b.slice(s.i+1,k).some(x=>x.low<s.p))sweeps.push({ago:n-k,type:'sell-side sweep',level:r(s.p)});}
// BOS: close beyond last swing in last 15 bars; OB = last opposite candle before the break leg
const bos=[];
for(let k=n-15;k<=n;k++){const H=sw.filter(s=>s.t==='H'&&s.i<k-1&&!b.slice(s.i+1,k).some(x=>x.close>s.p)).at(-1);
 if(H&&b[k].close>H.p&&b[k-1].close<=H.p){let o=k-1;while(o>0&&!(b[o].close<b[o].open))o--;bos.push({ago:n-k,type:'bullish BOS/CHoCH',level:r(H.p),OB_bull:{low:r(b[o].low),high:r(b[o].high),open:r(b[o].open),close:r(b[o].close),ago:n-o}});}
 const L=sw.filter(s=>s.t==='L'&&s.i<k-1&&!b.slice(s.i+1,k).some(x=>x.close<s.p)).at(-1);
 if(L&&b[k].close<L.p&&b[k-1].close>=L.p){let o=k-1;while(o>0&&!(b[o].close>b[o].open))o--;bos.push({ago:n-k,type:'bearish BOS/CHoCH',level:r(L.p),OB_bear:{low:r(b[o].low),high:r(b[o].high),ago:n-o}});}}
const lo=Math.min(...b.slice(-60).map(x=>x.low)),hi=Math.max(...b.slice(-60).map(x=>x.high)),eqm=(lo+hi)/2;
console.log(JSON.stringify({atr:r(a),price:r(b[n].close),range60:{low:r(lo),high:r(hi),equilibrium:r(eqm),zone:b[n].close>eqm?'premium':'discount'},fvg_unfilled:fvg.slice(-6),unswept_liquidity:unswept,equal_levels:eq,recent_sweeps:sweeps,recent_bos:bos.slice(-3)}));
