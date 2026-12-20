import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateWalls, historicalVol, testCoverage, riskReward } from "./model.ts";

test("NQ example uses user-specified formulas and ordering",()=>{
  const w=calculateWalls(25000,22,18,1.645);
  assert.ok(w);
  assert.ok(Math.abs(w.ivMove-346.471)<=.01);
  assert.ok(Math.abs(w.hvMove-283.473)<=.01);
  assert.ok(Math.abs(w.upperWall-25518.13)<.2);
  assert.equal(w.lowerInner+w.upperInner,50000);
  assert.ok(w.lowerOuter<w.lowerInner);
  assert.ok(w.upperOuter>w.upperInner);
});
test("HV greater than IV still yields correctly ordered reaction zones",()=>{
  const w=calculateWalls(100,10,30);
  assert.ok(w.upperOuter>w.upperInner);
  assert.ok(w.lowerOuter<w.lowerInner);
});
test("invalid inputs rejected",()=>{
  assert.equal(calculateWalls(0,22,18),null);
  assert.equal(calculateWalls(25000,NaN,18),null);
  assert.equal(calculateWalls(25000,22,-18),null);
});
const bar=(i,close,iv=20)=>({date:String(i).padStart(3,"0"),close,iv,high:close+1,low:close-1});
test("uses sample stdev of 20 returns and requires 21 prices",()=>{
  const bars=[bar(0,100)];for(let i=1;i<=20;i++)bars.push(bar(i,bars.at(-1).close*(i%2?1.01:.99)));
  assert.equal(historicalVol(bars,19),null);
  assert.ok(Math.abs(historicalVol(bars)-.01*Math.sqrt(20/19)*Math.sqrt(252)*100)<1e-8);
});
test("coverage uses the previous session, not evaluation-day data",()=>{
  const bars=Array.from({length:21},(_,i)=>bar(i,100));
  bars.push({...bar(21,100,99),high:110,low:90});
  const rows=testCoverage(bars);
  assert.equal(rows.length,1);
  assert.ok(rows[0].inside);
  assert.ok(rows[0].breach);
  assert.ok(rows[0].zoneTouched);
  assert.equal(rows[0].upper,calculateWalls(100,20,0).upperWall);
  bars[20].iv=null;
  assert.equal(testCoverage(bars).length,0);
});
test("risk reward distinguishes calls and puts and invalid stops",()=>{
  assert.equal(riskReward("long",100,98,104),2);
  assert.equal(riskReward("short",100,102,96),2);
  assert.equal(riskReward("long",100,102,104),null);
});
