"use client";

import { useMemo, useState } from "react";
import { AnalysisHeader, AnalysisSection, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import styles from "./keyLevelFlow.module.scss";

type Row = { level:string; side:string; setup:string; samples:number; avg_directional_forward_return_percent:number; median_directional_forward_return_percent:number; follow_through_rate:number };
type Result = { events:number; rows:Row[] };
const levelName:Record<string,string>={H:"Prior hour", "4H":"Prior 4H", D:"Prior day",W:"Prior week",M:"Prior month"};
const setupCopy:Record<string,{title:string; flow:string; action:string}>={
  confirmed_break:{title:"Break confirmed",flow:"Price closed through the level. Delta and CVD both pushed with it.",action:"Trade with the break — do not fade it."},
  absorption_rejection:{title:"Absorption / rejection",flow:"Aggressive flow hit the level, but price could not hold beyond it.",action:"Fade only after the close comes back inside the level."},
  cvd_divergence:{title:"CVD divergence",flow:"Price tested the level but CVD failed to make the matching new extreme.",action:"Potential rejection. Wait for price confirmation; do not front-run."},
  unconfirmed_test:{title:"No confirmation",flow:"The level was tested but order flow did not give a clean read.",action:"No setup. Leave it alone."},
};
function pct(n:number){return `${n.toFixed(1)}%`}

export default function KeyLevelFlowClient(){
  const[symbol,setSymbol]=useState("NQ"),[start,setStart]=useState("2020-01-01"),[end,setEnd]=useState("2026-03-20"),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false),[level,setLevel]=useState("D");
  async function run(){setLoading(true);setError("");try{const base=process.env.NEXT_PUBLIC_API_URL||"";const u=new URL(`${base}/api/v1/ta/key-level-flow`,window.location.origin);u.search=new URLSearchParams({symbol,start_date:start,end_date:end,timeframe:"5m",lookback_bars:"12",forward_bars:"12",touch_bps:"5"}).toString();const r=await fetch(u,{credentials:"include"});const j=await r.json();if(!r.ok)throw new Error(j.detail||"Analysis failed");setResult(j)}catch(e){setError(e instanceof Error?e.message:"Analysis failed")}finally{setLoading(false)}}
  const rows=useMemo(()=>result?.rows.filter(r=>r.level===level)??[],[result,level]);
  return <main className={styles.page}>
    <AnalysisHeader eyebrow="Order-flow reference" title="Key-Level Order Flow" description="Use this before the M1 trigger. It tells you whether flow confirms a break or gives you permission to fade a failed one." />
    <AnalysisSection stage="configuration">
      <div className={styles.panel} aria-label="Key-level study filters"><label>Market<input aria-label="Market symbol" value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())}/></label><label>From<input aria-label="Start date" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>To<input aria-label="End date" type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><details className={styles.help}><summary>Study rules</summary><p>Choose the prior level, read how price behaved at its high or low, then weigh the action against sample size and one-hour follow-through. Uses the 5m feed, 12-bar lookback/forward windows and a five-basis-point touch threshold.</p></details><button type="button" onClick={run} disabled={loading}>{loading?"Running…":"Run reference"}</button></div>
      {error?<AnalysisState tone="error">{error}</AnalysisState>:null}
    </AnalysisSection>
    <AnalysisSection stage="results">
      {result?<><nav className={styles.levels} aria-label="Reference level"><span className="d-none">Reference level</span>{Object.entries(levelName).map(([key,name])=><button type="button" aria-pressed={level===key} key={key} className={level===key?styles.active:""} onClick={()=>setLevel(key)}>{name}</button>)}</nav><p className={styles.context}>Showing <b>{levelName[level]}</b> only. Hit rate measures whether the expected move happened over the next hour.</p><div className={styles.grid}>{rows.map((r,i)=>{const c=setupCopy[r.setup];return <article key={i} className={r.follow_through_rate>=55&&r.samples>=30?styles.valid:styles.weak}><div className={styles.cardTop}><span>{r.side==="high"?"At a key high":"At a key low"}</span><b>{c.title}</b></div><div className={styles.metrics}><div><small>Samples</small><strong>{r.samples}</strong></div><div><small>Hit rate</small><strong>{pct(r.follow_through_rate)}</strong></div><div><small>Average move</small><strong>{r.avg_directional_forward_return_percent.toFixed(3)}%</strong></div><div><small>Median move</small><strong>{r.median_directional_forward_return_percent.toFixed(3)}%</strong></div></div><p>{c.action}</p></article>})}</div></>:<AnalysisState>Configure the sample and run the reference study to compare key-level outcomes.</AnalysisState>}
    </AnalysisSection>
  </main>;
}
