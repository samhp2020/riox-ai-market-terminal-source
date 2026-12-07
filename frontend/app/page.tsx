'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {API,useApi,useLiveMarkets,num,pct,dir,inr,signed} from './lib';
import {Command,Markets,Options,IndexBreadth,MarketFlow,WeightCharts} from './tabs1';
import {News,PreMarket,AIBrain,Portfolio,Screener,Companies,Economy} from './tabs2';
import {GlobalMarkets,Sectors,Macro,Watchlists,Alerts,Research,StockIntel,Heatmap,Correlation,Strategies,EconCalendar,FiiDii} from './tabs3';
import {TechnicalAnalysis,TechnicalAlertMonitor} from './technical';
import {CreditBadge,AboutModal,CREDIT} from './credits';

const TABS=['Command','Market flow','Index breadth','Weight Charts','Markets','Technical Analysis','Heatmap','Pre-market','Global','Sectors','News','Options','Strategies','AI brain','Macro','Calendar','Economy','FII/DII','Companies','Screeners','Analysis','Stock Intel','Correlation','Watchlists','Alerts','Portfolio'] as const;
type Tab=typeof TABS[number];

/* ---------- Kite setup ---------- */
function Setup({close,done}:{close:()=>void;done:()=>void}){
  const [k,setK]=useState(''),[s,setS]=useState(''),[msg,setMsg]=useState(''),[ok,setOk]=useState(false);
  const save=async()=>{
    if(!k||!s) return setMsg('Enter both the API key and the API secret.');
    try{
      const r=await(await fetch(`${API}/api/kite/config`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:k.trim(),api_secret:s.trim()})})).json();
      if(r.saved){setOk(true);setMsg('Saved on this computer. Now click Connect Kite to log in.');setK('');setS('');done()}else setMsg(r.error||'Could not save.');
    }catch{setMsg('Backend is not reachable on localhost:8000.')}
  };
  return <div className="modal" onClick={close}><div className="modalbox" onClick={e=>e.stopPropagation()}>
    <h2>Set up Kite Connect</h2>
    <p>Your keys are stored only in <code>backend/.env</code> on this computer.</p>
    <ol className="steps"><li>Open your app on <b>developers.kite.trade</b>.</li><li>Set the <b>Redirect URL</b> to <code>http://localhost:8000/api/kite/callback</code></li><li>Paste the API key and secret below.</li></ol>
    <input className="input" placeholder="API key" value={k} onChange={e=>setK(e.target.value)}/>
    <input className="input" placeholder="API secret" type="password" value={s} onChange={e=>setS(e.target.value)}/>
    {msg&&<div className={ok?'note':'problem'}>{msg}</div>}
    <div className="row-end"><button className="btn" onClick={close}>Close</button><button className="btn primary" onClick={save}>Save keys</button></div>
  </div></div>;
}

/* ---------- Floating AI market assistant ---------- */
function FloatingAI(){
  const [open,setOpen]=useState(false),[refresh,setRefresh]=useState(0),[input,setInput]=useState(''),[sending,setSending]=useState(false),[listening,setListening]=useState(false),[speaking,setSpeaking]=useState(false),[autoSpeak,setAutoSpeak]=useState(true),[handsFree,setHandsFree]=useState(false),[wakeState,setWakeState]=useState<'off'|'waiting'|'command'>('off'),[error,setError]=useState('');
  const [messages,setMessages]=useState<{role:'user'|'assistant';content:string}[]>([]);
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const {data:brain}=useApi(open?`/api/ai/brain${refresh?`?refresh=${refresh}`:''}`:null,60000);
  const recognitionRef=useRef<any>(null);
  const chatRef=useRef<HTMLDivElement>(null);
  const speakSeqRef=useRef(0);
  const autoSpeakTimerRef=useRef<any>(null);
  const handsFreeRef=useRef(false);
  const commandTimerRef=useRef<any>(null);
  const conversationModeRef=useRef(false);

  useEffect(()=>{handsFreeRef.current=handsFree},[handsFree]);
  useEffect(()=>()=>{
    handsFreeRef.current=false;
    try{recognitionRef.current?.stop()}catch{}
    try{audioRef.current?.pause()}catch{}
    if(autoSpeakTimerRef.current) clearTimeout(autoSpeakTimerRef.current);
    if(commandTimerRef.current) clearTimeout(commandTimerRef.current);
    window.speechSynthesis?.cancel();
  },[]);
  useEffect(()=>{if(chatRef.current) chatRef.current.scrollTop=chatRef.current.scrollHeight},[messages,sending]);

  const stopVoiceOutput=()=>{
    speakSeqRef.current+=1;
    if(autoSpeakTimerRef.current) {clearTimeout(autoSpeakTimerRef.current);autoSpeakTimerRef.current=null;}
    try{window.speechSynthesis?.cancel()}catch{}
    if(audioRef.current){try{audioRef.current.pause();audioRef.current.currentTime=0}catch{};audioRef.current=null;}
    setSpeaking(false);
  };

  const speak=async(text:string, restartHandsFree=true)=>{
    const clean=text.replace(/^\s*#{1,6}\s*/gm,'').replace(/[`*_~]/g,'').replace(/^\s*>\s?/gm,'').trim();
    if(!clean) return;
    const seq=++speakSeqRef.current;
    try{
      // Never let an older browser/Gemini voice overlap this one.
      try{window.speechSynthesis?.cancel()}catch{}
      if(audioRef.current){try{audioRef.current.pause();audioRef.current.currentTime=0}catch{};audioRef.current=null;}
      setSpeaking(true);setError('');
      const r=await fetch(`${API}/api/ai/tts`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:clean})});
      const ct=r.headers.get('content-type')||'';
      if(!r.ok || !ct.includes('audio/')){
        let msg='Gemini natural voice unavailable.';
        try{const j=await r.json();msg=j.error||msg}catch{}
        throw new Error(msg);
      }
      const blob=await r.blob();
      if(seq!==speakSeqRef.current) return;
      const url=URL.createObjectURL(blob);
      const audio=new Audio(url);audioRef.current=audio;
      audio.onended=()=>{
        setSpeaking(false);URL.revokeObjectURL(url);if(audioRef.current===audio)audioRef.current=null;
        if(restartHandsFree && handsFreeRef.current) setTimeout(()=>{ conversationModeRef.current=true; startConversationCapture(); },250);
      };
      audio.onerror=()=>{
        setSpeaking(false);URL.revokeObjectURL(url);if(audioRef.current===audio)audioRef.current=null;setError('Natural voice playback failed.');
        if(restartHandsFree && handsFreeRef.current) setTimeout(()=>{ conversationModeRef.current=false; startWakeListening(); },350);
      };
      await audio.play();
    }catch(e:any){
      if(seq!==speakSeqRef.current) return;
      setSpeaking(false);
      // Intentionally NO browser SpeechSynthesis fallback: it was causing the old voice to overlap the natural Gemini voice.
      setError(e?.message||'Natural voice output failed.');
      if(restartHandsFree && handsFreeRef.current) setTimeout(()=>{ conversationModeRef.current=false; startWakeListening(); },350);
    }
  };

  const stopRecognition=()=>{
    try{recognitionRef.current?.stop()}catch{}
    recognitionRef.current=null;
    if(commandTimerRef.current){clearTimeout(commandTimerRef.current);commandTimerRef.current=null;}
    setListening(false);
    if(handsFreeRef.current) setWakeState('waiting'); else setWakeState('off');
  };

  const startCommandCapture=()=>{
    const SR=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SR) return setError('Voice input is not supported in this browser. Chrome/Edge recommended.');
    try{
      try{recognitionRef.current?.stop()}catch{}
      const r=new SR();recognitionRef.current=r;
      r.lang='en-IN';r.interimResults=true;r.continuous=false;setWakeState('command');setListening(true);setError('');
      let finalText='';
      r.onresult=(e:any)=>{
        let text='';
        for(let i=0;i<e.results.length;i++) text+=(e.results[i]?.[0]?.transcript||'')+' ';
        text=text.trim();
        if(text) setInput(text);
        if(e.results?.[e.results.length-1]?.isFinal){finalText=text;setListening(false);setTimeout(()=>ask(finalText),0)}
      };
      r.onerror=(e:any)=>{
        const code=e?.error||'';setListening(false);recognitionRef.current=null;
        if(code!=='aborted'&&code!=='no-speech') setError(`Voice input: ${code||'could not understand'}`);
        if(handsFreeRef.current && code!=='not-allowed') setTimeout(()=>startWakeListening(),350);
      };
      r.onend=()=>{
        setListening(false);if(recognitionRef.current===r) recognitionRef.current=null;
        if(handsFreeRef.current && !finalText && !sending && !speaking) setTimeout(()=>startWakeListening(),300);
      };
      r.start();
      commandTimerRef.current=setTimeout(()=>{try{r.stop()}catch{}},9000);
    }catch(e:any){setListening(false);setWakeState(handsFreeRef.current?'waiting':'off');setError(e?.message||'Could not start microphone.')}
  };

  const startConversationCapture=()=>{
    if(!handsFreeRef.current || speaking || sending) return;
    const SR=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SR) return;
    try{
      try{recognitionRef.current?.stop()}catch{}
      const r=new SR();recognitionRef.current=r;
      r.lang='en-IN';r.interimResults=true;r.continuous=false;setWakeState('command');setListening(true);setError('');
      conversationModeRef.current=true;
      let finalText='';
      r.onresult=(e:any)=>{
        let text='';
        for(let i=0;i<e.results.length;i++) text+=(e.results[i]?.[0]?.transcript||'')+' ';
        text=text.trim();
        if(text) setInput(text);
        if(e.results?.[e.results.length-1]?.isFinal){
          finalText=text;setListening(false);
          if(finalText) setTimeout(()=>ask(finalText),0);
        }
      };
      r.onerror=(e:any)=>{
        const code=e?.error||'';setListening(false);if(recognitionRef.current===r)recognitionRef.current=null;
        if(code!=='aborted'&&code!=='no-speech') setError(`Voice input: ${code||'could not understand'}`);
        if(handsFreeRef.current && !speaking && !sending){
          conversationModeRef.current=false;
          setTimeout(()=>startWakeListening(),350);
        }
      };
      r.onend=()=>{
        setListening(false);if(recognitionRef.current===r) recognitionRef.current=null;
        if(handsFreeRef.current && !finalText && !speaking && !sending){
          conversationModeRef.current=false;
          setTimeout(()=>startWakeListening(),300);
        }
      };
      r.start();
      commandTimerRef.current=setTimeout(()=>{
        try{r.stop()}catch{}
        conversationModeRef.current=false;
      },10000);
    }catch(e:any){
      setListening(false);conversationModeRef.current=false;setWakeState('waiting');
      if(handsFreeRef.current) setTimeout(()=>startWakeListening(),350);
    }
  };

  const startWakeListening=()=>{
    if(!handsFreeRef.current || speaking || sending) return;
    const SR=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SR){setError('Hands-free Rio needs Chrome/Edge Speech Recognition.');setHandsFree(false);return}
    try{
      try{recognitionRef.current?.stop()}catch{}
      const r=new SR();recognitionRef.current=r;
      r.lang='en-IN';r.interimResults=true;r.continuous=true;setWakeState('waiting');setListening(true);setError('');
      let handled=false;
      r.onresult=(e:any)=>{
        let transcript='';
        for(let i=0;i<e.results.length;i++) transcript+=(e.results[i]?.[0]?.transcript||'')+' ';
        transcript=transcript.trim();
        const m=transcript.match(/(?:hey\s+)?rio\b[\s,.:;-]*(.*)$/i) || transcript.match(/रियो\s*(.*)$/i);
        if(!m || handled) return;
        handled=true;
        const command=(m[1]||'').trim();
        try{r.stop()}catch{}
        recognitionRef.current=null;setListening(false);setWakeState('command');
        if(command){setInput(command);setTimeout(()=>ask(command),0)}else{
          // Wake detected: immediately open the command listener without speaking a wake acknowledgement.
          setTimeout(()=>startCommandCapture(),120);
        }
      };
      r.onerror=(e:any)=>{
        const code=e?.error||'';setListening(false);if(recognitionRef.current===r)recognitionRef.current=null;
        if(code==='not-allowed'||code==='service-not-allowed'){setError('Microphone permission blocked. Allow microphone access for localhost.');setHandsFree(false);return}
        // Chrome commonly reports "aborted" while restarting a continuous recognizer. Do not show it as an error.
        if(code!=='aborted'&&code!=='no-speech') setError(`Rio voice: ${code}`);
        if(handsFreeRef.current && !speaking && !sending) setTimeout(()=>startWakeListening(),500);
      };
      r.onend=()=>{
        setListening(false);if(recognitionRef.current===r) recognitionRef.current=null;
        if(handsFreeRef.current && !handled && !speaking && !sending) setTimeout(()=>startWakeListening(),450);
      };
      r.start();
    }catch(e:any){setListening(false);setWakeState('waiting');setError(e?.message||'Could not start Rio hands-free listening.')}
  };

  const toggleHandsFree=()=>{
    if(handsFree){
      handsFreeRef.current=false;setHandsFree(false);setWakeState('off');stopRecognition();return;
    }
    setHandsFree(true);handsFreeRef.current=true;setAutoSpeak(true);setError('');setTimeout(()=>startWakeListening(),80);
  };

  const startVoice=()=>{
    if(handsFree){toggleHandsFree();return}
    const SR=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SR) return setError('Voice input is not supported in this browser. Chrome/Edge recommended.');
    try{
      if(listening){stopRecognition();return}
      const r=new SR();recognitionRef.current=r;r.lang='en-IN';r.interimResults=true;r.continuous=false;
      r.onstart=()=>{setListening(true);setWakeState('command');setError('')};
      r.onresult=(e:any)=>{let text='';for(let i=0;i<e.results.length;i++) text+=(e.results[i]?.[0]?.transcript||'')+' ';text=text.trim();if(text)setInput(text);if(e.results?.[e.results.length-1]?.isFinal){setListening(false);setTimeout(()=>ask(text),0)}};
      r.onerror=(e:any)=>{setListening(false);if(e?.error!=='aborted'&&e?.error!=='no-speech')setError(`Voice input: ${e?.error||'could not understand'}`)};
      r.onend=()=>{setListening(false);if(recognitionRef.current===r)recognitionRef.current=null};r.start();
    }catch(e:any){setListening(false);setError(e?.message||'Could not start microphone.')}
  };

  const ask=async(text?:string)=>{
    const msg=(text??input).trim();if(!msg||sending)return;
    stopRecognition();
    const history=messages.slice(-8);const next=[...messages,{role:'user' as const,content:msg}];
    setMessages(next);setInput('');setSending(true);setError('');
    try{
      const r=await fetch(`${API}/api/ai/chat`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:msg,history})});
      const j=await r.json();if(!r.ok||j.error)throw new Error(j.error||`AI request failed (${r.status})`);
      const answer=j.text||'No response.';setMessages([...next,{role:'assistant',content:answer}]);
      if(autoSpeak||handsFreeRef.current){if(autoSpeakTimerRef.current)clearTimeout(autoSpeakTimerRef.current);autoSpeakTimerRef.current=setTimeout(()=>{autoSpeakTimerRef.current=null;speak(answer,true)},30)}
    }catch(e:any){setError(e?.message||'AI chat request failed.');if(handsFreeRef.current)setTimeout(()=>startWakeListening(),350)}
    finally{setSending(false)}
  };

  const briefing=brain?.llm_analysis?.text||'';
  const wakeLabel=handsFree?(speaking?'Rio speaking':wakeState==='command'?'Rio listening for command':'Rio hands-free ON'):'Hands-free off';
  return <>
    <button className={`ai-float ${open?'open':''} ${handsFree?'hands-free':''}`} onClick={()=>setOpen(x=>!x)} aria-label="Open personal AI market assistant" title="Personal AI Market Assistant">
      <span className="ai-float-orb">✦</span><span className="ai-float-label">AI</span>{handsFree&&<i className="rio-dot"/>}{brain?.llm_analysis&&!handsFree&&<i/>}
    </button>
    {open&&<aside className="ai-drawer" aria-label="Personal AI Market Assistant">
      <div className="ai-drawer-head">
        <div><b>✦ Personal AI · Rio</b><small>Gemini natural voice · OpenRouter backup</small></div>
        <div className="ai-drawer-actions"><button className="icon-btn" onClick={()=>setRefresh(Date.now())} title="Refresh briefing">↻</button><button className="icon-btn" onClick={()=>setOpen(false)} title="Close">×</button></div>
      </div>
      <div className="ai-drawer-scroll">
        <section className="ai-brief-card">
          <div className="ai-section-title"><b>Market briefing</b><span>{brain?.llm_analysis?.source||'waiting'}</span></div>
          {brain?.llm_analysis?<><div className="ai-brief-text">{briefing}</div><div className="ai-brief-actions"><button className="btn" onClick={()=>speak(briefing)} disabled={speaking}>{speaking?'Speaking…':'🔊 Speak'}</button><small>Latest terminal snapshot</small></div></>:<div className="ai-muted">{brain?.llm_error||'Briefing load ho raha hai…'}</div>}
        </section>
        <section className="ai-chat-card">
          <div className="ai-section-title"><b>Ask your market AI</b><span>{wakeLabel}</span></div>
          <div className="ai-chat-scroll" ref={chatRef}>
            {!messages.length&&<div className="ai-chat-welcome">Bhai, NIFTY, options, OI, PCR, VIX, sectors ya kisi bhi market move ke baare me poochho. Current selected-broker market data automatically context me jayega.</div>}
            {messages.map((m,i)=><div key={i} className={`ai-dmsg ${m.role}`}><span className="ai-drole">{m.role==='user'?'You':'AI Brain'}</span><div className="ai-dbubble">{m.content}</div>{m.role==='assistant'&&<button className="ai-speak" onClick={()=>speak(m.content)} title="Speak this answer">🔊</button>}</div>)}
            {sending&&<div className="ai-dmsg assistant"><span className="ai-drole">AI Brain</span><div className="ai-dbubble">Market data dekh raha hoon…</div></div>}
          </div>
          <div className="ai-suggestions">{['NIFTY weak kyu hai?','PCR aur max pain samjhao','Key levels kya hain?'].map(x=><button key={x} className="ai-chip" onClick={()=>ask(x)} disabled={sending}>{x}</button>)}</div>
          {error&&<div className="ai-drawer-error">{error}</div>}
          <div className="ai-composer">
            <button className={`mic-btn ${listening?'listening':''} ${handsFree?'handsfree':''}`} onClick={startVoice} title={handsFree?'Turn off Rio hands-free':listening?'Stop listening':'Ask by voice'} aria-label={handsFree?'Turn off Rio hands-free':'Voice input'}>{handsFree?'RIO':listening?'■':'🎙️'}</button>
            <input className="input" value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask()}}} placeholder={handsFree?'Say “Rio” then ask…':'Bhai, market ke baare me poochho…'} disabled={sending}/>
            <button className="btn primary" onClick={()=>ask()} disabled={sending||!input.trim()}>Send</button>
          </div>
          <div className="handsfree-row"><button className={`handsfree-toggle ${handsFree?'on':''}`} onClick={toggleHandsFree}><span className="handsfree-icon">◉</span>{handsFree?'Rio hands-free ON':'Enable Rio hands-free'}</button><small>{handsFree?'Rio mode: ek baar Rio bolo, phir normal conversation continue karo. AI reply likhega aur khud natural voice me bolega.':'AI replies are spoken automatically · Hands-free ke liye Rio enable karo'}</small></div>
          <label className="auto-speak"><input type="checkbox" checked={autoSpeak} onChange={e=>setAutoSpeak(e.target.checked)}/> AI reply ko automatically likhkar aur natural voice me bolo</label>
        </section>
      </div>
    </aside>}
  </>;
}

/* ---------- Ctrl+K search ---------- */
function Palette({close,go,pick}:{close:()=>void;go:(t:Tab)=>void;pick:(s:string)=>void}){
  const [q,setQ]=useState(''),[dq,setDq]=useState(''),[i,setI]=useState(0),ref=useRef<HTMLInputElement>(null);
  useEffect(()=>{ref.current?.focus()},[]);
  useEffect(()=>{const t=setTimeout(()=>setDq(q),200);return()=>clearTimeout(t)},[q]);
  const inst=useApi(dq?`/api/market/instruments?q=${encodeURIComponent(dq)}&limit=10`:null);
  const results=useMemo(()=>{
    const fn=TABS.filter(t=>q&&t.toLowerCase().includes(q.toLowerCase())).map(t=>({kind:'tab' as const,label:t,sub:'Go to tab'}));
    const ins=(dq?inst.data?.results||[]:[]).map((r:any)=>({kind:'sym' as const,label:r.tradingsymbol,sub:`${r.name&&r.name!==r.tradingsymbol?r.name+' · ':''}${r.exchange} ${r.instrument_type||''}`}));
    return [...fn,...ins];
  },[q,dq,inst.data]);
  const run=(r:any)=>{if(!r)return;r.kind==='tab'?go(r.label):pick(r.label);close()};
  return <div className="modal top" onClick={close}><div className="palette" onClick={e=>e.stopPropagation()}>
    <input ref={ref} className="input" placeholder="Search a symbol, company or tab…" value={q} onChange={e=>{setQ(e.target.value);setI(0)}}
      onKeyDown={e=>{if(e.key==='Escape')close();if(e.key==='ArrowDown'){e.preventDefault();setI(x=>Math.min(x+1,results.length-1))}if(e.key==='ArrowUp'){e.preventDefault();setI(x=>Math.max(x-1,0))}if(e.key==='Enter')run(results[i])}}/>
    <div className="scroll">{results.map((r,n)=><button key={r.kind+r.label+n} className={`pick ${n===i?'sel':''}`} onClick={()=>run(r)}><b>{r.label}</b><small>{r.sub}</small></button>)}
      {q&&!results.length&&<div className="empty">{inst.loading?'Searching…':'Nothing found. Instruments load after you connect the selected broker.'}</div>}
      {!q&&<div className="empty">Type a stock, index or tab name. Use ↑ ↓ and Enter.</div>}</div>
  </div></div>;
}


/* ---------- Live positions strip (header) ---------- */
function PositionsStrip({open,goPortfolio}:{open:(s:string)=>void;goPortfolio:()=>void}){
  const {data:d}=useApi('/api/portfolio',2500);
  const live=useLiveMarkets();
  // Hooks must run in the same order on every render. Keep useMemo before any early return.
  const liveMap=useMemo(()=>{const m:Record<string,any>={};for(const x of live.items||[])m[String(x.symbol||'').toUpperCase()]=x;return m},[live.items]);
  const kd=d&&(d.mode==='LIVE'||d.mode==='PARTIAL')?d:null;
  if(!kd) return null;
  const pos=(d.positions||[]).filter((p:any)=>Number(p.quantity));
  if(!pos.length) return null;
  const rows=pos.map((p:any)=>{
    const sym=String(p.tradingsymbol||p.trading_symbol||'').toUpperCase();
    const livePx=liveMap[sym]?.value;
    const ltp=livePx!=null?Number(livePx):Number(p.last_price||0);
    const pnl=Number(p.pnl||0),avg=Number(p.average_price||0),qty=Math.abs(Number(p.quantity)||0);
    const pnlPct=avg&&qty?(pnl/(qty*avg))*100:0;
    return {...p,sym,ltp,pnl,pnlPct};
  });
  const total=Number(d.total_pnl||0);
  return <div className="pos-strip" title="KITE positions · broker-reported Portfolio P&L">
    <button className="pos-total pos-total-premium" onClick={goPortfolio}>
      <span className="pos-label-row"><small>KITE · PORTFOLIO P&L</small><i>LIVE</i></span>
      <b className={total>0?'up':total<0?'down':''}>{signed(total)}</b>
      <em>{pos.length} open position{pos.length===1?'':'s'}</em>
    </button>
    <div className="pos-list">{rows.slice(0,7).map((r:any)=><button key={r.sym+r.product} className="pos-chip" onClick={()=>open(r.sym)}><span className="pos-sym">{r.sym}</span><span className="pos-ltp">{num(r.ltp)}</span><span className={`pos-pnl ${r.pnl>0?'up':r.pnl<0?'down':''}`}>{signed(r.pnl)} <small>{pct(r.pnlPct)}</small></span></button>)}{rows.length>7&&<button className="pos-more" onClick={goPortfolio}>+{rows.length-7}</button>}</div>
  </div>;
}

export default function Home(){
  const [tab,setTab]=useState<Tab>('Command'),[symbol,setSymbol]=useState('NIFTY 50'),[setup,setSetup]=useState(false),[palette,setPalette]=useState(false),[about,setAbout]=useState(false);
  const [theme,setTheme]=useState<'dark'|'light'>('dark');
  useEffect(()=>{
    const saved=localStorage.getItem('amt_theme');
    if(saved==='light'||saved==='dark') setTheme(saved);
  },[]);
  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('amt_theme',theme);
  },[theme]);
  const st=useApi('/api/kite/status',3000);
  const live=useLiveMarkets();
  const s=st.data,down=!!st.error&&!s,streaming=!!s?.stream_connected;
  const open=(sym:string)=>{setSymbol(sym);setTab('Markets')};
  const connect=()=>location.assign(`${API}/api/kite/login`);
  useEffect(()=>{
    const openTab=(e:any)=>setTab(e.detail==='Technical Analysis'?'Technical Analysis':'Markets');
    window.addEventListener('amt-open-tab',openTab);
    return()=>window.removeEventListener('amt-open-tab',openTab);
  },[]);
  useEffect(()=>{
    const h=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(p=>!p)}};
    window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h);
  },[]);
  const body=()=>{switch(tab){
    case 'Command':return <Command open={open}/>;
    case 'Index breadth':return <IndexBreadth open={open}/>;
    case 'Weight Charts':return <WeightCharts open={open}/>;
    case 'Market flow':return <MarketFlow open={open}/>;
    case 'Markets':return <Markets symbol={symbol} open={open}/>;
    case 'Technical Analysis':return <TechnicalAnalysis symbol={symbol} open={open}/>;
    case 'Heatmap':return <Heatmap open={open}/>;
    case 'Pre-market':return <PreMarket/>;
    case 'Global':return <GlobalMarkets/>;
    case 'Sectors':return <Sectors open={open}/>;
    case 'News':return <News/>;
    case 'Options':return <Options/>;
    case 'Strategies':return <Strategies/>;
    case 'AI brain':return <AIBrain/>;
    case 'Macro':return <Macro/>;
    case 'Calendar':return <EconCalendar/>;
    case 'Economy':return <Economy/>;
    case 'FII/DII':return <FiiDii/>;
    case 'Companies':return <Companies open={open}/>;
    case 'Screeners':return <Screener open={open}/>;
    case 'Analysis':return <Research symbol={symbol} open={open}/>;
    case 'Stock Intel':return <StockIntel symbol={symbol} open={open}/>;
    case 'Correlation':return <Correlation/>;
    case 'Watchlists':return <Watchlists open={open}/>;
    case 'Alerts':return <Alerts/>;
    case 'Portfolio':return <Portfolio connect={connect}/>;
  }};
  useEffect(()=>{if(!about)return;const h=(e:KeyboardEvent)=>{if(e.key==='Escape')setAbout(false)};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[about]);
  const status=down?{c:'bad',t:'Backend offline'}:(streaming?{c:'ok',t:'Kite live'}:s?.needs_login?{c:'warn',t:'Kite session expired'}:{c:'warn',t:'Kite not connected'});
  return <main>
    <header>
      <div className="brand">RIO<span>X</span> TERMINAL</div>
      <button className="btn about-btn" onClick={()=>setAbout(true)} title={`About ${CREDIT.name}`} aria-label={`About ${CREDIT.name}`}>ⓘ ABOUT</button>
      <button className="search" onClick={()=>setPalette(true)}><span>Search symbol, company or tab…</span><kbd>Ctrl K</kbd></button>
      <PositionsStrip open={open} goPortfolio={()=>setTab('Portfolio')}/>
      <div className="head-right">
        <button className="btn ghost theme-toggle" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')} title={`Switch to ${theme==='dark'?'light':'dark'} mode`} aria-label={`Switch to ${theme==='dark'?'light':'dark'} mode`}>
          {theme==='dark'?'☀ LIGHT':'☾ DARK'}
        </button>
        {s?.session&&<span className={`session ${s.session==='OPEN'?'ok':''}`}>{s.session.toLowerCase().replace(/^./,(c:string)=>c.toUpperCase())}</span>}
        <span className={`dot ${status.c}`}>{status.t}</span>
        {!down&&!(s?.connected||s?.stream_connected)&&<button className="btn primary" onClick={s?.configured?connect:()=>setSetup(true)}>{s?.configured?'Connect Kite':'Set up Kite'}</button>}
        {!down&&(s?.connected||s?.stream_connected)&&<button className="btn danger" onClick={async()=>{try{await fetch(`${API}/api/broker/logout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({broker:'kite'})});st.reload();}catch{}}} title="Disconnect Kite">LOGOUT</button>}
        {!down&&<button className="btn ghost broker-btn" onClick={()=>setSetup(true)} title="Configure Kite API keys">
          <span className={!!s?.stream_connected?'broker-dot live':''}>K</span> KITE
        </button>}
      </div>
    </header>
    {down&&<div className="banner">The backend is not running. Start it with <code>START_RIOX_TERMINAL.bat</code> (or <code>uvicorn app.main:app --port 8000</code> inside <code>backend</code>). This page reconnects automatically.</div>}
    {s?.error&&!streaming&&!down&&<div className="banner warn">{s.needs_login?'Your Kite session has expired (Kite tokens last one day). Click Connect Kite to log in again.':`Kite message: ${s.error}`}</div>}
    <div className="ticker" aria-label="Live indices">
      {(()=>{
        const indices=(live.items||[]).filter((x:any)=>String(x.kind||'').toUpperCase()==='INDEX');
        return indices.length?indices.map((x:any)=><button key={x.symbol} className="tick" onClick={()=>open(x.symbol)}><small>{x.symbol}</small><b>{num(x.value)}</b><span className={`chg ${dir(x.change)}`}>{x.change_abs!=null?signed(x.change_abs):'—'} <small>({pct(x.change)})</small></span></button>)
          :<span className="tick-empty">{streaming?'Waiting for index ticks…':'Live indices appear here once Kite is connected. No placeholder values are shown.'}</span>;
      })()}
    </div>
    <nav>{TABS.map(t=><button key={t} className={t===tab?'active':''} onClick={()=>setTab(t)}>{t}</button>)}</nav>
    <div className="content">{body()}</div>
    <footer><span>RIOX TERMINAL v3.5.34 · BLOOMBERG-STYLE LAYOUT</span><span>Kite market + account data · personal use only · analysis ≠ advice</span><CreditBadge onAbout={()=>setAbout(true)}/></footer>
    {setup&&<Setup close={()=>setSetup(false)} done={()=>st.reload()}/>}
    {about&&<AboutModal close={()=>setAbout(false)}/>}
    {palette&&<Palette close={()=>setPalette(false)} go={t=>setTab(t)} pick={open}/>}
    <FloatingAI/>
    <TechnicalAlertMonitor/>
  </main>;
}
