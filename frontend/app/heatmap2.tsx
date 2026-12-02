'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {useApi,Badge,Problem} from './lib';
import {LOGOS} from './logoMap';

type Box={x:number;y:number;w:number;h:number};
type Item<T>={value:number;data:T};

/* Squarified treemap (Bruls, Huizing, van Wijk). */
function worst(row:number[],side:number){
  const s=row.reduce((a,b)=>a+b,0);
  return Math.max((side*side*Math.max(...row))/(s*s),(s*s)/(side*side*Math.min(...row)));
}
function squarify<T>(items:Item<T>[],x:number,y:number,w:number,h:number):(Box&{data:T})[]{
  const out:(Box&{data:T})[]=[];
  const arr=items.filter(i=>i.value>0).sort((a,b)=>b.value-a.value);
  const total=arr.reduce((a,b)=>a+b.value,0);
  if(!total||w<=0||h<=0) return out;
  const k=(w*h)/total;
  let rest=arr.map(i=>({it:i,a:i.value*k}));
  let cx=x,cy=y,cw=w,ch=h;
  while(rest.length){
    const side=Math.min(cw,ch);
    let row=[rest[0]];let i=1;
    while(i<rest.length){
      const cand=[...row,rest[i]];
      if(worst(cand.map(r=>r.a),side)<=worst(row.map(r=>r.a),side)){row=cand;i++}else break;
    }
    const sum=row.reduce((a,b)=>a+b.a,0);
    if(cw>=ch){
      const colW=sum/ch;let yy=cy;
      for(const r of row){const hh=r.a/colW;out.push({x:cx,y:yy,w:colW,h:hh,data:r.it.data});yy+=hh}
      cx+=colW;cw-=colW;
    }else{
      const rowH=sum/cw;let xx=cx;
      for(const r of row){const ww=r.a/rowH;out.push({x:xx,y:cy,w:ww,h:rowH,data:r.it.data});xx+=ww}
      cy+=rowH;ch-=rowH;
    }
    rest=rest.slice(row.length);
  }
  return out;
}

/* Colour scales, read from the two reference screenshots. */
const TV_STEPS=['#9b1c2a','#f23645','#f77c80','#c9c9c9','#42bd7f','#089950','#056636'];
const tvColor=(c:number|null|undefined)=>{
  if(c==null||isNaN(Number(c))) return '#9a9a9a';
  const v=Number(c);
  if(v<=-1.25) return TV_STEPS[0];
  if(v<=-0.75) return TV_STEPS[1];
  if(v<=-0.25) return TV_STEPS[2];
  if(v<0.25) return TV_STEPS[3];
  if(v<0.75) return TV_STEPS[4];
  if(v<1.25) return TV_STEPS[5];
  return TV_STEPS[6];
};
const NSE_LEGEND:[string,string][]=[['< -1','#a51520'],['-1','#d11322'],['-0.5','#f6454a'],['0.5','#11c777'],['1','#0fb36f'],['> 1','#0e8a5f']];
const nseColor=(c:number|null|undefined)=>{
  if(c==null||isNaN(Number(c))) return '#9a9a9a';
  const v=Number(c);
  if(v<-1) return '#a51520';
  if(v<-0.5) return '#d11322';
  if(v<0) return '#f6454a';
  if(v<0.5) return '#11c777';
  if(v<1) return '#0fb36f';
  return '#0e8a5f';
};

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const f2=(n:any)=>n==null||isNaN(Number(n))?'—':`${Number(n)>0?'+':''}${Number(n).toFixed(2)}%`;

type Cell={id:string;label:string;change:number|null;last:number|null;market_cap:number|null;size_source:string};
type Tile=Box&{c:Cell};
type Sector={name:string;avg:number|null;x:number;y:number;w:number;h:number;hdr:number;tiles:Tile[]};

export function TreeHeatmap({open}:{open:(s:string)=>void}){
  const [skin,setSkin]=useState<'tv'|'nse'>('tv');
  const [scope,setScope]=useState<'nifty50'|'niftybank'>('nifty50');
  const [size,setSize]=useState<'cap'|'equal'>('cap');
  const [group,setGroup]=useState<'sector'|'none'>('sector');
  const {data:d,error}=useApi<any>(`/api/heatmap_tree?scope=${scope}`,6000);
  const ref=useRef<HTMLDivElement>(null);
  const [W,setW]=useState(0);
  useEffect(()=>{
    const el=ref.current;if(!el) return;
    const ro=new ResizeObserver(()=>setW(el.clientWidth));
    ro.observe(el);setW(el.clientWidth);
    return()=>ro.disconnect();
  },[]);
  const H=W?clamp(Math.round(W*0.52),460,760):520;
  const color=skin==='tv'?tvColor:nseColor;

  const {sectors,estimated}=useMemo(()=>{
    if(!d?.groups?.length||!W) return {sectors:[] as Sector[],estimated:0};
    const src:any[]=(skin==='tv'&&d.groups_tv?.length)?d.groups_tv:d.groups;
    const all:Cell[]=src.flatMap((g:any)=>g.cells);
    const caps=all.map(c=>c.market_cap||0).filter(v=>v>0).sort((a,b)=>a-b);
    const med=caps.length?caps[Math.floor(caps.length/2)]:1;
    let estimated=0;
    const val=(c:Cell)=>{
      if(size==='equal') return 1;
      if(c.market_cap&&c.market_cap>0) return c.market_cap;
      estimated++;return med;
    };
    const groups:{name:string;avg:number|null;cells:Cell[]}[]=group==='none'
      ?[{name:'',avg:null,cells:all}]
      :src.map((g:any)=>({name:g.sector,avg:g.avg_change,cells:g.cells}));
    const sec=squarify(groups.map(g=>({value:g.cells.reduce((a,c)=>a+val(c),0),data:g})),0,0,W,H);
    const out:Sector[]=sec.map(s=>{
      const g=s.data;
      const gap=group==='none'?0:1.5;
      const x=s.x+gap,y=s.y+gap,w=Math.max(0,s.w-gap*2),h=Math.max(0,s.h-gap*2);
      const hdr=group==='none'||h<40||w<46?0:18;
      const inner=squarify(g.cells.map(c=>({value:val(c),data:c})),x,y+hdr,w,h-hdr);
      return {name:g.name,avg:g.avg,x,y,w,h,hdr,tiles:inner.map(t=>({x:t.x,y:t.y,w:t.w,h:t.h,c:t.data}))};
    });
    return {sectors:out,estimated};
  },[d,W,H,size,group,skin]);

  const idx=d?.index;
  const toolbarTV=<div className="hm2-bar tv">
    <div className="hm2-title">Stock Heatmap <i>▾</i></div>
    <div className="hm2-ctl">
      <label>Universe<select value={scope} onChange={e=>setScope(e.target.value as any)}><option value="nifty50">Nifty 50 Index</option><option value="niftybank">Nifty Bank Index</option></select></label>
      <label>Size<select value={size} onChange={e=>setSize(e.target.value as any)}><option value="cap">Market cap</option><option value="equal">Equal size</option></select></label>
      <label>Colour<select value="chg" onChange={()=>{}}><option value="chg">Change 1D, %</option></select></label>
      <label>Group<select value={group} onChange={e=>setGroup(e.target.value as any)}><option value="sector">Sector</option><option value="none">No grouping</option></select></label>
    </div>
  </div>;
  const toolbarNSE=<div className="hm2-bar nse">
    <div className="hm2-nse-left">
      <div className="hm2-title">Heat Map</div>
      <div className="hm2-idx">{scope==='nifty50'?'NIFTY 50':'NIFTY BANK'}</div>
      <div className="hm2-idxval">{idx?<><b>₹{Number(idx.value).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</b> <span className={Number(idx.change)>0?'up':Number(idx.change)<0?'dn':''}>{Number(idx.change)>0?'▲':Number(idx.change)<0?'▼':''} {idx.change_abs!=null?Math.abs(idx.change_abs).toFixed(2):''} ({f2(idx.change)})</span></>:<span className="hm2-muted">index value waiting for live feed</span>}</div>
    </div>
    <div className="hm2-pills">
      <button className={scope==='nifty50'?'on':''} onClick={()=>setScope('nifty50')}>Nifty 50</button>
      <button className={scope==='niftybank'?'on':''} onClick={()=>setScope('niftybank')}>Nifty Bank</button>
    </div>
  </div>;

  return <div className="hm2-wrap">
    <div className="hm2-top">
      <span className="hm2-eyebrow">TREEMAP HEATMAP · size by market cap · colour by 1-day change</span>
      <div className="hm2-seg"><button className={skin==='tv'?'on':''} onClick={()=>setSkin('tv')}>STYLE 1 · LOGOS</button><button className={skin==='nse'?'on':''} onClick={()=>setSkin('nse')}>STYLE 2 · CLASSIC</button></div>
      {d&&<Badge mode={d.mode}/>}
    </div>
    <Problem error={error}/>
    <div className={`hm2 ${skin}`}>
      {skin==='tv'?toolbarTV:toolbarNSE}
      {skin==='nse'&&<div className="hm2-legend-top">{NSE_LEGEND.map(([t,c])=><span key={t} style={{background:c}}>{t}</span>)}</div>}
      <div className="hm2-stage" ref={ref} style={{height:H}}>
        {!d&&!error&&<div className="hm2-msg">Loading heatmap…</div>}
        {d&&!d.groups?.length&&<div className="hm2-msg">{d.note||'No prices yet. Connect Kite for live ticks, or wait for the public fallback.'}</div>}
        {sectors.map(s=><div key={s.name||'all'}>
          {s.hdr>0&&<div className="hm2-sec" style={{left:s.x,top:s.y,width:s.w,height:s.hdr}}>{s.name}{skin==='tv'?' ›':''}</div>}
          {s.tiles.map(t=>{
            const {c}=t;const w=t.w,h=t.h,m=Math.min(w,h);
            const showLabel=w>=26&&h>=16,showChg=w>=34&&h>=32;
            const logo=skin==='tv'&&m>=70?LOGOS[c.id]:undefined;
            const fs=clamp(Math.min(h/5.2,w/(Math.max(3,c.label.length)*0.74),21),7,21);
            const ls=clamp(m*0.30,22,66);
            const cap=c.market_cap?`MCap ₹${(c.market_cap/1e7).toLocaleString('en-IN',{maximumFractionDigits:0})} Cr`:'MCap n/a (median size used)';
            return <button key={c.id} className="hm2-tile" onClick={()=>open(c.id)}
              title={`${c.id} · ${f2(c.change)} · ${c.last!=null?'₹'+Number(c.last).toLocaleString('en-IN'):'—'} · ${cap}`}
              style={{left:t.x+0.5,top:t.y+0.5,width:Math.max(0,w-1),height:Math.max(0,h-1),background:color(c.change),fontSize:fs}}>
              {logo&&<span className="hm2-logo" style={{width:ls,height:ls}}><img src={logo} alt="" onError={e=>{const el=(e.target as HTMLImageElement).parentElement;if(el) el.style.display='none'}}/></span>}
              {showLabel&&<b>{c.label}</b>}
              {showChg&&<em style={{fontSize:Math.max(6.5,Math.min(fs*0.95,w/6.6))}}>{f2(c.change)}</em>}
            </button>;
          })}
        </div>)}
      </div>
      {skin==='tv'&&<div className="hm2-legend-bottom"><div className="hm2-ticks">{['-1.5%','-1%','-0.5%','0%','0.5%','1%','1.5%'].map(t=><span key={t}>{t}</span>)}</div><div className="hm2-steps">{TV_STEPS.map(c=><i key={c} style={{background:c}}/>)}</div></div>}
    </div>
    <small className="hm2-note">{d?.note} {estimated>0&&size==='cap'?`${estimated} tile(s) use a median size because their market cap is not available yet. `:''}{d?.caps_loading?'Market caps are loading in the background; sizes will refine within a minute. ':''}Nifty 100 is not included (no verified constituent list in this project). Logos are trademarks of their owners, shown only to identify the stock. Information tool, not investment advice.</small>
  </div>;
}
