"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, RefreshCw, Download, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import { calculateWalls, historicalVol, testCoverage, riskReward, type Snapshot, type Walls } from "./model";

const SYMBOLS=["SPY","SPX","QQQ","NDX","ES","NQ"] as const;
type Symbol=typeof SYMBOLS[number];
type Mode="proxy"|"manual"|"example";
type JournalEntry={id:string;time:string;symbol:Symbol;source:string;referenceDate:string;direction:"long"|"short";entry:number;stop:number;target:number;exit:number|null;rr:number;realized:number|null;reference:number;iv:number;hv:number;lower:number;upper:number;wall:string;supply:string;demand:string;confirmed:string[];notes:string};
const fmt=(n:number|null|undefined,digits=2)=>n==null||!Number.isFinite(n)?"—":n.toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits});
const range=(a:number,b:number)=>fmt(a)+" – "+fmt(b);
const num=(v:string)=>v.trim()===""?NaN:Number(v);
const field="w-full rounded-xl border border-border/60 bg-background px-3 py-2.5 text-sm text-foreground tabular-nums focus-visible:outline focus-visible:outline-blue";
const label="grid gap-1.5 text-sm text-muted";
const btn="rounded-xl border border-border/60 bg-surface-2 px-3 py-2.5 text-sm font-medium hover:bg-surface disabled:opacity-40";
const primary="rounded-xl bg-blue px-4 py-2.5 text-sm font-semibold text-background hover:brightness-110 disabled:opacity-40";
const confirmations=["15m / 1h / 4h trend aligned","1m / 5m rejection & structure","VWAP position supports setup","RSI recovery / rollover","Volume exhaustion or reversal","Bollinger Band rejection","Ichimoku Cloud confirms direction"];
const storageKey="investorradar.iv-walls.journal.v1";

function NumField({name,value,set,placeholder,step="any"}:{name:string;value:string;set:(v:string)=>void;placeholder?:string;step?:string}) {
  return <label className={label}>{name}<input className={field} type="number" step={step} value={value} onChange={e=>set(e.target.value)} placeholder={placeholder}/></label>;
}
function Metric({name,value,sub,accent=""}:{name:string;value:string;sub:string;accent?:string}) {
  return <Card className="p-4 min-w-0"><div className="text-sm text-muted">{name}</div><div className={"mt-2 text-2xl font-semibold tracking-tight tabular-nums "+accent}>{value}</div><div className="mt-2 text-xs text-muted">{sub}</div></Card>;
}
function Ladder({w,spot,supply,demand}:{w:Walls;spot:number|null;supply:number;demand:number}) {
  const valid=(x:number)=>Number.isFinite(x)&&x>0;
  const values=[w.lowerWall,w.upperWall,w.lowerOuter,w.upperOuter,w.reference,...(spot!==null&&valid(spot)?[spot]:[]),...(valid(supply)?[supply]:[]),...(valid(demand)?[demand]:[])];
  const min=Math.min(...values),max=Math.max(...values),pad=(max-min)*.09||1;
  const pos=(v:number)=>100*(v-min+pad)/(max-min+2*pad);
  const markers=[{name:"Upper calibrated wall",v:w.upperWall,c:"#fb7185"},{name:"Lower calibrated wall",v:w.lowerWall,c:"#34d399"},{name:"Reference",v:w.reference,c:"#94a3b8"},...(valid(supply)?[{name:"Your supply",v:supply,c:"#fbbf24"}]:[]),...(valid(demand)?[{name:"Your demand",v:demand,c:"#fbbf24"}]:[]),...(spot!==null&&valid(spot)?[{name:"Spot",v:spot,c:"#60a5fa"}]:[])];
  return <div>
    <div className="relative my-7 h-20 rounded-xl border border-border/60 bg-background" role="img" aria-label="Price scale with historical and implied movement zones, calibrated walls, and optional technical levels">
      {[w.lowerOuter,w.upperInner].map((lo,i)=><div key={i} className={"absolute inset-y-0 "+(i===0?"bg-emerald/20 border-x border-emerald/60":"bg-rose/20 border-x border-rose/60")} style={{left:pos(lo)+"%",width:(pos(i===0?w.lowerInner:w.upperOuter)-pos(lo))+"%"}}/>)}
      {markers.map(m=><div key={m.name} title={m.name+" "+fmt(m.v)} className="absolute inset-y-0 w-0.5" style={{left:pos(m.v)+"%",background:m.c}}/>)}
      <span className="absolute left-2 bottom-2 rounded bg-background/80 px-1 text-xs text-muted">{fmt(min-pad)}</span>
      <span className="absolute right-2 bottom-2 rounded bg-background/80 px-1 text-xs text-muted">{fmt(max+pad)}</span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {markers.map(m=><div key={m.name} className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background:m.c}}/><div><div className="text-xs text-muted">{m.name}</div><div className="font-medium tabular-nums">{fmt(m.v)}</div></div></div>)}
    </div>
  </div>;
}

export function IvWallsView(){
  const [symbol,setSymbol]=useState<Symbol>("SPY");
  const [mode,setMode]=useState<Mode>("proxy");
  const [reference,setReference]=useState("");
  const [manualDate,setManualDate]=useState("");
  const [manualIvSource,setManualIvSource]=useState("ATM IV");
  const [iv,setIv]=useState("");
  const [hv,setHv]=useState("");
  const [manualSpot,setManualSpot]=useState("");
  const [multiplier,setMultiplier]=useState("1.645");
  const [supply,setSupply]=useState("");
  const [demand,setDemand]=useState("");
  const [tolerance,setTolerance]=useState("0.10");
  const [direction,setDirection]=useState<"long"|"short">("long");
  const [entry,setEntry]=useState("");
  const [stop,setStop]=useState("");
  const [target,setTarget]=useState("");
  const [exit,setExit]=useState("");
  const [notes,setNotes]=useState("");
  const [checked,setChecked]=useState<string[]>([]);
  const [journal,setJournal]=useState<JournalEntry[]>([]);
  const [storageError,setStorageError]=useState(false);
  const [journalReady,setJournalReady]=useState(false);
  const query=useQuery({queryKey:["iv-walls",symbol],queryFn:()=>apiGet<Snapshot>("/api/iv-walls/"+symbol),enabled:mode==="proxy",staleTime:60_000,retry:false,refetchOnWindowFocus:false});
  const data=query.data;
  const last=data?.bars.at(-1);
  const autoHv=data?historicalVol(data.bars):null;
  const k=num(multiplier);
  const w=mode==="proxy"?(last&&last.iv!==null&&autoHv!==null?calculateWalls(last.close,last.iv,autoHv,k):null):calculateWalls(num(reference),num(iv),num(hv),k);
  const spot=manualSpot.trim()!==""?(num(manualSpot)>0?num(manualSpot):null):(mode==="proxy"?data?.spot??null:null);
  const sample=useMemo(()=>mode!=="example"&&data&&Number.isFinite(k)&&k>0?testCoverage(data.bars,k):[],[data,k,mode]);
  const n=sample.length,inside=sample.filter(r=>r.inside).length,knownRange=sample.filter(r=>r.breach!==null).length,breach=sample.filter(r=>r.breach===true).length;
  const touched=sample.filter(r=>r.zoneTouched===true).length;
  const rr=riskReward(direction,num(entry),num(stop),num(target));
  const sup=num(supply),dem=num(demand),tol=num(tolerance);
  const latest=w&&spot!==null?[
    {name:"Upper zone",gap:spot<w.upperInner?w.upperInner-spot:spot>w.upperOuter?spot-w.upperOuter:0},
    {name:"Lower zone",gap:spot<w.lowerOuter?w.lowerOuter-spot:spot>w.lowerInner?spot-w.lowerInner:0},
    {name:"Upper wall",gap:Math.abs(spot-w.upperWall)},
    {name:"Lower wall",gap:Math.abs(spot-w.lowerWall)},
  ].sort((a,b)=>a.gap-b.gap)[0]:null;
  useEffect(()=>{
    try {const raw=localStorage.getItem(storageKey);if(raw){const saved=JSON.parse(raw);if(Array.isArray(saved))setJournal(saved);}}
    catch{setStorageError(true);}finally{setJournalReady(true);}
  },[]);
  useEffect(()=>{if(!journalReady)return;try{localStorage.setItem(storageKey,JSON.stringify(journal));}catch{setStorageError(true);}},[journal,journalReady]);
  function selectSymbol(s:Symbol){
    setSymbol(s);setManualSpot("");setSupply("");setDemand("");setEntry("");setStop("");setTarget("");setExit("");setChecked([]);setNotes("");
    setReference("");setIv("");setHv("");setManualDate("");setManualIvSource("ATM IV");setMode("proxy");setTolerance(s==="SPY"||s==="QQQ"?"0.10":s==="NQ"||s==="NDX"?"5":"1");
  }
  function manual(){
    if(mode==="proxy"){setReference(last?String(last.close):"");setManualDate(last?.date??"");setManualIvSource(data?.proxy??"ATM IV");setIv(last?.iv!=null?String(last.iv):"");setHv(autoHv!=null?autoHv.toFixed(4):"");}
    setMode("manual");
  }
  function example(){
    selectSymbol("NQ");setMode("example");setManualDate("");setManualIvSource("VXN");setReference("25000");setIv("22");setHv("18");setManualSpot("25280");setMultiplier("1.645");setSupply("25350");setDemand("24650");setTolerance("10");
  }
  function plan(){
    if(!w)return;
    setEntry("");setStop("");setTarget(String(Number(w.reference.toFixed(2))));setExit("");setChecked([]);setNotes("");
  }
  function save(){
    if(!w||rr===null||mode==="example"||(exit.trim()!==""&&(!Number.isFinite(num(exit))||num(exit)<=0)))return;
    const en=num(entry),st=num(stop),tar=num(target),ex=exit.trim()===""?null:num(exit);
    const sign=direction==="long"?1:-1;
    const row:JournalEntry={id:crypto.randomUUID(),time:new Date().toISOString(),symbol,source:mode==="proxy"?(data?.proxy??"proxy")+" prior close":"Manual "+manualIvSource,referenceDate:mode==="proxy"?last?.date??"":manualDate,direction,entry:en,stop:st,target:tar,exit:ex,rr,realized:ex===null?null:sign*(ex-en)/Math.abs(en-st),reference:w.reference,iv:w.iv,hv:w.hv,lower:w.lowerWall,upper:w.upperWall,wall:direction==="long"?range(w.lowerOuter,w.lowerInner):range(w.upperInner,w.upperOuter),supply,demand,confirmed:[...checked],notes};
    setJournal(v=>[row,...v]);
    setEntry("");setStop("");setTarget("");setExit("");setNotes("");setChecked([]);
  }
  function updateExit(id:string,raw:string){
    const ex=num(raw);
    if(raw!==""&&(!Number.isFinite(ex)||ex<=0))return;
    setJournal(v=>v.map(j=>j.id!==id?j:{...j,exit:raw===""?null:ex,realized:raw===""?null:(j.direction==="long"?1:-1)*(ex-j.entry)/Math.abs(j.entry-j.stop)}));
  }
  function exportJournal(){
    const cols=["time","symbol","source","referenceDate","direction","entry","stop","target","exit","rr","realized","reference","iv","hv","lower","upper","wall","supply","demand","confirmed","notes"] as const;
    const safe=(x:unknown)=>{let s=Array.isArray(x)?x.join("; "):String(x??"");if(/^[=+@-]/.test(s)&&typeof x!=="number")s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
    const blob=new Blob([cols.join(",")+"\n"+journal.map(j=>cols.map(c=>safe(j[c])).join(",")).join("\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="iv-walls-paper-journal.csv";a.click();URL.revokeObjectURL(url);
  }
  const confluence=(level:number,side:"upper"|"lower")=>{
    if(!w||!Number.isFinite(level)||level<=0||!Number.isFinite(tol)||tol<0)return null;
    const lo=side==="upper"?w.upperInner:w.lowerOuter,hi=side==="upper"?w.upperOuter:w.lowerInner;
    const zoneGap=Math.max(lo-level,level-hi,0);
    const wallGap=Math.abs(level-(side==="upper"?w.upperWall:w.lowerWall));
    return {zoneGap,wallGap,close:Math.min(zoneGap,wallGap)<=tol};
  };
  const cSup=confluence(sup,"upper"),cDem=confluence(dem,"lower");
  const marketMode=mode==="proxy";
  const validK=Number.isFinite(k)&&k>0;
  const missingProxy=marketMode&&last&&last.iv===null;
  const futures=symbol==="ES"||symbol==="NQ";
  return <div className="mx-auto max-w-[1450px] space-y-4 p-4 lg:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-sm text-blue"><Activity className="h-4 w-4"/> Options analytics</div><h1 className="mt-1 text-3xl font-semibold tracking-tight">IV Walls</h1><p className="mt-1 text-sm text-muted">Daily volatility reaction zones and paper-test coverage.</p></div>
      <button className={btn} onClick={example}>Load NQ example</button>
    </header>
    <Card className="p-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-1.5" aria-label="Underlying">{SYMBOLS.map(s=><button key={s} aria-pressed={symbol===s} onClick={()=>selectSymbol(s)} className={symbol===s?primary:btn}>{s}</button>)}</div>
        <div className="flex flex-wrap gap-2"><button className={marketMode?primary:btn} onClick={()=>setMode("proxy")}>Market snapshot</button><button className={mode==="manual"?primary:btn} onClick={manual}>Manual inputs</button>{marketMode&&<button className={btn+" inline-flex gap-2 items-center"} disabled={query.isFetching} onClick={()=>void query.refetch()}><RefreshCw className={"h-4 w-4 "+(query.isFetching?"animate-spin":"")}/> Refresh</button>}</div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-3">
        <span className={"text-sm font-medium "+(mode==="example"?"text-amber-400":"text-muted")}>{mode==="example"?"Illustrative example • NOT market data":marketMode?(query.isFetching?"Fetching snapshot…":data?"Yahoo Finance snapshot • not real-time":"Awaiting market snapshot"):"Manual inputs • verify values and timestamps from your broker"}</span>
        {marketMode&&data&&<span className="text-xs text-muted">Retrieved {new Date(data.retrieved_at).toLocaleString()}</span>}
      </div>
      {marketMode&&query.isError&&<div role="alert" className="mt-3 rounded-xl border border-rose/40 bg-rose/10 p-3 text-sm">Market snapshot unavailable. Check your Flask backend or use manual inputs. No example prices are substituted.{data?" Previously retrieved data may be stale.":""}</div>}
      {missingProxy&&<div className="mt-3 text-sm text-amber-400">No matching volatility-index close for {last.date}. Enter IV manually rather than reusing an older observation.</div>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {marketMode?<><div><div className="text-sm text-muted">Reference close</div><div className="mt-1 text-xl font-semibold tabular-nums">{fmt(last?.close)}</div><div className="text-xs text-muted">{last?.date??"—"}</div></div><div><div className="text-sm text-muted">{data?.proxy??(symbol==="QQQ"||symbol==="NDX"||symbol==="NQ"?"VXN":"VIX")} IV proxy (annual)</div><div className="mt-1 text-xl font-semibold tabular-nums">{last?.iv!=null?fmt(last.iv)+"%":"—"}</div><div className="text-xs text-muted">Same prior session</div></div><div><div className="text-sm text-muted">20-return historical vol</div><div className="mt-1 text-xl font-semibold tabular-nums">{autoHv!==null?fmt(autoHv)+"%":"—"}</div><div className="text-xs text-muted">Annualized sample stdev</div></div></>:<>
          <NumField name="Prior close / reference" value={reference} set={setReference} placeholder="e.g. 683.50"/>
          <NumField name="Annualized IV (%)" value={iv} set={setIv} placeholder="ATM IV or VIX/VXN"/>
          <NumField name="Annualized HV (%)" value={hv} set={setHv} placeholder="20-day history"/>
        </>}
        <NumField name="Outer wall multiplier" value={multiplier} set={setMultiplier}/>
        <NumField name="Spot override (optional)" value={manualSpot} set={setManualSpot} placeholder={data?.spot!=null?fmt(data.spot):"Current price"}/>
      </div>
      <div className="mt-3 text-xs text-muted">{marketMode?(data?.reference_kind??(futures?"Provider futures daily close; not an exact cash-close print":"Latest completed daily session")):"Enter the prior 16:00 ET cash-close reference for your instrument."} {futures&&" For ES/NQ, use a manual futures price at 16:00 ET if you need an exact cash-close anchor."}</div>
      {marketMode&&data?.spot_time&&<div className="mt-1 text-xs text-muted">Provider spot timestamp: {new Date(data.spot_time).toLocaleString()} • may be delayed</div>}
      {!validK&&<p className="mt-2 text-sm text-rose">Multiplier must be positive.</p>}
      {mode!=="proxy"&&<div className="mt-3 grid gap-3 sm:grid-cols-2"><label className={label}>Reference session date<input type="date" className={field} value={manualDate} onChange={e=>setManualDate(e.target.value)}/></label><label className={label}>Implied volatility source<select className={field} value={manualIvSource} onChange={e=>setManualIvSource(e.target.value)}>{["ATM IV","VIX","VXN","Other broker IV"].map(v=><option key={v}>{v}</option>)}</select></label></div>}
      {mode!=="proxy"&&!w&&<p className="mt-2 text-sm text-muted">Enter a positive reference, positive IV and nonnegative historical volatility.</p>}
    </Card>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric name="Upper outer wall" value={fmt(w?.upperWall)} sub={"+"+fmt(w? w.multiplier*w.combinedMove:null)+" from reference"} accent="text-rose"/>
      <Metric name="Lower outer wall" value={fmt(w?.lowerWall)} sub={"−"+fmt(w? w.multiplier*w.combinedMove:null)+" from reference"} accent="text-emerald"/>
      <Metric name="Implied 1σ move" value={w?"±"+fmt(w.ivMove):"—"} sub="Reference × IV / √252"/>
      <Metric name="Historical 1σ move" value={w?"±"+fmt(w.hvMove):"—"} sub="Reference × 20-return daily stdev"/>
    </div>
    <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Reaction map</h2><div className="text-sm text-muted">Spot <span className="ml-1 font-semibold text-blue tabular-nums">{fmt(spot)}</span></div></div>
        {w?<><div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-rose/40 bg-rose/10 p-3"><div className="text-sm text-rose">Upper reaction zone</div><div className="mt-1 font-semibold text-lg tabular-nums">{range(w.upperInner,w.upperOuter)}</div></div>
          <div className="rounded-xl border border-emerald/40 bg-emerald/10 p-3"><div className="text-sm text-emerald">Lower reaction zone</div><div className="mt-1 font-semibold text-lg tabular-nums">{range(w.lowerOuter,w.lowerInner)}</div></div>
        </div><Ladder w={w} spot={spot} supply={sup} demand={dem}/><div className="mt-4 rounded-xl border border-border/40 p-3 text-sm"><span className="text-muted">Nearest calculated level: </span>{latest?<><strong>{latest.name}</strong> · {fmt(latest.gap)} points away</>:"Enter current spot to compare distances."}</div></>:<p className="mt-4 text-sm text-muted">Load a snapshot or enter the manual volatility inputs to draw the zones.</p>}
        <div className="mt-4 text-xs text-muted">Zones span the smaller to larger of the IV and HV moves. Outer wall = reference ± multiplier × average of both moves. These are separate levels; the calibrated wall can fall inside a zone when IV and HV differ materially.</div>
      </Card>
      <Card className="p-4">
        <h2 className="text-lg font-semibold">Supply &amp; demand confluence</h2>
        <p className="mt-1 text-sm text-muted">Compare your existing levels with the volatility ranges.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2"><NumField name="Your supply price" value={supply} set={setSupply} placeholder="Optional"/><NumField name="Your demand price" value={demand} set={setDemand} placeholder="Optional"/><NumField name="Confluence tolerance (points)" value={tolerance} set={setTolerance}/></div>
        <div className="mt-4 grid gap-2">
          {[{text:"Supply / upper",c:cSup},{text:"Demand / lower",c:cDem}].map(({text,c})=><div key={text} className="rounded-xl border border-border/50 bg-background/30 p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{text}</span><span className={"text-sm "+(c?.close?"text-emerald":"text-muted")}>{c?(c.close?"Within tolerance":"No overlap"):"Not evaluated"}</span></div>{c&&<div className="mt-2 text-xs text-muted">Zone distance {fmt(c.zoneGap)} · Outer distance {fmt(c.wallGap)} pts</div>}</div>)}
        </div>
        <p className="mt-3 text-xs text-muted">Proximity is not a reversal signal. A wall may be breached in a strong trend.</p>
      </Card>
    </div>
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Historical coverage</h2><p className="mt-1 text-sm text-muted">Last 30 completed sessions · preceding close, preceding VIX/VXN, trailing 20 returns · multiplier {validK?k:"—"}</p></div><span className="text-xs text-muted">No look-ahead · proxy IV only</span></div>
      {n>0?<><div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/50 bg-background/35 p-3"><div className="text-sm text-muted">Closes inside walls</div><div className="mt-1 text-2xl font-semibold text-emerald">{fmt(inside/n*100,1)}%</div><div className="text-xs text-muted">{inside}/{n} closes · {n-inside} outside</div></div>
        <div className="rounded-xl border border-border/50 bg-background/35 p-3"><div className="text-sm text-muted">Intraday outer breaches</div><div className="mt-1 text-2xl font-semibold text-rose">{breach}/{knownRange}</div><div className="text-xs text-muted">High or low crossed a calibrated wall</div></div>
        <div className="rounded-xl border border-border/50 bg-background/35 p-3"><div className="text-sm text-muted">Zone touch sessions</div><div className="mt-1 text-2xl font-semibold">{touched}/{knownRange}</div><div className="text-xs text-muted">Price range overlapped either reaction zone</div></div>
      </div><div className="mt-4 flex h-12 items-end gap-1">{sample.map(r=><div key={r.date} className="flex h-full flex-1 items-end" title={r.date+" • "+(r.inside?"Inside":"Outside")+" • "+fmt(r.ratio,2)+"× average move"}><div className={"w-full rounded-t-sm "+(r.inside?"bg-emerald/80":"bg-rose/90")} style={{height:Math.max(12,Math.min(100,r.ratio/Math.max(2,k*1.4)*100))+"%"}}/></div>)}</div><div className="mt-1 flex justify-between text-xs text-muted"><span>{sample[0].date}</span><span>{sample[n-1].date}</span></div>
      <details className="mt-4"><summary className="cursor-pointer text-sm text-blue">Inspect session-by-session results</summary><div className="mt-2 overflow-x-auto"><table className="w-full text-sm tabular-nums whitespace-nowrap"><thead className="text-muted text-left"><tr>{["Session","Reference","Lower wall","Close","Upper wall","Close outcome","Intraday breach"].map(h=><th key={h} className="p-2 font-normal">{h}</th>)}</tr></thead><tbody>{[...sample].reverse().map(r=><tr key={r.date} className="border-t border-border/40"><td className="p-2">{r.date}</td><td className="p-2">{fmt(r.reference)}</td><td className="p-2">{fmt(r.lower)}</td><td className="p-2">{fmt(r.close)}</td><td className="p-2">{fmt(r.upper)}</td><td className={"p-2 "+(r.inside?"text-emerald":"text-rose")}>{r.inside?"Inside":"Outside"}</td><td className="p-2">{r.breach===null?"Unknown":r.breach?"Yes":"No"}</td></tr>)}</tbody></table></div></details>
      {mode==="manual"&&<p className="mt-2 text-xs text-amber-400">The historical test still uses the prior-session volatility proxy and provider prices, not your manual inputs.</p>}</>:<p className="mt-4 text-sm text-muted">{mode==="example"?"Example mode does not generate historical coverage.":"No historical test available. Load a market snapshot with sufficient aligned history."}</p>}
      <p className="mt-3 text-xs text-muted">1.645 gives roughly 90% central coverage only under a normal distribution with a correctly estimated standard deviation. A close inside the walls is not a profitable fade; intraday breaches, costs and exit execution matter. Adjusting the multiplier to fit these 30 sessions is in-sample fitting, not independent validation.</p>
    </Card>
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="p-4">
        <h2 className="text-lg font-semibold">Paper setup</h2>
        <div className="mt-3 flex flex-wrap gap-2"><button className={direction==="long"?primary:btn} onClick={()=>{setDirection("long");setChecked([]);}}>Long / calls</button><button className={direction==="short"?primary:btn} onClick={()=>{setDirection("short");setChecked([]);}}>Short / puts</button><button className={btn} disabled={!w} onClick={plan}>Use reference as target</button></div>
        <div className="mt-4 grid sm:grid-cols-2 gap-3"><NumField name="Underlying entry" value={entry} set={setEntry}/><NumField name="Underlying stop" value={stop} set={setStop}/><NumField name="Underlying target" value={target} set={setTarget}/><NumField name="Underlying exit (optional)" value={exit} set={setExit}/></div>
        <div className="mt-3 rounded-xl border border-border/50 bg-background/40 p-3"><div className="text-sm text-muted">Planned reward / risk (underlying points)</div><div className={"text-2xl font-semibold "+(rr!==null&&rr>=2?"text-emerald":"text-muted")}>{rr===null?"—":fmt(rr,2)+":1"}</div><div className="mt-1 text-xs text-muted">{rr===null?"Check that entry, stop and target are ordered correctly.":rr<2?"Below 2:1 planning threshold.":"At or above 2:1 planning threshold."} Not option-premium R:R.</div>{w&&Number.isFinite(num(stop))&&<div className="mt-1 text-xs text-muted">Stop beyond calibrated {direction==="long"?"lower":"upper"} wall? {(direction==="long"?num(stop)<w.lowerWall:num(stop)>w.upperWall)?"Yes":"No"}</div>}</div>
        <label className={label+" mt-3"}>Experiment notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} className={field} rows={2} placeholder="Wall rejection, price never reached technical level, slippage…"/></label>
        <button className={primary+" mt-3 w-full"} onClick={save} disabled={!w||rr===null||mode==="example"||(exit.trim()!==""&&(!Number.isFinite(num(exit))||num(exit)<=0))}>Record paper setup</button>
        {mode==="example"&&<div className="mt-2 text-xs text-muted">Example values cannot be recorded as real-session paper tests.</div>}
      </Card>
      <Card className="p-4">
        <h2 className="text-lg font-semibold">Confirmation checklist</h2><p className="mt-1 text-sm text-muted">Manual observations from your charts. Futures setups should align with the larger trend.</p>
        <div className="mt-4 space-y-2">{confirmations.map(c=><label key={c} className="flex items-start gap-3 rounded-xl border border-border/50 p-3 text-sm cursor-pointer"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue" checked={checked.includes(c)} onChange={e=>setChecked(v=>e.target.checked?[...v,c]:v.filter(x=>x!==c))}/>{c}</label>)}</div>
        <div className="mt-3 text-sm text-muted">{checked.length}/{confirmations.length} observed · No automatic entry signal.</div>
      </Card>
    </div>
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Paper journal</h2><p className="mt-1 text-sm text-muted">Saved on this browser. Record results in underlying R, not option return.</p></div><button className={btn+" inline-flex items-center gap-2"} onClick={exportJournal} disabled={!journal.length}><Download className="h-4 w-4"/> CSV</button></div>
      {storageError&&<p role="alert" className="mt-2 text-sm text-rose">Browser storage unavailable. Export before closing this page.</p>}
      {journal.length?<div className="mt-4 overflow-x-auto"><table className="w-full text-sm text-left tabular-nums whitespace-nowrap"><thead className="text-muted"><tr>{["Recorded","Setup","Entry","Stop","Target","Exit","Planned R:R","Result R","Details",""].map((h,i)=><th key={i} className="p-2 font-normal">{h}</th>)}</tr></thead><tbody>{journal.map(j=><tr key={j.id} className="border-t border-border/40"><td className="p-2">{new Date(j.time).toLocaleDateString()}</td><td className="p-2">{j.symbol} {j.direction}</td><td className="p-2">{fmt(j.entry)}</td><td className="p-2">{fmt(j.stop)}</td><td className="p-2">{fmt(j.target)}</td><td className="p-2"><input aria-label={"Exit for "+j.symbol+" "+j.time} className={field+" max-w-28"} type="number" step="any" min="0" defaultValue={j.exit??""} onBlur={e=>updateExit(j.id,e.target.value)}/></td><td className="p-2">{fmt(j.rr)}:1</td><td className={"p-2 "+(j.realized===null?"text-muted":j.realized>=0?"text-emerald":"text-rose")}>{fmt(j.realized)}</td><td className="p-2"><details><summary className="cursor-pointer text-blue">View</summary><div className="mt-1 max-w-64 whitespace-normal text-xs text-muted">{j.source} · IV {fmt(j.iv)}% / HV {fmt(j.hv)}% · Walls {range(j.lower,j.upper)} · {j.confirmed.length} confirmations · {j.notes}</div></details></td><td className="p-2"><button aria-label="Delete paper setup" className={btn} onClick={()=>setJournal(v=>v.filter(x=>x.id!==j.id))}><Trash2 className="h-4 w-4"/></button></td></tr>)}</tbody></table></div>:<p className="mt-4 text-sm text-muted">No paper setups recorded yet.</p>}
    </Card>
    <div className="text-xs text-muted">Research tool, not an execution feed or trade recommendation. VIX/VXN are 30-day implied-volatility proxies, not 0DTE option IV. Verify the anchor, data age and exact contract quotes independently; stop orders can slip. No strategy profitability is established.</div>
  </div>;
}
