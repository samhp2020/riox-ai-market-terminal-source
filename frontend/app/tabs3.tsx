'use client';
import {useEffect,useState} from 'react';
import {TreeHeatmap} from './heatmap2';
import {useApi,Panel,Badge,Chg,Empty,Problem,Stat,Kv,Loading,num,pct,compact,dir} from './lib';

export function GlobalMarkets(){
  const {data:d,error}=useApi('/api/global-markets',20000);
  if(!d) return error?<Problem error={error}/>:<Loading what="global markets"/>;
  return <Panel title="Global markets & macro proxies" right={<Badge mode={d.mode}/>}> 
    <div className="stats6">{(d.rows||[]).map((x:any)=><Stat key={x.name} label={x.name} value={x.value==null?'—':num(x.value,x.name==='USD/INR'?2:2)} sub={x.change==null?'':<Chg v={x.change}/>} tone={dir(x.change)}/>)}</div>
    <small className="muted">{d.note}</small>
  </Panel>;
}

export function Sectors({open}:{open:(s:string)=>void}){
  const {data:d,error}=useApi('/api/sectors',5000);
  if(!d) return error?<Problem error={error}/>:<Loading what="sectors"/>;
  return <Panel title="Sector dashboard" right={<Badge mode={d.mode}/>}> 
    {!d.rows?.length?<Empty>Waiting for live equity ticks.</Empty>:<div className="scroll-x"><table className="tbl"><thead><tr><th>Sector</th><th>Stocks</th><th>Avg change</th><th>Advance</th><th>Decline</th><th>Top gainer</th><th>Top loser</th></tr></thead><tbody>{d.rows.map((x:any)=><tr key={x.sector}><td><b>{x.sector}</b></td><td>{x.stocks}</td><td className={dir(x.change)}>{pct(x.change)}</td><td className="up">{x.advances}</td><td className="down">{x.declines}</td><td className="click" onClick={()=>open(x.top_gainer)}>{x.top_gainer}</td><td className="click" onClick={()=>open(x.top_loser)}>{x.top_loser}</td></tr>)}</tbody></table></div>}
    <small className="muted">{d.note}</small>
  </Panel>;
}

export function Macro(){
  const {data:d,error}=useApi('/api/macro',120000);
  if(!d) return error?<Problem error={error}/>:<Loading what="macro releases"/>;
  return <div className="grid-brain"><Panel title="Macro indicators" right={<Badge mode={d.mode}/>}><div className="stack compact-stack">{(d.indicators||[]).map((x:any)=><div className="fact" key={x.name}><b>{x.name}</b><span>{x.value||'—'}</span><small>{x.status}</small></div>)}</div></Panel><Panel title="Latest primary releases"><div>{(d.releases||[]).slice(0,18).map((x:any,i:number)=><a key={i} className="newsline" href={x.link} target="_blank" rel="noreferrer"><span>{x.title}</span><small>{x.source} · {x.age_minutes==null?'':`${x.age_minutes} min ago`}</small></a>)}</div>{!d.releases?.length&&<Empty>No primary releases available right now.</Empty>}</Panel></div>;
}

export function Watchlists({open}:{open:(s:string)=>void}){
  const {data:d,error,reload}=useApi('/api/watchlists',3000); const [name,setName]=useState('Default'); const [sym,setSym]=useState('');
  if(!d) return error?<Problem error={error}/>:<Loading what="watchlists"/>;
  const save=async()=>{const current=d.watchlists?.[name]||[]; if(!sym.trim())return; const symbols=[...current,sym.trim().toUpperCase()].filter((v,i,a)=>a.indexOf(v)===i); await fetch('http://localhost:8000/api/watchlists',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,symbols})});setSym('');reload()};
  const remove=async(s:string)=>{const symbols=(d.watchlists?.[name]||[]).filter((x:string)=>x!==s);await fetch('http://localhost:8000/api/watchlists',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,symbols})});reload()};
  return <Panel title="Watchlists" right={`${Object.keys(d.watchlists||{}).length} lists`}><div className="controls"><select value={name} onChange={e=>setName(e.target.value)}>{Object.keys(d.watchlists||{}).map(x=><option key={x}>{x}</option>)}</select><input className="input sm" value={sym} onChange={e=>setSym(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&save()} placeholder="RELIANCE"/><button className="btn primary" onClick={save}>Add</button></div><div className="watch-grid">{(d.watchlists?.[name]||[]).map((s:string)=><button className="watch-item" key={s} onClick={()=>open(s)}><b>{s}</b><span>Open market</span><i onClick={e=>{e.stopPropagation();remove(s)}}>×</i></button>)}{!(d.watchlists?.[name]||[]).length&&<Empty>Add symbols to create your live watchlist.</Empty>}</div></Panel>;
}

export function Alerts(){
  const {data:d,error,reload}=useApi('/api/alerts',3000); const [symbol,setSymbol]=useState('NIFTY 50');const [kind,setKind]=useState('price');const [target,setTarget]=useState('');const [direction,setDirection]=useState('above');
  if(!d) return error?<Problem error={error}/>:<Loading what="alerts"/>;
  const add=async()=>{if(!target)return;const r=await fetch('http://localhost:8000/api/alerts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol,kind,target:Number(target),direction})});if(r.ok){setTarget('');reload()}};
  const del=async(id:number)=>{await fetch(`http://localhost:8000/api/alerts/${id}`,{method:'DELETE'});reload()};
  return <Panel title="Alerts" right={`${(d.alerts||[]).length} configured`}><div className="controls"><input className="input sm" value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())} placeholder="Symbol"/><select value={kind} onChange={e=>setKind(e.target.value)}><option value="price">Price</option><option value="change">% Change</option><option value="volume">Volume</option><option value="oi">Open Interest</option></select><select value={direction} onChange={e=>setDirection(e.target.value)}><option value="above">Above / equal</option><option value="below">Below / equal</option></select><input className="input sm" type="number" value={target} onChange={e=>setTarget(e.target.value)} placeholder="Target"/><button className="btn primary" onClick={add}>Create alert</button></div><div>{(d.alerts||[]).map((a:any)=><div className="fact" key={a.id}><b>{a.symbol}</b><span>{a.kind} {a.direction} {a.target} {a.triggered_at?'· TRIGGERED':''}</span><button className="btn ghost" onClick={()=>del(a.id)}>Delete</button></div>)}</div>{!d.alerts?.length&&<Empty>No alerts configured.</Empty>}<small className="muted">Alerts are evaluated locally from received live ticks. They do not place orders or send Telegram messages in this version.</small></Panel>;
}

export function Research({symbol,open}:{symbol:string;open:(s:string)=>void}){
  const [sym,setSym]=useState(symbol||'RELIANCE'); const [input,setInput]=useState(sym);
  const [sec,setSec]=useState<'tech'|'fund'|'peers'|'earn'|'ai'>('tech');
  const screenerUrl=`https://www.screener.in/company/${encodeURIComponent(sym)}/consolidated/`;
  const {data:d,error}=useApi(`/api/analysis/${encodeURIComponent(sym)}?ai=true`,30000);
  const fund=useApi(sym?`/api/fundamentals/${encodeURIComponent(sym)}`:null,60000);
  const peers=useApi(sym?`/api/peers/${encodeURIComponent(sym)}`:null,60000);
  const earn=useApi(sym?`/api/earnings/${encodeURIComponent(sym)}`:null,120000);
  const t=d?.technical||{}, f=d?.fundamental?.metrics||{}, fs=d?.fundamental_score, ts=d?.technical_score;
  const fd=fund.data||{};
  const metric=(v:any,dec=2)=>v==null||v===''?'—':typeof v==='number'?(Math.abs(v)>1e6?compact(v):v.toFixed(dec)):String(v);
  const pctMetric=(v:any)=>v==null?'—':`${(Number(v)*100).toFixed(1)}%`;
  const load=()=>{if(input.trim())setSym(input.trim().toUpperCase())};
  const piv=t.pivots||{};
  const fmtKv=(obj:any)=>Object.entries(obj||{}).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>{
    const isPct=['Gross Margin','Operating Margin','Profit Margin','ROE','ROA','ROIC','Revenue Growth','Earnings Growth','Earnings Quarterly Growth','Dividend Yield','Payout Ratio'].includes(k);
    return <Kv key={k} k={k} v={isPct?pctMetric(v):metric(v as any)}/>;
  });
  return <div className="stack">
    <Panel title="DES / FA · Technical + Fundamental Research" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls">
        <input className="input" value={input} onChange={e=>setInput(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&load()} placeholder="RELIANCE, TCS, HDFCBANK…"/>
        <button className="btn primary" onClick={load}>Analyze</button>
        {d?.mode==='LIVE'&&<button className="btn" onClick={()=>open(sym)}>Markets</button>}
        <a className="btn" href={screenerUrl} target="_blank" rel="noreferrer">Screener ↗</a>
      </div>
      <Problem error={d?.error||error}/>
      {d?.mode==='LIVE'&&<>
        <div className="stats4">
          <Stat label="Technical score" value={ts!=null?`${ts}/100`:'—'} sub={t.trend||''}/>
          <Stat label="Fundamental score" value={fs!=null?`${fs}/100`:'N/A'} sub={fs==null?'Public feed incomplete':'Public data'}/>
          <Stat label="RSI 14" value={metric(t.rsi14)} sub={t.rsi14>70?'Overbought':t.rsi14<30?'Oversold':'Neutral'}/>
          <Stat label="ADX / Stoch" value={`${metric(t.adx,1)} / ${metric(t.stoch_k,1)}`} sub={t.obv_slope?`OBV ${t.obv_slope}`:'—'}/>
        </div>
        <div className="seg wide" style={{marginTop:8}}>
          {([['tech','Technicals'],['fund','Fundamentals'],['peers','Peers (RV)'],['earn','Earnings'],['ai','AI Note']] as const).map(([k,l])=>
            <button key={k} className={sec===k?'on':''} onClick={()=>setSec(k)}>{l}</button>)}
        </div>
      </>}
    </Panel>

    {d?.mode==='LIVE'&&sec==='tech'&&<>
      <div className="grid3">
        <Panel title="Moving averages & momentum">
          <Kv k="Last" v={num(t.last)}/><Kv k="EMA 20" v={num(t.ema20)}/><Kv k="EMA 50" v={num(t.ema50)}/><Kv k="EMA 200" v={num(t.ema200)}/>
          <Kv k="SMA 20" v={num(t.sma20)}/><Kv k="RSI 14" v={metric(t.rsi14)}/>
          <Kv k="Stoch %K / %D" v={`${metric(t.stoch_k)} / ${metric(t.stoch_d)}`}/>
          <Kv k="MACD / Signal / Hist" v={`${metric(t.macd,3)} / ${metric(t.macd_signal,3)} / ${metric(t.macd_hist,3)}`}/>
        </Panel>
        <Panel title="Volatility · volume · trend strength">
          <Kv k="ATR 14" v={num(t.atr14)}/><Kv k="BB Upper" v={num(t.bb_upper)}/><Kv k="BB Mid" v={num(t.bb_mid)}/><Kv k="BB Lower" v={num(t.bb_lower)}/>
          <Kv k="ADX (approx)" v={metric(t.adx)}/><Kv k="+DI / −DI" v={`${metric(t.plus_di)} / ${metric(t.minus_di)}`}/>
          <Kv k="Volume" v={compact(t.volume)}/><Kv k="Vol vs 20D" v={metric(t.volume_ratio)}/><Kv k="OBV slope" v={t.obv_slope||'—'}/>
          <Kv k="Trend" v={t.trend}/>
        </Panel>
        <Panel title="Support / resistance · pivots">
          <Kv k="20D support" v={num(t.support_20d)}/><Kv k="20D resistance" v={num(t.resistance_20d)}/>
          <Kv k="60D support" v={num(t.support_60d)}/><Kv k="60D resistance" v={num(t.resistance_60d)}/>
          <Kv k="Pivot" v={num(piv.pivot)}/><Kv k="R1 / R2 / R3" v={`${num(piv.r1)} / ${num(piv.r2)} / ${num(piv.r3)}`}/>
          <Kv k="S1 / S2 / S3" v={`${num(piv.s1)} / ${num(piv.s2)} / ${num(piv.s3)}`}/>
          <small className="muted">Classic floor-trader pivots from prior day OHLC. Zones, not targets.</small>
        </Panel>
      </div>
      <Panel title="Technical signals">{(t.signals||[]).length?(t.signals||[]).map((x:string,i:number)=><div className="fact" key={i}><b>{i+1}</b><span>{x}</span></div>):<Empty>No strong pattern signals right now.</Empty>}
        <small className="muted">{t.basis}</small>
      </Panel>
      <Panel title="Price performance"><div className="stats6">
        {[['1D','ret_1d'],['1W','ret_5d'],['1M','ret_1m'],['3M','ret_3m'],['6M','ret_6m'],['1Y','ret_1y']].map(([l,k])=>
          <Stat key={k} label={l} value={pct(d.market_stats?.[k])} tone={dir(d.market_stats?.[k])}/>)}
      </div></Panel>
    </>}

    {d?.mode==='LIVE'&&sec==='fund'&&<>
      <div className="grid3">
        <Panel title="Valuation">{fmtKv(fd.valuation)||<Empty>No valuation metrics.</Empty>}
          {!Object.keys(fd.valuation||{}).length&&f&&<>
            <Kv k="Market Cap" v={f.marketCap?compact(f.marketCap):'—'}/><Kv k="P/E" v={metric(f.trailingPE)}/>
            <Kv k="Forward P/E" v={metric(f.forwardPE)}/><Kv k="P/B" v={metric(f.priceToBook)}/>
          </>}
        </Panel>
        <Panel title="Profitability">{fmtKv(fd.profitability)||<>
          <Kv k="ROE" v={pctMetric(f.returnOnEquity)}/><Kv k="Profit margin" v={pctMetric(f.profitMargins)}/>
          <Kv k="Operating margin" v={pctMetric(f.operatingMargins)}/><Kv k="EPS" v={metric(f.trailingEps)}/>
        </>}</Panel>
        <Panel title="Leverage & liquidity">{fmtKv(fd.leverage)||<>
          <Kv k="Debt / Equity" v={metric(f.debtToEquity)}/><Kv k="Total Debt" v={f.totalDebt?compact(f.totalDebt):'—'}/>
          <Kv k="Total Cash" v={f.totalCash?compact(f.totalCash):'—'}/>
        </>}</Panel>
      </div>
      <div className="grid3">
        <Panel title="Growth">{fmtKv(fd.growth)}</Panel>
        <Panel title="Income / dividend">{fmtKv(fd.income)}</Panel>
        <Panel title="Score & flags" right={fd.score!=null?`${fd.score}/100`:''}>
          {(fd.reasons||d.fundamental_reasons||[]).length?(fd.reasons||d.fundamental_reasons||[]).map((x:string,i:number)=><div className="fact" key={i}><b>{i+1}</b><span>{x}</span></div>):<Empty>Not enough data for score flags.</Empty>}
          <small className="muted">{fd.note||d.fundamental?.source||'Public fundamentals'}</small>
        </Panel>
      </div>
    </>}

    {d?.mode==='LIVE'&&sec==='peers'&&<Panel title={`Relative value · peers of ${sym}`} right={peers.data?<Badge mode={peers.data.mode}/>:''}>
      <Problem error={peers.error}/>
      {peers.data?.rows?.length?<div className="scroll-x"><table className="tbl"><thead><tr>
        <th>Symbol</th><th>Last</th><th>Chg%</th><th>P/E</th><th>P/B</th><th>ROE</th><th>Margin</th><th>D/E</th><th>MCap</th><th>RSI</th><th>Trend</th>
      </tr></thead><tbody>
        {peers.data.rows.map((r:any)=><tr key={r.symbol} className={r.is_subject?'atm':''} style={r.is_subject?{background:'#1a1200'}:undefined}>
          <td className="click" onClick={()=>{setInput(r.symbol);setSym(r.symbol)}}><b>{r.symbol}</b>{r.is_subject?' ★':''}</td>
          <td>{num(r.last)}</td><td className={dir(r.change)}>{pct(r.change)}</td>
          <td>{metric(r.pe)}</td><td>{metric(r.pb)}</td><td>{pctMetric(r.roe)}</td><td>{pctMetric(r.margin)}</td>
          <td>{metric(r.debt_eq)}</td><td>{r.mcap?compact(r.mcap):'—'}</td><td>{metric(r.rsi,1)}</td><td>{r.trend||'—'}</td>
        </tr>)}
      </tbody></table></div>:<Empty>{peers.data?.note||'Peer set loading or unavailable. Curated peers exist for major NSE names.'}</Empty>}
      <small className="muted">{peers.data?.note}</small>
    </Panel>}

    {d?.mode==='LIVE'&&sec==='earn'&&<Panel title="Earnings & calendar" right={earn.data?<Badge mode={earn.data.mode}/>:''}>
      <Problem error={earn.error||earn.data?.error}/>
      {earn.data?.mode==='LIVE'?<>
        {earn.data.calendar?.earnings&&<div className="note">Next earnings window may appear in calendarEvents when Yahoo publishes it. Always cross-check exchange filings.</div>}
        <div className="scroll" style={{maxHeight:400}}>
          <pre style={{whiteSpace:'pre-wrap',fontSize:11,color:'#ccc',margin:0}}>{JSON.stringify({
            calendar:earn.data.calendar,
            earningsHistory:earn.data.earningsHistory?.history?.slice?.(-4),
            earningsTrend:earn.data.earningsTrend?.trend?.slice?.(0,4),
          },null,2)}</pre>
        </div>
        <small className="muted">Source: {earn.data.source}. Structured India filings (BSE/NSE XBRL) need a licensed feed; this is the public best-effort layer.</small>
      </>:<Empty>{earn.data?.error||'Earnings feed unavailable for this symbol.'}</Empty>}
    </Panel>}

    {sec==='ai'&&<>
      {d?.ai_analysis?.text&&<Panel title="AI research note" right={d.ai_analysis.source||'AI'}><div className="ai-note" style={{whiteSpace:'pre-wrap',lineHeight:1.55,padding:'8px 0'}}>{d.ai_analysis.text}</div></Panel>}
      {d?.ai_error&&<Panel title="AI research note"><Problem error={d.ai_error}/></Panel>}
      {!d?.ai_analysis&&!d?.ai_error&&<Panel title="AI research note"><Empty>AI note generates when technicals are LIVE and Gemini/OpenRouter is configured.</Empty></Panel>}
    </>}

    {d?.disclaimer&&<small className="muted">{d.disclaimer}</small>}
  </div>;
}


function HeatmapLists({open}:{open:(s:string)=>void}){
  const [scope,setScope]=useState<'sectors'|'nifty50'|'niftybank'>('sectors');
  const {data:d,error}=useApi(`/api/heatmap?scope=${scope}`,5000);
  const color=(c:number|null|undefined)=>{
    if(c==null) return '#1a1a1a';
    const t=Math.max(-3,Math.min(3,c))/3;
    if(t>=0){const g=Math.round(40+180*t); return `rgb(0,${g},${Math.round(20*t)})`;}
    const r=Math.round(40+180*(-t)); return `rgb(${r},0,${Math.round(20*(-t))})`;
  };
  if(!d&&!error) return <Loading what="heatmap"/>;
  return <div className="stack">
    <Panel title="Market heatmap" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls">
        <div className="seg"><button className={scope==='sectors'?'on':''} onClick={()=>setScope('sectors')}>Sectors</button><button className={scope==='nifty50'?'on':''} onClick={()=>setScope('nifty50')}>Nifty 50</button><button className={scope==='niftybank'?'on':''} onClick={()=>setScope('niftybank')}>Nifty Bank</button></div>
        <span className="muted">Live % change · green up · red down</span>
      </div>
      <Problem error={error}/>
      {scope==='nifty50'&&(d?.cells||[]).length>0&&<div className="heat-grid">{(d?.cells||[]).map((c:any)=>
        <button key={c.id} className="heat-cell" style={{background:color(c.change)}} onClick={()=>open(c.id)} title={`${c.label} ${c.change??'—'}%`}>
          <b>{c.label}</b><span className={c.change>0?'up':c.change<0?'down':''}>{c.change==null?'—':`${c.change>0?'+':''}${Number(c.change).toFixed(2)}%`}</span>
        </button>)}</div>}
      {scope==='niftybank'&&(d?.cells||[]).length>0&&<div className="heat-grid">{(d?.cells||[]).map((c:any,i:number)=>
        <button key={c.id} className="heat-cell" style={{background:color(c.change)}} onClick={()=>open(c.id)} title={`${c.label} · ${c.market_cap?`MCap ₹${(c.market_cap/1e7).toFixed(0)} Cr · `:''}${c.change??'—'}%`}>
          <b>{i+1}. {c.label}</b><span className={c.change>0?'up':c.change<0?'down':''}>{c.change==null?'—':`${c.change>0?'+':''}${Number(c.change).toFixed(2)}%`}</span>{c.market_cap&&<small>₹{(c.market_cap/1e7).toFixed(0)} Cr</small>}
        </button>)}</div>}
      {scope==='sectors'&&(d?.groups||[]).map((g:any)=><div key={g.sector} className="heat-sector">
        <div className="heat-sector-head"><b>{g.sector}</b><span className={g.avg_change>0?'up':g.avg_change<0?'down':''}>{g.avg_change>0?'+':''}{g.avg_change}%</span><small className="muted">{g.stocks} stocks</small></div>
        <div className="heat-grid">{g.cells.map((c:any)=>
          <button key={c.id} className="heat-cell" style={{background:color(c.change)}} onClick={()=>open(c.id)}>
            <b>{c.label}</b><span>{c.change==null?'—':`${c.change>0?'+':''}${Number(c.change).toFixed(2)}%`}</span>
          </button>)}</div>
      </div>)}
      {((scope==='sectors'&&!(d?.groups||[]).length)||(scope!=='sectors'&&!(d?.cells||[]).length))&&(
        <Empty>{d?.note||'No prices yet. Connect Kite for live ticks, or wait a few seconds for public fallback.'}</Empty>
      )}
      {!!((d?.groups||[]).length||(d?.cells||[]).length)&&d?.note&&<small className="muted">{d.note}{d.source?` · source ${d.source}`:''}</small>}
    </Panel>
  </div>;
}

export function Correlation(){
  const [syms,setSyms]=useState('RELIANCE,TCS,HDFCBANK,INFY,ICICIBANK,SBIN,ITC,BHARTIARTL,LT,AXISBANK');
  const [q,setQ]=useState(syms);
  const {data:d,error}=useApi(`/api/correlation?symbols=${encodeURIComponent(syms)}&days=60`,120000);
  const color=(v:number|null)=>{
    if(v==null) return '#111';
    if(v>=0){const g=Math.round(30+200*v); return `rgb(0,${g},40)`;}
    const r=Math.round(30+200*(-v)); return `rgb(${r},0,30)`;
  };
  return <div className="stack">
    <Panel title="Correlation matrix · daily returns" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls">
        <input className="input" value={q} onChange={e=>setQ(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&setSyms(q)} placeholder="Comma-separated symbols"/>
        <button className="btn primary" onClick={()=>setSyms(q)}>Compute</button>
      </div>
      <Problem error={error}/>
      {d?.matrix?.length?<div className="scroll-x"><table className="tbl corr-tbl"><thead><tr><th></th>{d.symbols.map((s:string)=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{d.symbols.map((a:string,i:number)=><tr key={a}><td><b>{a}</b></td>{d.matrix[i].map((v:number,j:number)=><td key={j} style={{background:color(v),textAlign:'center',fontWeight:600}}>{v==null?'—':v.toFixed(2)}</td>)}</tr>)}</tbody>
      </table></div>:<Empty>Need Kite historical candles for at least 2 symbols.</Empty>}
      <small className="muted">{d?.note} · window ≈ {d?.days||'—'} sessions</small>
    </Panel>
  </div>;
}

export function Strategies(){
  const [u,setU]=useState('NIFTY 50'),[exp,setExp]=useState('');
  const {data:d,error}=useApi(`/api/options/strategy/${encodeURIComponent(u)}${exp?`?expiry=${exp}`:''}`,5000);
  return <div className="stack">
    <Panel title="Options strategy board" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls">
        <select value={u} onChange={e=>{setU(e.target.value);setExp('')}}>
          <option>NIFTY 50</option><option>NIFTY BANK</option><option>FINNIFTY</option><option>MIDCPNIFTY</option>
        </select>
        <button className="btn" onClick={()=>setU('RELIANCE')}>RELIANCE</button>
        <button className="btn" onClick={()=>setU('TCS')}>TCS</button>
      </div>
      <Problem error={d?.error||error}/>
      {d?.mode==='LIVE'&&<div className="stats6">
        <Stat label="Spot" value={num(d.spot)}/><Stat label="ATM" value={d.atm}/><Stat label="ATM IV" value={d.atm_iv!=null?`${d.atm_iv}%`:'—'}/>
        <Stat label="PCR" value={d.pcr??'—'} sub={d.regime}/><Stat label="Max pain" value={d.max_pain}/><Stat label="Call / Put wall" value={`${d.call_wall??'—'} / ${d.put_wall??'—'}`}/>
      </div>}
    </Panel>
    {d?.strategies?.length>0&&<div className="grid3">{d.strategies.map((s:any)=><Panel key={s.name} title={s.name}>
      <Kv k="Legs" v={s.legs}/>
      {s.debit!=null&&<Kv k="Debit" v={s.debit}/>}
      {s.credit!=null&&<Kv k="Credit" v={s.credit}/>}
      {s.max_profit!=null&&<Kv k="Max profit" v={s.max_profit}/>}
      {s.breakeven_up!=null&&<Kv k="BE up" v={s.breakeven_up}/>}
      {s.breakeven_down!=null&&<Kv k="BE down" v={s.breakeven_down}/>}
      <div className="fact"><b>View</b><span>{s.view}</span></div>
      <div className="risk">{s.risk}</div>
    </Panel>)}</div>}
    {d?.mode==='LIVE'&&!d?.strategies?.length&&<Empty>Need option LTPs around ATM to price strategies.</Empty>}
    {d?.disclaimer&&<small className="muted">{d.disclaimer}</small>}
  </div>;
}

export function EconCalendar(){
  const {data:d,error,reload,loading}=useApi('/api/econ-calendar',120000);
  const [month,setMonth]=useState(()=>new Date());
  const [selected,setSelected]=useState(()=>new Date().toISOString().slice(0,10));
  const [view,setView]=useState<'Month'|'Upcoming'|'Updates'>('Month');
  const [filter,setFilter]=useState<'All'|'Market holidays'|'Economic / policy'|'Corporate / news'>('All');
  const [query,setQuery]=useState('');
  const [lastRefresh,setLastRefresh]=useState('');
  const official='https://www.nseindia.com/resources/exchange-communication-holidays';

  // Official NSE 2026 equity/F&O holiday schedule. Verify linked exchange circulars for any later amendments.
  const holidays=[
    ['2026-01-26','Republic Day'],['2026-03-03','Holi'],['2026-03-26','Shri Ram Navami'],
    ['2026-03-31','Shri Mahavir Jayanti'],['2026-04-03','Good Friday'],['2026-04-14','Dr. B. R. Ambedkar Jayanti'],
    ['2026-05-01','Maharashtra Day'],['2026-05-28','Bakri Id'],['2026-06-26','Muharram'],
    ['2026-09-14','Ganesh Chaturthi'],['2026-10-02','Mahatma Gandhi Jayanti'],['2026-10-20','Dussehra'],
    ['2026-11-10','Diwali-Balipratipada'],['2026-11-24','Guru Nanak Jayanti'],['2026-12-25','Christmas'],
    ['2026-11-08','Diwali Laxmi Pujan · Muhurat Trading (special session; timings to be announced)']
  ].map(([date,title])=>({date,title,category:'Market holidays',source:'NSE India',link:official,confirmed:true}));
  const updates=(d?.events||[]).map((e:any)=>({
    ...e, date:e.date||'', category:(e.tags||[]).some((t:string)=>/RBI|Fed|Inflation|Growth|Labour|Policy/i.test(t))?'Economic / policy':'Corporate / news'
  }));
  const today=new Date(); const todayKey=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const allItems:any[]=[...holidays,...updates];
  const filtered=allItems.filter((e:any)=>(filter==='All'||e.category===filter)&&(`${e.title||''} ${e.source||''} ${(e.tags||[]).join(' ')}`.toLowerCase().includes(query.toLowerCase())));
  const monthStart=new Date(month.getFullYear(),month.getMonth(),1);
  const gridStart=new Date(monthStart); gridStart.setDate(monthStart.getDate()-((monthStart.getDay()+6)%7));
  const days=Array.from({length:42},(_,i)=>{const dt=new Date(gridStart);dt.setDate(gridStart.getDate()+i);return dt;});
  const keyOf=(dt:Date)=>`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
  const dayItems=(key:string)=>filtered.filter((e:any)=>e.date===key);
  const upcoming=filtered.filter((e:any)=>e.date&&e.date>=todayKey).sort((a:any,b:any)=>a.date.localeCompare(b.date));
  const selectedItems=filtered.filter((e:any)=>e.date===selected);
  const nextHoliday=holidays.filter((e:any)=>e.date>=todayKey).sort((a:any,b:any)=>a.date.localeCompare(b.date))[0];
  const dateLabel=(s:string)=>{if(!s)return 'Date not specified';const dt=new Date(`${s}T12:00:00`);return dt.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric',weekday:'short'});};
  const doRefresh=async()=>{await reload();setLastRefresh(new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit'}));};
  return <div className="stack calendar-page">
    <div className="page-head"><div><h2>Market Calendar</h2><p className="muted">Indian exchange holidays · economic releases · latest market updates · all times IST where available</p></div><div className="row-end"><button className="btn" onClick={doRefresh} disabled={loading}>{loading?'Refreshing…':'↻ Refresh updates'}</button><a className="btn" href={official} target="_blank" rel="noreferrer">Official NSE calendar ↗</a></div></div>
    <div className="stats4">
      <Stat label="Today's date" value={dateLabel(todayKey)} sub={today.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})+' IST'}/>
      <Stat label="Next market holiday" value={nextHoliday?.title?.split(' · ')[0]||'No upcoming holiday'} sub={nextHoliday?dateLabel(nextHoliday.date):'Check official exchange notices'}/>
      <Stat label="Upcoming listed holidays" value={holidays.filter((e:any)=>e.date>=todayKey).length} sub="NSE 2026 schedule"/>
      <Stat label="Latest updates loaded" value={(d?.events||[]).length} sub={d?.mode||'Waiting for feed'}/>
    </div>
    <Panel title="Calendar & event filters" right={<Badge mode={d?.mode||'WAITING'}/>}>
      <div className="controls calendar-controls">
        <div className="seg">{(['Month','Upcoming','Updates'] as const).map(v=><button key={v} className={view===v?'on':''} onClick={()=>setView(v)}>{v}</button>)}</div>
        <select className="select" value={filter} onChange={e=>setFilter(e.target.value as any)}><option>All</option><option>Market holidays</option><option>Economic / policy</option><option>Corporate / news</option></select>
        <input className="input" placeholder="Search events or sources…" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button className="btn" onClick={()=>{setMonth(new Date());setSelected(todayKey)}}>Today</button>
      </div>
      <Problem error={error}/>
      {view==='Month'&&<div className="calendar-layout">
        <div className="calendar-main">
          <div className="calendar-monthbar"><button className="btn" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}>←</button><h3>{month.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</h3><button className="btn" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}>→</button></div>
          <div className="calendar-grid">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=><div className="calendar-weekday" key={w}>{w}</div>)}
          {days.map(dt=>{const key=keyOf(dt),items=dayItems(key),isToday=key===todayKey,isSelected=key===selected;return <button key={key} className={`calendar-day ${dt.getMonth()!==month.getMonth()?'other-month':''} ${isToday?'is-today':''} ${isSelected?'is-selected':''} ${items.length?'has-events':''}`} onClick={()=>setSelected(key)}><span className="calendar-daynum">{dt.getDate()}</span>{items.slice(0,2).map((e:any,i:number)=><span key={i} className={`calendar-dot ${e.category==='Market holidays'?'holiday-dot':'update-dot'}`} title={e.title}>{e.category==='Market holidays'?'HOL':'UPD'} · {e.title}</span>)}{items.length>2&&<small>+{items.length-2} more</small>}</button>})}
          </div>
          <div className="calendar-legend"><span><i className="holiday-dot"/> Exchange holiday / special session</span><span><i className="update-dot"/> Published update (not necessarily event date)</span></div>
        </div>
        <aside className="calendar-side">
          <h3>{dateLabel(selected)}</h3>
          {selectedItems.length > 0 ? (
            selectedItems.map((e: any, i: number) => (
              <article className="calendar-event" key={i}>
                <b>{e.title}</b>
                <small>{e.category} · {e.source || 'Source not specified'}</small>
                {e.link && <a href={e.link} target="_blank" rel="noreferrer">Open source ↗</a>}
              </article>
            ))
          ) : (
            <Empty>No dated events for this day. News updates with no verified event date appear in Updates.</Empty>
          )}
        </aside>
      </div>}
      {view==='Upcoming'&&<div className="calendar-list">{upcoming.map((e:any,i:number)=><article className="calendar-event" key={`${e.date}-${e.title}-${i}`}><div className="calendar-event-date">{dateLabel(e.date)}</div><div className="calendar-event-body"><b>{e.title}</b><small>{e.category} · {e.source||'Source not specified'}{e.tags?.length?' · '+e.tags.join(', '):''}</small>{e.link&&<a href={e.link} target="_blank" rel="noreferrer">View original source ↗</a>}</div></article>)}{!upcoming.length&&<Empty>No upcoming dated events match the current filter.</Empty>}</div>}
      {view==='Updates'&&<div className="calendar-list">{updates.filter((e:any)=>`${e.title||''} ${e.source||''} ${(e.tags||[]).join(' ')}`.toLowerCase().includes(query.toLowerCase())).slice(0,60).map((e:any,i:number)=><article className="calendar-event" key={`${e.title}-${i}`}><div className="calendar-event-date"><b>{e.source||'Update'}</b><small>{e.age_minutes!=null?`${e.age_minutes} min ago`:'Recent feed item'}</small></div><div className="calendar-event-body"><b>{e.title}</b><small>{(e.tags||[]).join(', ')}{e.primary?' · Primary source':''}</small>{e.link&&<a href={e.link} target="_blank" rel="noreferrer">Open announcement / report ↗</a>}</div></article>)}{!updates.length&&<Empty>No updates are currently available. Check connection and refresh.</Empty>}</div>}
      <div className="calendar-footnote"><b>Data integrity:</b> Exchange holidays are from the published NSE 2026 schedule. News-feed items are labelled as updates and are not treated as scheduled event dates unless a verified date is supplied. Always check the original exchange circular for changes. {lastRefresh&&<span> Last refresh clicked at {lastRefresh} IST.</span>} <a href={official} target="_blank" rel="noreferrer">Verify on NSE ↗</a></div>
    </Panel>
  </div>;
}

/* ================= FII / DII ARCHIVE ================= */
export function FiiDii(){
  const [days,setDays]=useState(90);
  const {data:d,error}=useApi(`/api/fii-dii/history?days=${days}`,300000);
  const rows:any[]=d?.rows||[];
  const fmt=(v:any)=>v==null?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
  const cls=(v:any)=>Number(v)>0?'up':Number(v)<0?'down':'';
  const download=()=>{
    if(!rows.length) return;
    const head=['Date','FII Buy (Cr)','FII Sell (Cr)','FII Net (Cr)','DII Buy (Cr)','DII Sell (Cr)','DII Net (Cr)'];
    const lines=rows.map(r=>[r.date,r.fii_buy_cr,r.fii_sell_cr,r.fii_net_cr,r.dii_buy_cr,r.dii_sell_cr,r.dii_net_cr].join(','));
    const blob=new Blob([[head.join(','),...lines].join('\n')],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`fii-dii-history-${days}-sessions.csv`;a.click();URL.revokeObjectURL(a.href);
  };
  const ordered=[...rows].reverse();
  const vals=ordered.flatMap(r=>[Number(r.fii_net_cr||0),Number(r.dii_net_cr||0)]);
  const max=Math.max(1,...vals.map(Math.abs));
  const W=900,H=260,L=46,R=18,T=18,B=34;
  const x=(i:number)=>L+(ordered.length<=1?0:i*(W-L-R)/(ordered.length-1));
  const y=(v:number)=>T+(max-v)/(2*max)*(H-T-B);
  const path=(key:string)=>ordered.map((r,i)=>`${i?'L':'M'} ${x(i).toFixed(1)} ${y(Number(r[key]||0)).toFixed(1)}`).join(' ');
  if(!d&&!error) return <Loading what="FII/DII historical archive"/>;
  return <div className="stack">
    <div className="page-head"><div><h2>FII / DII</h2><p className="muted">Institutional flow archive · NSE cash market · ₹ crore</p></div><div className="row-end"><select className="select" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 sessions</option><option value={90}>90 sessions</option><option value={180}>180 sessions</option><option value={365}>365 sessions</option><option value={1000}>All archived</option></select><button className="btn" onClick={download}>Export CSV</button></div></div>
    {error&&<Problem error={error}/>} 
    <div className="stats4">
      <Stat label="Latest FII net" value={rows[0]?`₹ ${fmt(rows[0].fii_net_cr)} Cr`:'—'} tone={cls(rows[0]?.fii_net_cr)}/>
      <Stat label="Latest DII net" value={rows[0]?`₹ ${fmt(rows[0].dii_net_cr)} Cr`:'—'} tone={cls(rows[0]?.dii_net_cr)}/>
      <Stat label={`FII ${days===1000?'archive':days+' sessions'}`} value={`₹ ${fmt(rows.reduce((a,r)=>a+Number(r.fii_net_cr||0),0))} Cr`} tone={cls(rows.reduce((a,r)=>a+Number(r.fii_net_cr||0),0))}/>
      <Stat label={`DII ${days===1000?'archive':days+' sessions'}`} value={`₹ ${fmt(rows.reduce((a,r)=>a+Number(r.dii_net_cr||0),0))} Cr`} tone={cls(rows.reduce((a,r)=>a+Number(r.dii_net_cr||0),0))}/>
    </div>
    <Panel title="FII vs DII net flow" right={<Badge mode={d?.mode||'ARCHIVE'}/> }>
      {!ordered.length?<Empty>No archived FII/DII sessions yet. The archive starts growing after a successful NSE refresh.</Empty>:
      <div className="fii-chart-wrap"><svg viewBox={`0 0 ${W} ${H}`} className="fii-chart">
        <line x1={L} x2={W-R} y1={y(0)} y2={y(0)} className="grid"/>
        <path d={path('fii_net_cr')} fill="none" stroke="var(--down)" strokeWidth="2"/>
        <path d={path('dii_net_cr')} fill="none" stroke="var(--up)" strokeWidth="2"/>
        {[0,Math.round((ordered.length-1)/2),Math.max(0,ordered.length-1)].map((i,k)=><text key={k} x={x(i)} y={H-8} className="axis" textAnchor={k===0?'start':k===2?'end':'middle'}>{String(ordered[i]?.date||'').slice(0,6)}</text>)}
      </svg><div className="fii-legend"><span className="down">● FII Net</span><span className="up">● DII Net</span><small>{rows.length} sessions archived</small></div></div>}
    </Panel>
    <Panel title="Historical daily data" right={`${rows.length} sessions`}>
      {rows.length?<div className="scroll-x"><table className="flow-table"><thead><tr><th>Date</th><th>FII Buy</th><th>FII Sell</th><th>FII Net</th><th>DII Buy</th><th>DII Sell</th><th>DII Net</th></tr></thead><tbody>{rows.map((r:any,i:number)=><tr key={`${r.date}-${i}`}><td><b>{r.date}</b></td><td>{fmt(r.fii_buy_cr)}</td><td>{fmt(r.fii_sell_cr)}</td><td className={cls(r.fii_net_cr)}><b>{fmt(r.fii_net_cr)}</b></td><td>{fmt(r.dii_buy_cr)}</td><td>{fmt(r.dii_sell_cr)}</td><td className={cls(r.dii_net_cr)}><b>{fmt(r.dii_net_cr)}</b></td></tr>)}</tbody></table></div>:<Empty>No historical rows available.</Empty>}
      <small className="muted">NSE FII/FPI & DII cash-market data is published after market close and is provisional until finalized. This local archive grows automatically from successful NSE refreshes; it does not invent missing dates.</small>
    </Panel>
  </div>;
}

/* Tijori-inspired Stock Intelligence: source-labelled research with explicit missing-data states. */
export function StockIntel({symbol,open}:{symbol:string;open:(s:string)=>void}){
  const [sym,setSym]=useState((symbol||'RELIANCE').toUpperCase());
  const [input,setInput]=useState((symbol||'RELIANCE').toUpperCase());
  const [section,setSection]=useState<'overview'|'financials'|'ratios'|'peers'|'business'|'ownership'>('overview');
  const [statement,setStatement]=useState<'annual_income'|'quarterly_income'|'annual_balance'|'quarterly_balance'|'annual_cashflow'|'quarterly_cashflow'>('annual_income');
  const co=useApi(`/api/company/${encodeURIComponent(sym)}`,15000);
  const fu=useApi(`/api/fundamentals/${encodeURIComponent(sym)}`,60000);
  const pe=useApi(`/api/peers/${encodeURIComponent(sym)}`,60000);
  const tech=useApi(`/api/technicals/${encodeURIComponent(sym)}`,30000);
  const c=co.data||{}, q=c.quote||{}, st=c.stats||{}, f=fu.data||{}, profile=f.profile||{};
  const metric=(v:any,d=2)=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:d});
  const cr=(v:any)=>v==null||!Number.isFinite(Number(v))?'—':Math.abs(Number(v))>=1e7?`${(Number(v)/1e7).toLocaleString('en-IN',{maximumFractionDigits:2})} Cr`:metric(v,0);
  const ratio=(v:any)=>v==null?'—':`${(Number(v)*100).toFixed(2)}%`;
  const load=()=>{const v=input.trim().toUpperCase();if(v){setSym(v);setSection('overview')}};
  const tabs=[['overview','Overview'],['financials','Financials'],['ratios','Ratios'],['peers','Peers'],['business','Business & segments'],['ownership','Shareholding']] as const;
  const statementOptions=[['annual_income','Annual P&L'],['quarterly_income','Quarterly P&L'],['annual_balance','Annual Balance Sheet'],['quarterly_balance','Quarterly Balance Sheet'],['annual_cashflow','Annual Cash Flow'],['quarterly_cashflow','Quarterly Cash Flow']] as const;
  const statementLabels:Record<string,string>={totalRevenue:'Revenue',costOfRevenue:'Cost of Revenue',grossProfit:'Gross Profit',operatingIncome:'Operating Income',netIncome:'Net Income',ebit:'EBIT',ebitda:'EBITDA',dilutedEPS:'Diluted EPS',basicEPS:'Basic EPS',cash:'Cash & Equivalents',shortTermInvestments:'Short-term Investments',netReceivables:'Receivables',inventory:'Inventory',totalCurrentAssets:'Current Assets',propertyPlantEquipmentNet:'PP&E',totalAssets:'Total Assets',accountsPayable:'Accounts Payable',shortLongTermDebt:'Short/Current Debt',longTermDebt:'Long-term Debt',totalCurrentLiabilities:'Current Liabilities',totalLiab:'Total Liabilities',totalStockholderEquity:'Shareholders Equity',totalCashFromOperatingActivities:'Operating Cash Flow',capitalExpenditures:'Capital Expenditure',totalCashflowsFromInvestingActivities:'Investing Cash Flow',totalCashFromFinancingActivities:'Financing Cash Flow',changeInCash:'Change in Cash',freeCashFlow:'Free Cash Flow'};
  const rows=(f.statements||{})[statement]||[];
  const keys: string[]=Array.from(new Set(rows.flatMap((r:any)=>Object.keys(r.values||{}))));
  const ratios=[['Valuation',f.valuation||{}],['Profitability',f.profitability||{}],['Leverage & liquidity',f.leverage||{}],['Growth & cash flow',f.growth||{}],['Dividends',f.income||{}]] as [string,Record<string,any>][];
  const officialLinks=[['NSE corporate filings','https://www.nseindia.com/companies-listing/corporate-filings-financial-results'],['BSE corporate announcements','https://www.bseindia.com/corporates/ann.html'],['Company website',profile.website||null]].filter((x:any)=>x[1]);
  return <div className="stock-intel stack">
    <div className="stock-intel-head">
      <div><div className="eyebrow">COMPANY RESEARCH / STOCK INTELLIGENCE</div><h1>{sym} <span>{profile.sector||c.instrument?.name||'Indian Equity'}</span></h1><p>{profile.industry||'Fundamental, financial and market intelligence · source-labelled data'}</p></div>
      <div className="stock-search"><input className="input sm" value={input} onChange={e=>setInput(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&load()} placeholder="Enter NSE symbol"/><button className="btn primary" onClick={load}>Load stock</button></div>
    </div>
    <Panel title="Company snapshot" right={<><Badge mode={c.mode||'WAITING'}/><span className="muted">{c.instrument?.exchange||'NSE'} · Broker quote</span></>}>
      <div className="stock-hero">
        <div><small>LAST TRADED PRICE</small><strong>{q.last_price==null?'—':`₹${metric(q.last_price)}`}</strong><span className={Number(q.change)>=0?'up':'down'}>{q.change==null?'—':`${Number(q.change)>0?'+':''}${metric(q.change)} (${metric(q.change_percent)}%)`}</span></div>
        <div><small>1M RETURN</small><b className={Number(st.ret_1m)>=0?'up':'down'}>{st.ret_1m==null?'—':`${st.ret_1m>0?'+':''}${metric(st.ret_1m)}%`}</b></div>
        <div><small>1Y RETURN</small><b className={Number(st.ret_1y)>=0?'up':'down'}>{st.ret_1y==null?'—':`${st.ret_1y>0?'+':''}${metric(st.ret_1y)}%`}</b></div>
        <div><small>52 WEEK RANGE</small><b>{st.low_52w==null||st.high_52w==null?'—':`₹${metric(st.low_52w)} – ₹${metric(st.high_52w)}`}</b></div>
        <div><small>MARKET CAP</small><b>{f.valuation?.['Market Cap']==null?'—':`₹${cr(f.valuation['Market Cap'])}`}</b></div>
        <div><small>TECHNICAL TREND</small><b>{tech.data?.trend||'—'}</b></div>
      </div>
      <div className="stock-sourcebar"><span>Quote: selected broker feed</span><span>Fundamentals: {f.source||'not available'}</span><span>Financial period: {f.latest_statement_period||'not supplied'}</span><span>Fetched: {f.fetched_at?new Date(f.fetched_at).toLocaleString():'—'}</span></div>
    </Panel>
    <div className="stock-tabs">{tabs.map(([k,label])=><button key={k} className={section===k?'active':''} onClick={()=>setSection(k)}>{label}</button>)}</div>
    {section==='overview'&&<div className="grid-brain stock-overview-grid">
      <Panel title="Business overview"><p className="stock-summary">{profile.longBusinessSummary||'Business description is not available from the connected public data feed. No description has been generated or inferred.'}</p><div className="stock-kvgrid"><Kv k="Sector" v={profile.sector||'—'}/><Kv k="Industry" v={profile.industry||'—'}/><Kv k="Country" v={profile.country||'—'}/><Kv k="Employees" v={profile.fullTimeEmployees?metric(profile.fullTimeEmployees,0):'—'}/><Kv k="Website" v={profile.website?<a href={profile.website} target="_blank" rel="noreferrer">Open ↗</a>:'—'}/><Kv k="RSI (14)" v={metric(tech.data?.rsi14)}/></div></Panel>
      <Panel title="Key financial indicators" right={<Badge mode={f.mode||'NO_FEED'}/>}>{ratios.slice(0,3).map(([group,obj])=><div className="stock-ratio-group" key={group}><b>{group}</b>{Object.entries(obj).slice(0,5).map(([k,v])=><Kv key={k} k={k} v={k.includes('Margin')||k==='ROE'||k==='ROA'||k==='ROIC'?ratio(v):cr(v)}/>)}</div>)}</Panel>
      <Panel title="Price performance"><div className="stock-kvgrid"><Kv k="1 Day" v={st.ret_1d==null?'—':`${st.ret_1d}%`}/><Kv k="5 Days" v={st.ret_5d==null?'—':`${st.ret_5d}%`}/><Kv k="3 Months" v={st.ret_3m==null?'—':`${st.ret_3m}%`}/><Kv k="6 Months" v={st.ret_6m==null?'—':`${st.ret_6m}%`}/><Kv k="52W High" v={st.high_52w==null?'—':`₹${metric(st.high_52w)}`}/><Kv k="52W Low" v={st.low_52w==null?'—':`₹${metric(st.low_52w)}`}/></div><small className="muted">Returns are derived from available daily candles; broker/source and candle coverage can affect the period.</small></Panel>
      <Panel title="Data integrity & sources"><div className="stock-quality"><b>{f.data_quality||'UNAVAILABLE'}</b><span>Fundamental feed quality flag</span></div><p className="muted">This page does not fill missing fields with estimates. Financial values are third-party public-feed data and can be stale, restated or incomplete. Check the reported period and primary filing before making a decision.</p><div className="stock-links">{officialLinks.map(([label,url]:any)=><a key={label} href={url} target="_blank" rel="noreferrer">{label} ↗</a>)}</div></Panel>
    </div>}
    {section==='financials'&&<Panel title="Financial statements" right={<Badge mode={f.mode||'NO_FEED'}/> }>
      <div className="controls"><select value={statement} onChange={e=>setStatement(e.target.value as any)}>{statementOptions.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select><span className="muted">Values shown in ₹ crore where applicable · EPS in reported units</span></div>
      {rows.length&&keys.length?<div className="scroll-x"><table className="tbl stock-fin-table"><thead><tr><th>Line item</th>{rows.map((r:any,i:number)=><th key={i}>{r.period_end||'Period unavailable'}</th>)}</tr></thead><tbody>{keys.map(k=><tr key={k}><td>{statementLabels[k]||k}</td>{rows.map((r:any,i:number)=><td key={i}>{k.toLowerCase().includes('eps')?metric(r.values?.[k]):cr(r.values?.[k])}</td>)}</tr>)}</tbody></table></div>:<Empty>No statement rows were returned by the public feed for this period. We do not substitute estimated values. Use the exchange filing links below for the primary reported statement.</Empty>}
      <small className="muted">Source: {f.source||'Unavailable'} · Latest reported period: {f.latest_statement_period||'not available'} · This feed is not an exchange-certified filing feed.</small>
    </Panel>}
    {section==='ratios'&&<div className="grid3">{ratios.map(([group,obj])=><Panel key={group} title={group}>{Object.entries(obj).map(([k,v])=><Kv key={k} k={k} v={k.includes('Margin')||k==='ROE'||k==='ROA'||k==='ROIC'||k.includes('Yield')||k.includes('Payout')?ratio(v):k.includes('Cap')||k.includes('Revenue')||k.includes('Income')||k.includes('Cash Flow')||k.includes('Debt')?cr(v):metric(v)}/>)}</Panel>)}<Panel title="Quality note"><p className="muted">Ratios are as provided by the public fundamentals feed, not recomputed from mixed reporting periods. Missing values stay blank. Check standalone vs consolidated statements before comparing companies.</p></Panel></div>}
    {section==='peers'&&<Panel title={`Peer comparison · ${sym}`} right={<Badge mode={pe.data?.mode||'WAITING'}/> }><div className="scroll-x"><table className="tbl"><thead><tr><th>Company</th><th>Price</th><th>Change</th><th>P/E</th><th>P/B</th><th>ROE</th><th>Margin</th><th>D/E</th><th>Market cap</th></tr></thead><tbody>{(pe.data?.rows||[]).map((r:any)=><tr key={r.symbol}><td><button className="click" onClick={()=>{setSym(r.symbol);setInput(r.symbol)}}>{r.symbol}{r.is_subject?' ★':''}</button></td><td>{metric(r.last)}</td><td className={Number(r.change)>=0?'up':'down'}>{r.change==null?'—':`${metric(r.change)}%`}</td><td>{metric(r.pe)}</td><td>{metric(r.pb)}</td><td>{ratio(r.roe)}</td><td>{ratio(r.margin)}</td><td>{metric(r.debt_eq)}</td><td>{cr(r.mcap)}</td></tr>)}</tbody></table></div><small className="muted">Peer set is curated for selected symbols; it is not a complete exchange-defined industry peer group. Fundamentals are public-feed values and may have differing periods.</small></Panel>}
    {section==='business'&&<div className="grid-brain"><Panel title="Revenue mix & operational metrics"><Empty>Not connected to a licensed operational-data provider. Product/geography revenue mix, market share, raw-material exposure, customer/supplier links and operational KPIs are not invented or inferred here.</Empty></Panel><Panel title="Primary-source research"><p className="muted">Use company annual reports, investor presentations and exchange-filed results to validate business mix and operating metrics.</p><div className="stock-links">{officialLinks.map(([label,url]:any)=><a key={label} href={url} target="_blank" rel="noreferrer">{label} ↗</a>)}</div></Panel></div>}
    {section==='ownership'&&<div className="grid-brain"><Panel title="Shareholding pattern"><Empty>Shareholding data is not currently available from a verified structured source in this build. Promoter, FII, DII and public holding percentages are intentionally left blank rather than guessed.</Empty></Panel><Panel title="Verify ownership"><p className="muted">Check the latest quarterly shareholding pattern filed by the company on NSE/BSE. Confirm the quarter-end date and whether the filing is consolidated or standalone.</p><div className="stock-links">{officialLinks.slice(0,2).map(([label,url]:any)=><a key={label} href={url} target="_blank" rel="noreferrer">{label} ↗</a>)}</div></Panel></div>}
    {(co.error||fu.error||pe.error)&&<Problem error={[co.error,fu.error,pe.error].filter(Boolean).join(' · ')}/>}
    <small className="muted stock-disclaimer">Research interface only — not investment advice. Market quote is from the selected broker. Fundamental fields and financial statements come from the stated public feed; validate material figures against the latest issuer and exchange filings.</small>
  </div>;
}

export function Heatmap({open}:{open:(s:string)=>void}){
  const [mode,setMode]=useState<'tree'|'lists'>('tree');
  return <div className="stack">
    <div className="hm2-modes"><button className={mode==='tree'?'on':''} onClick={()=>setMode('tree')}>TREEMAP</button><button className={mode==='lists'?'on':''} onClick={()=>setMode('lists')}>SECTOR LISTS</button></div>
    {mode==='tree'?<TreeHeatmap open={open}/>:<HeatmapLists open={open}/>}
  </div>;
}
