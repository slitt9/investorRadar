export type Bar = {date:string;close:number;high:number|null;low:number|null;iv:number|null};
export type Snapshot = {
  symbol:string; ticker:string; proxy:string; source:string; reference_kind:string;
  retrieved_at:string;spot:number|null;spot_time:string|null;bars:Bar[];
};
export type Walls = {
  reference:number; iv:number; hv:number; multiplier:number; ivMove:number; hvMove:number;
  lowerInner:number;lowerOuter:number;upperInner:number;upperOuter:number;
  lowerWall:number;upperWall:number;combinedMove:number;
};
export function historicalVol(bars:Bar[], end=bars.length-1, lookback=20):number|null {
  if(end<lookback || end>=bars.length) return null;
  const returns:number[]=[];
  for(let i=end-lookback+1;i<=end;i++){
    const a=bars[i-1].close,b=bars[i].close;
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)return null;
    returns.push(b/a-1);
  }
  if(returns.length<2)return null;
  const mean=returns.reduce((s,x)=>s+x,0)/returns.length;
  return Math.sqrt(returns.reduce((s,x)=>s+(x-mean)**2,0)/(returns.length-1))*Math.sqrt(252)*100;
}
export function calculateWalls(reference:number, iv:number, hv:number, multiplier=1.645):Walls|null{
  if(![reference,iv,hv,multiplier].every(Number.isFinite)||reference<=0||iv<=0||hv<0||multiplier<=0)return null;
  const ivMove=reference*iv/100/Math.sqrt(252);
  const hvMove=reference*hv/100/Math.sqrt(252);
  const small=Math.min(ivMove,hvMove),large=Math.max(ivMove,hvMove);
  const combinedMove=(ivMove+hvMove)/2;
  return {reference,iv,hv,multiplier,ivMove,hvMove,combinedMove,
    lowerInner:reference-small,lowerOuter:reference-large,
    upperInner:reference+small,upperOuter:reference+large,
    lowerWall:reference-multiplier*combinedMove,upperWall:reference+multiplier*combinedMove};
}
export type CoverageRow={date:string;reference:number;close:number;high:number|null;low:number|null;
  lower:number;upper:number;inside:boolean;breach:boolean|null;zoneTouched:boolean|null;ratio:number};
export function testCoverage(bars:Bar[], multiplier=1.645, lookback=20, sessions=30):CoverageRow[]{
  const results:CoverageRow[]=[];
  for(let i=lookback+1;i<bars.length;i++){
    const prior=bars[i-1],bar=bars[i];
    if(prior.iv===null)continue;
    const hv=historicalVol(bars,i-1,lookback);
    if(hv===null)continue;
    const w=calculateWalls(prior.close,prior.iv,hv,multiplier);
    if(!w||!Number.isFinite(bar.close)||bar.close<=0)continue;
    const hasRange=bar.high!==null&&bar.low!==null&&Number.isFinite(bar.high)&&Number.isFinite(bar.low);
    results.push({
      date:bar.date,reference:prior.close,close:bar.close,high:bar.high,low:bar.low,
      lower:w.lowerWall,upper:w.upperWall,
      inside:bar.close>=w.lowerWall&&bar.close<=w.upperWall,
      breach:hasRange?bar.high!>w.upperWall||bar.low!<w.lowerWall:null,
      zoneTouched:hasRange?((bar.high!>=w.upperInner&&bar.low!<=w.upperOuter)||(bar.low!<=w.lowerInner&&bar.high!>=w.lowerOuter)):null,
      ratio:Math.abs(bar.close-prior.close)/w.combinedMove,
    });
  }
  // Restrict to actual most recent sessions; do not fill missing data with older outcomes.
  const dates=new Set(bars.slice(-sessions).map(b=>b.date));
  return results.filter(r=>dates.has(r.date));
}
export function riskReward(direction:"long"|"short",entry:number,stop:number,target:number):number|null {
  if(![entry,stop,target].every(Number.isFinite)||Math.min(entry,stop,target)<=0)return null;
  const sign=direction==="long"?1:-1;
  const risk=(entry-stop)*sign,reward=(target-entry)*sign;
  return risk>0&&reward>0?reward/risk:null;
}
