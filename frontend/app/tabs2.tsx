'use client';
import {useEffect,useState} from 'react';
import {useApi,Panel,Badge,Chg,Empty,Problem,Stat,Kv,Loading,num,int,pct,signed,inr,compact,dir,ago} from './lib';
import {CandleChart,RangeBar} from './charts';

/* ================= NEWS ================= */
export function News(){
  const [q,setQ]=useState(''),[primary,setPrimary]=useState(false),[cat,setCat]=useState<'all'|'markets'|'earnings'|'fii'>('all');
  const [desktopAlerts,setDesktopAlerts]=useState(false);
  const catQ={all:q,markets:q||'market OR nifty OR sensex',earnings:q||'earnings OR results OR quarterly',fii:q||'FII OR DII OR foreign'}[cat];
  const {data:d,error}=useApi(`/api/news?q=${encodeURIComponent(catQ)}&primary_only=${primary}`,60000);
  const {data:x,error:xe}=useApi('/api/x-feed',15000);
  const feeds=Object.entries(d?.feeds||{}) as [string,any][],ok=feeds.filter(([,f])=>f.ok).length;
  const [seenX,setSeenX]=useState<string[]>([]);
  useEffect(()=>{
    if(!desktopAlerts || !x?.items?.length || typeof window==='undefined' || !('Notification' in window)) return;
    const current: string[]=(x.items||[]).slice(0,10).map((n:any)=>String(n.id));
    const fresh=current.filter(id=>seenX.length && !seenX.includes(id));
    if(fresh.length){
      const n=(x.items||[]).find((z:any)=>String(z.id)===fresh[0]);
      try{ new Notification(`X Wire · ${n?.source||'New post'}`,{body:String(n?.text||'').slice(0,180)}); }catch{}
    }
    setSeenX(current);
  },[x?.items,desktopAlerts]);
  const enableAlerts=async()=>{
    if(typeof window==='undefined' || !('Notification' in window)){setDesktopAlerts(false);return;}
    const p=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    setDesktopAlerts(p==='granted');
  };
  return <div className="stack">
    <Panel title="News · Bloomberg-style wire" right={d?<Badge mode={d.mode==='LIVE'?'LIVE':'OFFLINE'}/>:''}>
      <div className="controls">
        <input className="input" placeholder="Filter headlines…" value={q} onChange={e=>setQ(e.target.value)}/>
        <div className="seg">
          {([['all','All Market News'],['markets','Markets'],['earnings','Earnings'],['fii','FII/DII']] as const).map(([k,l])=>
            <button key={k} className={cat===k?'on':''} onClick={()=>setCat(k)}>{l}</button>)}
        </div>
        <div className="seg"><button className={!primary?'on':''} onClick={()=>setPrimary(false)}>All sources</button><button className={primary?'on':''} onClick={()=>setPrimary(true)}>Primary only</button></div>
        {feeds.length>0&&<span className="muted" title={feeds.map(([n,f])=>`${n}: ${f.ok?f.count+' items':'unreachable'}`).join('\n')}>{ok}/{feeds.length} feeds</span>}
      </div>
      <Problem error={error}/>
      {d&&!d.items?.length&&<Empty>No headlines. Check internet — feed status is in the tooltip above.</Empty>}
      {(d?.items||[]).map((n:any,i:number)=><article className="article" key={i}>
        <div className="meta"><b>{n.source}</b>{n.primary&&<Badge mode="PRIMARY"/>}<span>{ago(n.age_minutes)}</span></div>
        <a href={n.link} target="_blank" rel="noreferrer"><h3>{n.title}</h3></a>{n.description&&<p>{n.description}</p>}</article>)}
      {d&&<small className="muted">{d.verification_policy}</small>}
    </Panel>

    <Panel title="X Wire · Fast social news" right={x?<Badge mode={x.mode==='LIVE'?'LIVE':x.mode}/>:''}>
      <div className="controls">
        <span className="muted">Trusted X accounts configured: {x?.accounts?.length||0}</span>
        <button className={`btn ${desktopAlerts?'primary':''}`} onClick={enableAlerts}>{desktopAlerts?'🔔 Desktop alerts ON':'🔔 Enable desktop alerts'}</button>
        <a className="btn" href="https://x.com" target="_blank" rel="noreferrer">Open X ↗</a>
      </div>
      <Problem error={xe||x?.error}/>
      {x?.mode==='NOT_CONFIGURED'&&<div className="empty"><b>X Wire is ready.</b><br/>{x.note}<br/><small>Add <code>X_BEARER_TOKEN</code> and <code>X_NEWS_ACCOUNTS=@handle1,@handle2</code> in <code>backend/.env</code>, then restart the terminal.</small></div>}
      {x?.mode==='LIVE'&&(x.items||[]).map((n:any)=><article className="xpost" key={n.id}>
        <div className="meta"><b>{n.author||n.source}</b><span>{n.username?`@${n.username}`:''}</span><span>{ago(n.age_minutes)}</span>{n.verified&&<span>✓</span>}</div>
        <a href={n.link} target="_blank" rel="noreferrer"><p>{n.text}</p></a>
        <small className="muted">♥ {n.metrics?.like_count||0} · repost {n.metrics?.retweet_count||0} · reply {n.metrics?.reply_count||0}</small>
      </article>)}
      {x?.mode==='LIVE'&&!x.items?.length&&<Empty>No new X posts from the configured accounts.</Empty>}
      <small className="muted">X posts are an attributed social-news feed, not verified market facts. Important claims should be checked against primary sources.</small>
    </Panel>
  </div>;
}

/* ================= PRE-MARKET ================= */
export function PreMarket(){
  const {data:d,error}=useApi('/api/premarket',10000);
  if(!d) return error?<Problem error={error}/>:<Loading what="pre-market view"/>;
  const o=d.options||{};
  return <div className="stack">
    <Panel title="Indian indices" right={<><Badge mode={d.mode}/> {d.session}</>}>
      {d.markets?.items?.length?<div className="stats6">{d.markets.items.slice(0,12).map((x:any)=><Stat key={x.symbol} label={x.symbol} value={num(x.value)} sub={<Chg v={x.change}/>}/>)}</div>:<Empty>No live ticks yet. Connect Kite.</Empty>}
    </Panel>
    <div className="grid3">
      <Panel title="Checklist"><ul className="checks">{(d.checklist||[]).map((c:string)=><li key={c}>{c}</li>)}</ul><small className="muted">{d.note}</small></Panel>
      <Panel title="Nifty positioning" right={<Badge mode={o.mode}/>}>{o.mode==='LIVE'?<><Kv k="Expiry" v={o.expiry}/><Kv k="PCR" v={o.pcr}/><Kv k="Max pain" v={int(o.max_pain)}/><Kv k="Call wall" v={int(o.call_wall)}/><Kv k="Put wall" v={int(o.put_wall)}/><Kv k="ATM IV" v={o.atm_iv!=null?`${o.atm_iv}%`:'—'}/></>:<Empty>{o.error||'Unavailable'}</Empty>}</Panel>
      <Panel title="Breadth">{d.breadth?.total?<><Kv k="Advancing" v={d.breadth.advance}/><Kv k="Declining" v={d.breadth.decline}/><Kv k="Flat" v={d.breadth.unchanged}/></>:<Empty>Waiting for equity ticks.</Empty>}</Panel>
    </div>
    <Panel title="Latest catalysts" right="attributed media leads">{(d.news||[]).map((n:any,i:number)=><a key={i} className="newsline" href={n.link} target="_blank" rel="noreferrer"><span>{n.title}</span><small>{n.source} · {ago(n.age_minutes)}</small></a>)}</Panel>
  </div>;
}

/* ================= AI BRAIN ================= */
export function AIBrain(){
  const {data:d,error}=useApi('/api/ai/brain',60000);
  const [refresh,setRefresh]=useState(0);
  const {data:dr,error:er}=useApi(refresh?`/api/ai/brain?refresh=${refresh}`:'',60000);
  const view=dr||d;
  const [messages,setMessages]=useState<{role:'user'|'assistant';content:string}[]>([]);
  const [input,setInput]=useState('');
  const [sending,setSending]=useState(false);
  const [chatError,setChatError]=useState('');
  if(!view) return (er||error)?<Problem error={er||error}/>:<Loading what="analysis"/>;
  if(view.error) return <Problem error={view.error}/>;
  const ask=async(text?:string)=>{
    const msg=(text??input).trim();
    if(!msg||sending) return;
    const next=[...messages,{role:'user' as const,content:msg}];
    setMessages(next); setInput(''); setSending(true); setChatError('');
    try{
      const r=await fetch('http://localhost:8000/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:msg,history:messages})});
      const j=await r.json();
      if(!r.ok||j.error) throw new Error(j.error||`Backend returned HTTP ${r.status}`);
      setMessages([...next,{role:'assistant',content:j.text||'No response.'}]);
    }catch(e:any){ setChatError(e?.message||'AI chat request failed.'); }
    finally{setSending(false);}
  };
  return <div className="stack">
    <div className="grid-brain">
      <div className="stack">
        <Panel title="1 · Verified data" right={<><Badge mode={view.mode}/><button className="btn" onClick={()=>setRefresh(Date.now())}>Refresh AI briefing</button></>}>
          {view.facts.length?view.facts.map((f:any,i:number)=><div className="fact" key={i}><b>{f.label}</b><span>{f.value}</span><small>{f.source}</small></div>):<Empty>No live data yet. Connect Kite.</Empty>}
        </Panel>
      </div>
      <div className="stack">
        <Panel title="AI briefing" right={view.llm_analysis?<Badge mode="LIVE"/>:<span className="muted">Gemini → OpenRouter backup</span>}>
          {view.llm_analysis?<div className="obs"><p style={{whiteSpace:'pre-wrap'}}>{view.llm_analysis.text}</p><small>Generated by {view.llm_analysis.source}. Gemini is primary; OpenRouter is used automatically if Gemini is unavailable. Briefing is cached for 10 minutes.</small></div>:
            <div className="empty">{view.llm_error||'Add GEMINI_API_KEY (primary) or OPENROUTER_API_KEY (backup) and refresh.'}</div>}
        </Panel>
        <Panel title="3 · Risks and gaps">
          {view.risks.map((r:string,i:number)=><div className="risk" key={i}>{r}</div>)}
        </Panel>
        <Panel title="Headlines to verify">
          {view.headlines.map((n:any,i:number)=><a key={i} className="newsline" href={n.link} target="_blank" rel="noreferrer"><span>{n.title}</span><small>{n.source}{n.primary?' · primary':''}</small></a>)}
        </Panel>
      </div>
    </div>

    <Panel title="Personal AI Market Chat" right={<span className="muted">Live terminal context attached</span>} className="ai-chat-panel">
      <div className="chat-intro">Personal AI market chat powered by Gemini first, with OpenRouter as automatic backup. Ask about NIFTY, options, OI, PCR, sectors, news, levels, scenarios, or explain any market move. Latest terminal data is attached automatically.</div>
      <div className="chat-suggestions">
        {['Why is NIFTY weak today?','Explain the current PCR and max pain','What are the key NIFTY levels?','Which sectors are strongest?'].map(x=><button key={x} className="btn" onClick={()=>ask(x)} disabled={sending}>{x}</button>)}
      </div>
      <div className="chat-window">
        {!messages.length&&<div className="chat-empty">Your personal market conversation will appear here.</div>}
        {messages.map((m,i)=><div key={i} className={`chat-msg ${m.role}`}><div className="chat-role">{m.role==='user'?'You':'AI Brain'}</div><div className="chat-bubble">{m.content}</div></div>)}
        {sending&&<div className="chat-msg assistant"><div className="chat-role">AI Brain</div><div className="chat-bubble">Analyzing the latest market context…</div></div>}
      </div>
      {chatError&&<div className="problem"><b>AI chat</b><span>{chatError}</span></div>}
      <div className="chat-input-row">
        <input className="input" value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask();}}} placeholder="Ask your market question…" disabled={sending}/>
        <button className="btn primary" onClick={()=>ask()} disabled={sending||!input.trim()}>{sending?'Thinking…':'Ask AI'}</button>
      </div>
    </Panel>
    <small className="muted">{view.disclaimer}</small>
  </div>;
}

/* ================= PORTFOLIO ================= */
export function Portfolio({connect}:{connect:()=>void}){
  const [broker,setBroker]=useState<'kite'|'upstox'>(()=>typeof window!=='undefined'&&localStorage.getItem('amt_active_broker')==='upstox'?'upstox':'kite');
  useEffect(()=>{const h=(e:any)=>setBroker(e.detail==='upstox'?'upstox':'kite');window.addEventListener('amt-broker-changed',h);return()=>window.removeEventListener('amt-broker-changed',h)},[]);
  const {data:d,error}=useApi(broker==='kite'?'/api/portfolio':'/api/upstox/portfolio',5000);
  const risk=useApi(broker==='kite'?'/api/portfolio/risk':'/api/upstox/risk',10000);
  const [view,setView]=useState<'positions'|'holdings'|'orders'|'funds'|'risk'>('positions');
  if(!d) return error?<Problem error={error}/>:<Loading what="portfolio"/>;
  const offline=d.mode==='OFFLINE'||d.mode==='ERROR';
  const pos:any[]=d.positions||[],hold:any[]=d.holdings||[],ords:any[]=d.orders||[];
  const eq=d.margins?.equity,com=d.margins?.commodity;
  const connectCurrent=connect;
  const brokerName=broker==='kite'?'Kite / Zerodha':'Upstox';
  return <div className="stack">
    <Panel title="Portfolio" right={<div className="portfolio-head-tools"><Badge mode={d.mode}/><span className="active-broker-pill">{broker==='kite'?'KITE / ZERODHA':'UPSTOX'}</span></div>}>
      <Problem error={(d.errors||[]).join(' · ')||d.error}/>
      {offline?<div className="portfolio-connect"><div><b>{brokerName} is not connected</b><small>Connect this broker to load live positions, holdings, funds and orders.</small></div><button className="btn primary" onClick={connectCurrent}>Connect {broker==='kite'?'Kite':'Upstox'}</button></div>:
      <div className="stats6">
        <Stat label="Open P&L" value={inr(d.total_pnl)} tone={dir(d.total_pnl)} sub="Broker reported"/>
        <Stat label="Day P&L (positions)" value={inr(d.day_pnl_positions)} tone={dir(d.day_pnl_positions)}/>
        <Stat label="Holdings value" value={inr(d.holdings_value)} sub={`invested ${inr(d.holdings_invested)}`}/>
        <Stat label="Holdings P&L" value={inr(d.holdings_pnl)} tone={dir(d.holdings_pnl)} sub={pct(d.holdings_pnl_pct)}/>
        <Stat label="Today (holdings)" value={inr(d.holdings_day_change)} tone={dir(d.holdings_day_change)}/>
        <Stat label="Cash available" value={inr(d.funds?.cash)}/>
      </div>}
    </Panel>
    {!offline&&<><div className="seg wide">{(['positions','holdings','orders','funds','risk'] as const).map(k=><button key={k} className={view===k?'on':''} onClick={()=>setView(k)}>{k==='positions'?`Positions (${d.open_positions})`:k==='holdings'?`Holdings (${hold.length})`:k==='orders'?`Orders (${ords.length})`:k==='risk'?'Risk':'Funds'}</button>)}</div>
    {view==='positions'&&<Panel title={`${brokerName} Positions`} right={`exposure ${inr(d.gross_exposure)}`}>{pos.length?<div className="scroll-x"><table className="tbl"><thead><tr><th>Symbol</th><th>Product</th><th>Qty</th><th>Avg</th><th>LTP</th><th>P&L</th></tr></thead><tbody>{pos.map((p,i)=><tr key={i} className={p.quantity?'':'dim'}><td><b>{p.tradingsymbol}</b> <small>{p.exchange}</small></td><td>{p.product}</td><td>{p.quantity}</td><td>{num(p.average_price)}</td><td>{num(p.last_price)}</td><td className={dir(p.pnl)}>{signed(p.pnl)}</td></tr>)}</tbody></table></div>:<Empty>No positions today.</Empty>}</Panel>}
    {view==='holdings'&&<Panel title={`${brokerName} Holdings`}>{hold.length?<div className="scroll-x"><table className="tbl"><thead><tr><th>Symbol</th><th>Qty</th><th>Avg</th><th>LTP</th><th>Value</th><th>Day</th><th>P&L</th></tr></thead><tbody>{hold.map((h,i)=>{const q=(h.quantity||0)+(h.t1_quantity||0);return <tr key={i}><td><b>{h.tradingsymbol}</b></td><td>{q}</td><td>{num(h.average_price)}</td><td>{num(h.last_price)}</td><td>{inr(q*h.last_price)}</td><td className={dir(h.day_change_percentage)}>{pct(h.day_change_percentage)}</td><td className={dir(h.pnl)}>{signed(h.pnl)}</td></tr>})}</tbody></table></div>:<Empty>No holdings.</Empty>}</Panel>}
    {view==='orders'&&<Panel title="Orders today" right={Object.entries(d.order_status||{}).map(([k,v])=>`${k} ${v}`).join(' · ')}>{ords.length?<div className="scroll-x"><table className="tbl"><thead><tr><th>Time</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Type</th><th>Status</th></tr></thead><tbody>{ords.map((o,i)=><tr key={i}><td>{String(o.order_timestamp||o.order_timestamp||'').slice(11,19)}</td><td><b>{o.tradingsymbol||o.trading_symbol}</b></td><td className={o.transaction_type==='BUY'?'up':'down'}>{o.transaction_type}</td><td>{o.filled_quantity||o.filled_quantity===0?`${o.filled_quantity}/${o.quantity}`:o.quantity}</td><td>{num(o.average_price||o.price)}</td><td>{o.order_type}</td><td title={o.status_message||''}>{o.status}</td></tr>)}</tbody></table></div>:<Empty>No orders today.</Empty>}</Panel>}
    {view==='risk'&&<Panel title={`${brokerName} risk`} right={<Badge mode={risk.data?.mode||'WAITING'}/>}><Problem error={risk.data?.error||risk.error}/>{risk.data?.metrics&&<><div className="stats6"><Stat label="Gross exposure" value={inr(risk.data.metrics.gross_exposure)}/><Stat label="Net exposure" value={inr(risk.data.metrics.net_exposure)}/><Stat label="Long" value={inr(risk.data.metrics.long_exposure)}/><Stat label="Short" value={inr(risk.data.metrics.short_exposure)}/><Stat label="Positions" value={risk.data.metrics.position_count}/><Stat label="Top-10 concentration" value={pct(risk.data.metrics.concentration_top10_pct)}/></div><div className="scroll-x"><table className="tbl"><thead><tr><th>Symbol</th><th>Exposure</th></tr></thead><tbody>{(risk.data.top_positions||[]).map((x:any)=><tr key={x.symbol}><td>{x.symbol}</td><td>{inr(x.exposure)}</td></tr>)}</tbody></table></div><small className="muted">{risk.data.note}</small></>}</Panel>}
    {view==='funds'&&<div className="grid3">{broker==='kite'?(
      [['Equity',eq],['Commodity',com]].map(([t,m]:any)=><Panel key={t} title={t}>{m?<><Kv k="Net" v={inr(m.net)}/><Kv k="Cash available" v={inr(m.available?.cash)}/><Kv k="Live balance" v={inr(m.available?.live_balance)}/><Kv k="Opening balance" v={inr(m.available?.opening_balance)}/><Kv k="Used (debits)" v={inr(m.utilised?.debits)}/><Kv k="SPAN" v={inr(m.utilised?.span)}/><Kv k="Exposure" v={inr(m.utilised?.exposure)}/><Kv k="Option premium" v={inr(m.utilised?.option_premium)}/></>:<Empty>Not available.</Empty>}</Panel>)
    )
    :<Panel title="Upstox funds"><pre className="raw-json">{JSON.stringify(d.funds,null,2)}</pre></Panel>}</div>}
    </>}
  </div>;
}

/* ================= SCREENER ================= */
export function Screener({open}:{open:(s:string)=>void}){
  const [sort,setSort]=useState('abs_change'),[dirn,setDirn]=useState('any'),[minP,setMinP]=useState(''),[minV,setMinV]=useState('');
  const {data:d,error}=useApi(`/api/screener?limit=100&sort=${sort}&direction=${dirn}&min_price=${minP||0}&min_volume=${minV||0}`,4000);
  return <Panel title="Live stock screener" right={d?`${d.matched} of ${d.universe} NSE equities`:''}>
    <div className="controls">
      <select value={sort} onChange={e=>setSort(e.target.value)}><option value="abs_change">Biggest move</option><option value="change">Highest % change</option><option value="volume">Highest volume</option><option value="turnover">Highest turnover</option></select>
      <div className="seg">{[['any','All'],['up','Up'],['down','Down']].map(([k,l])=><button key={k} className={dirn===k?'on':''} onClick={()=>setDirn(k)}>{l}</button>)}</div>
      <input className="input sm" type="number" placeholder="Min price ₹" value={minP} onChange={e=>setMinP(e.target.value)}/><input className="input sm" type="number" placeholder="Min volume" value={minV} onChange={e=>setMinV(e.target.value)}/>
    </div>
    <Problem error={error}/>
    {d&&!d.rows?.length?<Empty>No NSE equity quote matches the current filters. Connect Kite and wait for valid live ticks.</Empty>:
    <div className="scroll-x"><table className="tbl"><thead><tr><th>Stock</th><th>Price</th><th>Change</th><th>High</th><th>Low</th><th>Volume</th></tr></thead><tbody>
      {(d?.rows||[]).map((x:any)=><tr key={x.instrument_token} className="click" onClick={()=>open(x.tradingsymbol)}><td><b>{x.tradingsymbol}</b><small className="muted">{x.name&&x.name!==x.tradingsymbol?` · ${x.name}`:''}</small></td><td>{num(x.last_price)}</td><td><Chg v={x.change}/></td><td>{num(x.ohlc?.high)}</td><td>{num(x.ohlc?.low)}</td><td>{compact(x.volume)}</td></tr>)}</tbody></table></div>}
  </Panel>;
}

/* ================= COMPANIES ================= */
export function Companies({open}:{open:(s:string)=>void}){
  const [input,setInput]=useState('RELIANCE'),[sym,setSym]=useState('RELIANCE');
  const {data:d,error}=useApi(`/api/company/${encodeURIComponent(sym)}`,10000);
  const fund=useApi(`/api/fundamentals/${encodeURIComponent(sym)}`,60000);
  const tech=useApi(`/api/technicals/${encodeURIComponent(sym)}`,30000);
  const ch=useApi(`/api/chart/${encodeURIComponent(sym)}?interval=day&days=370`);
  const s=d?.stats||{},qt=d?.quote,i=d?.instrument,fd=fund.data||{},t=tech.data||{};
  const metric=(v:any,dec=2)=>v==null?'—':typeof v==='number'?v.toFixed(dec):String(v);
  const pctM=(v:any)=>v==null?'—':`${(Number(v)*100).toFixed(1)}%`;
  return <div className="stack">
    <Panel title="Company DES" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls"><input className="input" value={input} onChange={e=>setInput(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&setSym(input)} placeholder="Symbol, e.g. TCS"/><button className="btn primary" onClick={()=>setSym(input)}>Load</button>{d?.mode==='LIVE'&&<button className="btn" onClick={()=>open(sym)}>Markets</button>}</div>
      <Problem error={d?.error||error}/>
      {d&&!d.error&&<><div className="quote"><strong>{i?.name||sym}</strong><span className="muted">{i?.exchange} · {i?.tradingsymbol}</span></div>
        <div className="quote"><strong>{num(qt?.last_price)}</strong><Chg v={qt?.change}/></div></>}
    </Panel>
    {s.last_close!=null&&<div className="grid3">
      <Panel title="Returns">{[['1 day','ret_1d'],['1 week','ret_5d'],['1 month','ret_1m'],['3 months','ret_3m'],['6 months','ret_6m'],['1 year','ret_1y']].map(([l,k])=><Kv key={k} k={l} v={s[k]==null?'—':<Chg v={s[k]}/>}/>)}</Panel>
      <Panel title="52-week range"><RangeBar low={s.low_52w} high={s.high_52w} value={s.last_close} label={`${pct(s.from_52w_high_pct)} from high`}/><Kv k="From 52-week low" v={pct(s.from_52w_low_pct)}/></Panel>
      <Panel title="Risk and activity"><Kv k="20-day vol (ann.)" v={s.vol_20d_annualised_pct!=null?`${s.vol_20d_annualised_pct}%`:'—'}/><Kv k="Avg vol 20D" v={compact(s.avg_volume_20d)}/><Kv k="Today volume" v={compact(qt?.volume)}/><Kv k="RSI 14" v={metric(t.rsi14)}/><Kv k="Trend" v={t.trend||'—'}/></Panel>
    </div>}
    <div className="grid3">
      <Panel title="Valuation" right={fd.mode?<Badge mode={fd.mode}/>:''}>
        <Kv k="Market Cap" v={fd.valuation?.['Market Cap']?compact(fd.valuation['Market Cap']):'—'}/><Kv k="Trailing P/E" v={metric(fd.valuation?.['Trailing P/E'])}/>
        <Kv k="Forward P/E" v={metric(fd.valuation?.['Forward P/E'])}/><Kv k="P/B" v={metric(fd.valuation?.['Price / Book'])}/>
        <Kv k="EV/EBITDA" v={metric(fd.valuation?.['EV / EBITDA'])}/><Kv k="PEG" v={metric(fd.valuation?.['PEG Ratio'])}/>
      </Panel>
      <Panel title="Profitability">
        <Kv k="ROE" v={pctM(fd.profitability?.ROE)}/><Kv k="ROA" v={pctM(fd.profitability?.ROA)}/>
        <Kv k="Profit margin" v={pctM(fd.profitability?.['Profit Margin'])}/><Kv k="Op. margin" v={pctM(fd.profitability?.['Operating Margin'])}/>
        <Kv k="EPS (TTM)" v={metric(fd.profitability?.['EPS (TTM)'])}/>
      </Panel>
      <Panel title="Leverage · growth">
        <Kv k="Debt/Equity" v={metric(fd.leverage?.['Debt / Equity'])}/><Kv k="Current ratio" v={metric(fd.leverage?.['Current Ratio'])}/>
        <Kv k="Rev growth" v={pctM(fd.growth?.['Revenue Growth'])}/><Kv k="Earn growth" v={pctM(fd.growth?.['Earnings Growth'])}/>
        <Kv k="FCF" v={fd.growth?.['Free Cash Flow']?compact(fd.growth['Free Cash Flow']):'—'}/>
        <small className="muted">{fd.note||'Public fundamentals · blank = unavailable'}</small>
      </Panel>
    </div>
    {ch.data?.candles?.length>0&&<Panel title="1 year, daily"><CandleChart candles={ch.data.candles} intraday={false} height={300}/></Panel>}
    {d?.note&&<small className="muted">{d.note}</small>}
  </div>;
}

/* ================= ECONOMY ================= */
export function Economy(){
  const {data:d,error}=useApi('/api/economy',120000);
  if(!d) return error?<Problem error={error}/>:<Loading what="economy"/>;
  return <div className="grid-brain">
    <Panel title="RBI updates" right="primary source">{d.rbi_releases?.length?d.rbi_releases.map((n:any,i:number)=><a key={i} className="newsline" href={n.link} target="_blank" rel="noreferrer"><span>{n.title}</span><small>rbi.org.in · {ago(n.age_minutes)}</small></a>):<Empty>RBI feed is not reachable right now.</Empty>}</Panel>
    <Panel title="Economy & macro news" right="attributed media">{d.economy_news?.length?d.economy_news.map((n:any,i:number)=><a key={i} className="newsline" href={n.link} target="_blank" rel="noreferrer"><span>{n.title}</span><small>{n.source} · {ago(n.age_minutes)}</small></a>):<Empty>No economy headlines available right now.</Empty>}</Panel>
    <Panel title="Data sources">{d.items.map((x:any)=><div className="fact" key={x.name}><b>{x.name}</b><span>{x.value||x.detail||'—'}</span><small className={x.status==='LIVE'?'up':'warn'}>{x.status}</small></div>)}<small className="muted">{d.note}</small></Panel>
  </div>;
}
