'use client';
import {useEffect,useState} from 'react';
import {API,useApi,useLiveMarkets,Panel,Badge,Chg,Empty,Problem,Stat,Kv,Loading,num,int,pct,signed,inr,compact,dir,ago} from './lib';
import {CandleChart,TradingViewWidget,RangeBar} from './charts';

type Open={open:(s:string)=>void};

/* ================= COMMAND ================= */
export function Command({open}:Open){
  const {data:d,error}=useApi('/api/command-center',3000);
  const live=useLiveMarkets();
  if(!d) return error?<Problem error={error}/>:<Loading what="command center"/>;
  const apiItems:any[]=d.markets?.items||[];
  const liveItems:any[]=live.items||[];
  const items:any[]=liveItems.length?liveItems.map((x:any)=>({symbol:x.symbol,value:x.value,change:x.change,change_abs:x.change_abs})):apiItems;
  const liveStocks=liveItems.filter((x:any)=>x.kind==='STOCK');
  // Approximate latest published Nifty Bank constituent weights; refresh from NSE Indices when rebalanced.
  const bankWeights:Record<string,number>={HDFCBANK:18.37,ICICIBANK:13.55,AXISBANK:10.02,SBIN:9.93,KOTAKBANK:9.67,FEDERALBNK:6.27,INDUSINDBK:5.35,AUBANK:4.97,BANKBARODA:4.34,IDFCFIRSTB:4.12,CANBK:3.80,PNB:3.70,UNIONBANK:3.20,YESBANK:2.71};
  const bankStocks=Object.keys(bankWeights).map(symbol=>{const tick=liveStocks.find((x:any)=>String(x.symbol||x.tradingsymbol||'').replace(/\s/g,'').toUpperCase()===symbol);return {symbol,weight:bankWeights[symbol],tick};}).sort((a,b)=>b.weight-a.weight);
  const bankTickStocks=bankStocks.filter(x=>x.tick);
  const bankBreadth={total:bankTickStocks.length,advance:bankTickStocks.filter(x=>Number(x.tick.change)>0).length,decline:bankTickStocks.filter(x=>Number(x.tick.change)<0).length,unchanged:bankTickStocks.filter(x=>Number(x.tick.change)===0).length};
  const liveGainers=[...liveStocks].sort((a,b)=>Number(b.change||0)-Number(a.change||0)).slice(0,8);
  const liveLosers=[...liveStocks].sort((a,b)=>Number(a.change||0)-Number(b.change||0)).slice(0,8);
  const liveBreadth=liveStocks.length?{
    total:liveStocks.length,
    advance:liveStocks.filter(x=>Number(x.change)>0).length,
    decline:liveStocks.filter(x=>Number(x.change)<0).length,
    unchanged:liveStocks.filter(x=>Number(x.change)===0).length
  }:null;
  const o=d.options||{},p=d.portfolio||{},b=liveBreadth||d.breadth||{};
  const hero=['GIFT NIFTY','NIFTY 50','NIFTY BANK','SENSEX'].map(s=>items.find(x=>x.symbol===s)).filter(Boolean);
  const closed=String(d.session||'').startsWith('CLOSED');
  return <div className="stack">
    {closed&&<div className="note">Market is closed. Prices below are the last values received from Kite.</div>}
    {!hero.length?<Empty>No live ticks yet. Click <b>Connect Kite</b> in the top bar — no placeholder prices are shown.</Empty>:
      <div className="stats4">{hero.map((x:any)=><button key={x.symbol} className="stat big" onClick={()=>open(x.symbol)}><small>{x.symbol}</small><b>{num(x.value)}</b><span className={`chg ${dir(x.change)}`}>{x.change_abs!=null?signed(x.change_abs):'—'} <small>({pct(x.change)})</small></span></button>)}</div>}
    <div className="grid3">
      <div className="command-left-stack">
      <Panel title="Top gainers · NIFTY 50 + Bank Nifty" right={liveStocks.length?<Badge mode="LIVE"/>:<Badge mode={d.movers?.mode}/>}>{(liveGainers.length?liveGainers:(d.movers?.gainers||[]).slice(0,8)).map((x:any)=><Row key={x.instrument_token||x.symbol} x={x.value!=null?{...x,tradingsymbol:x.symbol,last_price:x.value}:x} open={open}/>)}{!liveGainers.length&&!d.movers?.gainers?.length&&<Empty>Waiting for equity ticks.</Empty>}</Panel>

      </div>
      <Panel title="Top losers · NIFTY 50 + Bank Nifty" right={liveStocks.length?<Badge mode="LIVE"/>:<Badge mode={d.movers?.mode}/>}>{(liveLosers.length?liveLosers:(d.movers?.losers||[]).slice(0,8)).map((x:any)=><Row key={x.instrument_token||x.symbol} x={x.value!=null?{...x,tradingsymbol:x.symbol,last_price:x.value}:x} open={open}/>)}{!liveLosers.length&&!d.movers?.losers?.length&&<Empty>Waiting for equity ticks.</Empty>}</Panel>
      <Panel title="Market breadth · NIFTY 50 + Bank Nifty" right={`${b.total||0} stocks`}>
        {b.total?<><div className="breadth-nums"><span className="up"><b>{b.advance}</b> advancing</span><span className="down"><b>{b.decline}</b> declining</span><span><b>{b.unchanged}</b> flat</span></div>
        <div className="bar"><i className="up" style={{width:`${100*b.advance/b.total}%`}}/><i className="down" style={{width:`${100*b.decline/b.total}%`}}/></div>
        <small className="muted">Only current NIFTY 50 + NIFTY BANK constituents are counted.</small></>:<Empty>Waiting for equity ticks.</Empty>}
      </Panel>
    </div>
    <div className="grid3">
      <Panel title={`Nifty options${o.expiry?` · ${o.expiry}`:''}`} right={<Badge mode={o.mode}/>}>
        {o.mode==='LIVE'?<><div className="stats2"><Stat label="PCR" value={o.pcr??'—'}/><Stat label="ATM IV" value={o.atm_iv!=null?`${o.atm_iv}%`:'—'}/></div>
          <Kv k="Max pain" v={int(o.max_pain)}/><Kv k="Call wall" v={int(o.call_wall)}/><Kv k="Put wall" v={int(o.put_wall)}/>
          {o.put_wall&&o.call_wall&&o.spot&&<RangeBar low={o.put_wall} high={o.call_wall} value={o.spot} label={`spot ${num(o.spot)}`}/>}</>:<Empty>{o.error||'Options data unavailable.'}</Empty>}
      </Panel>
      <Panel title="Portfolio" right={<Badge mode={p.mode}/>}>
        {p.mode==='LIVE'||p.mode==='PARTIAL'?<><div className="stats2"><Stat label="Open P&L" value={inr(p.total_pnl)} tone={dir(p.total_pnl)}/><Stat label="Holdings P&L" value={pct(p.holdings_pnl_pct)} tone={dir(p.holdings_pnl)}/></div>
          <Kv k="Open positions" v={p.open_positions}/><Kv k="Exposure" v={inr(p.gross_exposure)}/><Kv k="Cash available" v={inr(p.funds?.cash)}/></>:<Empty>{p.error||'Connect Kite to see your portfolio.'}</Empty>}
      </Panel>
      <Panel title="Headlines" right="media leads">{(d.news||[]).slice(0,5).map((n:any,i:number)=><a key={i} className="newsline" href={n.link} target="_blank" rel="noreferrer"><span>{n.title}</span><small>{n.source} · {ago(n.age_minutes)}</small></a>)}{!d.news?.length&&<Empty>No headlines yet.</Empty>}</Panel>
    </div>
    <InstitutionalFlow/>
  </div>;
}
/* ================= INDEX WEIGHTAGE + BREADTH ================= */
const BANK_WEIGHTS:Record<string,number>={HDFCBANK:18.37,ICICIBANK:13.55,AXISBANK:10.02,SBIN:9.93,KOTAKBANK:9.67,FEDERALBNK:6.27,INDUSINDBK:5.35,AUBANK:4.97,BANKBARODA:4.34,IDFCFIRSTB:4.12,CANBK:3.80,PNB:3.70,UNIONBANK:3.20,YESBANK:2.71};
const NIFTY_WEIGHTS:Record<string,number>={HDFCBANK:12.8,ICICIBANK:8.4,RELIANCE:8.1,INFY:5.9,BHARTIARTL:4.7,LT:4.2,TCS:3.8,ITC:3.4,SBIN:3.2,AXISBANK:3.0,KOTAKBANK:2.9,'M&M':2.6,BAJFINANCE:2.4,HINDUNILVR:2.2,ETERNAL:1.9,SUNPHARMA:1.8};
const NIFTY50_CONSTITUENTS=['ADANIENT','ADANIPORTS','APOLLOHOSP','ASIANPAINT','AXISBANK','BAJAJ-AUTO','BAJAJFINSV','BAJFINANCE','BEL','BHARTIARTL','CIPLA','COALINDIA','DRREDDY','EICHERMOT','ETERNAL','GRASIM','HCLTECH','HDFCBANK','HDFCLIFE','HEROMOTOCO','HINDALCO','HINDUNILVR','ICICIBANK','INDUSINDBK','INFY','ITC','JIOFIN','JSWSTEEL','KOTAKBANK','LT','M&M','MARUTI','NESTLEIND','NTPC','ONGC','POWERGRID','RELIANCE','SBILIFE','SBIN','SHRIRAMFIN','SUNPHARMA','TATACONSUM','TATAMOTORS','TATASTEEL','TCS','TECHM','TITAN','TRENT','ULTRACEMCO','WIPRO'];
function IndexBreadthPanel({title,weights,liveStocks,open,breadthSymbols}:{title:string;weights:Record<string,number>;liveStocks:any[];open:(s:string)=>void;breadthSymbols?:string[]}){
  const findTick=(symbol:string)=>liveStocks.find((x:any)=>String(x.symbol||x.tradingsymbol||'').replace(/\s/g,'').toUpperCase()===symbol.replace(/\s/g,'').toUpperCase());
  const stocks=Object.keys(weights).sort((a,b)=>weights[b]-weights[a]).map(symbol=>({symbol,weight:weights[symbol],tick:findTick(symbol)}));
  const breadthStocks=(breadthSymbols||Object.keys(weights)).map(symbol=>({symbol,tick:findTick(symbol)}));
  const seen=breadthStocks.filter(x=>x.tick);
  const advance=seen.filter(x=>Number(x.tick.change)>0).length,decline=seen.filter(x=>Number(x.tick.change)<0).length,flat=seen.filter(x=>Number(x.tick.change)===0).length;
  return <Panel title={title} right={`${seen.length}/${(breadthSymbols||Object.keys(weights)).length} breadth ticks`}>
    <div className="breadth-nums"><span className="up"><b>{advance}</b> advancing</span><span className="down"><b>{decline}</b> declining</span><span><b>{flat}</b> flat</span></div>
    {seen.length>0?<div className="bar"><i className="up" style={{width:`${100*advance/seen.length}%`}}/><i className="down" style={{width:`${100*decline/seen.length}%`}}/></div>:<small className="muted">Waiting for live ticks to calculate breadth.</small>}
    <div className="weight-table-head"><span>STOCK / WT.</span><span>PRICE</span><span>CHANGE / %</span></div>
    {stocks.map(({symbol,weight,tick})=><button className="bank-weight-row" key={symbol} onClick={()=>open(symbol)}><span><b>{symbol}</b><small>{weight.toFixed(2)}% wt.</small></span><span>{tick?.value!=null?num(tick.value):'—'}</span><span className={`chg ${tick?dir(tick.change):''}`}>{tick?.change_abs!=null?signed(tick.change_abs):'—'} <small>({tick?pct(tick.change):'—'})</small></span></button>)}
    <small className="muted">Breadth is calculated only from live ticks for this index's listed constituents. Weights are reference values and may change after index rebalancing.</small>
  </Panel>;
}
export function IndexBreadth({open}:Open){
  const live=useLiveMarkets();
  const liveStocks=(live.items||[]).filter((x:any)=>x.kind==='STOCK');
  return <div className="stack index-breadth-page"><div className="page-head"><div><h1>Index Weightage & Market Breadth</h1><p className="muted">Bank Nifty and Nifty 50 constituents, live price changes and separate breadth.</p></div><Badge mode={liveStocks.length?'LIVE':'WAITING'}/></div><div className="grid2 index-breadth-grid"><IndexBreadthPanel title="Bank Nifty · Top stocks by weightage" weights={BANK_WEIGHTS} liveStocks={liveStocks} open={open}/><IndexBreadthPanel title="NIFTY 50 · Top stocks by weightage" weights={NIFTY_WEIGHTS} breadthSymbols={NIFTY50_CONSTITUENTS} liveStocks={liveStocks} open={open}/></div></div>;
}

/* ================= WEIGHTAGE MULTI-CHART WALL ================= */
const WALL_RANGES:Record<string,{interval:string;days:number;intraday:boolean;seconds?:boolean;poll:number}>={
  '5s':{interval:'5second',days:1,intraday:true,seconds:true,poll:2000},
  '15s':{interval:'15second',days:1,intraday:true,seconds:true,poll:2000},
  '1m':{interval:'minute',days:2,intraday:true,poll:10000},
  '5m':{interval:'5minute',days:5,intraday:true,poll:10000},
  '15m':{interval:'15minute',days:12,intraday:true,poll:15000},
  '30m':{interval:'30minute',days:20,intraday:true,poll:20000},
  '1H':{interval:'60minute',days:40,intraday:true,poll:30000},
  '1D':{interval:'day',days:220,intraday:false,poll:60000},
};

export function WeightCharts({open}:Open){
  const [index,setIndex]=useState<'BANKNIFTY'|'NIFTY50'>('BANKNIFTY');
  const [range,setRange]=useState('5m');
  const [cols,setCols]=useState<2|3|4>(4);
  const [ema20,setEma20]=useState(false);
  const [reloadTick,setReloadTick]=useState(0);
  const [wallState,setWallState]=useState<{items:Record<string,any>;mode:string;error:string;loading:boolean;legacyBackend:boolean}>({items:{},mode:'WAITING',error:'',loading:true,legacyBackend:false});
  const live=useLiveMarkets();
  const R=WALL_RANGES[range]||WALL_RANGES['5m'];

  const list=index==='BANKNIFTY'
    ? Object.keys(BANK_WEIGHTS).sort((a,b)=>BANK_WEIGHTS[b]-BANK_WEIGHTS[a]).slice(0,8).map(s=>({symbol:s,weight:BANK_WEIGHTS[s]}))
    : Object.keys(NIFTY_WEIGHTS).sort((a,b)=>NIFTY_WEIGHTS[b]-NIFTY_WEIGHTS[a]).slice(0,16).map(s=>({symbol:s,weight:NIFTY_WEIGHTS[s]}));

  const symsParam=list.map(x=>x.symbol).join(',');

  useEffect(()=>{
    let cancelled=false;
    const loadWall=async(silent=false)=>{
      if(!silent) setWallState(prev=>({...prev,loading:true,error:''}));
      try{
        const br=await fetch(`${API}/api/charts/batch?symbols=${encodeURIComponent(symsParam)}&interval=${R.interval}&days=${R.days}`);
        if(br.ok){
          const j=await br.json();
          if(!cancelled) setWallState({items:j.items||{},mode:j.mode||'LIVE',error:j.error||'',loading:false,legacyBackend:false});
          return;
        }
        if(br.status!==404) throw new Error(`Backend returned HTTP ${br.status} for /api/charts/batch`);
        // Fallback for running backend instances that have not yet restarted with /api/charts/batch
        const syms=symsParam.split(',').filter(Boolean);
        const collected:Record<string,any>={};
        for(let i=0;i<syms.length;i+=3){
          const chunk=syms.slice(i,i+3);
          await Promise.all(chunk.map(async sym=>{
            try{
              const r=await fetch(`${API}/api/chart/${encodeURIComponent(sym)}?interval=${R.interval}&days=${R.days}`);
              if(r.ok) collected[sym.toUpperCase()]=await r.json();
            }catch{}
          }));
        }
        if(!cancelled){
          const modes=Object.values(collected).map((v:any)=>v?.mode);
          const mode=modes.some(m=>m==='LIVE')?'LIVE':'WAITING';
          setWallState({items:collected,mode,error:'',loading:false,legacyBackend:true});
        }
      }catch(e:any){
        if(!cancelled) setWallState(prev=>({...prev,loading:false,error:e?.message==='Failed to fetch'?'Backend is not reachable on port 8000.':(e?.message||'Failed to load charts.')}));
      }
    };
    loadWall(false);
    const id=setInterval(()=>{if(!document.hidden) loadWall(true)},R.poll);
    return()=>{cancelled=true;clearInterval(id)};
  },[symsParam,R.interval,R.days,R.poll,reloadTick]);

  const norm=(s:string)=>s.replace(/\s/g,'').toUpperCase();
  const liveMap=new Map<string,any>();
  for(const x of live.items||[]) liveMap.set(norm(String(x.symbol||'')),x);

  const idxTick=liveMap.get(index==='BANKNIFTY'?'NIFTYBANK':'NIFTY50');
  const itemsMap=wallState.items||{};
  const totalWt=list.reduce((s,x)=>s+x.weight,0);

  return <div className="stack weight-charts-page">
    <div className="page-head">
      <div>
        <h1>Index Heavyweights · Multi-Chart Wall</h1>
        <p className="muted">Live charts for {index==='BANKNIFTY'?'Bank Nifty Top 8':'Nifty 50 Top 16'} stocks sorted by index weightage ({totalWt.toFixed(1)}% combined reference weight).</p>
      </div>
      <div className="row-end">
        {idxTick?.value!=null&&<span className="wall-idx-pill"><b>{index==='BANKNIFTY'?'BANK NIFTY':'NIFTY 50'}</b> {num(idxTick.value)} <Chg v={idxTick.change}/></span>}
        <Badge mode={wallState.mode||(live.connected?'LIVE':'WAITING')}/>
      </div>
    </div>

    <div className="wall-toolbar">
      <div className="seg">
        <button className={index==='BANKNIFTY'?'on':''} onClick={()=>setIndex('BANKNIFTY')}>Bank Nifty · Top 8</button>
        <button className={index==='NIFTY50'?'on':''} onClick={()=>setIndex('NIFTY50')}>Nifty 50 · Top 16</button>
      </div>
      <div className="seg chart-tf-seg">
        {Object.keys(WALL_RANGES).map(k=><button key={k} className={k===range?'on':''} onClick={()=>setRange(k)}>{k}</button>)}
      </div>
      <div className="chart-mode-group">
        <div className="seg">
          {([2,3,4] as const).map(c=><button key={c} className={cols===c?'on':''} onClick={()=>setCols(c)}>{c} Col</button>)}
        </div>
        <button type="button" className={`btn ${ema20?'primary':''}`} onClick={()=>setEma20(v=>!v)} title="Toggle EMA 20 on all charts">EMA 20</button>
        <button type="button" className="btn" onClick={()=>setReloadTick(t=>t+1)} title="Refresh all charts">↻</button>
      </div>
    </div>

    <Problem error={wallState.error}/>
    {wallState.legacyBackend&&<div className="note">Using compatibility chart loader because the running backend has not been restarted with the updated <code>backend/app/main.py</code> yet. Restart backend via <code>START_RIOX_TERMINAL.bat</code> for faster batch loading and <code>5s</code>/<code>15s</code> seconds charts.</div>}
    {wallState.loading&&!Object.keys(itemsMap).length&&<Loading what={`all ${list.length} heavyweight charts`}/>}

    <div className={`weight-wall-grid cols-${cols}`}>
      {list.map((item,idx)=>{
        const entry=itemsMap[item.symbol.toUpperCase()]||{};
        const tick=liveMap.get(norm(item.symbol));
        const liveLtp=tick?.value!=null?Number(tick.value):(entry.live_price!=null?Number(entry.live_price):null);
        const liveChg=tick?.change!=null?Number(tick.change):(entry.live_change!=null?Number(entry.live_change):null);
        let candles:any[]=entry.candles||[];
        if(liveLtp!=null&&candles.length){
          const last={...candles[candles.length-1]};
          last.close=liveLtp;
          last.high=Math.max(Number(last.high||liveLtp),liveLtp);
          last.low=Math.min(Number(last.low||liveLtp),liveLtp);
          candles=[...candles.slice(0,-1),last];
        }
        const px=liveLtp??(candles.length?candles[candles.length-1].close:null);
        return <section className="panel weight-chart-card" key={`${index}-${item.symbol}`}>
          <div className="weight-chart-head">
            <div className="weight-chart-id">
              <span className="weight-rank">#{idx+1}</span>
              <button type="button" className="weight-sym-btn" onClick={()=>open(item.symbol)} title={`Open ${item.symbol} in full Markets view`}>{item.symbol}</button>
              <span className="weight-wt">{item.weight.toFixed(2)}% wt</span>
            </div>
            <div className="weight-chart-px">
              <b>{px!=null?num(px):'—'}</b>
              {liveChg!=null&&<Chg v={liveChg}/>}
              <button type="button" className="weight-open-btn" onClick={()=>open(item.symbol)} title="Open full chart in Markets">↗</button>
            </div>
          </div>
          {entry.error
            ? <div className="empty">{entry.error}</div>
            : (candles.length
                ? <CandleChart candles={candles} intraday={R.intraday} showSeconds={Boolean(R.seconds)} height={215} livePrice={liveLtp} mini forceEma20={ema20}/>
                : <div className="empty">{wallState.loading?'Loading…':(R.seconds?'Waiting for live ticks…':'No candles yet. Connect broker to load live charts.')}</div>)}
        </section>;
      })}
    </div>
    <small className="muted">Weights are approximate reference values (may vary after NSE index rebalancing). Live prices and forming candles update continuously from your active broker WebSocket stream.</small>
  </div>;
}


/* ================= MARKET FLOW ================= */
function IndexMoverFlow({open}:Open){
  const live=useLiveMarkets();
  const [index,setIndex]=useState<'NIFTY 50'|'NIFTY BANK'>('NIFTY 50');
  const stocks=(live.items||[]).filter((x:any)=>x.kind==='STOCK');
  const indexTick=(live.items||[]).find((x:any)=>x.symbol===index);
  const weights=index==='NIFTY 50'?NIFTY_WEIGHTS:BANK_WEIGHTS;
  const symbols=index==='NIFTY 50'?NIFTY50_CONSTITUENTS:Object.keys(BANK_WEIGHTS);
  const norm=(s:string)=>s.replace(/\s/g,'').replace(/&/g,'').toUpperCase();
  const rows=symbols.map(symbol=>{
    const tick=stocks.find((x:any)=>norm(String(x.symbol||x.tradingsymbol||''))===norm(symbol));
    const weight=weights[symbol];
    // Point contribution is an estimate: previous index close × constituent weight × stock % move.
    const previousIndex=indexTick?.value!=null&&indexTick?.change_abs!=null?Number(indexTick.value)-Number(indexTick.change_abs):null;
    const contribution= tick&&weight!=null&&previousIndex&&Number.isFinite(Number(tick.change))
      ? previousIndex*(weight/100)*(Number(tick.change)/100):null;
    return {symbol,tick,weight,contribution};
  });
  const covered=rows.filter((r:any)=>r.contribution!=null);
  const pushing=covered.filter((r:any)=>r.contribution>0).sort((a:any,b:any)=>b.contribution-a.contribution);
  const pulling=covered.filter((r:any)=>r.contribution<0).sort((a:any,b:any)=>a.contribution-b.contribution);
  const push=pushing.reduce((a:number,r:any)=>a+r.contribution,0),pull=pulling.reduce((a:number,r:any)=>a+r.contribution,0),net=push+pull;
  const adv=rows.filter((r:any)=>r.tick&&Number(r.tick.change)>0).length,dec=rows.filter((r:any)=>r.tick&&Number(r.tick.change)<0).length,flat=rows.filter((r:any)=>r.tick&&Number(r.tick.change)===0).length;
  const fmt=(v:number)=>`${v>0?'+':''}${v.toFixed(1)}`;
  const river=(list:any[],tone:'up'|'down')=>{
    const max=Math.max(1,...list.slice(0,9).map((r:any)=>Math.abs(r.contribution||0)));
    return <div className={`flow-river ${tone}`}>
      {list.slice(0,9).map((r:any,i:number)=>{const w=3+Math.sqrt(Math.abs(r.contribution)/max)*13;const y=14+i*31;return <button className="flow-river-row" key={r.symbol} onClick={()=>open(r.symbol)} title={`${r.symbol}: ${fmt(r.contribution)} estimated index points`}>
        <span className="flow-river-label"><b>{fmt(r.contribution)}</b><strong>{r.symbol}</strong><small>{r.weight?.toFixed(1)}% wt · {pct(r.tick?.change)}</small></span>
        <svg viewBox="0 0 320 30" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 2 C72 2 96 15 165 15 S250 15 320 15`} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" opacity=".5"/><path d="M0 2 C72 2 96 15 165 15 S250 15 320 15" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 6" opacity=".65"/></svg>
      </button>})}
      {!list.length&&<div className="flow-empty">No {tone==='up'?'positive':'negative'} weighted contributors received yet.</div>}
    </div>;
  };
  const mode=live.connected&&covered.length?'LIVE':'WAITING';
  return <div className="stack market-flow-page">
    <div className="page-head"><div><h1>Market Flow · Index Movers</h1><p className="muted">Which constituents are pushing or pulling the index, translated into estimated index points.</p></div><div className="row-end"><Badge mode={mode}/></div></div>
    <div className="muted" style={{fontSize:10}}>Original Mr. Chartist app opens separately to preserve its untouched interface. Default mode: NSE archive replay, not live broker data.</div>
    <div className="flow-toolbar"><div className="seg"><button className={index==='NIFTY 50'?'on':''} onClick={()=>setIndex('NIFTY 50')}>NIFTY 50</button><button className={index==='NIFTY BANK'?'on':''} onClick={()=>setIndex('NIFTY BANK')}>BANK NIFTY</button></div><span className="muted">{covered.length}/{symbols.length} weighted live ticks · {live.connected?'WebSocket connected':'Waiting for broker stream'}</span></div>
    <div className="stats4 flow-stats">
      <div className="stat big"><small>{index} · SINCE PREVIOUS CLOSE</small><b className={dir(indexTick?.change)}>{indexTick?.change_abs!=null?fmt(Number(indexTick.change_abs)):'—'}</b><span>{indexTick?.value!=null?num(indexTick.value):'Index tick unavailable'} · {indexTick?.change!=null?pct(indexTick.change):'—'}</span></div>
      <div className="stat big"><small>PUSHING UP</small><b className="up">+{push.toFixed(1)}</b><span>{pushing.length} weighted stocks</span></div>
      <div className="stat big"><small>PULLING DOWN</small><b className="down">{pull.toFixed(1)}</b><span>{pulling.length} weighted stocks</span></div>
      <div className="stat big"><small>NET MODEL FLOW</small><b className={dir(net)}>{fmt(net)}</b><span>estimated index points</span></div>
    </div>
    <Panel title="Constituent breadth" right={`${adv+dec+flat}/${symbols.length} live constituents`}>
      <div className="flow-breadth-head"><b className="up">{adv} ADVANCING</b><b className="down">{dec} DECLINING</b><b className="muted">{flat} FLAT</b></div>
      <div className="flow-breadth-bar"><i className="up" style={{width:`${(adv/Math.max(1,adv+dec+flat))*100}%`}}/><i className="down" style={{width:`${(dec/Math.max(1,adv+dec+flat))*100}%`}}/></div>
      <div className="flow-summary">{pushing.slice(0,3).length?<>Top support: {pushing.slice(0,3).map((r:any)=>`${r.symbol} ${fmt(r.contribution)}`).join(' · ')}</>: 'Waiting for positive weighted ticks.'} {pulling.slice(0,2).length?<>| Biggest drag: {pulling.slice(0,2).map((r:any)=>`${r.symbol} ${fmt(r.contribution)}`).join(' · ')}</>:''}</div>
    </Panel>
    <div className="grid2 flow-columns">
      <Panel title="Flow into the index · Pushing up" right={<span className="up">+{push.toFixed(1)} pts</span>}>
        {river(pushing,'up')}
      </Panel>
      <Panel title="Flow out of the index · Pulling down" right={<span className="down">{pull.toFixed(1)} pts</span>}>
        {river(pulling,'down')}
      </Panel>
    </div>
    <Panel title="Contribution ledger" right="click a stock to open its quote">
      <div className="flow-ledger-head"><span>STOCK</span><span>WEIGHT</span><span>PRICE</span><span>CHANGE</span><span>INDEX PTS*</span></div>
      {[...covered].sort((a:any,b:any)=>Math.abs(b.contribution)-Math.abs(a.contribution)).map((r:any)=><button className="flow-ledger-row" key={r.symbol} onClick={()=>open(r.symbol)}><b>{r.symbol}</b><span>{r.weight.toFixed(2)}%</span><span>{num(r.tick.value)}</span><span className={dir(r.tick.change)}>{signed(r.tick.change_abs)} <small>({pct(r.tick.change)})</small></span><strong className={dir(r.contribution)}>{fmt(r.contribution)}</strong></button>)}
      {!covered.length&&<Empty>Connect the selected broker and wait for constituent ticks. No sample or demo contributions are displayed.</Empty>}
    </Panel>
    <small className="muted">*Estimated contribution model = previous index close × reference constituent weight × stock % change. Nifty 50 weight coverage currently includes the configured top-weight names; remaining constituents contribute to breadth only until their weights are configured. Reference weights are approximate and can change after index rebalancing. This is an analytical estimate, not the official index divisor calculation.</small>
  </div>;
}

function InstitutionalFlow(){
  const {data:d,error}=useApi('/api/fii-dii',300000);
  const fmt=(v:any)=>v==null?'—':`${Number(v)>=0?'+':''}${Number(v).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const cls=(v:any)=>Number(v)>0?'up':Number(v)<0?'down':'';
  if(!d&&!error) return <Panel title="FII / DII institutional flow"><Loading what="FII/DII data"/></Panel>;
  return <Panel title="FII / DII institutional flow" right={d?<Badge mode={d.mode}/>:''}>
    <Problem error={d?.error||error}/>
    {d?.latest&&<div className="fii-summary">
      <div className="fii-card"><small>FII / FPI · {d.updated_date||'Latest session'}</small><b className={cls(d.latest.fii_net_cr)}>₹ {fmt(d.latest.fii_net_cr)} Cr</b><span>Buy ₹ {fmt(d.latest.fii_buy_cr)} Cr · Sell ₹ {fmt(d.latest.fii_sell_cr)} Cr</span></div>
      <div className="fii-card"><small>DII · {d.updated_date||'Latest session'}</small><b className={cls(d.latest.dii_net_cr)}>₹ {fmt(d.latest.dii_net_cr)} Cr</b><span>Buy ₹ {fmt(d.latest.dii_buy_cr)} Cr · Sell ₹ {fmt(d.latest.dii_sell_cr)} Cr</span></div>
      <div className="fii-card"><small>Last 10 sessions</small><b className={cls(d.last_10d?.fii_net_cr)}>FII {fmt(d.last_10d?.fii_net_cr)} Cr</b><span className={cls(d.last_10d?.dii_net_cr)}>DII {fmt(d.last_10d?.dii_net_cr)} Cr</span></div>
    </div>}
    {d?.rows?.length?<div className="scroll-x"><table className="flow-table"><thead><tr><th>Date</th><th>FII Buy</th><th>FII Sell</th><th>FII Net</th><th>DII Buy</th><th>DII Sell</th><th>DII Net</th></tr></thead><tbody>{d.rows.map((r:any,i:number)=><tr key={`${r.date}-${i}`}><td><b>{r.date}</b></td><td>{fmt(r.fii_buy_cr)}</td><td>{fmt(r.fii_sell_cr)}</td><td className={cls(r.fii_net_cr)}><b>{fmt(r.fii_net_cr)}</b></td><td>{fmt(r.dii_buy_cr)}</td><td>{fmt(r.dii_sell_cr)}</td><td className={cls(r.dii_net_cr)}><b>{fmt(r.dii_net_cr)}</b></td></tr>)}</tbody></table></div>:!d?.error&&<Empty>No FII/DII data returned by NSE.</Empty>}
    <small className="muted">NSE cash-market FII/FPI and DII data · published after market close · provisional. Source: <a href="https://www.nseindia.com/reports/fii-dii" target="_blank" rel="noreferrer">NSE</a></small>
  </Panel>;
}
function Row({x,open}:{x:any;open:(s:string)=>void}){
  const abs=x.change_abs!=null?x.change_abs:(x.last_price!=null&&x.ohlc?.close!=null?Number(x.last_price)-Number(x.ohlc.close):null);
  return <button className="line" onClick={()=>open(x.tradingsymbol)}><b>{x.tradingsymbol}</b><span>{num(x.last_price)}</span><span className={`chg ${dir(x.change)}`}>{abs!=null?signed(abs):'—'} <small>({pct(x.change)})</small></span></button>;
}

/* ================= MARKETS ================= */
const RANGES:Record<string,{interval:string;days:number;intraday:boolean;seconds?:boolean;poll:number}>={
  '1s':{interval:'1second',days:1,intraday:true,seconds:true,poll:1000},
  '5s':{interval:'5second',days:1,intraday:true,seconds:true,poll:1000},
  '15s':{interval:'15second',days:1,intraday:true,seconds:true,poll:1000},
  '30s':{interval:'30second',days:1,intraday:true,seconds:true,poll:1000},
  '1m':{interval:'minute',days:2,intraday:true,poll:5000},
  '3m':{interval:'3minute',days:4,intraday:true,poll:5000},
  '5m':{interval:'5minute',days:7,intraday:true,poll:5000},
  '15m':{interval:'15minute',days:15,intraday:true,poll:5000},
  '30m':{interval:'30minute',days:30,intraday:true,poll:5000},
  '1H':{interval:'60minute',days:45,intraday:true,poll:15000},
  '2H':{interval:'2hour',days:75,intraday:true,poll:15000},
  '4H':{interval:'4hour',days:120,intraday:true,poll:15000},
  '1D':{interval:'day',days:365,intraday:false,poll:60000},
  '1W':{interval:'week',days:1825,intraday:false,poll:60000},
};

export function Markets({symbol,open}:{symbol:string;open:(s:string)=>void}){
  const [q,setQ]=useState(''),[dq,setDq]=useState(''),[range,setRange]=useState('5m');
  const [chartView,setChartView]=useState<'broker'|'tv'>('broker');
  useEffect(()=>{
    if(typeof window!=='undefined'&&localStorage.getItem('amt_market_chart_view')==='tv') setChartView('tv');
  },[]);
  const switchChartView=(v:'broker'|'tv')=>{
    setChartView(v);
    if(typeof window!=='undefined') localStorage.setItem('amt_market_chart_view',v);
  };
  const live=useLiveMarkets();
  useEffect(()=>{const t=setTimeout(()=>setDq(q),250);return()=>clearTimeout(t)},[q]);
  const list=useApi(`/api/market/instruments?q=${encodeURIComponent(dq)}&limit=60`);
  const sym=symbol||'NIFTY 50',R=RANGES[range]||RANGES['5m'];
  const quote=useApi(`/api/quote/${encodeURIComponent(sym)}`,1500);
  const ch=useApi(`/api/chart/${encodeURIComponent(sym)}?interval=${R.interval}&days=${R.days}`,R.poll);
  const apiQt=quote.data?.quote;
  const liveQt=(live.items||[]).find((x:any)=>x.symbol===sym || x.symbol===sym.replace(' ',''));
  const liveLtp=liveQt?.value!=null?Number(liveQt.value):(ch.data?.live_price!=null?Number(ch.data.live_price):null);
  const liveChg=liveQt?.change!=null?liveQt.change:ch.data?.live_change;
  const qt=liveLtp!=null?{...(apiQt||{}),last_price:liveLtp,change:liveChg}:apiQt;
  // Build candles + merge live LTP into last forming candle
  let candles:any[]=ch.data?.candles||[];
  if(liveLtp!=null&&candles.length){
    const last={...candles[candles.length-1]};
    last.close=liveLtp;
    last.high=Math.max(Number(last.high||liveLtp),liveLtp);
    last.low=Math.min(Number(last.low||liveLtp),liveLtp);
    last.live=true;
    candles=[...candles.slice(0,-1),last];
  }
  const oh=qt?.ohlc||apiQt?.ohlc||{},meta=(list.data?.results||[]).find((r:any)=>r.tradingsymbol===sym);
  useEffect(()=>{
    const tok=meta?.instrument_token||ch.data?.instrument_token;
    if(tok) fetch(`${API}/api/market/subscribe`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({instrument_tokens:[tok]})}).catch(()=>{});
  },[meta?.instrument_token,ch.data?.instrument_token]);
  const err=quote.data?.error||ch.data?.error||quote.error||ch.error;
  const chartMode=chartView==='tv'?'TRADINGVIEW WIDGET':(ch.data?.source||'');
  return <div className="split">
    <Panel title="Find a major instrument" right={list.data?`${list.data.matched} matches`:''} className="side">
      <div className="muted" style={{marginBottom:8}}>Universe: NIFTY 50 + NIFTY BANK</div><input className="input" autoFocus placeholder="RELIANCE, NIFTY, HDFCBANK…" value={q} onChange={e=>setQ(e.target.value)}/>
      <div className="scroll">{(list.data?.results||[]).map((r:any)=><button key={r.instrument_token} className={`pick ${r.tradingsymbol===sym?'sel':''}`} onClick={()=>open(r.tradingsymbol)}><b>{r.tradingsymbol}</b><small>{r.name&&r.name!==r.tradingsymbol?`${r.name} · `:''}{r.exchange} {r.instrument_type||''}{r.expiry?` · ${r.expiry}`:''}</small></button>)}
      {list.data&&!list.data.results?.length&&<Empty>{provider(list.data)}</Empty>}</div>
    </Panel>
    <div className="stack">
      <Panel title={sym} right={<>{liveLtp!=null?<Badge mode="LIVE"/>:ch.data?<Badge mode={ch.data.mode}/>:null}{chartMode?<small className="muted" style={{marginLeft:6}}>{chartMode}</small>:null}</>}>
        <div className="quote"><strong>{num(qt?.last_price)}</strong><span className={`chg ${dir(qt?.change)}`}>{qt?.change_abs!=null?signed(qt.change_abs):(qt?.last_price!=null&&oh.close!=null?signed(Number(qt.last_price)-Number(oh.close)):'—')} <small>({pct(qt?.change)})</small></span></div>
        <div className="chart-toolbar">
          <div className="seg chart-tf-seg">{Object.keys(RANGES).map(k=><button key={k} className={k===range?'on':''} onClick={()=>setRange(k)}>{k}</button>)}</div>
          <div className="chart-mode-group">
            <div className="seg">
              <button className={chartView==='broker'?'on':''} onClick={()=>switchChartView('broker')} title="TradingView Lightweight Charts powered by your live broker data">Broker Live</button>
              <button className={chartView==='tv'?'on':''} onClick={()=>switchChartView('tv')} title="Full TradingView Advanced Chart Widget with indicators & drawing tools">TradingView</button>
            </div>
            <a className="btn nse-chart-btn" href="https://charting.nseindia.in/" target="_blank" rel="noopener noreferrer" title="NSE India blocks iframe embedding (X-Frame-Options: DENY) — opens charting.nseindia.in in a new tab">NSE Chart ↗</a>
          </div>
        </div>
        {chartView==='broker'?<>
          <Problem error={err}/>
          {ch.loading&&!ch.data?<Loading what="chart"/>:(candles.length?<CandleChart candles={candles} intraday={R.intraday} showSeconds={Boolean(R.seconds)} height={380} livePrice={liveLtp}/>:(!err&&<Empty>{R.seconds?'Waiting for live broker ticks to build seconds candles (keep Markets open during live session).':'No candles yet. If market is closed, try 1D/1W — or switch to TradingView above.'}</Empty>))}
        </>:<>
          <TradingViewWidget symbol={sym} exchange={meta?.exchange} intervalRange={range} height={420} onSwitchBroker={()=>switchChartView('broker')}/>
          <small className="muted">TradingView Embed loads BSE End-of-Day (1D / 1W) for stocks &amp; SENSEX because NSE blocks external widgets. For live NSE intraday (1s–4H) &amp; F&amp;O, use <b>Broker Live</b>.</small>
        </>}
      </Panel>
      <Panel title="Quote details">
        <div className="stats6"><Stat label="Open" value={num(oh.open)}/><Stat label="High" value={num(oh.high)}/><Stat label="Low" value={num(oh.low)}/><Stat label="Prev close" value={num(oh.close)}/>
          <Stat label="Volume" value={compact(qt?.volume)}/><Stat label="Open interest" value={qt?.oi?compact(qt.oi):'—'}/><Stat label="Avg price" value={num(qt?.average_price)}/><Stat label="Lot size" value={meta?.lot_size>1?meta.lot_size:'—'}/></div>
      </Panel>
    </div>
  </div>;
}
const provider=(d:any)=>d?.loaded_instruments?'No instruments match that search.':'Instrument list is empty. Connect Kite first — it loads NSE, BSE, NFO, MCX and CDS instruments.';

/* ================= OPTIONS ================= */
export function Options(){
  const [u,setU]=useState('NIFTY 50'),[custom,setCustom]=useState(''),[exp,setExp]=useState(''),[n,setN]=useState(10),[view,setView]=useState<'oi'|'greeks'>('oi');
  const {data:d,error}=useApi(`/api/options/${encodeURIComponent(u)}?strikes=${n}${exp?`&expiry=${exp}`:''}`,3000);
  const rows:any[]=d?.rows||[],maxOi=Math.max(1,...rows.flatMap(r=>[r.call.oi,r.put.oi])),spot=d?.spot;
  const pcrRead=d?.pcr==null?'':d.pcr>1.3?'Put-heavy':d.pcr<0.7?'Call-heavy':'Neutral';
  return <div className="stack">
    <Panel title="Option chain" right={d?<Badge mode={d.mode}/>:''}>
      <div className="controls">
        <select value={['NIFTY 50','NIFTY BANK','FINNIFTY','MIDCPNIFTY'].includes(u)?u:'__'} onChange={e=>{if(e.target.value!=='__'){setU(e.target.value);setExp('')}}}>
          <option>NIFTY 50</option><option>NIFTY BANK</option><option>FINNIFTY</option><option>MIDCPNIFTY</option><option value="__">Stock…</option></select>
        <input className="input sm" placeholder="Stock, e.g. RELIANCE" value={custom} onChange={e=>setCustom(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==='Enter'&&custom){setU(custom);setExp('')}}}/>
        {d?.expiries?.length>0&&<select value={d.expiry||''} onChange={e=>setExp(e.target.value)}>{d.expiries.map((x:string)=><option key={x}>{x}</option>)}</select>}
        <select value={n} onChange={e=>setN(+e.target.value)}><option value={6}>±6 strikes</option><option value={10}>±10 strikes</option><option value={20}>±20 strikes</option></select>
        <div className="seg"><button className={view==='oi'?'on':''} onClick={()=>setView('oi')}>OI view</button><button className={view==='greeks'?'on':''} onClick={()=>setView('greeks')}>Greeks view</button></div>
      </div>
      <Problem error={d?.error||error}/>
      {d&&!d.error&&<div className="stats6"><Stat label="Spot" value={num(spot)}/><Stat label="ATM strike" value={int(d.atm)}/><Stat label="ATM IV" value={d.atm_iv!=null?`${d.atm_iv}%`:'—'}/><Stat label="PCR" value={d.pcr??'—'} sub={pcrRead}/><Stat label="Max pain" value={int(d.max_pain)}/><Stat label="Lot size" value={d.lot_size??'—'}/></div>}
    </Panel>
    {rows.length>0&&<Panel title={`${d.underlying} · ${d.expiry}`} right="IV and Greeks are computed locally (Black-Scholes)">
      <div className="scroll-x"><table className="chain"><thead><tr>
        {view==='oi'?<><th>OI</th><th>Volume</th><th>IV</th><th>LTP</th></>:<><th>Delta</th><th>Gamma</th><th>Theta</th><th>Vega</th><th>LTP</th></>}
        <th className="mid">Strike</th>
        {view==='oi'?<><th>LTP</th><th>IV</th><th>Volume</th><th>OI</th></>:<><th>LTP</th><th>Vega</th><th>Theta</th><th>Gamma</th><th>Delta</th></>}</tr></thead>
      <tbody>{rows.map(r=>{const atm=r.strike===d.atm,cITM=spot&&r.strike<spot,pITM=spot&&r.strike>spot;
        const c=r.call,p=r.put;
        return <tr key={r.strike} className={atm?'atm':''}>
          {view==='oi'?<><td className={cITM?'itm':''}><Oi v={c.oi} max={maxOi} side="call"/></td><td className={cITM?'itm':''}>{compact(c.volume)}</td><td className={cITM?'itm':''}>{c.iv??'—'}</td><td className={`ltp ${cITM?'itm':''}`}>{num(c.ltp)}</td></>
            :<><td className={cITM?'itm':''}>{c.delta??'—'}</td><td className={cITM?'itm':''}>{c.gamma??'—'}</td><td className={cITM?'itm':''}>{c.theta??'—'}</td><td className={cITM?'itm':''}>{c.vega??'—'}</td><td className={`ltp ${cITM?'itm':''}`}>{num(c.ltp)}</td></>}
          <td className="mid"><b>{int(r.strike)}</b>{r.strike===d.call_wall&&<i className="tag down">call wall</i>}{r.strike===d.put_wall&&<i className="tag up">put wall</i>}{r.strike===d.max_pain&&<i className="tag info">max pain</i>}</td>
          {view==='oi'?<><td className={`ltp ${pITM?'itm':''}`}>{num(p.ltp)}</td><td className={pITM?'itm':''}>{p.iv??'—'}</td><td className={pITM?'itm':''}>{compact(p.volume)}</td><td className={pITM?'itm':''}><Oi v={p.oi} max={maxOi} side="put"/></td></>
            :<><td className={`ltp ${pITM?'itm':''}`}>{num(p.ltp)}</td><td className={pITM?'itm':''}>{p.vega??'—'}</td><td className={pITM?'itm':''}>{p.theta??'—'}</td><td className={pITM?'itm':''}>{p.gamma??'—'}</td><td className={pITM?'itm':''}>{p.delta??'—'}</td></>}
        </tr>})}</tbody></table></div>
      <small className="muted">{d.scope}. Shaded cells are in the money.</small>
    </Panel>}
  </div>;
}
function Oi({v,max,side}:{v:number;max:number;side:'call'|'put'}){
  return <div className={`oi ${side}`}><i style={{width:`${Math.max(2,v/max*100)}%`}}/><span>{compact(v)}</span></div>;
}


/* ================= DERIVATIVES ORDER FLOW ================= */
function OrderFlowBoard({open}:{open:(s:string)=>void}){
  const [universe,setUniverse]=useState<'nifty50'|'banknifty'|'all'>('nifty50');
  const [selected,setSelected]=useState('');
  const [filter,setFilter]=useState<'ALL'|'LONG BUILD-UP'|'SHORT COVERING'|'SHORT BUILD-UP'|'LONG UNWINDING'|'OI PENDING'>('ALL');
  const {data:d,error,reload}=useApi<any>(`/api/orderflow/market?universe=${universe}`,5000);
  const detail=useApi<any>(selected?`/api/orderflow/detail/${encodeURIComponent(selected)}`:null,0);
  const rows:any[]=d?.rows||[];
  const filtered=rows.filter((r:any)=>filter==='ALL'||r.build_up===filter);
  const bullish=rows.filter((r:any)=>Number(r.price_change_pct)>0).sort((a:any,b:any)=>Number(b.price_change_pct)-Number(a.price_change_pct));
  const bearish=rows.filter((r:any)=>Number(r.price_change_pct)<0).sort((a:any,b:any)=>Number(a.price_change_pct)-Number(b.price_change_pct));
  const fmt=(v:any,n=2)=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('en-IN',{minimumFractionDigits:n,maximumFractionDigits:n});
  const oiFmt=(v:any)=>v==null?'—':`${Number(v)>0?'+':''}${compact(v)}`;
  const maxMove=Math.max(1,...rows.map((r:any)=>Math.abs(Number(r.price_change_pct)||0)));
  const upCount=Number(d?.breadth?.up??bullish.length),downCount=Number(d?.breadth?.down??bearish.length);
  const directional=upCount+downCount;
  const bullShare=directional?Math.round(upCount/directional*100):50;
  const netBreadth=upCount-downCount;
  const strongestUp=bullish.slice(0,6),strongestDown=bearish.slice(0,6);
  const spark=(candles:any[])=>{
    const vals=(candles||[]).filter((x:any)=>Number.isFinite(Number(x.close))).slice(-60);
    if(vals.length<2)return null;
    const lo=Math.min(...vals.map((x:any)=>Number(x.close))),hi=Math.max(...vals.map((x:any)=>Number(x.close))),span=Math.max(0.0001,hi-lo);
    const points=vals.map((x:any,i:number)=>`${(i/(vals.length-1))*560},${90-((Number(x.close)-lo)/span)*78}`).join(' ');
    return <svg className="of-spark" viewBox="0 0 560 100" role="img" aria-label="Five-minute futures price path"><line x1="0" y1="90" x2="560" y2="90"/><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.2" vectorEffect="non-scaling-stroke"/><text x="4" y="12">{fmt(hi)}</text><text x="4" y="99">{fmt(lo)}</text></svg>;
  };
  const lane=(list:any[],tone:'up'|'down')=><div className={`of-lane ${tone}`}>
    {list.slice(0,10).map((r:any,i:number)=>{const width=3+Math.sqrt(Math.abs(Number(r.price_change_pct)||0)/maxMove)*12;return <button className="of-lane-row" key={r.symbol} onClick={()=>setSelected(r.symbol)}>
      <span className="of-lane-meta"><b>{r.symbol}</b><small>{r.build_up} · OI {oiFmt(r.oi_change)}</small></span>
      <svg viewBox="0 0 360 26" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3 C80 3 100 22 180 13 S280 13 360 13" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" opacity=".55"/><path d="M0 3 C80 3 100 22 180 13 S280 13 360 13" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 6"/></svg>
      <strong>{Number(r.price_change_pct)>0?'+':''}{fmt(r.price_change_pct)}%</strong>
    </button>})}
    {!list.length&&<div className="flow-empty">No {tone==='up'?'bullish':'bearish'} futures ticks received.</div>}
  </div>;
  const det=detail.data;
  return <div className="of-board stack">
    <div className="of-toolbar">
      <div><div className="eyebrow">DERIVATIVES INTELLIGENCE</div><h2>Order Flow <span>· Futures-led market breadth</span></h2><p className="muted">Price + open interest + options context. No simulated ticks or inferred OI values.</p></div>
      <div className="of-controls"><select className="select" value={universe} onChange={e=>{setUniverse(e.target.value as any);setSelected('')}}><option value="nifty50">NIFTY 50 F&O</option><option value="banknifty">BANK NIFTY F&O</option><option value="all">ALL F&O</option></select><button className="btn" onClick={()=>reload()}>↻ Refresh</button><Badge mode={d?.mode||'WAITING'}/></div>
    </div>
    <div className="of-sourcebar"><span>Broker: <b>{String(d?.broker||'—').toUpperCase()}</b></span><span>Feed: {d?.source||'Waiting for broker feed'}</span><span>{d?.received??0}/{d?.total_contracts??0} contracts ticking</span><span>Updated {d?.generated_at?new Date(d.generated_at).toLocaleTimeString('en-IN'):'—'}</span></div>
    {error&&<Problem error={error}/>}
    {!d&&<Loading what="futures order-flow feed"/>}
    {d?.mode==='ERROR'&&<Problem error={d.error}/>}
    {d&&<>
      <div className="stats4 of-stats">
        <div className="stat big"><small>F&O UNDERLYINGS</small><b>{d.total_contracts??'—'}</b><span>{d.received??0} live futures ticks</span></div>
        <div className="stat big"><small>ADVANCING FUTURES</small><b className="up">{d.breadth?.up??0}</b><span>Price above previous close</span></div>
        <div className="stat big"><small>DECLINING FUTURES</small><b className="down">{d.breadth?.down??0}</b><span>Price below previous close</span></div>
        <div className="stat big"><small>LONG BUILD-UP</small><b>{d.buildup?.['LONG BUILD-UP']??0}</b><span>Price ↑ · OI ↑ · confirmed only</span></div>
      </div>
      <div className="of-command-hero">
        <div className="of-pressure-card">
          <div className="of-pressure-head"><div><span className="of-kicker">LIVE MARKET BIAS</span><h3>{netBreadth>0?'BULLS IN CONTROL':netBreadth<0?'BEARS IN CONTROL':'BALANCED MARKET'}</h3><small>Based on futures price breadth · not a directional prediction</small></div><div className={`of-net-badge ${netBreadth>0?'up':netBreadth<0?'down':'flat'}`}>{netBreadth>0?'+':''}{netBreadth}<small>NET</small></div></div>
          <div className="of-pressure-track"><i className="of-pressure-bull" style={{width:`${bullShare}%`}}/><i className="of-pressure-bear" style={{width:`${100-bullShare}%`}}/></div>
          <div className="of-pressure-legend"><span className="up"><b>{upCount}</b> ADVANCING</span><span className="down"><b>{downCount}</b> DECLINING</span><span className="muted">{Math.max(0,Number(d?.total_contracts||0)-directional)} FLAT / NO DIRECTION</span></div>
        </div>
        <div className="of-flow-core-card"><div className="of-kicker">BUY / SELL PRESSURE</div><div className="of-flow-donut" style={{background:`conic-gradient(var(--up) 0 ${bullShare}%, var(--down) ${bullShare}% 100%)`}}><div><b>{bullShare}%</b><small>BULL SHARE</small></div></div><div className="of-flow-core-foot"><span className="up">BUYERS {bullShare}%</span><span className="down">SELLERS {100-bullShare}%</span></div></div>
      </div>
      <Panel title="Futures flow map · strongest movers" right={<span className="of-map-note">Ribbon width = relative absolute price move · click a symbol for detail</span>}>
        <div className="of-river-map">
          <div className="of-river-side bullish">
            <div className="of-river-title"><span>▲ BUYING PRESSURE</span><b>{bullish.length} FUTURES</b></div>
            {strongestUp.map((r:any,i:number)=>{const v=Number(r.price_change_pct)||0;const w=Math.max(12,Math.sqrt(Math.abs(v)/maxMove)*100);return <button className={`of-river-row ${selected===r.symbol?'selected':''}`} key={r.symbol} onClick={()=>setSelected(r.symbol)}><span className="of-river-rank">{String(i+1).padStart(2,'0')}</span><span className="of-river-name"><b>{r.symbol}</b><small>{r.build_up} · OI {oiFmt(r.oi_change)}</small><i><em style={{width:`${w}%`}}/></i></span><strong>+{fmt(v)}%</strong></button>})}
            {!strongestUp.length&&<div className="of-river-empty">Waiting for advancing futures</div>}
          </div>
          <div className="of-river-spine"><div className="of-spine-line"/><div className="of-spine-node"><b>FUTURES</b><small>FLOW</small><strong>{rows.length}</strong><small>CONTRACTS</small></div><div className="of-spine-line"/></div>
          <div className="of-river-side bearish">
            <div className="of-river-title"><span>▼ SELLING PRESSURE</span><b>{bearish.length} FUTURES</b></div>
            {strongestDown.map((r:any,i:number)=>{const v=Number(r.price_change_pct)||0;const w=Math.max(12,Math.sqrt(Math.abs(v)/maxMove)*100);return <button className={`of-river-row ${selected===r.symbol?'selected':''}`} key={r.symbol} onClick={()=>setSelected(r.symbol)}><span className="of-river-rank">{String(i+1).padStart(2,'0')}</span><span className="of-river-name"><b>{r.symbol}</b><small>{r.build_up} · OI {oiFmt(r.oi_change)}</small><i><em style={{width:`${w}%`}}/></i></span><strong>{fmt(v)}%</strong></button>})}
            {!strongestDown.length&&<div className="of-river-empty">Waiting for declining futures</div>}
          </div>
        </div>
      </Panel>
      <Panel title="Futures momentum heatmap" right="Tap any tile to inspect the contract">
        <div className="of-heatmap">{rows.slice().sort((a:any,b:any)=>Math.abs(Number(b.price_change_pct)||0)-Math.abs(Number(a.price_change_pct)||0)).slice(0,48).map((r:any)=>{const v=Number(r.price_change_pct)||0;const strength=Math.min(.34,.08+Math.abs(v)/Math.max(1,maxMove)*.26);return <button key={r.symbol} className={`of-heat-tile ${selected===r.symbol?'selected':''}`} style={{backgroundColor:v>=0?`rgba(0,200,85,${strength})`:`rgba(245,55,65,${strength})`}} onClick={()=>setSelected(r.symbol)}><b>{r.symbol}</b><strong className={v>=0?'up':'down'}>{v>0?'+':''}{fmt(v)}%</strong><small>{r.build_up||'OI PENDING'}</small></button>})}{!rows.length&&<Empty>No futures ticks to build the heatmap.</Empty>}</div>
      </Panel>
      <Panel title="Build-up matrix" right="Price and OI compared with previous completed session">
        <div className="of-build-grid">
          {(['LONG BUILD-UP','SHORT COVERING','SHORT BUILD-UP','LONG UNWINDING','OI PENDING'] as const).map(k=><button key={k} className={`of-build-card ${k.includes('LONG')?'up':k.includes('SHORT')?'down':'neutral'} ${filter===k?'active':''}`} onClick={()=>setFilter(filter===k?'ALL':k)}><small>{k}</small><b>{d.buildup?.[k]??0}</b><span>{k==='LONG BUILD-UP'?'Price ↑ · OI ↑':k==='SHORT COVERING'?'Price ↑ · OI ↓':k==='SHORT BUILD-UP'?'Price ↓ · OI ↑':k==='LONG UNWINDING'?'Price ↓ · OI ↓':'Previous OI not yet verified'}</span></button>)}
        </div>
        <div className="of-filterbar"><b>Futures scanner</b><select className="select" value={filter} onChange={e=>setFilter(e.target.value as any)}><option>ALL</option><option>LONG BUILD-UP</option><option>SHORT COVERING</option><option>SHORT BUILD-UP</option><option>LONG UNWINDING</option><option>OI PENDING</option></select><span className="muted">{filtered.length} contracts</span></div>
        <div className="scroll-x"><table className="flow-table of-table"><thead><tr><th>Underlying</th><th>Expiry</th><th>Futures LTP</th><th>Price %</th><th>Current OI</th><th>OI Change</th><th>OI %</th><th>Build-up</th></tr></thead><tbody>{filtered.map((r:any)=><tr key={r.symbol} onClick={()=>setSelected(r.symbol)}><td><button className="of-symbol">{r.symbol}</button></td><td>{r.expiry||'—'}</td><td>{fmt(r.ltp)}</td><td className={dir(r.price_change_pct)}>{fmt(r.price_change_pct)}%</td><td>{compact(r.oi)}</td><td className={dir(r.oi_change)}>{oiFmt(r.oi_change)}</td><td>{r.oi_change_pct==null?'—':`${fmt(r.oi_change_pct)}%`}</td><td><span className={`of-tag ${r.build_up.includes('LONG')?'up':r.build_up.includes('SHORT')?'down':'neutral'}`}>{r.build_up}</span></td></tr>)}</tbody></table></div>
        {!filtered.length&&<Empty>No rows match this build-up filter yet.</Empty>}
      </Panel>
      {selected&&<Panel title={`Underlying detail · ${selected}`} right={<div className="row-end"><Badge mode={det?.mode||'LOADING'}/><button className="btn" onClick={()=>setSelected('')}>Close</button></div>}>
        {detail.loading&&!det?<Loading what={`${selected} futures and options detail`}/>:det?.error?<Problem error={det.error}/>:det&&<div className="of-detail">
          <div className="of-detail-hero"><div><small>FUTURES LTP</small><b>{fmt(det.quote?.ltp)}</b><span className={dir(det.quote?.price_change_pct)}>{fmt(det.quote?.price_change_pct)}%</span></div><div><small>OPEN INTEREST</small><b>{compact(det.quote?.oi)}</b><span className={dir(det.quote?.oi_change)}>{oiFmt(det.quote?.oi_change)} ({det.quote?.oi_change_pct==null?'—':`${fmt(det.quote.oi_change_pct)}%`})</span></div><div><small>BUILD-UP</small><b className="of-detail-buildup">{det.quote?.build_up||'—'}</b><span>{det.oi_previous_source||'Previous OI not yet available'}</span></div><div><small>CONFIRMATION CHECKS</small><b>{det.conviction??0}/{det.conviction_available??0}</b><span>Confirmed / available checks</span></div></div>
          <div className="grid2 of-detail-grid"><Panel title="Futures · 5-minute path">{spark(det.candles)||<Empty>No historical futures candles available.</Empty>}</Panel><Panel title="Options positioning" right={det.options?.expiry||''}>{det.options?<div className="of-option-stats"><div><small>PCR (OI)</small><b>{fmt(det.options.pcr)}</b></div><div><small>MAX PAIN</small><b>{fmt(det.options.max_pain,0)}</b></div><div><small>PUT WALL</small><b>{fmt(det.options.put_wall,0)}</b></div><div><small>CALL WALL</small><b>{fmt(det.options.call_wall,0)}</b></div></div>:<Empty>Option chain is not available from the active broker.</Empty>}</Panel></div>
          <Panel title="Conviction checks · Context, not a trade signal"><div className="of-checks">{(det.checks||[]).map((c:any)=><div key={c.label} className="of-check"><b className={c.status===true?'up':c.status===false?'down':'muted'}>{c.status===true?'✓':c.status===false?'×':'?'}</b><span><strong>{c.label}</strong><small>{c.detail}</small></span></div>)}</div></Panel>
          {det.options?.rows?.length>0&&<Panel title="Option open interest by strike · selected expiry"><div className="scroll-x"><table className="flow-table"><thead><tr><th>Strike</th><th>Call LTP</th><th>Call OI</th><th>Put OI</th><th>Put LTP</th></tr></thead><tbody>{det.options.rows.map((x:any)=><tr key={x.strike}><td><b>{fmt(x.strike,0)}</b></td><td>{fmt(x.call?.ltp)}</td><td>{compact(x.call?.oi)}</td><td>{compact(x.put?.oi)}</td><td>{fmt(x.put?.ltp)}</td></tr>)}</tbody></table></div></Panel>}
          <small className="muted">{det.note}</small>
        </div>}
      </Panel>}
      <small className="muted">{d.note} Missing OI remains pending; build-up is not inferred from price alone. Data is broker-provided and may be delayed, incomplete or subject to exchange/broker limits. This is market analysis, not investment advice.</small>
    </>}
  </div>;
}

export function MarketFlow({open}:Open){
  const [view,setView]=useState<'index'|'derivatives'>('index');
  return <div className="stack market-flow-page">
    <div className="market-flow-switch"><button className={view==='index'?'active':''} onClick={()=>setView('index')}>INDEX MOVERS</button><button className={view==='derivatives'?'active':''} onClick={()=>setView('derivatives')}>DERIVATIVES ORDER FLOW <span>NEW</span></button></div>
    {view==='index'?<IndexMoverFlow open={open}/>:<OrderFlowBoard open={open}/>}
  </div>;
}
