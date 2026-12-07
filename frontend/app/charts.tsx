'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {num,compact} from './lib';

type NormalizedBar={
  time:Time;
  sortKey:number;
  date:string;
  open:number;
  high:number;
  low:number;
  close:number;
  volume:number;
};

function useThemeMode():'dark'|'light'{
  const [theme,setTheme]=useState<'dark'|'light'>(()=>{
    if(typeof document==='undefined') return 'dark';
    return document.documentElement.dataset.theme==='light'?'light':'dark';
  });
  useEffect(()=>{
    const el=document.documentElement;
    const sync=()=>setTheme(el.dataset.theme==='light'?'light':'dark');
    sync();
    const mo=new MutationObserver(sync);
    mo.observe(el,{attributes:true,attributeFilter:['data-theme']});
    return()=>mo.disconnect();
  },[]);
  return theme;
}

const fmtReadoutTime=(d:string,intraday:boolean,showSeconds=false)=>{
  const t=new Date(d);
  if(isNaN(+t)) return d.slice(0,10);
  if(!intraday) return t.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'2-digit'});
  return showSeconds
    ? t.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
    : t.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false});
};

const fmtTickTime=(time:Time,tickMarkType:TickMarkType,intraday:boolean,showSeconds=false)=>{
  let dt:Date|null=null;
  if(typeof time==='string') dt=new Date(time+'T00:00:00Z');
  else if(typeof time==='number') dt=new Date(time*1000);
  else if(time&&typeof time==='object'&&'year' in time) dt=new Date(Date.UTC(time.year,time.month-1,time.day));
  if(!dt||isNaN(+dt)) return typeof time==='string'?time:'';
  const tz=typeof time==='string'?'UTC':'Asia/Kolkata';
  if(tickMarkType===TickMarkType.Year) return dt.toLocaleDateString('en-IN',{timeZone:tz,year:'numeric'});
  if(tickMarkType===TickMarkType.Month) return dt.toLocaleDateString('en-IN',{timeZone:tz,month:'short',year:'2-digit'});
  if(tickMarkType===TickMarkType.DayOfMonth||!intraday) return dt.toLocaleDateString('en-IN',{timeZone:tz,day:'2-digit',month:'short'});
  return showSeconds||tickMarkType===TickMarkType.TimeWithSeconds
    ? dt.toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
    : dt.toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false});
};

const fmtCrosshairTime=(time:Time,intraday:boolean,showSeconds=false)=>{
  if(typeof time==='string'){
    const dt=new Date(time+'T00:00:00Z');
    return isNaN(+dt)?time:dt.toLocaleDateString('en-IN',{timeZone:'UTC',day:'2-digit',month:'short',year:'2-digit'});
  }
  if(typeof time==='number'){
    const dt=new Date(time*1000);
    if(!intraday) return dt.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'2-digit'});
    return dt.toLocaleString('en-IN',{
      timeZone:'Asia/Kolkata',
      day:'2-digit',
      month:'short',
      hour:'2-digit',
      minute:'2-digit',
      ...(showSeconds?{second:'2-digit'}:{}),
      hour12:false,
    });
  }
  return '';
};

function normalizeCandles(candles:any[],intraday:boolean,livePrice?:number|null):NormalizedBar[]{
  const byTime=new Map<string|number,NormalizedBar>();
  for(const raw of candles||[]){
    const o=Number(raw?.open),h=Number(raw?.high),l=Number(raw?.low),c=Number(raw?.close);
    if([o,h,l,c].some(v=>!Number.isFinite(v))) continue;
    const dateStr=String(raw?.date||'');
    if(!dateStr) continue;
    let time:Time;
    let sortKey:number;
    if(intraday){
      const ms=Date.parse(dateStr);
      if(!Number.isFinite(ms)) continue;
      const sec=Math.floor(ms/1000) as UTCTimestamp;
      time=sec;
      sortKey=sec;
    }else{
      const dayMatch=dateStr.match(/^(\d{4}-\d{2}-\d{2})/);
      const dayKey=dayMatch?dayMatch[1]:new Date(dateStr).toISOString().slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
      time=dayKey;
      sortKey=Date.parse(dayKey+'T00:00:00Z');
    }
    byTime.set(typeof time==='string'?time:Number(time),{
      time,
      sortKey,
      date:dateStr,
      open:o,
      high:h,
      low:l,
      close:c,
      volume:Math.max(0,Number(raw?.volume||0)||0),
    });
  }
  const bars=Array.from(byTime.values()).sort((a,b)=>a.sortKey-b.sortKey);
  if(bars.length&&livePrice!=null&&Number.isFinite(Number(livePrice))){
    const lp=Number(livePrice);
    const last=bars[bars.length-1];
    bars[bars.length-1]={
      ...last,
      close:lp,
      high:Math.max(last.high,lp),
      low:Math.min(last.low,lp),
    };
  }
  return bars;
}

function calcEma(bars:NormalizedBar[],period:number){
  if(bars.length<period) return [];
  const k=2/(period+1);
  let ema=bars.slice(0,period).reduce((s,b)=>s+b.close,0)/period;
  const out:{time:Time;value:number}[]=[{time:bars[period-1].time,value:ema}];
  for(let i=period;i<bars.length;i++){
    ema=bars[i].close*k+ema*(1-k);
    out.push({time:bars[i].time,value:ema});
  }
  return out;
}

function calcBollinger(bars:NormalizedBar[],period=20,mult=2){
  if(bars.length<period) return {upper:[] as {time:Time;value:number}[],lower:[] as {time:Time;value:number}[]};
  const upper:{time:Time;value:number}[]=[];
  const lower:{time:Time;value:number}[]=[];
  for(let i=period-1;i<bars.length;i++){
    const slice=bars.slice(i-period+1,i+1);
    const mean=slice.reduce((s,b)=>s+b.close,0)/period;
    const variance=slice.reduce((s,b)=>s+(b.close-mean)**2,0)/period;
    const sd=Math.sqrt(variance);
    upper.push({time:bars[i].time,value:mean+mult*sd});
    lower.push({time:bars[i].time,value:mean-mult*sd});
  }
  return {upper,lower};
}

function chartPalette(theme:'dark'|'light'){
  return theme==='light'
    ? {
        bg:'#ffffff',
        text:'#4b5563',
        grid:'#eef2f7',
        border:'#d5dde7',
        cross:'#94a3b8',
        up:'#0d9448',
        down:'#d92d20',
        volUp:'rgba(13,148,72,0.28)',
        volDown:'rgba(217,45,32,0.28)',
      }
    : {
        bg:'#080808',
        text:'#8a94a6',
        grid:'#16181d',
        border:'#22252c',
        cross:'#555d6e',
        up:'#00c853',
        down:'#ff3d57',
        volUp:'rgba(0,200,83,0.28)',
        volDown:'rgba(255,61,87,0.28)',
      };
}

export function CandleChart({candles,intraday,height=360,livePrice,showSeconds=false,mini=false,forceEma20=false}:{candles:any[];intraday:boolean;height?:number;livePrice?:number|null;showSeconds?:boolean;mini?:boolean;forceEma20?:boolean}){
  const hostRef=useRef<HTMLDivElement>(null);
  const chartRef=useRef<IChartApi|null>(null);
  const candleSeriesRef=useRef<ISeriesApi<'Candlestick'>|null>(null);
  const volSeriesRef=useRef<ISeriesApi<'Histogram'>|null>(null);
  const ema20SeriesRef=useRef<ISeriesApi<'Line'>|null>(null);
  const ema50SeriesRef=useRef<ISeriesApi<'Line'>|null>(null);
  const bbUpperSeriesRef=useRef<ISeriesApi<'Line'>|null>(null);
  const bbLowerSeriesRef=useRef<ISeriesApi<'Line'>|null>(null);
  const barsRef=useRef<NormalizedBar[]>([]);
  const prevFitKeyRef=useRef<string>('');
  const intradayRef=useRef(intraday);
  const showSecondsRef=useRef(showSeconds);
  intradayRef.current=intraday;
  showSecondsRef.current=showSeconds;

  const [ind,setInd]=useState<{ema20:boolean;ema50:boolean;bb:boolean}>({ema20:false,ema50:false,bb:false});
  useEffect(()=>{
    try{
      const saved=localStorage.getItem('amt_chart_ind');
      if(saved){
        const p=JSON.parse(saved);
        setInd({ema20:Boolean(p.ema20),ema50:Boolean(p.ema50),bb:Boolean(p.bb)});
      }
    }catch{}
  },[]);
  const toggleInd=(k:'ema20'|'ema50'|'bb')=>{
    setInd(prev=>{
      const next={...prev,[k]:!prev[k]};
      try{localStorage.setItem('amt_chart_ind',JSON.stringify(next))}catch{}
      return next;
    });
  };

  const theme=useThemeMode();
  const bars=useMemo(()=>normalizeCandles(candles,intraday,livePrice),[candles,intraday,livePrice]);
  barsRef.current=bars;

  const [hoverIdx,setHoverIdx]=useState<number|null>(null);

  // Create chart once per height
  useEffect(()=>{
    const el=hostRef.current;
    if(!el) return;
    const pal=chartPalette(theme);
    const chart=createChart(el,{
      width:Math.max(300,el.clientWidth),
      height,
      layout:{
        background:{type:ColorType.Solid,color:pal.bg},
        textColor:pal.text,
        fontSize:11,
      },
      grid:{
        vertLines:{color:pal.grid},
        horzLines:{color:pal.grid},
      },
      crosshair:{
        mode:CrosshairMode.Normal,
        vertLine:{color:pal.cross,width:1,style:LineStyle.Dashed,labelBackgroundColor:pal.border},
        horzLine:{color:pal.cross,width:1,style:LineStyle.Dashed,labelBackgroundColor:pal.border},
      },
      rightPriceScale:{
        borderColor:pal.border,
        scaleMargins:{top:0.08,bottom:0.22},
      },
      timeScale:{
        borderColor:pal.border,
        timeVisible:intraday,
        secondsVisible:showSeconds,
        tickMarkFormatter:(time:Time,tickMarkType:TickMarkType)=>fmtTickTime(time,tickMarkType,intradayRef.current,showSecondsRef.current),
      },
      localization:{
        timeFormatter:(time:Time)=>fmtCrosshairTime(time,intradayRef.current,showSecondsRef.current),
      },
      handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},
      handleScale:{axisPressedMouseMove:true,mouseWheel:true,pinch:true},
    });

    const cSeries=chart.addSeries(CandlestickSeries,{
      upColor:pal.up,
      downColor:pal.down,
      borderVisible:false,
      wickUpColor:pal.up,
      wickDownColor:pal.down,
    });
    const vSeries=chart.addSeries(HistogramSeries,{
      priceFormat:{type:'volume'},
      priceScaleId:'',
      lastValueVisible:false,
      priceLineVisible:false,
    });
    vSeries.priceScale().applyOptions({scaleMargins:{top:0.8,bottom:0}});

    const ema20=chart.addSeries(LineSeries,{color:'#f59e0b',lineWidth:1,priceLineVisible:false,lastValueVisible:false});
    const ema50=chart.addSeries(LineSeries,{color:'#38bdf8',lineWidth:1,priceLineVisible:false,lastValueVisible:false});
    const bbU=chart.addSeries(LineSeries,{color:'rgba(167,139,250,0.65)',lineWidth:1,lineStyle:LineStyle.Dotted,priceLineVisible:false,lastValueVisible:false});
    const bbL=chart.addSeries(LineSeries,{color:'rgba(167,139,250,0.65)',lineWidth:1,lineStyle:LineStyle.Dotted,priceLineVisible:false,lastValueVisible:false});

    chartRef.current=chart;
    candleSeriesRef.current=cSeries;
    volSeriesRef.current=vSeries;
    ema20SeriesRef.current=ema20;
    ema50SeriesRef.current=ema50;
    bbUpperSeriesRef.current=bbU;
    bbLowerSeriesRef.current=bbL;

    const ro=new ResizeObserver(entries=>{
      const width=entries[0]?.contentRect?.width;
      if(width&&chartRef.current) chartRef.current.applyOptions({width:Math.max(300,Math.floor(width))});
    });
    ro.observe(el);

    chart.subscribeCrosshairMove(param=>{
      if(!param.point||param.point.x<0||param.point.y<0||!param.time){
        setHoverIdx(null);
        return;
      }
      const list=barsRef.current;
      const idx=list.findIndex(b=>b.time===param.time);
      setHoverIdx(idx>=0?idx:null);
    });

    return()=>{
      ro.disconnect();
      chart.remove();
      chartRef.current=null;
      candleSeriesRef.current=null;
      volSeriesRef.current=null;
      ema20SeriesRef.current=null;
      ema50SeriesRef.current=null;
      bbUpperSeriesRef.current=null;
      bbLowerSeriesRef.current=null;
      prevFitKeyRef.current='';
    };
  },[height]);

  // Apply theme & intraday axis updates without recreating chart
  useEffect(()=>{
    const chart=chartRef.current,cSeries=candleSeriesRef.current;
    if(!chart||!cSeries) return;
    const pal=chartPalette(theme);
    chart.applyOptions({
      layout:{background:{type:ColorType.Solid,color:pal.bg},textColor:pal.text},
      grid:{vertLines:{color:pal.grid},horzLines:{color:pal.grid}},
      rightPriceScale:{borderColor:pal.border},
      timeScale:{borderColor:pal.border,timeVisible:intraday,secondsVisible:showSeconds},
      crosshair:{
        vertLine:{color:pal.cross,labelBackgroundColor:pal.border},
        horzLine:{color:pal.cross,labelBackgroundColor:pal.border},
      },
    });
    cSeries.applyOptions({
      upColor:pal.up,
      downColor:pal.down,
      wickUpColor:pal.up,
      wickDownColor:pal.down,
    });
  },[theme,intraday,showSeconds]);

  // Push candle + volume + indicator series data, preserving user zoom during live ticks
  useEffect(()=>{
    const chart=chartRef.current,cSeries=candleSeriesRef.current,vSeries=volSeriesRef.current;
    const e20=ema20SeriesRef.current,e50=ema50SeriesRef.current,bu=bbUpperSeriesRef.current,bl=bbLowerSeriesRef.current;
    if(!chart||!cSeries||!vSeries||!e20||!e50||!bu||!bl) return;
    if(!bars.length){
      cSeries.setData([]);
      vSeries.setData([]);
      e20.setData([]);
      e50.setData([]);
      bu.setData([]);
      bl.setData([]);
      prevFitKeyRef.current='';
      return;
    }
    const pal=chartPalette(theme);
    cSeries.setData(bars.map(b=>({time:b.time,open:b.open,high:b.high,low:b.low,close:b.close})));
    vSeries.setData(bars.map(b=>({time:b.time,value:b.volume,color:b.close>=b.open?pal.volUp:pal.volDown})));
    e20.setData((mini?forceEma20:ind.ema20)?calcEma(bars,20):[]);
    e50.setData(!mini&&ind.ema50?calcEma(bars,50):[]);
    if(!mini&&ind.bb){
      const bb=calcBollinger(bars,20,2);
      bu.setData(bb.upper);
      bl.setData(bb.lower);
    }else{
      bu.setData([]);
      bl.setData([]);
    }
    const fitKey=`${intraday?(showSeconds?'S':'I'):'D'}:${String(bars[0].time)}:${bars[0].open}`;
    if(prevFitKeyRef.current!==fitKey){
      prevFitKeyRef.current=fitKey;
      chart.timeScale().fitContent();
    }
  },[bars,intraday,showSeconds,theme,ind,mini,forceEma20]);

  if(!bars.length){
    return <div className="empty">No candles returned for this symbol and range. Intraday data is only available on trading days. Connect your broker and open Markets during session for live candles.</div>;
  }

  const activeIdx=hoverIdx!=null&&hoverIdx<bars.length?hoverIdx:bars.length-1;
  const cur=bars[activeIdx];
  const prev=activeIdx>0?bars[activeIdx-1]:null;
  const up=cur.close>=cur.open;

  return <div className={`chart ${mini?'chart-compact':''}`}>
    <div className="chart-read">
      <span>{fmtReadoutTime(cur.date,intraday,showSeconds)}</span>
      {!mini&&<>
        <span>O <b>{num(cur.open)}</b></span>
        <span>H <b>{num(cur.high)}</b></span>
        <span>L <b>{num(cur.low)}</b></span>
      </>}
      <span>C <b className={up?'up':'down'}>{num(cur.close)}</b></span>
      {livePrice!=null&&hoverIdx==null&&!mini&&<span className="badge ok">LIVE</span>}
      {prev&&<span className={cur.close>=prev.close?'up':'down'}>{((cur.close/prev.close-1)*100).toFixed(2)}%</span>}
      {!mini&&<span>Vol <b>{compact(cur.volume)}</b></span>}
      <span className="chart-ind-group">
        {!mini&&<>
          <button type="button" className={`chart-fit-btn ${ind.ema20?'on':''}`} onClick={()=>toggleInd('ema20')} title="Toggle EMA 20">EMA20</button>
          <button type="button" className={`chart-fit-btn ${ind.ema50?'on':''}`} onClick={()=>toggleInd('ema50')} title="Toggle EMA 50">EMA50</button>
          <button type="button" className={`chart-fit-btn ${ind.bb?'on':''}`} onClick={()=>toggleInd('bb')} title="Toggle Bollinger Bands (20, 2)">BB</button>
        </>}
        <button type="button" className="chart-fit-btn" onClick={()=>chartRef.current?.timeScale().fitContent()} title="Reset zoom & fit chart">Fit</button>
      </span>
    </div>
    <div ref={hostRef} className="chart-canvas" style={{height}}/>
  </div>;
}

/* ---------- TradingView Embeddable Advanced Chart Widget ---------- */
/* Note: TradingView blocks NSE:* symbols in external embed widgets ("This symbol is only available on TradingView").
   BSE:* resolves to BSE_EOD:* and renders real charts for stocks & SENSEX on D/W/M intervals. */
const TV_NSE_ONLY_INDICES:Record<string,string>={
  'NIFTY 50':'NSE:NIFTY',
  'NIFTY':'NSE:NIFTY',
  'NIFTY BANK':'NSE:BANKNIFTY',
  'BANKNIFTY':'NSE:BANKNIFTY',
  'NIFTY FIN SERVICE':'NSE:CNXFINANCE',
  'FINNIFTY':'NSE:CNXFINANCE',
  'NIFTY MIDCAP 100':'NSE:NIFTY_MIDCAP_100',
  'MIDCPNIFTY':'NSE:NIFTY_MIDCAP_100',
  'NIFTY NEXT 50':'NSE:JUNIOR',
  'NIFTY IT':'NSE:CNXIT',
  'NIFTY AUTO':'NSE:CNXAUTO',
  'NIFTY PHARMA':'NSE:CNXPHARMA',
  'NIFTY FMCG':'NSE:CNXFMCG',
  'NIFTY METAL':'NSE:CNXMETAL',
  'INDIA VIX':'NSE:INDIAVIX',
};

const TV_BSE_OVERRIDES:Record<string,string>={
  'SENSEX':'BSE:SENSEX',
  'M&M':'BSE:M_M',
  'BAJAJ-AUTO':'BSE:BAJAJ_AUTO',
};

export function resolveTradingViewTarget(symbol:string){
  const clean=(symbol||'NIFTY 50').trim().toUpperCase();
  if(TV_NSE_ONLY_INDICES[clean]){
    return {
      embeddable:false as const,
      tvUrl:`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(TV_NSE_ONLY_INDICES[clean])}`,
      reason:`TradingView external embed widgets block NSE indices (${clean}) due to exchange licensing.`,
    };
  }
  if(/\d{2,}(CE|PE|FUT)$/.test(clean)){
    return {
      embeddable:false as const,
      tvUrl:`https://www.tradingview.com/chart/?symbol=${encodeURIComponent('NSE:'+clean)}`,
      reason:`F&O derivatives contracts (${clean}) are not available in TradingView public embeds.`,
    };
  }
  const embedSymbol=TV_BSE_OVERRIDES[clean]||`BSE:${clean.replace(/&/g,'_')}`;
  return {
    embeddable:true as const,
    embedSymbol,
    tvUrl:`https://www.tradingview.com/chart/?symbol=${encodeURIComponent('NSE:'+clean.replace(/&/g,'_'))}`,
  };
}

export function TradingViewWidget({symbol,intervalRange='1D',height=420,onSwitchBroker}:{symbol:string;exchange?:string;intervalRange?:string;height?:number;onSwitchBroker?:()=>void}){
  const containerRef=useRef<HTMLDivElement>(null);
  const theme=useThemeMode();
  const target=resolveTradingViewTarget(symbol);
  // BSE_EOD feeds in TradingView embeds only support D, W, M intervals.
  const tvInterval=intervalRange==='1W'?'W':'D';

  useEffect(()=>{
    if(!target.embeddable) return;
    const root=containerRef.current;
    if(!root) return;
    root.innerHTML='';
    const widget=document.createElement('div');
    widget.className='tradingview-widget-container__widget';
    widget.style.height='100%';
    widget.style.width='100%';
    const script=document.createElement('script');
    script.type='text/javascript';
    script.src='https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async=true;
    script.textContent=JSON.stringify({
      autosize:true,
      symbol:target.embedSymbol,
      interval:tvInterval,
      timezone:'Asia/Kolkata',
      theme,
      style:'1',
      locale:'en',
      allow_symbol_change:true,
      calendar:false,
      support_host:'https://www.tradingview.com',
    });
    root.appendChild(widget);
    root.appendChild(script);
    return()=>{root.innerHTML=''};
  },[target.embeddable,target.embedSymbol,tvInterval,theme]);

  if(!target.embeddable){
    return <div className="tv-blocked" style={{minHeight:Math.min(height,260)}}>
      <b>{symbol} cannot be embedded via TradingView Widget</b>
      <p className="muted">{target.reason} Use <b>Broker Live</b> for real-time NSE candles (1s to 1W + EMA/BB), or open the chart directly in a new tab:</p>
      <div className="row-end">
        {onSwitchBroker&&<button type="button" className="btn primary" onClick={onSwitchBroker}>Switch to Broker Live</button>}
        <a className="btn" href={target.tvUrl} target="_blank" rel="noopener noreferrer">Open on TradingView ↗</a>
        <a className="btn nse-chart-btn" href="https://charting.nseindia.in/" target="_blank" rel="noopener noreferrer">Open NSE Chart ↗</a>
      </div>
    </div>;
  }

  return <div className="tv-wrap" style={{height}}>
    <div ref={containerRef} className="tradingview-widget-container" style={{height:'100%',width:'100%'}}/>
  </div>;
}

/* horizontal range marker (e.g. 52-week low → high) */
export function RangeBar({low,high,value,label}:{low:number;high:number;value:number;label?:string}){
  const p=Math.max(0,Math.min(100,(value-low)/((high-low)||1)*100));
  return <div className="rangebar"><div className="rb-top"><span>{num(low)}</span>{label&&<small>{label}</small>}<span>{num(high)}</span></div><div className="rb-track"><i style={{left:`${p}%`}}/></div></div>;
}
