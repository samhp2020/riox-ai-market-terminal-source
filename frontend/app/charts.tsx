'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {num,compact} from './lib';

type C={date:string;open:number;high:number;low:number;close:number;volume?:number};

function aggregate(cs:C[],max:number):C[]{
  if(cs.length<=max) return cs;
  const g=Math.ceil(cs.length/max),out:C[]=[];
  for(let i=0;i<cs.length;i+=g){
    const s=cs.slice(i,i+g);
    out.push({date:s[0].date,open:s[0].open,close:s[s.length-1].close,high:Math.max(...s.map(x=>x.high)),low:Math.min(...s.map(x=>x.low)),volume:s.reduce((a,x)=>a+(x.volume||0),0)});
  }
  return out;
}
const label=(d:string,intraday:boolean)=>{
  const t=new Date(d); if(isNaN(+t)) return d.slice(0,10);
  return intraday?t.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:false}):t.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'});
};

export function CandleChart({candles,intraday,height=340,livePrice}:{candles:any[];intraday:boolean;height?:number;livePrice?:number|null}){
  const box=useRef<HTMLDivElement>(null);
  const [w,setW]=useState(800);
  const [hover,setHover]=useState<number|null>(null);
  useEffect(()=>{
    if(!box.current) return;
    const ro=new ResizeObserver(e=>setW(Math.max(300,e[0].contentRect.width)));
    ro.observe(box.current); return()=>ro.disconnect();
  },[]);
  const data=useMemo(()=>aggregate((candles||[]).map(c=>({date:c.date,open:+c.open,high:+c.high,low:+c.low,close:+c.close,volume:+(c.volume||0)})),260),[candles]);
  if(!data.length) return <div ref={box} className="empty">No candles returned for this symbol and range. Intraday data is only available on trading days. Connect Kite and open Markets during session for live 1D candles.</div>;

  const lastClose=livePrice!=null&&!isNaN(Number(livePrice))?Number(livePrice):data[data.length-1].close;
  const L=8,R=64,T=8,B=22,volH=Math.round(height*0.18),plotH=height-T-B-volH-6;
  const lo=Math.min(...data.map(d=>d.low),lastClose),hi=Math.max(...data.map(d=>d.high),lastClose),pad=(hi-lo)*0.05||1;
  const y=(v:number)=>T+(hi+pad-v)/((hi-lo)+2*pad)*plotH;
  const maxV=Math.max(...data.map(d=>d.volume||0),1);
  const step=(w-L-R)/data.length,bw=Math.max(1,Math.min(14,step*0.7));
  const x=(i:number)=>L+i*step+step/2;
  const ticks=Array.from({length:5},(_,i)=>lo-pad+((hi-lo)+2*pad)*i/4);
  const xl=Array.from({length:5},(_,i)=>Math.min(data.length-1,Math.round(i*(data.length-1)/4)));
  const cur=data[hover??data.length-1],prev=data[(hover??data.length-1)-1];
  const displayClose=hover==null?lastClose:cur.close;
  const up=displayClose>=cur.open;
  return <div ref={box} className="chart">
    <div className="chart-read">
      <span>{label(cur.date,intraday)}</span>
      <span>O <b>{num(cur.open)}</b></span><span>H <b>{num(cur.high)}</b></span><span>L <b>{num(cur.low)}</b></span>
      <span>C <b className={up?'up':'down'}>{num(displayClose)}</b></span>
      {livePrice!=null&&hover==null&&<span className="badge ok" style={{marginLeft:4}}>LIVE</span>}
      {prev&&<span className={displayClose>=prev.close?'up':'down'}>{((displayClose/prev.close-1)*100).toFixed(2)}%</span>}
      <span>Vol <b>{compact(cur.volume)}</b></span>
    </div>
    <svg width={w} height={height} onMouseLeave={()=>setHover(null)} onMouseMove={e=>{const r=(e.currentTarget as SVGSVGElement).getBoundingClientRect();const i=Math.floor((e.clientX-r.left-L)/step);setHover(i>=0&&i<data.length?i:null)}}>
      {ticks.map((t,i)=><g key={i}><line x1={L} x2={w-R} y1={y(t)} y2={y(t)} className="grid"/><text x={w-R+6} y={y(t)+3} className="axis">{num(t,t>1000?0:2)}</text></g>)}
      {data.map((d,i)=>{const u=d.close>=d.open,c=u?'var(--up)':'var(--down)',top=y(Math.max(d.open,d.close)),h=Math.max(1,Math.abs(y(d.open)-y(d.close)));
        return <g key={i}><line x1={x(i)} x2={x(i)} y1={y(d.high)} y2={y(d.low)} stroke={c}/><rect x={x(i)-bw/2} y={top} width={bw} height={h} fill={c}/>
          <rect x={x(i)-bw/2} y={height-B-(d.volume||0)/maxV*volH} width={bw} height={(d.volume||0)/maxV*volH} fill={c} opacity={0.35}/></g>})}
      {xl.map((i,k)=><text key={k} x={x(i)} y={height-6} className="axis" textAnchor={k===0?'start':k===4?'end':'middle'}>{label(data[i].date,intraday)}</text>)}
      {hover!=null&&<line x1={x(hover)} x2={x(hover)} y1={T} y2={height-B} className="cross"/>}
      <line x1={L} x2={w-R} y1={y(lastClose)} y2={y(lastClose)} className={`last ${lastClose>=data[data.length-1].open?'up':'down'}`}/>
      <text x={w-R+6} y={y(lastClose)+3} className="axis" fill="var(--amber)">{num(lastClose)}</text>
    </svg>
  </div>;
}

/* horizontal range marker (e.g. 52-week low → high) */
export function RangeBar({low,high,value,label}:{low:number;high:number;value:number;label?:string}){
  const p=Math.max(0,Math.min(100,(value-low)/((high-low)||1)*100));
  return <div className="rangebar"><div className="rb-top"><span>{num(low)}</span>{label&&<small>{label}</small>}<span>{num(high)}</span></div><div className="rb-track"><i style={{left:`${p}%`}}/></div></div>;
}
