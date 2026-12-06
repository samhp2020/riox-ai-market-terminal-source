'use client';
import {useCallback,useEffect,useRef,useState,ReactNode} from 'react';

export const API=typeof window!=='undefined'?`http://${window.location.hostname}:8000`:'http://localhost:8000';
export const WS=typeof window!=='undefined'?`ws://${window.location.hostname}:8000/ws/markets`:'ws://localhost:8000/ws/markets';

/* ---------- formatting ---------- */
export const num=(n:any,d=2)=>n==null||n===''||isNaN(Number(n))?'—':Number(n).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
export const int=(n:any)=>num(n,0);
export const pct=(n:any,d=2)=>n==null||isNaN(Number(n))?'—':`${Number(n)>0?'+':''}${Number(n).toFixed(d)}%`;
export const signed=(n:any,d=2)=>n==null||isNaN(Number(n))?'—':`${Number(n)>0?'+':Number(n)<0?'−':''}${Math.abs(Number(n)).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d})}`;
export const inr=(n:any,d=0)=>n==null||isNaN(Number(n))?'—':`${Number(n)<0?'−':''}₹${Math.abs(Number(n)).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d})}`;
export const compact=(n:any)=>{const v=Number(n);if(n==null||isNaN(v))return '—';const a=Math.abs(v);return a>=1e7?`${(v/1e7).toFixed(2)} Cr`:a>=1e5?`${(v/1e5).toFixed(2)} L`:a>=1e3?`${(v/1e3).toFixed(1)}K`:v.toFixed(0)};
export const dir=(n:any)=>Number(n)>0?'up':Number(n)<0?'down':'flat';
export const ago=(m:any)=>m==null?'':m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.round(m/60)} h ago`:`${Math.round(m/1440)} d ago`;

/* ---------- data hooks ---------- */
export function useApi<T=any>(path:string|null,every=0){
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const seq=useRef(0);
  const load=useCallback(async()=>{
    if(!path) return;
    const my=++seq.current;
    try{
      const r=await fetch(API+path);
      if(!r.ok) throw new Error(`Backend returned HTTP ${r.status} for ${path.split('?')[0]}`);
      const j=await r.json();
      if(my===seq.current){setData(j);setError('')}
    }catch(e:any){
      if(my===seq.current) setError(e?.message==='Failed to fetch'?'Backend is not reachable at this PC address on port 8000. Check that RioX is running and the devices are on the same LAN.':(e?.message||'Request failed'));
    }finally{ if(my===seq.current) setLoading(false) }
  },[path]);
  useEffect(()=>{
    setLoading(true); load();
    if(!every) return;
    const id=setInterval(()=>{ if(!document.hidden) load() },every);
    return()=>clearInterval(id);
  },[load,every]);
  return {data,error,loading,reload:load};
}

export function useLiveMarkets(){
  const [state,setState]=useState<{items:any[];mode:string;session:string;connected:boolean}>({items:[],mode:'WAITING',session:'',connected:false});
  useEffect(()=>{
    let ws:WebSocket|null=null,stop=false,timer:any;
    const open=()=>{
      try{ ws=new WebSocket(WS) }catch{ timer=setTimeout(open,3000); return }
      ws.onmessage=e=>{try{const d=JSON.parse(e.data);setState({items:d.items||[],mode:d.mode,session:d.session,connected:true})}catch{}};
      ws.onclose=()=>{setState(s=>({...s,connected:false}));if(!stop)timer=setTimeout(open,2500)};
      ws.onerror=()=>ws?.close();
    };
    open();
    return()=>{stop=true;clearTimeout(timer);ws?.close()};
  },[]);
  return state;
}

/* ---------- small UI atoms ---------- */
export function Panel({title,right,children,className=''}:{title?:string;right?:ReactNode;children:ReactNode;className?:string}){
  return <section className={`panel ${className}`}>{title&&<div className="panel-head"><h2>{title}</h2>{right!=null&&<span className="panel-right">{right}</span>}</div>}{children}</section>;
}
export function Badge({mode}:{mode?:string}){
  const m=(mode||'—').toUpperCase();
  const tone=m==='LIVE'?'ok':m==='PARTIAL'||m==='WAITING'||m==='LOADING'?'warn':m==='PRIMARY'?'info':'bad';
  return <span className={`badge ${tone}`}>{m}</span>;
}
export function Chg({v,d=2}:{v:any;d?:number}){return <span className={`chg ${dir(v)}`}>{pct(v,d)}</span>}
export function Empty({children}:{children:ReactNode}){return <div className="empty">{children}</div>}
export function Problem({error,hint}:{error?:string|null;hint?:ReactNode}){
  if(!error) return null;
  return <div className="problem"><b>Something needs attention</b><span>{error}</span>{hint&&<small>{hint}</small>}</div>;
}
export function Stat({label,value,sub,tone}:{label:string;value:ReactNode;sub?:ReactNode;tone?:string}){
  return <div className="stat"><small>{label}</small><b className={tone||''}>{value}</b>{sub!=null&&<em>{sub}</em>}</div>;
}
export function Kv({k,v}:{k:string;v:ReactNode}){return <div className="kv"><span>{k}</span><b>{v}</b></div>}
export function Loading({what}:{what?:string}){return <div className="empty">Loading {what||'data'}…</div>}
