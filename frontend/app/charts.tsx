'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {num,compact} from './lib';

type RawCandle={date:string;open:number;high:number;low:number;close:number;volume?:number};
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

const fmtTickTime=(time:Time,intraday:boolean,showSeconds=false)=>{
  if(typeof time==='string') return time;
  if(typeof time==='number'){
    const dt=new Date(time*1000);
    if(!intraday) return dt.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short'});
    return showSeconds
      ? dt.toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
      : dt.toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false});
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

export function CandleChart({candles,intraday,height=360,livePrice,showSeconds=false}:{candles:any[];intraday:boolean;height?:number;livePrice?:number|null;showSeconds?:boolean}){
  const hostRef=useRef<HTMLDivElement>(null);
  const chartRef=useRef<IChartApi|null>(null);
  const candleSeriesRef=useRef<ISeriesApi<'Candlestick'>|null>(null);
  const volSeriesRef=useRef<ISeriesApi<'Histogram'>|null>(null);
  const barsRef=useRef<NormalizedBar[]>([]);
  const prevFitKeyRef=useRef<string>('');
  const intradayRef=useRef(intraday);
  const showSecondsRef=useRef(showSeconds);
  intradayRef.current=intraday;
  showSecondsRef.current=showSeconds;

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
        tickMarkFormatter:(time:Time)=>fmtTickTime(time,intradayRef.current,showSecondsRef.current),
      },
      localization:{
        timeFormatter:(time:Time)=>fmtTickTime(time,intradayRef.current,showSecondsRef.current),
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
    });
    vSeries.priceScale().applyOptions({scaleMargins:{top:0.8,bottom:0}});

    chartRef.current=chart;
    candleSeriesRef.current=cSeries;
    volSeriesRef.current=vSeries;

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

  // Push candle + volume series data, preserving user zoom during 5s live ticks
  useEffect(()=>{
    const chart=chartRef.current,cSeries=candleSeriesRef.current,vSeries=volSeriesRef.current;
    if(!chart||!cSeries||!vSeries) return;
    if(!bars.length){
      cSeries.setData([]);
      vSeries.setData([]);
      prevFitKeyRef.current='';
      return;
    }
    const pal=chartPalette(theme);
    cSeries.setData(bars.map(b=>({time:b.time,open:b.open,high:b.high,low:b.low,close:b.close})));
    vSeries.setData(bars.map(b=>({time:b.time,value:b.volume,color:b.close>=b.open?pal.volUp:pal.volDown})));
    const fitKey=`${intraday?(showSeconds?'S':'I'):'D'}:${String(bars[0].time)}:${bars[0].open}`;
    if(prevFitKeyRef.current!==fitKey){
      prevFitKeyRef.current=fitKey;
      chart.timeScale().fitContent();
    }
  },[bars,intraday,theme]);

  if(!bars.length){
    return <div className="empty">No candles returned for this symbol and range. Intraday data is only available on trading days. Connect your broker and open Markets during session for live 1D candles.</div>;
  }

  const activeIdx=hoverIdx!=null&&hoverIdx<bars.length?hoverIdx:bars.length-1;
  const cur=bars[activeIdx];
  const prev=activeIdx>0?bars[activeIdx-1]:null;
  const up=cur.close>=cur.open;

  return <div className="chart">
    <div className="chart-read">
      <span>{fmtReadoutTime(cur.date,intraday,showSeconds)}</span>
      <span>O <b>{num(cur.open)}</b></span>
      <span>H <b>{num(cur.high)}</b></span>
      <span>L <b>{num(cur.low)}</b></span>
      <span>C <b className={up?'up':'down'}>{num(cur.close)}</b></span>
      {livePrice!=null&&hoverIdx==null&&<span className="badge ok">LIVE</span>}
      {prev&&<span className={cur.close>=prev.close?'up':'down'}>{((cur.close/prev.close-1)*100).toFixed(2)}%</span>}
      <span>Vol <b>{compact(cur.volume)}</b></span>
      <button type="button" className="chart-fit-btn" onClick={()=>chartRef.current?.timeScale().fitContent()} title="Reset zoom & fit chart">Fit</button>
    </div>
    <div ref={hostRef} className="chart-canvas" style={{height}}/>
  </div>;
}

/* ---------- TradingView Embeddable Advanced Chart Widget ---------- */
const TV_SYMBOL_MAP:Record<string,string>={
  'NIFTY 50':'NSE:NIFTY',
  'NIFTY':'NSE:NIFTY',
  'NIFTY BANK':'NSE:BANKNIFTY',
  'BANKNIFTY':'NSE:BANKNIFTY',
  'NIFTY FIN SERVICE':'NSE:CNXFINANCE',
  'FINNIFTY':'NSE:CNXFINANCE',
  'NIFTY MIDCAP 100':'NSE:NIFTY_MIDCAP_100',
  'INDIA VIX':'NSE:INDIAVIX',
  'SENSEX':'BSE:SENSEX',
  'M&M':'NSE:M_M',
};

export function toTradingViewSymbol(symbol:string,exchange?:string):string{
  const clean=(symbol||'NIFTY 50').trim().toUpperCase();
  if(TV_SYMBOL_MAP[clean]) return TV_SYMBOL_MAP[clean];
  const ex=(exchange||'').toUpperCase().startsWith('BSE')?'BSE':'NSE';
  return `${ex}:${clean.replace(/&/g,'_')}`;
}

const TV_INTERVAL_MAP:Record<string,string>={
  '1s':'1S',
  '5s':'5S',
  '15s':'15S',
  '30s':'30S',
  '1m':'1',
  '3m':'3',
  '5m':'5',
  '15m':'15',
  '30m':'30',
  '1H':'60',
  '2H':'120',
  '4H':'240',
  '1D':'D',
  '1W':'W',
  '5D':'5',
  '1M':'30',
  '6M':'D',
  '1Y':'D',
  '5Y':'W',
};

export function TradingViewWidget({symbol,exchange,intervalRange='5D',height=420}:{symbol:string;exchange?:string;intervalRange?:string;height?:number}){
  const containerRef=useRef<HTMLDivElement>(null);
  const theme=useThemeMode();
  const tvSymbol=toTradingViewSymbol(symbol,exchange);
  const tvInterval=TV_INTERVAL_MAP[intervalRange]||'5';

  useEffect(()=>{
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
      symbol:tvSymbol,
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
  },[tvSymbol,tvInterval,theme]);

  return <div className="tv-wrap" style={{height}}>
    <div ref={containerRef} className="tradingview-widget-container" style={{height:'100%',width:'100%'}}/>
  </div>;
}

/* horizontal range marker (e.g. 52-week low → high) */
export function RangeBar({low,high,value,label}:{low:number;high:number;value:number;label?:string}){
  const p=Math.max(0,Math.min(100,(value-low)/((high-low)||1)*100));
  return <div className="rangebar"><div className="rb-top"><span>{num(low)}</span>{label&&<small>{label}</small>}<span>{num(high)}</span></div><div className="rb-track"><i style={{left:`${p}%`}}/></div></div>;
}
