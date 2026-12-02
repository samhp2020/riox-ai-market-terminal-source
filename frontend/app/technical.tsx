'use client';
import {useEffect,useState} from 'react';
import {API,useApi,Panel,Badge,Chg,Empty,Problem,Stat,Kv,Loading,num,pct,dir} from './lib';
import {CandleChart} from './charts';

const FRAMES:[string,string,number,boolean][]=[
  ['1m','minute',5,true],['3m','3minute',8,true],['5m','5minute',8,true],['10m','10minute',10,true],
  ['15m','15minute',12,true],['30m','30minute',20,true],['1H','60minute',30,true],['1D','day',260,false]
];
const frameLabel=(v:string)=>FRAMES.find(x=>x[1]===v)?.[0]||v;
const fmtTime=(v:string)=>{if(!v)return '—';const d=new Date(v);return isNaN(+d)?v:String(d.toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}));};

export function TechnicalAnalysis({symbol,open}:{symbol:string;open:(s:string)=>void}){
  const [sym,setSym]=useState(symbol||'NIFTY 50'),[input,setInput]=useState(symbol||'NIFTY 50');
  const [interval,setInterval]=useState('5minute'),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [permission,setPermission]=useState('default'),[sound,setSound]=useState(false);
  const frame=FRAMES.find(x=>x[1]===interval)||FRAMES[2];
  const d=useApi(`/api/technical/${encodeURIComponent(sym)}?interval=${interval}&days=${frame[2]}`,2500);
  const monitors=useApi('/api/technical/monitors',5000);
  const events=useApi('/api/technical/events?limit=12',5000);
  const currentMonitor=(monitors.data?.monitors||[]).find((x:any)=>x.symbol===sym&&x.interval===interval);
  const analysis=d.data||{},ind=analysis.indicators||{},summary=analysis.summary||{};
  useEffect(()=>{if(symbol){setSym(symbol);setInput(symbol)}},[symbol]);
  useEffect(()=>{if(typeof window!=='undefined'){
    setPermission('Notification' in window?Notification.permission:'unsupported');
    if('Notification' in window&&Notification.permission==='granted')localStorage.setItem('amt_tech_notifications','1');
    setSound(localStorage.getItem('amt_tech_sound')==='1');
  }},[]);
  const analyze=()=>{if(input.trim())setSym(input.trim().toUpperCase())};
  const addMonitor=async()=>{
    setBusy(true);setNotice('');
    try{const r=await fetch(`${API}/api/technical/monitors`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol:sym,interval})});const j=await r.json();if(!r.ok||!j.saved)throw new Error(j.error||'Could not enable monitoring');setNotice(j.already_exists?'This symbol/timeframe is already being monitored.':'Pattern monitoring enabled. The backend will check confirmed follow-through while the market is open.');monitors.reload();}
    catch(e:any){setNotice(e.message||'Could not enable monitoring.')}finally{setBusy(false)}
  };
  const removeMonitor=async(id:number)=>{await fetch(`${API}/api/technical/monitors/${id}`,{method:'DELETE'});monitors.reload()};
  const enableNotifications=async()=>{
    if(!('Notification' in window)){setPermission('unsupported');return}
    const p=await Notification.requestPermission();setPermission(p);
    if(p==='granted'){localStorage.setItem('amt_tech_notifications','1');setNotice('Desktop notifications enabled. Keep RioX Terminal running for alerts.');}
    else setNotice('Desktop notification permission was not granted. In-app alerts will still appear while the terminal is open.');
  };
  const toggleSound=(v:boolean)=>{setSound(v);localStorage.setItem('amt_tech_sound',v?'1':'0');};
  const candles=analysis.candles||[];
  const latestEvents=(events.data?.events||[]).filter((x:any)=>x.symbol===sym&&x.interval===interval).slice().reverse();
  const patterns=(analysis.patterns||[]).slice().reverse();
  const supports=[['S3',analysis.pivots?.S3],['S2',analysis.pivots?.S2],['S1',analysis.pivots?.S1],['PIVOT',analysis.pivots?.P],['R1',analysis.pivots?.R1],['R2',analysis.pivots?.R2],['R3',analysis.pivots?.R3]];
  const price=analysis.quote?.ltp??candles[candles.length-1]?.close;
  const source=analysis.source||'Waiting for selected broker';
  return <div className="stack ta-page">
    <div className="page-head"><div><h1>Technical Analysis & Pattern Alerts</h1><p className="muted">Candlestick patterns, trend, momentum, support/resistance and confirmed follow-through alerts from the active broker.</p></div><div className="row-end"><Badge mode={analysis.mode||'WAITING'}/><small className="muted">{source}</small></div></div>
    <Panel title="Instrument & timeframe" right={<span className="muted">Active broker: {analysis.broker||'—'}</span>}>
      <div className="controls ta-controls">
        <input className="input sm" value={input} onChange={e=>setInput(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&analyze()} placeholder="NIFTY 50 / HDFCBANK / RELIANCE"/>
        <button className="btn primary" onClick={analyze}>Analyze</button>
        <div className="seg ta-timeframes">{FRAMES.map(([label,value])=><button key={value} className={interval===value?'on':''} onClick={()=>setInterval(value)}>{label}</button>)}</div>
        <button className="btn" onClick={()=>open(sym)}>Open in Markets ↗</button>
      </div>
      <Problem error={analysis.error||d.error}/>
      {notice&&<div className="note ta-notice">{notice}</div>}
      <div className="ta-quote"><div><small>{sym}</small><b>{price==null?'—':num(price)}</b><span className={dir(analysis.quote?.change)}>{pct(analysis.quote?.change)}</span></div><div><small>TIMEFRAME</small><b>{frameLabel(interval)}</b><span>{analysis.generated_at?`Updated ${fmtTime(analysis.generated_at)}`:'Waiting for candles'} · {analysis.indicator_basis||'Completed candle basis'}</span></div><div><small>TECHNICAL BIAS</small><b className={summary.verdict==='Bullish'?'up':summary.verdict==='Bearish'?'down':''}>{summary.verdict||'—'}</b><span>{summary.bullish??0} bullish · {summary.neutral??0} neutral · {summary.bearish??0} bearish checks</span></div></div>
    </Panel>

    <div className="ta-summary-grid">
      <Panel title="Signal summary"><div className="ta-signal-counts"><div><small>BEARISH</small><b className="down">{summary.bearish??'—'}</b></div><div><small>NEUTRAL</small><b>{summary.neutral??'—'}</b></div><div><small>BULLISH</small><b className="up">{summary.bullish??'—'}</b></div></div>
        <div className="ta-signal-bar"><i className="down" style={{width:`${summary.total?100*summary.bearish/summary.total:0}%`}}/><i className="flat" style={{width:`${summary.total?100*summary.neutral/summary.total:0}%`}}/><i className="up" style={{width:`${summary.total?100*summary.bullish/summary.total:0}%`}}/></div>
        <div className="ta-signal-legend"><span className="down">Bearish</span><span>Neutral</span><span className="up">Bullish</span></div>
      </Panel>
      <Panel title="Momentum & moving averages"><Kv k="SMA 5 / 20" v={`${num(ind.sma5)} / ${num(ind.sma20)}`}/><Kv k="SMA 50 / 200" v={`${num(ind.sma50)} / ${num(ind.sma200)}`}/><Kv k="RSI (14)" v={ind.rsi14==null?'—':`${num(ind.rsi14)} · ${ind.rsi14>=70?'Overbought':ind.rsi14<=30?'Oversold':ind.rsi14>=55?'Bullish':ind.rsi14<=45?'Bearish':'Neutral'}`}/><Kv k="MACD / Signal" v={`${num(ind.macd,3)} / ${num(ind.macd_signal,3)}`}/><Kv k="ATR (14)" v={num(ind.atr14)}/><Kv k="Bollinger U / M / L" v={`${num(ind.bb_upper)} / ${num(ind.bb_mid)} / ${num(ind.bb_lower)}`}/><Kv k="Volume avg (20)" v={num(ind.volume_avg20,0)}/></Panel>
      <Panel title="Support & resistance"><div className="ta-levels">{supports.map(([label,value])=><div key={label}><small>{label}</small><b className={String(label).startsWith('S')?'up':String(label).startsWith('R')?'down':''}>{num(value)}</b></div>)}</div><div className="ta-range"><span>Recent support <b>{num(analysis.support)}</b></span><span>Recent resistance <b>{num(analysis.resistance)}</b></span></div></Panel>
    </div>

    <div className="ta-main-grid">
      <Panel title={`${sym} · ${frameLabel(interval)} candlestick chart`} right={<Badge mode={analysis.mode||'WAITING'}/>}>{d.loading&&!d.data?<Loading what="broker candles"/>:<CandleChart candles={candles} intraday={frame[3]} livePrice={analysis.quote?.ltp??null} height={330}/>}<small className="muted">Chart and indicators use {source}. {analysis.candle_status==='PROVISIONAL'?'Live forming-candle values are provisional and can change until candle close.':'Using completed broker candles.'} No simulated or sample candles are shown.</small></Panel>
      <Panel title="Technical signals"><div className="ta-signal-list">{(analysis.signals||[]).map((x:any,i:number)=><div className="fact" key={`${x.label}-${i}`}><b>{x.label}</b><span className={x.bias==='bullish'?'up':x.bias==='bearish'?'down':'flat'}>{x.bias==='bullish'?'Bullish':x.bias==='bearish'?'Bearish':'Neutral'}</span></div>)}</div>{!analysis.signals?.length&&<Empty>Waiting for sufficient candles to calculate signals.</Empty>}</Panel>
    </div>

    <div className="ta-main-grid">
      <Panel title="Candlestick patterns detected" right={`${patterns.length} recent`}>
        {patterns.length?patterns.map((x:any,i:number)=><div className="ta-pattern-row" key={`${x.pattern}-${x.at}-${i}`}><span className={`ta-pattern-dot ${x.direction}`}/><div><b>{x.pattern}</b><small>{fmtTime(x.at)} · {x.direction==='neutral'?'Neutral setup':x.direction} · {x.status||'CONFIRMED'}</small></div><span className={`ta-pattern-badge ${x.direction}`}>{x.direction.toUpperCase()}</span></div>):<Empty>No recognised pattern in the latest completed candles.</Empty>}
        <small className="muted">A detected pattern is only a setup. It does not trigger a desktop alert until the next completed candle confirms the move.</small>
      </Panel>
      <Panel title="Confirmed follow-through events" right={`${latestEvents.length} recent`}>
        {latestEvents.length?latestEvents.map((x:any)=><div className="ta-event-row" key={x.id}><span className={`ta-event-icon ${x.direction}`}>{x.direction==='bullish'?'▲':'▼'}</span><div><b>{x.pattern} · {x.direction.toUpperCase()}</b><small>{fmtTime(x.confirmed_at)} · {x.interval} · {x.broker}</small><p>{x.message}</p></div></div>):<Empty>No confirmed follow-through event for this symbol/timeframe yet.</Empty>}
      </Panel>
    </div>

    <Panel title="Pattern notification settings" right={<Badge mode={currentMonitor?'LIVE MONITOR':'NOT MONITORING'}/> }>
      <div className="ta-alert-settings"><div><b>Monitor {sym} · {frameLabel(interval)}</b><small>Live broker ticks update the forming candle and provisional indicators. Follow-through alerts are confirmed only after a completed candle closes beyond the pattern candle high/low.</small></div><div className="row-end"><button className="btn" onClick={enableNotifications}>{permission==='granted'?'Desktop notifications enabled':permission==='denied'?'Notifications blocked':permission==='unsupported'?'Notifications unsupported':'Enable desktop notifications'}</button><label className="ta-sound-toggle"><input type="checkbox" checked={sound} onChange={e=>toggleSound(e.target.checked)}/> Sound</label>{currentMonitor?<button className="btn danger" onClick={()=>removeMonitor(currentMonitor.id)}>Stop monitoring</button>:<button className="btn primary" disabled={busy} onClick={addMonitor}>{busy?'Adding…':'Monitor this symbol'}</button>}</div></div>
      <small className="muted">Desktop notification permission is requested only when you click the button. Alerts require the terminal and backend to remain running; if the PC is off, no alert can be delivered.</small>
    </Panel>

    <Panel title="Monitored symbols" right={`${monitors.data?.monitors?.length||0}/10 active`}>
      {(monitors.data?.monitors||[]).length?<div className="ta-monitors">{monitors.data.monitors.map((m:any)=><div className="ta-monitor-row" key={m.id}><b>{m.symbol}</b><span>{frameLabel(m.interval)}</span><Badge mode="MONITORING"/><button className="btn ghost" onClick={()=>removeMonitor(m.id)}>Remove</button></div>)}</div>:<Empty>No pattern monitors configured. Add a symbol above to start background follow-through monitoring.</Empty>}
    </Panel>
    <small className="muted">Important: Technical indicators and pattern recognition are rule-based, can produce false positives, and are not guaranteed trading signals or financial advice.</small>
  </div>;
}

export function TechnicalAlertMonitor(){
  const [toast,setToast]=useState<any>(null);
  useEffect(()=>{
    let cursor=Number(localStorage.getItem('amt_tech_last_event_id')||0),initialized=cursor>0,stopped=false,timer:any,hide:any;
    const poll=async()=>{
      if(stopped)return;
      try{
        const url=initialized?`${API}/api/technical/events?after_id=${cursor}&limit=100`:`${API}/api/technical/events?limit=1`;
        const r=await fetch(url);if(!r.ok)return;const j=await r.json();
        if(!initialized){cursor=Number(j.latest_id||0);localStorage.setItem('amt_tech_last_event_id',String(cursor));initialized=true;return;}
        const fresh=(j.events||[]).filter((x:any)=>Number(x.id)>cursor).sort((a:any,b:any)=>Number(a.id)-Number(b.id));
        for(const e of fresh){
          cursor=Math.max(cursor,Number(e.id)||0);
          const title=`${e.symbol}: ${e.pattern} follow-through`;
          const body=`${e.direction.toUpperCase()} · ${e.interval} · ${e.message}`;
          setToast({title,body,id:e.id});
          if(localStorage.getItem('amt_tech_notifications')==='1'&&'Notification' in window&&Notification.permission==='granted'){
            try{new Notification(title,{body,tag:`amt-tech-${e.id}`})}catch{}
          }
          if(localStorage.getItem('amt_tech_sound')==='1'){
            try{const Ctx=(window as any).AudioContext||(window as any).webkitAudioContext;if(Ctx){const ctx=new Ctx(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=880;gain.gain.value=0.06;osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.16);osc.onended=()=>ctx.close();}}catch{}
          }
          if(hide)clearTimeout(hide);hide=setTimeout(()=>setToast(null),9000);
        }
        if(fresh.length){localStorage.setItem('amt_tech_last_event_id',String(cursor));}
      }catch{}
    };
    poll();timer=setInterval(poll,2500);
    return()=>{stopped=true;clearInterval(timer);if(hide)clearTimeout(hide)};
  },[]);
  if(!toast)return null;
  return <button className="ta-toast" onClick={()=>{window.dispatchEvent(new CustomEvent('amt-open-tab',{detail:'Technical Analysis'}));setToast(null)}}><span>🔔</span><div><b>{toast.title}</b><small>{toast.body}</small><em>Click to open Technical Analysis · ×</em></div></button>;
}
