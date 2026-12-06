import os, re, json, html, threading, time, math, statistics, base64
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import quote as urlquote
from functools import lru_cache

import requests
from fastapi import FastAPI, Request, Body, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response
from dotenv import load_dotenv, set_key
try:
    import upstox_client
except Exception:
    upstox_client = None
try:
    from google.protobuf.json_format import MessageToDict
except Exception:
    MessageToDict = None

try:
    from kiteconnect import KiteConnect, KiteTicker
except Exception:
    KiteConnect = None
    KiteTicker = None

BASE = Path(__file__).resolve().parents[1]
ENV = BASE / '.env'
load_dotenv(ENV)

app = FastAPI(title='RioX Terminal', version='2.5.0')
# Allow local access plus private-LAN hostnames/IPs on the Next.js frontend port.
# The server is still intended for trusted private networks only (not internet exposure).
app.add_middleware(
    CORSMiddleware,
    allow_origins=['http://localhost:3000', 'http://127.0.0.1:3000'],
    allow_origin_regex=r'^https?://(localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-zA-Z0-9-]+)(:3000)$',
    allow_credentials=False,
    allow_methods=['*'],
    allow_headers=['*'],
)

# ---------------- state ----------------
lock = threading.RLock()
kite_client = None
kite_ticker = None
kite_access_token = os.getenv('KITE_ACCESS_TOKEN','').strip()
kite_connected = False
kite_all: dict[int, dict[str,Any]] = {}
kite_by_symbol: dict[str, dict[str,Any]] = {}
kite_subscribed: set[int] = set()
market_state: dict[int,dict[str,Any]] = {}
last_tick = None
provider = {'mode':'WAITING','source':'ZERODHA KITE','connected':False,'last_update':None,'error':None}
upstox_access_token = os.getenv('UPSTOX_ACCESS_TOKEN','').strip()
upstox_connected = bool(upstox_access_token)
upstox_profile = None
upstox_provider = {'mode':'WAITING','source':'UPSTOX','connected':bool(upstox_access_token),'last_update':None,'error':None}
upstox_streamer = None
upstox_market_state: dict[str,dict[str,Any]] = {}
upstox_instruments: dict[str,dict[str,Any]] = {}
upstox_key_to_meta: dict[str,dict[str,Any]] = {}
upstox_global_instruments: dict[str,dict[str,Any]] = {}
upstox_global_rows: list[dict[str,Any]] = []
orderflow_prev_oi_worker_running = False
upstox_lock = threading.RLock()
ws_clients: set[WebSocket] = set()
proxy_tokens: dict[str,int] = {}   # label -> token for FX / commodity futures proxies
orderflow_prev_oi: dict[int,dict[str,Any]] = {}
orderflow_prev_oi_pending: set[int] = set()
orderflow_prev_oi_lock = threading.RLock()
orderflow_future_cache: dict[str,Any] = {'at':0,'rows':[]}
upstox_orderflow_futures: list[dict[str,Any]] = []
upstox_orderflow_prev_oi: dict[str,dict[str,Any]] = {}
upstox_orderflow_prev_oi_pending: set[str] = set()
upstox_orderflow_prev_oi_lock = threading.RLock()
upstox_orderflow_prev_oi_worker_running = False

# Core equity universe for the Command Center / Movers / Breadth / instrument picker.
# Keep this focused on the major benchmark stocks instead of the entire NSE cash universe.
# NIFTY 50 is the current 50-stock set; NIFTY BANK is the current 14-bank set.
# Overlaps are deduplicated automatically.
NIFTY50_CORE = {
    'ADANIENT','ADANIPORTS','APOLLOHOSP','ASIANPAINT','AXISBANK','BAJAJ-AUTO',
    'BAJAJFINSV','BAJFINANCE','BEL','BHARTIARTL','BSE','CIPLA','COALINDIA',
    'DRREDDY','EICHERMOT','ETERNAL','GRASIM','HCLTECH','HDFCBANK','HDFCLIFE',
    'HINDALCO','HINDUNILVR','ICICIBANK','INDIGO','INFY','ITC','JIOFIN','JSWSTEEL',
    'KOTAKBANK','LT','M&M','MARUTI','MAXHEALTH','NESTLEIND','NTPC','ONGC',
    'POWERGRID','RELIANCE','SBILIFE','SBIN','SHRIRAMFIN','SUNPHARMA','TATACONSUM',
    'TATASTEEL','TCS','TECHM','TITAN','TMPV','TRENT','ULTRACEMCO'
}
NIFTYBANK_CORE = {
    'AUBANK','AXISBANK','BANKBARODA','CANBK','FEDERALBNK','HDFCBANK','ICICIBANK',
    'IDFCFIRSTB','INDUSINDBK','KOTAKBANK','PNB','SBIN','UNIONBANK','YESBANK'
}
CORE_STOCKS = NIFTY50_CORE | NIFTYBANK_CORE
CORE_INDEX_GROUPS = {'NIFTY 50':'NIFTY 50','NIFTY BANK':'NIFTY BANK'}
inst_lock = threading.Lock()
IST = timezone(timedelta(hours=5,minutes=30))

second_bars: dict[str, deque] = {}
second_vol_prev: dict[str, float] = {}

def _record_second_bar(stream_key:str, price:Any, cum_vol:Any=None):
    px=safe_num(price)
    if px is None: return
    sec_ts=int(time.time())
    dq=second_bars.get(stream_key)
    if dq is None:
        dq=deque(maxlen=3600)
        second_bars[stream_key]=dq
    v_delta=0.0
    if cum_vol is not None:
        cv=safe_num(cum_vol)
        if cv is not None:
            prev_cv=second_vol_prev.get(stream_key)
            if prev_cv is not None and cv>=prev_cv:
                v_delta=cv-prev_cv
            second_vol_prev[stream_key]=cv
    if dq and dq[-1]['ts']==sec_ts:
        bar=dq[-1]
        bar['high']=max(bar['high'],px)
        bar['low']=min(bar['low'],px)
        bar['close']=px
        bar['volume']+=v_delta
    else:
        dq.append({'ts':sec_ts,'open':px,'high':px,'low':px,'close':px,'volume':v_delta})

def _build_second_candles(stream_key:str, step_sec:int, live_price:Any=None):
    step=max(1,int(step_sec))
    with lock:
        raw=list(second_bars.get(stream_key) or [])
    buckets={}
    for b in raw:
        bts=(int(b['ts'])//step)*step
        cur=buckets.get(bts)
        if cur is None:
            buckets[bts]={'ts':bts,'open':b['open'],'high':b['high'],'low':b['low'],'close':b['close'],'volume':b['volume']}
        else:
            cur['high']=max(cur['high'],b['high'])
            cur['low']=min(cur['low'],b['low'])
            cur['close']=b['close']
            cur['volume']+=b['volume']
    lp=safe_num(live_price)
    if lp is not None:
        now_bts=(int(time.time())//step)*step
        if now_bts in buckets:
            cur=buckets[now_bts]
            cur['high']=max(cur['high'],lp)
            cur['low']=min(cur['low'],lp)
            cur['close']=lp
        elif not buckets:
            buckets[now_bts]={'ts':now_bts,'open':lp,'high':lp,'low':lp,'close':lp,'volume':0.0}
    out=[]
    for bts in sorted(buckets.keys()):
        cur=buckets[bts]
        out.append({'date':datetime.fromtimestamp(bts,IST).isoformat(),'open':cur['open'],'high':cur['high'],'low':cur['low'],'close':cur['close'],'volume':round(cur['volume'],2)})
    if out:
        out[-1]['live']=True
    return out

def _aggregate_hourly(rows:list[dict], factor:int)->list[dict]:
    if factor<=1 or not rows: return rows
    grouped=[]
    by_day={}
    for r in rows:
        day=str(r.get('date') or '')[:10]
        by_day.setdefault(day,[]).append(r)
    for day in sorted(by_day.keys()):
        day_rows=by_day[day]
        for i in range(0,len(day_rows),factor):
            chunk=day_rows[i:i+factor]
            grouped.append({
                'date':chunk[0]['date'],
                'open':chunk[0]['open'],
                'high':max(float(x.get('high') or x['open']) for x in chunk),
                'low':min(float(x.get('low') or x['open']) for x in chunk),
                'close':chunk[-1]['close'],
                'volume':sum(float(x.get('volume') or 0) for x in chunk),
            })
    return grouped

# cache: key -> (expiry, data)
cache: dict[str,tuple[float,Any]] = {}

DATA_DIR = BASE / 'data'
DATA_DIR.mkdir(exist_ok=True)
WATCH_FILE = DATA_DIR / 'watchlists.json'
ALERT_FILE = DATA_DIR / 'alerts.json'
TECH_MONITOR_FILE = DATA_DIR / 'technical_monitors.json'
TECH_EVENT_FILE = DATA_DIR / 'technical_events.json'
tech_lock = threading.RLock()
technical_monitors = []
technical_events = []
technical_monitor_worker_started = False

def load_json_file(path, default):
    try:
        if path.exists():
            return json.loads(path.read_text(encoding='utf-8'))
    except Exception:
        pass
    return default

def save_json_file(path, value):
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(path)

watchlists = load_json_file(WATCH_FILE, {'Default': []})
alerts = load_json_file(ALERT_FILE, [])
technical_monitors = load_json_file(TECH_MONITOR_FILE, [])
technical_events = load_json_file(TECH_EVENT_FILE, [])

def now(): return datetime.now(timezone.utc)
def iso(): return now().isoformat()
def cache_get(k):
    x=cache.get(k)
    if x and x[0] > time.time(): return x[1]
    cache.pop(k,None); return None
def cache_put(k,v,ttl=5): cache[k]=(time.time()+ttl,v); return v

def env(name): return os.getenv(name,'').strip()
def save_env(name,value):
    set_key(str(ENV),name,value); os.environ[name]=value

def active_broker():
    return 'upstox' if env('ACTIVE_BROKER').lower() == 'upstox' else 'kite'

def active_source():
    return 'UPSTOX' if active_broker() == 'upstox' else 'ZERODHA KITE'

def upstox_ready():
    return bool(upstox_access_token)

UPSTOX_API='https://api.upstox.com/v2'

def upstox_headers():
    if not upstox_access_token:
        raise RuntimeError('Upstox is not connected. Click Connect Upstox first.')
    return {'Accept':'application/json','Authorization':f'Bearer {upstox_access_token}'}

def upstox_get(path, params=None):
    r=requests.get(UPSTOX_API+path,headers=upstox_headers(),params=params or {},timeout=12)
    if r.status_code == 401:
        upstox_provider.update({'connected':False,'mode':'EXPIRED','error':'Upstox session expired — click CONNECT UPSTOX'})
        raise RuntimeError('Upstox session expired — click CONNECT UPSTOX')
    r.raise_for_status()
    j=r.json()
    if isinstance(j,dict) and j.get('status') not in (None,'success'):
        raise RuntimeError(str(j.get('errors') or j))
    return j.get('data',j)

def upstox_login_url():
    cid=env('UPSTOX_CLIENT_ID')
    if not cid: raise RuntimeError('UPSTOX_CLIENT_ID not configured')
    redirect=env('UPSTOX_REDIRECT_URI') or 'http://localhost:8000/api/upstox/callback'
    return 'https://api.upstox.com/v2/login/authorization/dialog?'+requests.compat.urlencode({
        'response_type':'code','client_id':cid,'redirect_uri':redirect
    })

def _upstox_search(query, segment='EQ', exchange='NSE'):
    """Resolve an Upstox instrument key from the broker's own instrument search API."""
    if not upstox_access_token:
        return None
    ck=f'upinst:{exchange}:{segment}:{query.upper()}'
    hit=cache_get(ck)
    if hit is not None: return hit
    try:
        r=requests.get(UPSTOX_API+'/instruments/search', headers=upstox_headers(), params={
            'query':query,'exchanges':exchange,'segments':segment,'page_number':1,'records':30
        }, timeout=10)
        if r.status_code == 401:
            upstox_provider.update({'connected':False,'mode':'EXPIRED','error':'Upstox session expired — click CONNECT UPSTOX'})
            return None
        r.raise_for_status(); data=(r.json().get('data') or [])
        exact=[x for x in data if str(x.get('trading_symbol','')).upper()==query.upper()]
        row=(exact[0] if exact else (data[0] if data else None))
        if row: cache_put(ck,row,3600)
        return row
    except Exception as e:
        upstox_provider['error']=str(e)[:240]
        return None

def load_upstox_global_instruments():
    if not upstox_access_token or upstox_global_instruments: return list(upstox_global_instruments.values())
    try:
        import gzip
        url='https://assets.upstox.com/market-quote/instruments/exchange/global.json.gz'
        rr=requests.get(url,timeout=20); rr.raise_for_status()
        rows=json.loads(gzip.decompress(rr.content).decode('utf-8'))
        upstox_global_rows.clear()
        for row in rows if isinstance(rows,list) else []:
            name=str(row.get('name') or row.get('trading_symbol') or '').upper()
            if name:
                upstox_global_instruments[name]=row
                upstox_key_to_meta[str(row.get('instrument_key'))]=row
                upstox_global_rows.append(row)
        return list(upstox_global_rows)
    except Exception as e:
        upstox_provider['error']=f'Global instruments: {str(e)[:180]}'
        return []

def resolve_upstox_universe():
    """Build the active terminal universe entirely from Upstox instrument keys."""
    if not upstox_access_token: return []
    keys=[]
    # Major indices. Upstox instrument search is used so symbols are not guessed.
    index_queries=['NIFTY 50','NIFTY BANK','SENSEX','INDIA VIX','NIFTY FIN SERVICE','NIFTY NEXT 50','NIFTY MIDCAP 50','NIFTY AUTO','NIFTY PHARMA','NIFTY FMCG','NIFTY METAL','NIFTY REALTY','NIFTY PSU BANK']
    for q in index_queries:
        row=_upstox_search(q,'INDEX','NSE') or (_upstox_search(q,'INDEX','BSE') if q=='SENSEX' else None)
        if row:
            key=str(row.get('instrument_key')); meta={**row,'instrument_key':key,'trading_symbol':row.get('trading_symbol') or q}
            upstox_instruments[str(meta.get('trading_symbol')).upper()]=meta; upstox_key_to_meta[key]=meta; keys.append(key)
    # Core cash equities. Exact symbol search prevents ETFs/debt instruments from entering.
    def one(sym):
        row=_upstox_search(sym,'EQ','NSE')
        if not row: return None
        if str(row.get('trading_symbol','')).upper()!=sym.upper(): return None
        return row
    with ThreadPoolExecutor(max_workers=8) as ex:
        for sym,row in zip(sorted(CORE_STOCKS), ex.map(one, sorted(CORE_STOCKS))):
            if row:
                key=str(row.get('instrument_key')); meta={**row,'instrument_key':key}
                upstox_instruments[sym.upper()]=meta; upstox_key_to_meta[key]=meta; keys.append(key)
    load_upstox_global_instruments()
    global_rows=list(upstox_global_rows)
    for row in global_rows:
        seg=str(row.get('segment',''))
        if seg in ('GLOBAL_INDEX','GLOBAL_INDICATOR'):
            keys.append(str(row.get('instrument_key')))
    # Resolve nearest-expiry NSE stock/index futures from Upstox's published instrument master.
    today=datetime.now(IST).date(); grouped={}
    for row in global_rows:
        it=str(row.get('instrument_type') or '').upper(); seg=str(row.get('segment') or '').upper()
        if it not in ('FUT','FUTIDX','FUTSTK') and not (('FO' in seg or 'FUT' in seg) and str(row.get('trading_symbol') or '').upper().endswith('FUT')):
            continue
        exp=row.get('expiry')
        try: expd=datetime.fromisoformat(str(exp)[:10]).date()
        except Exception: continue
        if expd<today: continue
        sym=str(row.get('underlying_symbol') or row.get('underlying_key') or row.get('name') or '').upper().strip()
        if not sym: continue
        prev=grouped.get(sym)
        if prev is None or expd<prev[0]: grouped[sym]=(expd,row)
    upstox_orderflow_futures.clear()
    for sym,(expd,row) in grouped.items():
        meta={**row,'orderflow_symbol':sym,'instrument_key':str(row.get('instrument_key'))}
        upstox_orderflow_futures.append(meta); upstox_key_to_meta[meta['instrument_key']]=meta
        keys.append(meta['instrument_key'])
    return list(dict.fromkeys(keys))

def _deep_get(obj, *path):
    cur=obj
    for k in path:
        if not isinstance(cur,dict): return None
        cur=cur.get(k)
    return cur

def normalize_upstox_feed(key, feed):
    """Normalize Upstox V3 protobuf feed into the terminal's broker-neutral market state."""
    if not isinstance(feed,dict): return None
    ff=feed.get('fullFeed') or {}
    market=ff.get('marketFF') or ff.get('indexFF') or {}
    ltpc=feed.get('ltpc') or market.get('ltpc') or _deep_get(feed,'fullFeed','marketFF','ltpc') or {}
    ltp=safe_num(ltpc.get('ltp')); close=safe_num(ltpc.get('cp'))
    if ltp is None: return None
    ch=pct(ltp,close) if close else 0
    vol=ltpc.get('ltq') or market.get('volume')
    oi=market.get('oi') or feed.get('oi')
    ohlc={}
    oh=market.get('marketOHLC') or ff.get('marketOHLC') or feed.get('marketOHLC')
    arr=(oh or {}).get('ohlc') if isinstance(oh,dict) else None
    if isinstance(arr,list):
        daily=next((x for x in arr if x.get('interval')=='1d'), arr[-1] if arr else None)
        if daily:
            ohlc={'open':safe_num(daily.get('open')),'high':safe_num(daily.get('high')),'low':safe_num(daily.get('low')),'close':safe_num(daily.get('close')),'volume':daily.get('vol')}
    meta=upstox_key_to_meta.get(key,{})
    return {'instrument_token':key,'instrument_key':key,'exchange':meta.get('exchange'),'segment':meta.get('segment'),'tradingsymbol':meta.get('trading_symbol') or meta.get('short_name') or key,
            'name':meta.get('name'),'instrument_type':meta.get('instrument_type'),'last_price':ltp,'change':ch,'change_abs':((ltp-close) if ltp is not None and close is not None else None),'change_pct':ch,'volume':vol,'oi':oi,'ohlc':ohlc or {'close':close},'timestamp':iso(),'source':'UPSTOX V3 WEBSOCKET'}

def start_upstox_stream():
    global upstox_streamer
    if not upstox_ready() or upstox_client is None:
        upstox_provider.update({'mode':'OFFLINE','connected':False,'error':'Upstox SDK/access token unavailable'})
        return
    try:
        keys=resolve_upstox_universe()
        if not keys:
            upstox_provider.update({'mode':'WAITING','connected':False,'error':'Could not resolve Upstox instrument keys'})
            return
        cfg=upstox_client.Configuration(); cfg.access_token=upstox_access_token
        api=upstox_client.ApiClient(cfg)
        try:
            if upstox_streamer: upstox_streamer.disconnect()
        except Exception: pass
        upstox_streamer=upstox_client.MarketDataStreamerV3(api, keys, 'full')
        def on_open(*args):
            upstox_provider.update({'mode':'LIVE','source':'UPSTOX V3 WEBSOCKET','connected':True,'error':None,'last_update':iso(),'subscribed_instruments':len(keys)})
        def on_message(message):
            global last_tick
            try:
                data=message
                if MessageToDict is not None and hasattr(message,'DESCRIPTOR'):
                    data=MessageToDict(message, preserving_proto_field_name=False)
                feeds=(data or {}).get('feeds') or {}
                with lock:
                    for key,feed in feeds.items():
                        x=normalize_upstox_feed(key,feed)
                        if x:
                            upstox_market_state[key]=x
                            _record_second_bar(f'upstox:{key}', x.get('last_price'), x.get('volume'))
                    last_tick=iso()
                upstox_provider.update({'mode':'LIVE','source':'UPSTOX V3 WEBSOCKET','connected':True,'last_update':last_tick,'subscribed_instruments':len(keys)})
            except Exception as e:
                upstox_provider['error']=str(e)[:240]
        def on_error(*args): upstox_provider.update({'connected':False,'mode':'ERROR','error':str(args[-1])[:240]})
        def on_close(*args): upstox_provider.update({'connected':False,'mode':'DISCONNECTED','error':str(args[-1])[:240] if args else None})
        upstox_streamer.on('open',on_open); upstox_streamer.on('message',on_message); upstox_streamer.on('error',on_error); upstox_streamer.on('close',on_close)
        try: upstox_streamer.auto_reconnect(True,5,20)
        except Exception: pass
        threading.Thread(target=upstox_streamer.connect,daemon=True).start()
    except Exception as e:
        upstox_provider.update({'mode':'ERROR','connected':False,'error':str(e)[:300]})

def stop_upstox_stream():
    global upstox_streamer
    try:
        if upstox_streamer: upstox_streamer.disconnect()
    except Exception: pass
    upstox_streamer=None
    upstox_provider.update({'connected':False,'mode':'STOPPED'})

def stop_kite_stream():
    global kite_ticker
    try:
        if kite_ticker: kite_ticker.close()
    except Exception: pass
    kite_ticker=None
    provider.update({'connected':False,'mode':'STOPPED'})

def start_active_broker_stream():
    if active_broker()=='upstox':
        stop_kite_stream(); threading.Thread(target=start_upstox_stream,daemon=True).start()
    else:
        stop_upstox_stream(); threading.Thread(target=start_kite_stream,daemon=True).start()

def kite_ready(): return KiteConnect is not None and bool(env('KITE_API_KEY')) and bool(kite_access_token)
def get_kite():
    global kite_client
    if KiteConnect is None: raise RuntimeError('kiteconnect is not installed')
    key=env('KITE_API_KEY')
    if not key: raise RuntimeError('KITE_API_KEY not configured')
    if kite_client is None: kite_client=KiteConnect(api_key=key)
    if kite_access_token: kite_client.set_access_token(kite_access_token)
    return kite_client

def safe_num(v):
    try: return float(v)
    except: return None

def pct(last,prev):
    try: return (last-prev)/prev*100 if prev else 0
    except: return 0

def instrument_key(row): return f"{row.get('exchange')}:{row.get('tradingsymbol')}"

def build_proxies():
    """Nearest-expiry futures used as live proxies for USDINR, gold, silver and crude."""
    today=datetime.now(IST).date(); wanted=[('CDS','USDINR','USDINR FUT'),('MCX','GOLD','GOLD MCX FUT'),('MCX','SILVER','SILVER MCX FUT'),('MCX','CRUDEOIL','CRUDEOIL MCX FUT')]
    for ex,name,label in wanted:
        c=[r for r in kite_all.values() if r.get('exchange')==ex and r.get('instrument_type')=='FUT' and str(r.get('name','')).upper()==name and r.get('expiry') and r['expiry']>=today]
        if c: proxy_tokens[label]=int(min(c,key=lambda r:r['expiry'])['instrument_token'])

def ensure_instruments():
    if kite_all or not kite_ready(): return
    with inst_lock:
        if kite_all: return
        client=get_kite(); rows=[]
        for ex in ('NSE','BSE','NSEIX','NFO','MCX','CDS'):
            try: rows.extend(client.instruments(ex))
            except Exception as e: provider['error']=f'instruments {ex}: {e}'
        with lock:
            for r in rows:
                tok=int(r['instrument_token']); kite_all[tok]=r
                kite_by_symbol[f"{r.get('exchange')}:{r.get('tradingsymbol')}"]=r
                kite_by_symbol.setdefault(r.get('tradingsymbol',''),r)
        build_proxies()
        provider['loaded_instruments']=len(kite_all)

def select_primary_tokens(limit=3000):
    ensure_instruments()
    chosen=[]; seen=set()
    def add(t):
        if t not in seen and len(chosen)<limit: chosen.append(t); seen.add(t)
    for r in kite_all.values():
        if r.get('segment') in ('INDICES','BSE-INDICES') or (r.get('exchange') in ('NSE','BSE') and r.get('instrument_type')=='INDEX'): add(int(r['instrument_token']))
    for t in proxy_tokens.values(): add(t)
    # First subscribe every major benchmark stock so the command center is complete.
    core_rows=[]
    for r in kite_all.values():
        if (r.get('exchange')=='NSE' and r.get('segment')=='NSE' and
            r.get('instrument_type')=='EQ' and str(r.get('tradingsymbol','')).upper() in CORE_STOCKS):
            core_rows.append(r)
    core_rows.sort(key=lambda r: str(r.get('tradingsymbol','')))
    for r in core_rows: add(int(r['instrument_token']))
    # Subscribe the nearest monthly futures for the F&O universe before broad cash equities.
    today=datetime.now(IST).date(); fut_groups={}
    for r in kite_all.values():
        if r.get('exchange')=='NFO' and r.get('instrument_type')=='FUT' and r.get('expiry') and r['expiry']>=today:
            nm=str(r.get('name') or '').upper().strip()
            if nm:
                prev=fut_groups.get(nm)
                if prev is None or r['expiry']<prev['expiry']: fut_groups[nm]=r
    for r in fut_groups.values(): add(int(r['instrument_token']))
    # Use any remaining capacity for the broader NSE equity universe.
    for r in kite_all.values():
        if r.get('exchange')=='NSE' and r.get('segment')=='NSE' and r.get('instrument_type')=='EQ': add(int(r['instrument_token']))
    return chosen

def normalize_tick(t):
    tok=int(t.get('instrument_token')); r=kite_all.get(tok,{})
    ltp=safe_num(t.get('last_price'))
    close=safe_num((t.get('ohlc') or {}).get('close'))
    ch=pct(ltp,close) if ltp is not None and close else 0
    out={'instrument_token':tok,'exchange':r.get('exchange'),'segment':r.get('segment'),'tradingsymbol':r.get('tradingsymbol'),'name':r.get('name'),'instrument_type':r.get('instrument_type'),'last_price':ltp,'change':ch,'change_abs':((ltp-close) if ltp is not None and close is not None else None),'change_pct':ch,'volume':t.get('volume_traded'),'oi':t.get('oi'),'oi_day_high':t.get('oi_day_high'),'oi_day_low':t.get('oi_day_low'),'depth':t.get('depth'),'ohlc':t.get('ohlc'),'timestamp':iso()}
    return out

def start_kite_stream():
    global kite_ticker, provider
    if not kite_ready() or KiteTicker is None: return
    try:
        client=get_kite(); ensure_instruments()
        tokens=select_primary_tokens()
        try:
            if kite_ticker: kite_ticker.close()
        except Exception: pass
        api_key=env('KITE_API_KEY')
        kite_ticker=KiteTicker(api_key,kite_access_token)
        def on_connect(ws,response):
            with lock: kite_subscribed.update(tokens); everything=list(kite_subscribed)
            ws.subscribe(everything); ws.set_mode(ws.MODE_QUOTE,everything)
            # Futures require FULL mode so the feed includes open interest and depth fields.
            subscribed_set=set(everything)
            fut_tokens=[int(r['instrument_token']) for r in kite_all.values() if r.get('exchange')=='NFO' and r.get('instrument_type')=='FUT' and int(r['instrument_token']) in subscribed_set]
            if fut_tokens: ws.set_mode(ws.MODE_FULL,fut_tokens)
            provider.update({'mode':'LIVE','source':'ZERODHA KITE WEBSOCKET','connected':True,'error':None,'last_update':iso(),'subscribed_instruments':len(kite_subscribed),'orderflow_futures':len(fut_tokens)})
        def on_ticks(ws,ticks):
            global last_tick
            with lock:
                for t in ticks:
                    x=normalize_tick(t); market_state[x['instrument_token']]=x
                    _record_second_bar(f"kite:{x['instrument_token']}", x.get('last_price'), x.get('volume'))
                last_tick=iso(); provider.update({'mode':'LIVE','connected':True,'last_update':last_tick,'subscribed_instruments':len(kite_subscribed),'loaded_instruments':len(kite_all)})
            evaluate_alerts()
        def on_close(ws,code,reason): provider.update({'connected':False,'mode':'DISCONNECTED','error':str(reason)})
        def on_error(ws,code,reason): provider.update({'connected':False,'mode':'ERROR','error':str(reason)})
        kite_ticker.on_connect=on_connect; kite_ticker.on_ticks=on_ticks; kite_ticker.on_close=on_close; kite_ticker.on_error=on_error
        threading.Thread(target=kite_ticker.connect,kwargs={'threaded':True},daemon=True).start()
    except Exception as e:
        provider.update({'mode':'ERROR','connected':False,'error':str(e)})

def login_url(): return get_kite().login_url()

# ---------------- active broker ----------------
@app.get('/api/broker/active')
def broker_active():
    b=active_broker(); st=upstox_provider if b=='upstox' else provider
    return {'broker':b,'source':active_source(),'mode':st.get('mode'),'connected':bool(st.get('connected')),'error':st.get('error')}

@app.post('/api/broker/select')
def broker_select(payload:dict=Body(...)):
    b=str(payload.get('broker','kite')).lower().strip()
    if b not in ('kite','upstox'): return {'selected':False,'error':'Broker must be kite or upstox'}
    old=active_broker()
    save_env('ACTIVE_BROKER',b)
    if old!=b: start_active_broker_stream()
    return {'selected':True,'broker':b,'source':active_source()}

@app.post('/api/broker/logout')
def broker_logout(payload:dict|None=Body(default=None)):
    """Disconnect the selected broker locally and clear its saved access token."""
    global kite_access_token, kite_connected, kite_client
    global upstox_access_token, upstox_connected, upstox_profile
    b=str((payload or {}).get('broker') or active_broker()).lower().strip()
    if b not in ('kite','upstox'):
        return {'ok':False,'error':'Broker must be kite or upstox'}
    if b=='kite':
        stop_kite_stream()
        kite_access_token=''
        kite_connected=False
        kite_client=None
        save_env('KITE_ACCESS_TOKEN','')
        with lock:
            market_state.clear()
            kite_subscribed.clear()
        provider.update({'mode':'DISCONNECTED','connected':False,'last_update':None,'error':None,'subscribed_instruments':0})
    else:
        stop_upstox_stream()
        upstox_access_token=''
        upstox_connected=False
        upstox_profile=None
        save_env('UPSTOX_ACCESS_TOKEN','')
        with upstox_lock:
            upstox_market_state.clear()
        upstox_provider.update({'mode':'DISCONNECTED','connected':False,'last_update':None,'error':None,'subscribed_instruments':0})
    return {'ok':True,'broker':b,'connected':False,'message':f'{b.upper()} disconnected'}

# ---------------- Upstox auth/config ----------------
@app.get('/api/upstox/config')
def upstox_config():
    cid=env('UPSTOX_CLIENT_ID')
    redirect=env('UPSTOX_REDIRECT_URI') or 'http://localhost:8000/api/upstox/callback'
    return {'configured':bool(cid and env('UPSTOX_CLIENT_SECRET')),'connected':bool(upstox_access_token),
            'client_id_preview':(cid[:5]+'…'+cid[-3:]) if len(cid)>8 else ('configured' if cid else ''),
            'redirect_uri':redirect}

@app.post('/api/upstox/config')
def save_upstox_config(payload:dict=Body(...)):
    cid=str(payload.get('client_id','')).strip()
    secret=str(payload.get('client_secret','')).strip()
    redirect=str(payload.get('redirect_uri','')).strip() or 'http://localhost:8000/api/upstox/callback'
    if not cid or not secret: return {'saved':False,'error':'Client ID and Client Secret are required'}
    save_env('UPSTOX_CLIENT_ID',cid); save_env('UPSTOX_CLIENT_SECRET',secret); save_env('UPSTOX_REDIRECT_URI',redirect)
    return {'saved':True,'client_id_preview':cid[:5]+'…'+cid[-3:],'redirect_uri':redirect}

@app.get('/api/upstox/login')
def upstox_login():
    try:
        u=upstox_login_url()
        return HTMLResponse(f'<script>location.href={json.dumps(u)}</script><a href="{u}">Continue to Upstox</a>')
    except Exception as e:
        return HTMLResponse(f'<h2>Upstox setup error</h2><pre>{html.escape(str(e))}</pre>',status_code=400)

@app.get('/api/upstox/callback')
def upstox_callback(request:Request):
    global upstox_access_token, upstox_connected, upstox_profile
    code=request.query_params.get('code')
    if not code:
        return HTMLResponse('<h2>Missing authorization code</h2><p>Start from CONNECT UPSTOX in the terminal.</p>',status_code=400)
    try:
        redirect=env('UPSTOX_REDIRECT_URI') or 'http://localhost:8000/api/upstox/callback'
        r=requests.post('https://api.upstox.com/v2/login/authorization/token',
                        headers={'accept':'application/json','Content-Type':'application/x-www-form-urlencoded'},
                        data={'code':code,'client_id':env('UPSTOX_CLIENT_ID'),'client_secret':env('UPSTOX_CLIENT_SECRET'),
                              'redirect_uri':redirect,'grant_type':'authorization_code'},timeout=15)
        if not r.ok:
            raise RuntimeError(r.text)
        # Upstox Get Token API returns the access_token at the TOP LEVEL
        # (alongside email, user_id, exchanges, etc.), not under a `data` object.
        data=r.json() or {}
        tok=str(data.get('access_token') or '').strip()
        if not tok:
            # Keep a useful diagnostic without echoing any secret/token value.
            keys=', '.join(sorted(str(k) for k in data.keys())) if isinstance(data,dict) else type(data).__name__
            raise RuntimeError(f'No access_token returned. Upstox response fields: {keys}')
        upstox_access_token=tok; save_env('UPSTOX_ACCESS_TOKEN',tok); upstox_connected=True
        upstox_provider.update({'mode':'LIVE','source':'UPSTOX REST API','connected':True,'last_update':iso(),'error':None})
        if active_broker()=='upstox': threading.Thread(target=start_upstox_stream,daemon=True).start()
        upstox_profile=data.get('user_id') or data.get('email') or data.get('user_name')
        return HTMLResponse('<h2>Upstox connected ✓</h2><p>You can return to RioX Terminal.</p><script>setTimeout(()=>location.href="http://localhost:3000",1200)</script>')
    except Exception as e:
        upstox_connected=False; upstox_provider.update({'connected':False,'mode':'ERROR','error':str(e)})
        return HTMLResponse(f'<h2>Upstox connection failed</h2><pre>{html.escape(str(e))}</pre>',status_code=400)

@app.get('/api/upstox/status')
def upstox_status():
    global upstox_connected
    err=upstox_provider.get('error')
    return {'configured':bool(env('UPSTOX_CLIENT_ID') and env('UPSTOX_CLIENT_SECRET')),
            'connected':bool(upstox_connected and upstox_access_token),
            'stream_connected':bool(upstox_provider.get('connected')),
            'error':err or None,'source':upstox_provider.get('source'),
            'last_update':upstox_provider.get('last_update')}

@app.get('/api/upstox/profile')
def upstox_profile_endpoint():
    try: return {'mode':'LIVE','data':upstox_get('/user/profile')}
    except Exception as e: return {'mode':'ERROR','error':str(e)}

def upstox_portfolio_live():
    if not upstox_access_token:
        return {'mode':'OFFLINE','error':'Upstox is not connected. Click CONNECT UPSTOX first.','broker':'UPSTOX'}
    errors=[]
    def get(path):
        try: return upstox_get(path)
        except Exception as e: errors.append(str(e)); return None
    pos=get('/portfolio/short-term-positions') or []
    hold=get('/portfolio/long-term-holdings') or []
    funds=get('/user/get-funds-and-margin')
    ords=get('/order/retrieve-all') or []
    pos_norm=[]
    for p in pos:
        q=float(p.get('quantity') or 0)
        pos_norm.append({
            'tradingsymbol':p.get('trading_symbol') or p.get('tradingsymbol') or p.get('symbol') or p.get('instrument_token'),
            'exchange':p.get('exchange'),
            'product':p.get('product'),
            'quantity':q,
            'average_price':p.get('average_price'),
            'last_price':p.get('last_price'),
            'pnl':p.get('pnl',0),
            'm2m':p.get('pnl',0),
            'instrument_token':p.get('instrument_token')
        })
    hold_norm=[]
    h_val=h_inv=h_day=0.0
    for h in hold:
        q=float(h.get('quantity') or 0)
        lp=float(h.get('last_price') or 0); ap=float(h.get('average_price') or 0)
        h_val += q*lp; h_inv += q*ap
        hp=float(h.get('pnl') or 0); h_day += float(h.get('day_change') or 0)
        hold_norm.append({'tradingsymbol':h.get('trading_symbol') or h.get('tradingsymbol') or h.get('instrument_token'),
                          'quantity':q,'t1_quantity':0,'average_price':ap,'last_price':lp,
                          'pnl':hp,'day_change_percentage':h.get('day_change_percentage',0),
                          'exchange':h.get('exchange'),'instrument_token':h.get('instrument_token')})
    open_pos=[p for p in pos_norm if p['quantity']]
    total_pnl=sum(float(p.get('pnl') or 0) for p in pos_norm)
    order_status={}
    for o in ords:
        s=o.get('status','?'); order_status[s]=order_status.get(s,0)+1
    mode='PARTIAL' if errors else 'LIVE'
    return {'mode':mode,'broker':'UPSTOX','errors':errors,'generated_at':iso(),'positions':pos_norm,
            'open_positions':len(open_pos),'holdings':hold_norm,'orders':ords[::-1][:100],'order_status':order_status,
            'margins':funds,'funds':funds,'gross_exposure':sum(abs(float(p.get('quantity') or 0)*float(p.get('last_price') or 0)) for p in open_pos),
            'total_pnl':total_pnl,'day_pnl_positions':total_pnl,'holdings_value':h_val,'holdings_invested':h_inv,
            'holdings_pnl':h_val-h_inv,'holdings_pnl_pct':(h_val-h_inv)/h_inv*100 if h_inv else 0,'holdings_day_change':h_day}

@app.get('/api/upstox/portfolio')
def upstox_portfolio():
    try: return upstox_portfolio_live()
    except Exception as e: return {'mode':'ERROR','broker':'UPSTOX','error':str(e)}

@app.get('/api/upstox/risk')
def upstox_risk():
    p=upstox_portfolio_live()
    if p.get('mode') not in ('LIVE','PARTIAL'): return {'mode':p.get('mode'),'error':p.get('error'),'metrics':{}}
    positions=[x for x in p.get('positions',[]) if x.get('quantity')]
    gross=sum(abs(float(x.get('quantity') or 0)*float(x.get('last_price') or 0)) for x in positions)
    net=sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions)
    long=sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions if float(x.get('quantity') or 0)>0)
    short=abs(sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions if float(x.get('quantity') or 0)<0))
    top=sorted([{'symbol':x.get('tradingsymbol'),'exposure':abs(float(x.get('quantity') or 0)*float(x.get('last_price') or 0))} for x in positions],key=lambda x:x['exposure'],reverse=True)
    top10=sum(x['exposure'] for x in top[:10])
    return {'mode':p.get('mode'),'metrics':{'gross_exposure':gross,'net_exposure':net,'long_exposure':long,'short_exposure':short,
        'position_count':len(positions),'concentration_top10_pct':top10/gross*100 if gross else 0},
        'top_positions':top[:10],'note':'Exposure is calculated from Upstox position quantity × last price.'}

# ---------------- demo only for disconnected UI ----------------
DEMO=[
 {'symbol':'NIFTY 50','value':25840.25,'change':0.42}, {'symbol':'NIFTY BANK','value':58210.8,'change':0.31}, {'symbol':'SENSEX','value':84210.14,'change':0.37}, {'symbol':'INDIA VIX','value':12.84,'change':-1.18}
]

# ---------------- auth/config ----------------
@app.get('/api/health')
def health(): return {'ok':True,'version':'2.2.0','time':iso()}

@app.get('/api/kite/config')
def kite_config():
    key=env('KITE_API_KEY'); return {'configured':bool(key and env('KITE_API_SECRET')),'api_key_preview':(key[:5]+'…'+key[-3:]) if len(key)>8 else ('configured' if key else '')}

@app.post('/api/kite/config')
def save_kite_config(payload:dict=Body(...)):
    key=str(payload.get('api_key','')).strip(); secret=str(payload.get('api_secret','')).strip()
    if not key or not secret: return {'saved':False,'error':'API key and secret are required'}
    save_env('KITE_API_KEY',key); save_env('KITE_API_SECRET',secret); return {'saved':True,'api_key_preview':key[:5]+'…'+key[-3:]}

@app.get('/api/kite/login')
def kite_login():
    try: return HTMLResponse(f'<script>location.href={json.dumps(login_url())}</script><a href="{login_url()}">Continue to Zerodha</a>')
    except Exception as e: return HTMLResponse(f'Kite setup error: {e}',status_code=400)

@app.get('/api/kite/callback')
def kite_callback(request:Request):
    global kite_access_token,kite_connected,kite_client
    rt=request.query_params.get('request_token')
    if not rt: return HTMLResponse('<h2>Missing request_token</h2><p>Start from CONNECT KITE in the terminal.</p>',status_code=400)
    try:
        client=get_kite(); data=client.generate_session(rt,api_secret=env('KITE_API_SECRET')); kite_access_token=data['access_token']; save_env('KITE_ACCESS_TOKEN',kite_access_token); client.set_access_token(kite_access_token); kite_connected=True
        if active_broker()=='kite': threading.Thread(target=start_kite_stream,daemon=True).start()
        return HTMLResponse('<h2>Kite connected ✓</h2><p>You can return to RioX Terminal.</p><script>setTimeout(()=>location.href="http://localhost:3000",1200)</script>')
    except Exception as e: kite_connected=False; return HTMLResponse(f'<h2>Kite connection failed</h2><pre>{e}</pre>',status_code=400)

@app.get('/api/kite/status')
def kite_status():
    err=provider.get('error') or ''
    expired=any(w in err for w in ('403','Token','token','expired'))
    return {'configured':bool(env('KITE_API_KEY') and env('KITE_API_SECRET')),'connected':kite_connected or bool(kite_access_token),'stream_connected':provider['connected'],'error':err or None,'needs_login':bool(kite_access_token) and not provider['connected'] and expired,'session':market_session(),'loaded_instruments':len(kite_all),'subscribed_instruments':len(kite_subscribed),'tick_age_seconds':tick_age()}

def require_kite():
    if not kite_access_token: raise RuntimeError('Kite is not connected. Click CONNECT KITE first.')
    return get_kite()

@app.get('/api/kite/profile')
def profile():
    try: return {'mode':'LIVE','data':require_kite().profile()}
    except Exception as e: return {'mode':'ERROR','error':str(e)}
@app.get('/api/kite/positions')
def positions():
    try: return {'mode':'LIVE','data':require_kite().positions()}
    except Exception as e: return {'mode':'ERROR','error':str(e)}
@app.get('/api/kite/holdings')
def holdings():
    try: return {'mode':'LIVE','data':require_kite().holdings()}
    except Exception as e: return {'mode':'ERROR','error':str(e)}
@app.get('/api/kite/orders')
def orders():
    try: return {'mode':'LIVE','data':require_kite().orders()}
    except Exception as e: return {'mode':'ERROR','error':str(e)}
@app.get('/api/kite/margins')
def margins():
    try: return {'mode':'LIVE','data':require_kite().margins()}
    except Exception as e: return {'mode':'ERROR','error':str(e)}

# ---------------- market core ----------------
INDEX_WATCH=['GIFT NIFTY','NIFTY 50','NIFTY BANK','SENSEX','INDIA VIX','NIFTY FIN SERVICE','NIFTY IT','NIFTY NEXT 50','NIFTY MIDCAP 50','NIFTY AUTO','NIFTY PHARMA','NIFTY FMCG','NIFTY METAL','NIFTY REALTY','NIFTY PSU BANK']

def market_session():
    n=datetime.now(IST); t=n.hour*60+n.minute
    if n.weekday()>=5: return 'CLOSED (WEEKEND)'
    if 540<=t<555: return 'PRE-OPEN'
    if 555<=t<=930: return 'OPEN'
    return 'CLOSED'

def tick_age():
    if not last_tick: return None
    try: return round((now()-datetime.fromisoformat(last_tick)).total_seconds(),1)
    except Exception: return None

def watch_items():
    if active_broker()=='upstox':
        out=[]
        for key,x in list(upstox_market_state.items()):
            if x.get('last_price') is not None:
                out.append({'symbol':x.get('tradingsymbol') or key,'value':x['last_price'],'change':x.get('change',0),'change_abs':x.get('change_abs'),'change_pct':x.get('change',0),'kind':'INDEX' if str(x.get('segment','')).endswith('INDEX') else 'STOCK','instrument_token':key,'volume':x.get('volume'),'timestamp':x.get('timestamp')})
        return out
    out=[]
    for sym in INDEX_WATCH:
        r=kite_by_symbol.get('NSE:'+sym) or kite_by_symbol.get('BSE:'+sym)
        x=market_state.get(int(r['instrument_token'])) if r else None
        if x and x.get('last_price') is not None:
            out.append({'symbol':sym,'value':x['last_price'],'change':x['change'],'change_abs':x.get('change_abs'),'change_pct':x.get('change',0),'kind':'INDEX','instrument_token':x['instrument_token'],'timestamp':x.get('timestamp')})
    for sym in sorted(CORE_STOCKS):
        r=kite_by_symbol.get('NSE:'+sym) or kite_by_symbol.get('BSE:'+sym)
        x=market_state.get(int(r['instrument_token'])) if r else None
        if x and x.get('last_price') is not None:
            out.append({'symbol':sym,'value':x['last_price'],'change':x['change'],'change_abs':x.get('change_abs'),'change_pct':x.get('change',0),'kind':'STOCK','instrument_token':x['instrument_token'],'volume':x.get('volume'),'timestamp':x.get('timestamp')})
    for label,tok in proxy_tokens.items():
        x=market_state.get(tok)
        if x and x.get('last_price') is not None:
            out.append({'symbol':label,'value':x['last_price'],'change':x['change'],'change_abs':x.get('change_abs'),'change_pct':x.get('change',0),'kind':'PROXY','instrument_token':tok,'timestamp':x.get('timestamp')})
    return out

@app.get('/api/market/status')
def market_status():
    st=upstox_provider if active_broker()=='upstox' else provider
    return {**st,'broker':active_broker(),'loaded_instruments':len(upstox_key_to_meta) if active_broker()=='upstox' else len(kite_all),'subscribed_instruments':st.get('subscribed_instruments',0),'last_tick':last_tick,'tick_age_seconds':tick_age(),'session':market_session()}

@app.get('/api/market/instruments')
def market_instruments(q:str='', limit:int=100):
    q=q.strip().upper(); limit=max(1,min(limit,300))
    if active_broker()=='upstox':
        resolve_upstox_universe(); rows=[]
        for sym,meta in upstox_instruments.items():
            name=str(meta.get('name','')).upper()
            if q and not (sym.startswith(q) or q in sym or q in name): continue
            groups=[]
            if sym in NIFTY50_CORE: groups.append('NIFTY 50')
            if sym in NIFTYBANK_CORE: groups.append('NIFTY BANK')
            rows.append({'instrument_token':meta.get('instrument_key'),'instrument_key':meta.get('instrument_key'),'exchange':meta.get('exchange'),'tradingsymbol':meta.get('trading_symbol') or sym,'name':meta.get('name'),'segment':meta.get('segment'),'instrument_type':meta.get('instrument_type'),'groups':groups})
        rows.sort(key=lambda r:(0 if r['tradingsymbol'].upper()==q else 1,r['tradingsymbol']))
        return {'mode':upstox_provider['mode'],'results':rows[:limit],'matched':len(rows),'loaded_instruments':len(upstox_key_to_meta),'subscribed_instruments':upstox_provider.get('subscribed_instruments',0),'scope':'NIFTY 50 + NIFTY BANK','source':'UPSTOX'}
    ensure_instruments(); scored=[]
    for r in kite_all.values():
        if not is_stock_equity(r): continue
        sym=str(r.get('tradingsymbol','')).upper()
        if sym not in CORE_STOCKS: continue
        name=str(r.get('name','')).upper()
        if not q: score=0
        elif sym==q: score=0
        elif sym.startswith(q): score=1
        elif q in sym: score=2
        elif q in name: score=3
        else: continue
        bank=0 if sym in NIFTYBANK_CORE else 1; scored.append((score,bank,len(sym),sym,r))
    scored.sort(key=lambda x:x[:4]); rows=[]
    for *_,r in scored[:limit]:
        sym=str(r.get('tradingsymbol','')).upper(); groups=[]
        if sym in NIFTY50_CORE: groups.append('NIFTY 50')
        if sym in NIFTYBANK_CORE: groups.append('NIFTY BANK')
        rows.append({'instrument_token':r['instrument_token'],'exchange':r.get('exchange'),'tradingsymbol':r.get('tradingsymbol'),'name':r.get('name'),'segment':r.get('segment'),'instrument_type':r.get('instrument_type'),'expiry':str(r.get('expiry') or ''),'strike':r.get('strike'),'lot_size':r.get('lot_size'),'groups':groups})
    return {'mode':provider['mode'],'results':rows,'matched':len(scored),'loaded_instruments':len(kite_all),'subscribed_instruments':len(kite_subscribed),'scope':'NIFTY 50 + NIFTY BANK','source':'KITE'}

@app.post('/api/market/subscribe')
def subscribe(payload:dict=Body(...)):
    if active_broker()=='upstox':
        keys=[str(x) for x in payload.get('instrument_keys') or payload.get('instrument_tokens') or []][:100]
        if not upstox_streamer or not upstox_provider.get('connected'): return {'subscribed':False,'error':'Upstox V3 WebSocket is not connected'}
        try:
            upstox_streamer.subscribe(keys,'full')
            return {'subscribed':True,'count':len(keys),'broker':'upstox'}
        except Exception as e: return {'subscribed':False,'error':str(e)}
    toks=[int(x) for x in payload.get('instrument_tokens',[])][:100]
    if not kite_ticker or not provider['connected']: return {'subscribed':False,'error':'Kite WebSocket is not connected'}
    new=[x for x in toks if x not in kite_subscribed]
    if len(kite_subscribed)+len(new)>3000: return {'subscribed':False,'error':'Kite WebSocket limit reached (3000 instruments).'}
    try:
        if new: kite_ticker.subscribe(new); kite_ticker.set_mode(kite_ticker.MODE_FULL,new); kite_subscribed.update(new)
        return {'subscribed':True,'count':len(kite_subscribed),'broker':'kite'}
    except Exception as e: return {'subscribed':False,'error':str(e)}

@app.get('/api/markets')
def markets():
    out=watch_items(); st=upstox_provider if active_broker()=='upstox' else provider
    if out: return {'mode':'LIVE','source':active_source(),'broker':active_broker(),'items':out,'last_update':last_tick,'session':market_session()}
    return {'mode':st['mode'],'source':st['source'],'broker':active_broker(),'items':[],'last_update':st.get('last_update'),'session':market_session(),'note':f'No live ticks yet. Connect {active_source()} to stream data (no demo values are shown).'}

def find_instrument(symbol):
    u=symbol.upper().strip()
    if active_broker()=='upstox':
        resolve_upstox_universe()
        if u in upstox_instruments: return upstox_instruments[u]
        row=_upstox_search(u,'INDEX','NSE') or _upstox_search(u,'EQ','NSE')
        if row:
            upstox_instruments[u]=row; upstox_key_to_meta[str(row.get('instrument_key'))]=row; return row
        return None
    ensure_instruments(); return kite_by_symbol.get(u) or kite_by_symbol.get('NSE:'+u) or kite_by_symbol.get('BSE:'+u)

@app.get('/api/quote/{symbol}')
def quote(symbol:str):
    try:
        r=find_instrument(symbol)
        if not r: return {'mode':'ERROR','error':'Instrument not found'}
        if active_broker()=='upstox':
            key=str(r.get('instrument_key')); x=upstox_market_state.get(key)
            if not x:
                rr=requests.get('https://api.upstox.com/v3/market-quote/ltp',headers=upstox_headers(),params={'instrument_key':key},timeout=10); rr.raise_for_status(); data=(rr.json().get('data') or {}); raw=data.get(key) or (next(iter(data.values())) if data else {})
                lp=safe_num(raw.get('last_price')); cp=safe_num(raw.get('ohlc',{}).get('close'))
                x={'instrument_key':key,'instrument_token':key,'tradingsymbol':r.get('trading_symbol') or symbol,'name':r.get('name'),'exchange':r.get('exchange'),'last_price':lp,'change':pct(lp,cp) if lp is not None and cp else 0,'change_abs':((lp-cp) if lp is not None and cp is not None else None),'change_pct':pct(lp,cp) if lp is not None and cp else 0,'ohlc':raw.get('ohlc') or {'close':cp},'source':'UPSTOX V3 REST'}
            return {'mode':'LIVE','quote':x,'source':'UPSTOX'}
        x=market_state.get(int(r['instrument_token']))
        if x: return {'mode':'LIVE','quote':{**x,'net_change':x.get('last_price',0)-(x.get('ohlc') or {}).get('close',0) if (x.get('ohlc') or {}).get('close') else None,'52_week_high':None,'52_week_low':None,'source':'KITE WEBSOCKET'}}
        k=instrument_key(r); q=require_kite().quote([k])[k]; q['change']=pct(q.get('last_price'),(q.get('ohlc') or {}).get('close')); q['change_abs']=((q.get('last_price') or 0)-(q.get('ohlc') or {}).get('close')) if (q.get('last_price') is not None and (q.get('ohlc') or {}).get('close') is not None) else None; q['change_pct']=q['change']; return {'mode':'LIVE','quote':q,'source':'KITE'}
    except Exception as e: return {'mode':'ERROR','error':str(e)}

@app.get('/api/chart/{symbol}')
def chart(symbol:str, interval:str='5minute', days:int=5):
    try:
        sec_map={'1second':1,'5second':5,'10second':10,'15second':15,'30second':30}
        if active_broker()=='upstox':
            r=find_instrument(symbol)
            if not r: return {'mode':'ERROR','error':f'Instrument not found: {symbol}. Connect Upstox so instruments can load.','candles':[]}
            key=str(r.get('instrument_key'))
            live=upstox_market_state.get(key); live_ltp=safe_num(live.get('last_price')) if live else None
            if interval in sec_map:
                candles=_build_second_candles(f'upstox:{key}', sec_map[interval], live_ltp)
                return {'mode':'LIVE' if candles else 'WAITING','symbol':symbol,'interval':interval,'candles':candles,'live_price':live_ltp,'live_change':live.get('change') if live else None,'source':'UPSTOX LIVE TICKS (SECONDS)','instrument_token':key,'instrument_key':key}
            nowd=datetime.now(IST).date(); endd=nowd; days=max(1,min(days,3650))
            mapping={'minute':('minutes','1'),'3minute':('minutes','3'),'5minute':('minutes','5'),'10minute':('minutes','10'),'15minute':('minutes','15'),'30minute':('minutes','30'),'60minute':('hours','1'),'1hour':('hours','1'),'2hour':('hours','2'),'4hour':('hours','4'),'day':('days','1'),'week':('weeks','1'),'month':('months','1')}
            if interval not in mapping: return {'mode':'ERROR','error':f'Unsupported interval: {interval}'}
            unit,ival=mapping[interval]
            # Upstox V3 limits minute/hour history to a month; daily history can go back decades.
            span=min(days,30) if unit in ('minutes','hours') else days
            fromd=endd-timedelta(days=span)
            url=f'https://api.upstox.com/v3/historical-candle/{urlquote(key,safe="")}/{unit}/{ival}/{endd.isoformat()}/{fromd.isoformat()}'
            rr=requests.get(url,headers=upstox_headers(),timeout=12); rr.raise_for_status(); candles_raw=(rr.json().get('data') or {}).get('candles') or []
            by_date={}
            def _ingest_upstox(rows_raw):
                for c in rows_raw or []:
                    if len(c)>=6:
                        dt=str(c[0])
                        by_date[dt]={'date':dt,'open':safe_num(c[1]),'high':safe_num(c[2]),'low':safe_num(c[3]),'close':safe_num(c[4]),'volume':c[5],'oi':c[6] if len(c)>6 else None}
            _ingest_upstox(candles_raw)
            if unit in ('minutes','hours','days'):
                try:
                    iurl=f'https://api.upstox.com/v3/historical-candle/intraday/{urlquote(key,safe="")}/{unit}/{ival}'
                    ir=requests.get(iurl,headers=upstox_headers(),timeout=8)
                    if ir.ok: _ingest_upstox((ir.json().get('data') or {}).get('candles') or [])
                except Exception:
                    pass
            candles=[by_date[k] for k in sorted(by_date.keys())]
            if live_ltp is not None and candles:
                last=dict(candles[-1]); last['close']=live_ltp; last['high']=max(float(last.get('high') or live_ltp),live_ltp); last['low']=min(float(last.get('low') or live_ltp),live_ltp); last['live']=True; candles[-1]=last
            return {'mode':'LIVE' if candles else 'WAITING','symbol':symbol,'interval':interval,'candles':candles,'live_price':live_ltp,'live_change':live.get('change') if live else None,'source':'UPSTOX V3 HISTORICAL + LIVE','instrument_token':key,'instrument_key':key}
        hour_factors={'1hour':1,'2hour':2,'4hour':4}
        allowed={'minute','3minute','5minute','10minute','15minute','30minute','60minute','1hour','2hour','4hour','day','week','month'} | set(sec_map.keys())
        if interval not in allowed: return {'mode':'ERROR','error':f'Unsupported interval: {interval}'}
        r=find_instrument(symbol)
        if not r: return {'mode':'ERROR','error':f'Instrument not found: {symbol}. Connect Kite so instruments can load.','candles':[]}
        tok=int(r['instrument_token'])
        live=market_state.get(tok); live_ltp=safe_num(live.get('last_price')) if live else None; live_vol=live.get('volume') if live else None
        if interval in sec_map:
            candles=_build_second_candles(f'kite:{tok}', sec_map[interval], live_ltp)
            return {'mode':'LIVE' if candles else ('WAITING' if not kite_access_token else 'PARTIAL'),'symbol':symbol,'interval':interval,'candles':candles,'live_price':live_ltp,'live_change':live.get('change') if live else None,'source':'KITE LIVE TICKS (SECONDS)','instrument_token':tok}
        kite_interval='60minute' if interval in hour_factors else interval
        ttl=8 if kite_interval in ('minute','3minute','5minute','10minute','15minute') else (20 if kite_interval in ('30minute','60minute') else 60); ck=f'chart:{tok}:{kite_interval}:{days}'; hit=cache_get(ck); rows=list(hit.get('candles') or []) if isinstance(hit,dict) else None
        if rows is None:
            if not kite_access_token: return {'mode':'OFFLINE','error':'Kite is not connected. Click CONNECT KITE first.','symbol':symbol,'interval':interval,'candles':[]}
            end=now(); start=end-timedelta(days=max(1,min(days,2000))); rows=require_kite().historical_data(tok,start,end,kite_interval,continuous=False,oi=r.get('exchange') in ('NFO','MCX','CDS')); rows=[{**c,'date':str(c.get('date').isoformat() if hasattr(c.get('date'),'isoformat') else c.get('date'))} for c in rows or []]; rows.sort(key=lambda x:str(x.get('date') or '')); cache_put(ck,{'mode':'LIVE','symbol':symbol,'interval':kite_interval,'candles':rows},ttl)
        candles=sorted(list(rows or []),key=lambda x:str(x.get('date') or ''))
        if interval in hour_factors and hour_factors[interval]>1:
            candles=_aggregate_hourly(candles, hour_factors[interval])
        if live_ltp is not None and candles:
            last=dict(candles[-1]); last['close']=live_ltp; last['high']=max(float(last.get('high') or live_ltp),live_ltp); last['low']=min(float(last.get('low') or live_ltp),live_ltp); last['volume']=live_vol if live_vol is not None else last.get('volume'); last['live']=True; candles[-1]=last
        return {'mode':'LIVE' if candles else ('WAITING' if not kite_access_token else 'PARTIAL'),'symbol':symbol,'interval':interval,'candles':candles,'live_price':live_ltp,'live_change':live.get('change') if live else None,'source':'KITE HISTORICAL + LIVE TICK' if live_ltp is not None else 'KITE HISTORICAL','instrument_token':tok}
    except Exception as e: return {'mode':'ERROR','error':str(e),'symbol':symbol,'candles':[]}

# ---------------- technical analysis + confirmed pattern alerts ----------------
def _ta_sma(values, period):
    if len(values) < period: return None
    return sum(values[-period:]) / period

def _ta_ema_series(values, period):
    if not values: return []
    alpha = 2 / (period + 1)
    out = [float(values[0])]
    for value in values[1:]: out.append(float(value) * alpha + out[-1] * (1 - alpha))
    return out

def _ta_rsi(values, period=14):
    if len(values) <= period: return None
    changes = [values[i] - values[i-1] for i in range(1, len(values))]
    gains = [max(x, 0) for x in changes[-period:]]
    losses = [max(-x, 0) for x in changes[-period:]]
    avg_gain = sum(gains) / period; avg_loss = sum(losses) / period
    if avg_loss == 0: return 100.0 if avg_gain else 50.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))

def _ta_candle_patterns(candles, i):
    c = candles[i]
    o, h, l, cl = [float(c.get(k) or 0) for k in ('open','high','low','close')]
    rng = max(h-l, 1e-9); body = abs(cl-o); upper = h-max(o,cl); lower = min(o,cl)-l
    out=[]
    if body <= rng * 0.10: out.append(('Doji','neutral'))
    if body > 0 and lower >= body*2 and upper <= body*1.2 and cl >= o:
        out.append(('Hammer','bullish'))
    if body > 0 and upper >= body*2 and lower <= body*1.2 and cl <= o:
        out.append(('Shooting Star','bearish'))
    if i >= 1:
        p=candles[i-1]; po=float(p.get('open') or 0); pc=float(p.get('close') or 0)
        if pc < po and cl > o and o <= pc and cl >= po:
            out.append(('Bullish Engulfing','bullish'))
        if pc > po and cl < o and o >= pc and cl <= po:
            out.append(('Bearish Engulfing','bearish'))
        pbody=abs(pc-po)
        if pbody > body*1.4 and min(po,pc) < min(o,cl) and max(po,pc) > max(o,cl):
            if pc < po and cl > o: out.append(('Bullish Harami','bullish'))
            if pc > po and cl < o: out.append(('Bearish Harami','bearish'))
    if i >= 2:
        a,b=candles[i-2],candles[i-1]
        ao=float(a.get('open') or 0); ac=float(a.get('close') or 0)
        bo=float(b.get('open') or 0); bc=float(b.get('close') or 0)
        bsmall=abs(bc-bo) <= max(abs(ac-ao)*0.45, rng*0.12)
        amid=(ao+ac)/2
        if ac < ao and bsmall and cl > o and cl > amid: out.append(('Morning Star','bullish'))
        if ac > ao and bsmall and cl < o and cl < amid: out.append(('Evening Star','bearish'))
    return out

def _ta_parse_datetime(value):
    try:
        dt=datetime.fromisoformat(str(value).replace('Z','+00:00'))
        if dt.tzinfo is None: dt=dt.replace(tzinfo=IST)
        return dt.astimezone(timezone.utc)
    except Exception: return None

def _ta_confirmed_patterns(candles):
    found=[]
    start=max(0,len(candles)-14)
    for i in range(start,max(start,len(candles)-1)):
        for name,direction in _ta_candle_patterns(candles,i):
            confirm=candles[i+1]
            ph=float(candles[i].get('high') or 0); pl=float(candles[i].get('low') or 0)
            cc=float(confirm.get('close') or 0)
            if direction=='bullish' and cc>ph:
                found.append({'pattern':name,'direction':'bullish','pattern_at':str(candles[i].get('date')),'confirmed_at':str(confirm.get('date')),'trigger_price':ph,'confirmation_price':cc,'message':f'{name} follow-through confirmed: next completed candle closed above {ph:.2f}.'})
            elif direction=='bearish' and cc<pl:
                found.append({'pattern':name,'direction':'bearish','pattern_at':str(candles[i].get('date')),'confirmed_at':str(confirm.get('date')),'trigger_price':pl,'confirmation_price':cc,'message':f'{name} follow-through confirmed: next completed candle closed below {pl:.2f}.'})
            elif direction=='neutral' and (cc>ph or cc<pl):
                up=cc>ph; found.append({'pattern':'Doji Breakout','direction':'bullish' if up else 'bearish','pattern_at':str(candles[i].get('date')),'confirmed_at':str(confirm.get('date')),'trigger_price':ph if up else pl,'confirmation_price':cc,'message':f'Doji breakout confirmed to the {"upside" if up else "downside"}.'})
    return found

def _ta_record_events(symbol, interval, events):
    global technical_events
    if not events: return
    with tech_lock:
        known={x.get('fingerprint') for x in technical_events}
        changed=False
        for ev in events:
            fp='|'.join([symbol,interval,ev['pattern'],ev['direction'],ev['pattern_at'],ev['confirmed_at']])
            if fp in known: continue
            event={'id':int(time.time()*1000),'fingerprint':fp,'symbol':symbol,'interval':interval,**ev,'broker':active_broker().upper(),'source':active_source(),'created_at':iso()}
            if technical_events and event['id'] <= int(technical_events[-1].get('id') or 0): event['id']=int(technical_events[-1]['id'])+1
            technical_events.append(event); known.add(fp); changed=True
        if changed:
            technical_events=technical_events[-500:]
            save_json_file(TECH_EVENT_FILE,technical_events)

def build_technical_analysis(symbol, interval='5minute', days=8, record_events=False, event_not_before=None):
    raw=chart(symbol,interval,days)
    candles=sorted((raw.get('candles') or []),key=lambda x:str(x.get('date') or ''))
    if not candles:
        return {'mode':raw.get('mode','WAITING'),'symbol':symbol,'interval':interval,'source':raw.get('source'),'error':raw.get('error') or 'No broker candles available. Connect the selected broker and retry.','candles':[],'patterns':[],'confirmed_events':[]}
    # The chart endpoint marks its currently forming candle when a live tick is merged.
    # Exclude that candle from completed-candle indicators and confirmations.
    active_bar=bool(candles and (candles[-1].get('live') or market_session()=='OPEN'))
    completed=candles[:-1] if active_bar and len(candles)>1 else candles[:]
    # Keep confirmed-candle calculations for alert validation, but calculate the
    # visible dashboard indicators from the forming candle whenever a live tick exists.
    live_candle = candles[-1] if active_bar and candles[-1].get('live') else None
    indicator_candles = completed + ([live_candle] if live_candle else [])
    closes=[float(x.get('close') or 0) for x in indicator_candles]
    highs=[float(x.get('high') or 0) for x in indicator_candles]
    lows=[float(x.get('low') or 0) for x in indicator_candles]
    vols=[float(x.get('volume') or 0) for x in indicator_candles]
    last=indicator_candles[-1]; price=float(last.get('close') or 0)
    sma5=_ta_sma(closes,5); sma20=_ta_sma(closes,20); sma50=_ta_sma(closes,50); sma200=_ta_sma(closes,200)
    ema12=_ta_ema_series(closes,12); ema26=_ta_ema_series(closes,26)
    macd_series=[a-b for a,b in zip(ema12,ema26)] if len(ema12)==len(ema26) else []
    signal_series=_ta_ema_series(macd_series,9) if macd_series else []
    macd=macd_series[-1] if macd_series else None; macd_signal=signal_series[-1] if signal_series else None
    macd_hist=(macd-macd_signal) if macd is not None and macd_signal is not None else None
    rsi=_ta_rsi(closes,14)
    tr=[]
    for i,c in enumerate(completed):
        prev=closes[i-1] if i else float(c.get('close') or 0)
        tr.append(max(float(c.get('high') or 0)-float(c.get('low') or 0),abs(float(c.get('high') or 0)-prev),abs(float(c.get('low') or 0)-prev)))
    atr=sum(tr[-14:])/min(14,len(tr)) if tr else None
    bbmid=sma20; bbstd=(statistics.pstdev(closes[-20:]) if len(closes)>=20 else None)
    bbup=bbmid+2*bbstd if bbmid is not None and bbstd is not None else None
    bblow=bbmid-2*bbstd if bbmid is not None and bbstd is not None else None
    volavg=_ta_sma(vols,20)
    signals=[]
    if sma20 is not None: signals.append(('Price vs SMA20',price>=sma20))
    if sma50 is not None: signals.append(('Price vs SMA50',price>=sma50))
    if sma200 is not None: signals.append(('Price vs SMA200',price>=sma200))
    if sma5 is not None and sma20 is not None: signals.append(('SMA5 vs SMA20',sma5>=sma20))
    if rsi is not None: signals.append(('RSI momentum',True if rsi>=55 else False if rsi<=45 else None))
    if macd_hist is not None: signals.append(('MACD momentum',macd_hist>=0))
    if bbmid is not None: signals.append(('Price vs Bollinger mid',price>=bbmid))
    bullish=sum(1 for _,v in signals if v is True); bearish=sum(1 for _,v in signals if v is False); neutral=sum(1 for _,v in signals if v is None)
    pivots={}
    if len(completed)>=2:
        # Classic daily pivots: use the prior completed trading session when intraday candles are selected.
        sessions={}
        for c in completed:
            day=str(c.get('date') or '')[:10]
            if not day: continue
            if day not in sessions: sessions[day]={'high':float(c.get('high') or 0),'low':float(c.get('low') or 0),'close':float(c.get('close') or 0)}
            else:
                sessions[day]['high']=max(sessions[day]['high'],float(c.get('high') or 0))
                sessions[day]['low']=min(sessions[day]['low'],float(c.get('low') or 0))
                sessions[day]['close']=float(c.get('close') or 0)
        session_days=sorted(sessions)
        ref=sessions[session_days[-2]] if len(session_days)>=2 else {'high':float(completed[-2].get('high') or 0),'low':float(completed[-2].get('low') or 0),'close':float(completed[-2].get('close') or 0)}
        ph,pl,pc=ref['high'],ref['low'],ref['close']
        pivot=(ph+pl+pc)/3; span=ph-pl
        pivots={'S3':pivot-2*span,'S2':pivot-span,'S1':2*pivot-ph,'P':pivot,'R1':2*pivot-pl,'R2':pivot+span,'R3':pivot+2*span}
    recent=completed[-30:]
    support=min((float(x.get('low') or 0) for x in recent),default=None)
    resistance=max((float(x.get('high') or 0) for x in recent),default=None)
    patterns=[]
    for i in range(max(0,len(completed)-10),len(completed)):
        for name,direction in _ta_candle_patterns(completed,i):
            patterns.append({'pattern':name,'direction':direction,'at':str(completed[i].get('date')),'high':completed[i].get('high'),'low':completed[i].get('low'),'status':'CONFIRMED'})
    # Live pattern candidates are shown immediately but explicitly marked provisional.
    if live_candle and len(indicator_candles)>=2:
        live_index=len(indicator_candles)-1
        for name,direction in _ta_candle_patterns(indicator_candles,live_index):
            patterns.append({'pattern':name,'direction':direction,'at':str(live_candle.get('date')),'high':live_candle.get('high'),'low':live_candle.get('low'),'status':'PROVISIONAL'})
    confirmed=_ta_confirmed_patterns(completed)
    if event_not_before:
        cutoff=_ta_parse_datetime(event_not_before)
        confirmed=[x for x in confirmed if cutoff is None or (_ta_parse_datetime(x.get('confirmed_at')) is not None and _ta_parse_datetime(x.get('confirmed_at')) >= cutoff)]
    if record_events: _ta_record_events(symbol.upper(),interval,confirmed)
    live_price=safe_num(raw.get('live_price'))
    return {'mode':raw.get('mode','WAITING'),'broker':active_broker(),'symbol':symbol.upper(),'interval':interval,'source':raw.get('source'),'generated_at':iso(),
        'quote':{'ltp':live_price if live_price is not None else price,'change':raw.get('live_change')},
        'candles':candles[-260:],'indicators':{'sma5':sma5,'sma20':sma20,'sma50':sma50,'sma200':sma200,'rsi14':rsi,'macd':macd,'macd_signal':macd_signal,'macd_hist':macd_hist,'atr14':atr,'bb_upper':bbup,'bb_mid':bbmid,'bb_lower':bblow,'volume_avg20':volavg},
        'summary':{'bullish':bullish,'bearish':bearish,'neutral':neutral,'total':len(signals),'verdict':'Bullish' if bullish>bearish else 'Bearish' if bearish>bullish else 'Neutral'},
        'pivots':pivots,'support':support,'resistance':resistance,'signals':[{'label':k,'bullish':v,'bias':'bullish' if v is True else 'bearish' if v is False else 'neutral'} for k,v in signals],
        'patterns':patterns[-12:],'confirmed_events':confirmed[-12:],'candle_status':'PROVISIONAL' if live_candle else 'CONFIRMED','indicator_basis':'LIVE FORMING CANDLE' if live_candle else 'LAST COMPLETED CANDLE',
        'note':'Indicators and patterns are calculated from the selected broker candle feed. Follow-through alerts require a subsequent completed candle close beyond the pattern candle high/low; patterns alone are not trade signals.'}

@app.get('/api/technical/monitors')
def get_technical_monitors():
    with tech_lock: return {'monitors':list(technical_monitors),'max_monitors':10}

@app.post('/api/technical/monitors')
def add_technical_monitor(payload:dict=Body(...)):
    global technical_monitors
    symbol=str(payload.get('symbol') or '').upper().strip(); interval=str(payload.get('interval') or '5minute')
    allowed={'minute','3minute','5minute','10minute','15minute','30minute','60minute','day'}
    if not symbol or interval not in allowed: return {'saved':False,'error':'Enter a symbol and a supported timeframe.'}
    try:
        row=find_instrument(symbol)
        if not row: return {'saved':False,'error':f'Instrument not found for {symbol}. Connect the selected broker first.'}
        # Subscribe to live ticks so the chart endpoint can mark the active candle correctly.
        if active_broker()=='kite':
            tok=int(row['instrument_token'])
            if kite_ticker and provider.get('connected') and tok not in kite_subscribed:
                kite_ticker.subscribe([tok]); kite_ticker.set_mode(kite_ticker.MODE_QUOTE,[tok]); kite_subscribed.add(tok)
        else:
            key=str(row.get('instrument_key'))
            if upstox_streamer and upstox_provider.get('connected'):
                try: upstox_streamer.subscribe([key],'full')
                except Exception: pass
        with tech_lock:
            existing=next((m for m in technical_monitors if m.get('symbol')==symbol and m.get('interval')==interval),None)
            if existing: return {'saved':True,'monitor':existing,'monitors':technical_monitors,'already_exists':True}
            if len(technical_monitors)>=10: return {'saved':False,'error':'Maximum 10 monitored symbol/timeframe pairs. Remove one before adding another.'}
            item={'id':int(time.time()*1000),'symbol':symbol,'interval':interval,'enabled':True,'created_at':iso()}
            technical_monitors.append(item); save_json_file(TECH_MONITOR_FILE,technical_monitors)
        return {'saved':True,'monitor':item,'monitors':technical_monitors}
    except Exception as e: return {'saved':False,'error':str(e)[:240]}

@app.delete('/api/technical/monitors/{monitor_id}')
def delete_technical_monitor(monitor_id:int):
    global technical_monitors
    with tech_lock:
        before=len(technical_monitors); technical_monitors=[m for m in technical_monitors if int(m.get('id') or 0)!=monitor_id]
        if len(technical_monitors)!=before: save_json_file(TECH_MONITOR_FILE,technical_monitors)
        return {'deleted':len(technical_monitors)<before,'monitors':technical_monitors}

@app.get('/api/technical/events')
def get_technical_events(after_id:int=0,limit:int=50):
    with tech_lock:
        rows=[x for x in technical_events if int(x.get('id') or 0)>after_id]
        return {'events':rows[-max(1,min(limit,100)):],'latest_id':int(technical_events[-1].get('id') or 0) if technical_events else 0}

@app.get('/api/technical/{symbol}')
def technical_analysis(symbol:str, interval:str='5minute', days:int=8):
    allowed={'minute','3minute','5minute','10minute','15minute','30minute','60minute','day'}
    if interval not in allowed: return {'mode':'ERROR','error':f'Unsupported interval: {interval}'}
    try: return build_technical_analysis(symbol.upper().strip(),interval,max(1,min(days,500)),False)
    except Exception as e: return {'mode':'ERROR','symbol':symbol,'error':str(e)[:240]}

def technical_monitor_worker():
    # Monitor explicitly selected symbols frequently. Historical candles are cached;
    # the latest broker WebSocket tick is merged on every analysis pass.
    while True:
        try:
            if market_session()=='OPEN':
                st=upstox_provider if active_broker()=='upstox' else provider
                if st.get('connected'):
                    with tech_lock: monitors=[dict(m) for m in technical_monitors if m.get('enabled',True)]
                    for m in monitors[:10]:
                        try:
                            row=find_instrument(m['symbol'])
                            if row and active_broker()=='kite' and kite_ticker and provider.get('connected'):
                                tok=int(row['instrument_token'])
                                if tok not in kite_subscribed:
                                    kite_ticker.subscribe([tok]); kite_ticker.set_mode(kite_ticker.MODE_QUOTE,[tok]); kite_subscribed.add(tok)
                            elif row and active_broker()=='upstox' and upstox_streamer and upstox_provider.get('connected'):
                                key=str(row.get('instrument_key'))
                                if key not in upstox_market_state: upstox_streamer.subscribe([key],'full')
                            days=260 if m['interval']=='day' else (30 if m['interval']=='60minute' else 8)
                            build_technical_analysis(m['symbol'],m['interval'],days,True,m.get('created_at'))
                        except Exception as e:
                            print(f"[technical-alerts] {m.get('symbol')} {m.get('interval')}: {str(e)[:140]}")
                        time.sleep(0.25)
        except Exception as e: print(f"[technical-alerts] worker: {str(e)[:160]}")
        time.sleep(5)

# ---------------- live movers/breadth ----------------
def is_stock_equity(row):
    """Return True only for normal cash-market equity shares.

    Kite exposes several NSE debt/ETF/iNAV instruments with instrument_type=EQ.
    Therefore instrument_type alone is NOT sufficient for a stock screener.
    """
    if not row or row.get('exchange') != 'NSE' or row.get('segment') != 'NSE':
        return False
    if row.get('instrument_type') != 'EQ':
        return False
    sym=str(row.get('tradingsymbol') or '').upper().strip()
    name=str(row.get('name') or '').upper().strip()
    # Government securities / SDL / T-bills / other debt-like symbols.
    debt_markers=('SDL','GSEC','GOVT SEC','GOVERNMENT SEC','TREASURY BILL','T-BILL','ZERO COUPON','DEBENTURE','NCD')
    if any(sym.endswith(m) for m in ('-SG','-GS','-TB')):
        return False
    if 'INAV' in sym and 'ETF' not in sym:
        return False
    if any(m in name for m in debt_markers):
        return False
    # ETFs / index funds / iNAVs can also arrive as instrument_type=EQ.
    if 'ETF' in sym or 'ETF' in name or 'EXCHANGE TRADED FUND' in name:
        return False
    if 'INAV' in sym or 'INAV' in name or 'INDICATIVE NAV' in name:
        return False
    return True

def equity_snapshot(core_only=True):
    if active_broker()=='upstox':
        with lock:
            out=[]
            for x in upstox_market_state.values():
                sym=str(x.get('tradingsymbol') or '').upper()
                if core_only and sym not in CORE_STOCKS: continue
                if str(x.get('segment',''))!='NSE_EQ': continue
                ltp=safe_num(x.get('last_price'))
                if ltp is None or ltp<=0: continue
                out.append(x)
            return out
    with lock:
        out=[]
        for x in market_state.values():
            sym=str(x.get('tradingsymbol') or '').upper(); ok=is_stock_equity(x) or (sym in CORE_STOCKS and x.get('exchange') in (None,'NSE') and x.get('instrument_type') in (None,'EQ'))
            if not ok or (core_only and sym not in CORE_STOCKS): continue
            ltp=safe_num(x.get('last_price')); close=safe_num((x.get('ohlc') or {}).get('close'))
            if ltp is None or ltp<=0 or (close is not None and close<=0): continue
            out.append(x)
        return out

@app.get('/api/market/movers')
def movers():
    xs=equity_snapshot(); xs.sort(key=lambda x:x.get('change',0),reverse=True)
    slim=lambda r:[{k:v[k] for k in ('instrument_token','tradingsymbol','last_price','change','volume')} for v in r]
    return {'mode':'LIVE' if xs else provider['mode'],'gainers':slim(xs[:15]),'losers':slim(list(reversed(xs[-15:]))),'count':len(xs),'scope':'NIFTY 50 + NIFTY BANK'}
@app.get('/api/market/breadth')
def breadth():
    xs=equity_snapshot(); a=sum(1 for x in xs if x.get('change',0)>0.05); d=sum(1 for x in xs if x.get('change',0)<-0.05)
    return {'mode':'LIVE' if xs else provider['mode'],'advance':a,'decline':d,'unchanged':max(0,len(xs)-a-d),'total':len(xs),'scope':'NIFTY 50 + NIFTY BANK constituents'}

# ---------------- options engine (Black-Scholes IV/Greeks computed locally) ----------------
OPT_ALIASES={'NIFTY 50':'NIFTY','NIFTY':'NIFTY','NIFTY BANK':'BANKNIFTY','BANK NIFTY':'BANKNIFTY','BANKNIFTY':'BANKNIFTY','FINNIFTY':'FINNIFTY','NIFTY FIN SERVICE':'FINNIFTY','MIDCPNIFTY':'MIDCPNIFTY','NIFTY MID SELECT':'MIDCPNIFTY'}
SPOT_SYMBOL={'NIFTY':'NIFTY 50','BANKNIFTY':'NIFTY BANK','FINNIFTY':'NIFTY FIN SERVICE','MIDCPNIFTY':'NIFTY MID SELECT'}
RISK_FREE=0.07
option_oi_previous: dict[str,float] = {}
def option_name(u): u=u.strip().upper(); return OPT_ALIASES.get(u,u)
def expiry_rows(u):
    ensure_instruments(); name=option_name(u)
    return [r for r in kite_all.values() if r.get('exchange')=='NFO' and r.get('instrument_type') in ('CE','PE') and str(r.get('name','')).upper()==name]
def nearest_expiries(rows): return sorted({str(r.get('expiry'))[:10] for r in rows if r.get('expiry')})[:12]
def _ncdf(x): return 0.5*(1+math.erf(x/math.sqrt(2)))
def _npdf(x): return math.exp(-0.5*x*x)/math.sqrt(2*math.pi)
def bs_price(S,K,T,r,v,cp):
    d1=(math.log(S/K)+(r+0.5*v*v)*T)/(v*math.sqrt(T)); d2=d1-v*math.sqrt(T)
    return S*_ncdf(d1)-K*math.exp(-r*T)*_ncdf(d2) if cp=='CE' else K*math.exp(-r*T)*_ncdf(-d2)-S*_ncdf(-d1)
def implied_vol(price,S,K,T,cp,r=RISK_FREE):
    if not price or price<=0 or not S or T<=0: return None
    disc=K*math.exp(-r*T)
    if price<=max(0,(S-disc) if cp=='CE' else (disc-S))+1e-6 or bs_price(S,K,T,r,5.0,cp)<price: return None
    lo,hi=0.01,5.0
    for _ in range(60):
        mid=(lo+hi)/2
        if bs_price(S,K,T,r,mid,cp)>price: hi=mid
        else: lo=mid
    return (lo+hi)/2
def greeks(S,K,T,v,cp,r=RISK_FREE):
    if not v or T<=0 or not S: return {}
    sq=math.sqrt(T); d1=(math.log(S/K)+(r+0.5*v*v)*T)/(v*sq); d2=d1-v*sq
    delta=_ncdf(d1) if cp=='CE' else _ncdf(d1)-1
    theta=(-(S*_npdf(d1)*v)/(2*sq)-(r*K*math.exp(-r*T)*_ncdf(d2) if cp=='CE' else -r*K*math.exp(-r*T)*_ncdf(-d2)))/365
    return {'delta':round(delta,3),'gamma':round(_npdf(d1)/(S*v*sq),5),'theta':round(theta,2),'vega':round(S*_npdf(d1)*sq/100,2)}

def kite_quote_many(keys):
    out={}; c=require_kite()
    for i in range(0,len(keys),400): out.update(c.quote(keys[i:i+400]))
    return out

def get_spot(name):
    r=kite_by_symbol.get('NSE:'+SPOT_SYMBOL.get(name,name))
    if not r: return None
    x=market_state.get(int(r['instrument_token']))
    if x and x.get('last_price') is not None: return x['last_price']
    try: return require_kite().quote([instrument_key(r)])[instrument_key(r)].get('last_price')
    except Exception: return None

@app.get('/api/options/{underlying}')
def options(underlying:str, expiry:str|None=None, strikes:int=12):
    name=option_name(underlying); strikes=max(3,min(strikes,40)); ck=f'opt:{active_broker()}:{name}:{expiry}:{strikes}'; hit=cache_get(ck)
    if hit: return hit
    try:
        if active_broker()=='upstox':
            aliases={'NIFTY':'NIFTY 50','BANKNIFTY':'NIFTY BANK','FINNIFTY':'NIFTY FIN SERVICE','MIDCPNIFTY':'NIFTY MID SELECT'}
            base=aliases.get(name,name)
            under=find_instrument(base)
            if not under: return {'mode':'ERROR','error':f'Upstox underlying not found: {underlying}','underlying':underlying,'expiries':[]}
            ukey=str(under.get('instrument_key'))
            contracts=upstox_get('/option/contract',{'instrument_key':ukey}) or []
            exps=sorted({str(x.get('expiry'))[:10] for x in contracts if x.get('expiry')})
            if not exps: return {'mode':'ERROR','error':'No active Upstox option expiries found','underlying':underlying,'expiries':[]}
            expiry=expiry if expiry in exps else exps[0]
            rr=requests.get(UPSTOX_API+'/option/chain',headers=upstox_headers(),params={'instrument_key':ukey,'expiry_date':expiry},timeout=12); rr.raise_for_status(); data=rr.json().get('data') or []
            if not data: return {'mode':'ERROR','error':'Upstox returned no option-chain rows','underlying':underlying,'expiry':expiry,'expiries':exps}
            spot=safe_num(data[0].get('underlying_spot_price'))
            full=[]
            for row in data:
                K=safe_num(row.get('strike_price')); c=row.get('call_options') or {}; put=row.get('put_options') or {}
                def side(x):
                    md=x.get('market_data') or {}; g=x.get('option_greeks') or {}
                    return {'symbol':None,'instrument_key':x.get('instrument_key'),'ltp':safe_num(md.get('ltp')),'change':None,'oi':safe_num(md.get('oi')) or 0,'oi_change_poll':(safe_num(md.get('oi'))-safe_num(md.get('prev_oi')) if md.get('prev_oi') is not None else None),'volume':md.get('volume'),'iv':g.get('iv'),'delta':g.get('delta'),'gamma':g.get('gamma'),'theta':g.get('theta'),'vega':g.get('vega'),'bid':md.get('bid_price'),'ask':md.get('ask_price')}
                full.append({'strike':K,'call':side(c),'put':side(put)})
            full=[x for x in full if x['strike'] is not None]; full.sort(key=lambda x:x['strike'])
            call_oi=sum(x['call']['oi'] for x in full); put_oi=sum(x['put']['oi'] for x in full)
            mp=None
            if call_oi or put_oi:
                mp=min((x['strike'] for x in full),key=lambda s:sum(max(0,s-y['strike'])*y['call']['oi']+max(0,y['strike']-s)*y['put']['oi'] for y in full))
            atm=min((x['strike'] for x in full),key=lambda k:abs(k-spot)) if spot and full else None
            i=next((i for i,x in enumerate(full) if x['strike']==atm),len(full)//2); window=full[max(0,i-strikes):i+strikes+1]
            return cache_put(ck,{'mode':'LIVE','source':'UPSTOX OPTION CHAIN','underlying':underlying,'expiry':expiry,'expiries':exps,'spot':spot,'atm':atm,'atm_iv':next((v for v in [next((x['call']['iv'] for x in full if x['strike']==atm),None),next((x['put']['iv'] for x in full if x['strike']==atm),None)] if v is not None),None),'lot_size':next((x.get('lot_size') for x in contracts if str(x.get('expiry'))[:10]==expiry),None),'pcr':round(put_oi/call_oi,3) if call_oi else None,'total_call_oi':call_oi,'total_put_oi':put_oi,'max_pain':mp,'call_wall':max(full,key=lambda x:x['call']['oi'])['strike'] if call_oi else None,'put_wall':max(full,key=lambda x:x['put']['oi'])['strike'] if put_oi else None,'rows':window,'scope':'Upstox live option chain for the selected expiry'},5)
        if not kite_access_token: return {'mode':'OFFLINE','error':'Kite is not connected. Click CONNECT KITE first.','underlying':underlying,'expiries':[]}
        rows=expiry_rows(underlying)
        if not rows: return {'mode':'ERROR','error':f'No NFO option instruments found for {name}.','underlying':underlying,'expiries':[]}
        exps=nearest_expiries(rows); expiry=expiry if expiry in exps else exps[0]
        rows=[r for r in rows if str(r.get('expiry'))[:10]==expiry]
        spot=get_spot(name); q=kite_quote_many([instrument_key(r) for r in rows])
        exp_dt=datetime.strptime(expiry,'%Y-%m-%d').replace(hour=15,minute=30,tzinfo=IST)
        T=max((exp_dt-datetime.now(IST)).total_seconds()/(365*86400),1e-6)
        by={}
        for r in rows: by.setdefault(float(r['strike']),{})[r['instrument_type']]=r
        strike_list=sorted(by)
        def side(r,K):
            if not r: return {'symbol':None,'ltp':None,'oi':0,'volume':None,'iv':None}
            x=q.get(instrument_key(r),{}); ltp=x.get('last_price'); iv=implied_vol(ltp,spot,K,T,r['instrument_type']); oi=float(x.get('oi') or 0)
            key=f'{expiry}:{r.get("instrument_token")}' ; prev=option_oi_previous.get(key); option_oi_previous[key]=oi
            return {'symbol':r.get('tradingsymbol'),'ltp':ltp,'change':x.get('net_change'),'oi':oi,'oi_change_poll':(oi-prev if prev is not None else None),'volume':x.get('volume'),'iv':round(iv*100,2) if iv else None,**greeks(spot,K,T,iv,r['instrument_type'])}
        full=[{'strike':K,'call':side(by[K].get('CE'),K),'put':side(by[K].get('PE'),K)} for K in strike_list]
        call_oi=sum(x['call']['oi'] for x in full); put_oi=sum(x['put']['oi'] for x in full)
        mp=min(strike_list,key=lambda s:sum(max(0,s-x['strike'])*x['call']['oi']+max(0,x['strike']-s)*x['put']['oi'] for x in full)) if full and (call_oi or put_oi) else None
        atm=min(strike_list,key=lambda k:abs(k-spot)) if spot and strike_list else (strike_list[len(strike_list)//2] if strike_list else None)
        i=strike_list.index(atm) if atm in strike_list else 0; window=full[max(0,i-strikes):i+strikes+1]
        atm_row=next((x for x in full if x['strike']==atm),None); ivs=[v for v in ((atm_row or {}).get('call',{}).get('iv'),(atm_row or {}).get('put',{}).get('iv')) if v]
        res={'mode':'LIVE','source':'ZERODHA KITE QUOTES','calc':'IV/Greeks computed locally (Black-Scholes, r=7%, spot-based)','underlying':underlying,'expiry':expiry,'expiries':exps,'spot':spot,'atm':atm,'atm_iv':round(sum(ivs)/len(ivs),2) if ivs else None,'lot_size':rows[0].get('lot_size'),
             'pcr':round(put_oi/call_oi,3) if call_oi else None,'total_call_oi':call_oi,'total_put_oi':put_oi,'max_pain':mp,
             'call_wall':max(full,key=lambda x:x['call']['oi'])['strike'] if call_oi else None,'put_wall':max(full,key=lambda x:x['put']['oi'])['strike'] if put_oi else None,'rows':window,'scope':'PCR, max pain and walls use every strike of the selected expiry'}
        return cache_put(ck,res,3)
    except Exception as e: return {'mode':'ERROR','error':str(e),'underlying':underlying}


# ---------------- derivatives order-flow (independent implementation) ----------------
ORDERFLOW_INDEX_ALIASES={'NIFTY':'NIFTY 50','BANKNIFTY':'NIFTY BANK','FINNIFTY':'NIFTY FIN SERVICE','MIDCPNIFTY':'NIFTY MID SELECT'}

def orderflow_kite_futures():
    ensure_instruments()
    hit=orderflow_future_cache
    if hit.get('rows') and time.time()-float(hit.get('at',0))<60: return hit['rows']
    today=datetime.now(IST).date(); grouped={}
    for r in kite_all.values():
        if r.get('exchange')!='NFO' or r.get('instrument_type')!='FUT' or not r.get('expiry') or r['expiry']<today: continue
        sym=str(r.get('name') or '').upper().strip()
        if not sym: continue
        old=grouped.get(sym)
        if old is None or r['expiry']<old['expiry']: grouped[sym]=r
    rows=[]
    for sym,r in grouped.items():
        rows.append({'symbol':sym,'name':r.get('name') or sym,'exchange':'NFO','expiry':str(r.get('expiry'))[:10],
                     'instrument_token':int(r['instrument_token']),'tradingsymbol':r.get('tradingsymbol'),'lot_size':r.get('lot_size'),
                     'sector':None,'source':'KITE INSTRUMENT MASTER'})
    rows.sort(key=lambda x:x['symbol'])
    orderflow_future_cache.update({'at':time.time(),'rows':rows})
    return rows

def _orderflow_tick_session_date(tick):
    try:
        stamp=str((tick or {}).get('timestamp') or '')
        if stamp: return datetime.fromisoformat(stamp.replace('Z','+00:00')).astimezone(IST).date()
    except Exception: pass
    return datetime.now(IST).date()

def _orderflow_queue_prev_oi(tokens):
    global orderflow_prev_oi_worker_running
    if active_broker()!='kite' or not kite_access_token: return
    with orderflow_prev_oi_lock:
        for tok in tokens:
            session_date=_orderflow_tick_session_date(market_state.get(tok)).isoformat()
            if tok in orderflow_prev_oi and orderflow_prev_oi[tok].get('session_date')!=session_date: orderflow_prev_oi.pop(tok,None)
            if tok not in orderflow_prev_oi: orderflow_prev_oi_pending.add(tok)
        if orderflow_prev_oi_worker_running or not orderflow_prev_oi_pending: return
        orderflow_prev_oi_worker_running=True
    def worker():
        global orderflow_prev_oi_worker_running
        while True:
            with orderflow_prev_oi_lock:
                tok=next(iter(orderflow_prev_oi_pending),None)
                if tok is None:
                    orderflow_prev_oi_worker_running=False
                    return
            try:
                session_date=_orderflow_tick_session_date(market_state.get(tok)); end=datetime.combine(session_date,datetime.max.time(),tzinfo=IST); start=end-timedelta(days=8)
                candles=require_kite().historical_data(tok,start,end,'day',continuous=False,oi=True) or []
                parsed=[]
                for c in candles:
                    d=c.get('date')
                    try: dd=d.date() if hasattr(d,'date') else datetime.fromisoformat(str(d)[:10]).date()
                    except Exception: continue
                    if c.get('oi') is not None: parsed.append((dd,float(c['oi'])))
                prior=[x for x in parsed if x[0]<session_date]
                if prior:
                    orderflow_prev_oi[tok]={'oi':prior[-1][1],'date':prior[-1][0].isoformat(),'session_date':session_date.isoformat(),'source':'KITE HISTORICAL DAILY OI','at':iso()}
            except Exception as e:
                provider['orderflow_oi_error']=str(e)[:180]
            finally:
                with orderflow_prev_oi_lock: orderflow_prev_oi_pending.discard(tok)
            time.sleep(0.55)  # one shared worker: conservative historical-endpoint pacing
    threading.Thread(target=worker,daemon=True).start()

def _orderflow_queue_upstox_prev_oi(rows):
    global upstox_orderflow_prev_oi_worker_running
    if active_broker()!='upstox' or not upstox_access_token: return
    with upstox_orderflow_prev_oi_lock:
        for row in rows:
            key=str(row.get('instrument_key') or '')
            tick=upstox_market_state.get(key); session_date=_orderflow_tick_session_date(tick).isoformat()
            if key in upstox_orderflow_prev_oi and upstox_orderflow_prev_oi[key].get('session_date')!=session_date: upstox_orderflow_prev_oi.pop(key,None)
            if key and key not in upstox_orderflow_prev_oi: upstox_orderflow_prev_oi_pending.add(key)
        if upstox_orderflow_prev_oi_worker_running or not upstox_orderflow_prev_oi_pending: return
        upstox_orderflow_prev_oi_worker_running=True
    def worker():
        global upstox_orderflow_prev_oi_worker_running
        while True:
            with upstox_orderflow_prev_oi_lock:
                key=next(iter(upstox_orderflow_prev_oi_pending),None)
                if key is None:
                    upstox_orderflow_prev_oi_worker_running=False
                    return
            try:
                session_date=_orderflow_tick_session_date(upstox_market_state.get(key)); start=session_date-timedelta(days=8)
                url=f"https://api.upstox.com/v3/historical-candle/{urlquote(key,safe='')}/days/1/{session_date.isoformat()}/{start.isoformat()}"
                rr=requests.get(url,headers=upstox_headers(),timeout=10); rr.raise_for_status()
                candles=(rr.json().get('data') or {}).get('candles') or []
                prior=[]
                for c in candles:
                    if len(c)<7 or c[6] is None: continue
                    try: dd=datetime.fromisoformat(str(c[0])[:10]).date()
                    except Exception: continue
                    if dd<session_date: prior.append((dd,float(c[6])))
                if prior: upstox_orderflow_prev_oi[key]={'oi':prior[-1][1],'date':prior[-1][0].isoformat(),'session_date':session_date.isoformat(),'source':'UPSTOX V3 HISTORICAL DAILY OI','at':iso()}
            except Exception as e:
                upstox_provider['orderflow_oi_error']=str(e)[:180]
            finally:
                with upstox_orderflow_prev_oi_lock: upstox_orderflow_prev_oi_pending.discard(key)
            time.sleep(0.55)
    threading.Thread(target=worker,daemon=True).start()

def _orderflow_build_up(price_change,oi_change):
    if price_change is None or oi_change is None: return 'OI PENDING'
    if abs(price_change)<0.02 or abs(oi_change)<1: return 'NEUTRAL'
    if price_change>0 and oi_change>0: return 'LONG BUILD-UP'
    if price_change>0 and oi_change<0: return 'SHORT COVERING'
    if price_change<0 and oi_change>0: return 'SHORT BUILD-UP'
    return 'LONG UNWINDING'

def _orderflow_universe_rows(universe):
    u=(universe or 'nifty50').lower()
    if active_broker()=='upstox':
        resolve_upstox_universe()
        base=list(upstox_orderflow_futures)
        rows=[]
        for r in base:
            sym=str(r.get('orderflow_symbol') or r.get('underlying_symbol') or r.get('name') or '').upper()
            if u in ('nifty50','nifty 50') and sym not in NIFTY50_CORE and sym not in ('NIFTY','NIFTY 50'): continue
            if u in ('banknifty','nifty bank') and sym not in NIFTYBANK_CORE and sym!='BANKNIFTY': continue
            rows.append({'symbol':sym,'name':r.get('name') or sym,'exchange':'NFO','expiry':str(r.get('expiry') or '')[:10],
                         'instrument_key':str(r.get('instrument_key')),'tradingsymbol':r.get('trading_symbol'),'lot_size':r.get('lot_size'),'source':'UPSTOX INSTRUMENT MASTER'})
        return rows
    base=orderflow_kite_futures(); rows=[]
    for r in base:
        sym=r['symbol']
        if u in ('nifty50','nifty 50') and sym not in NIFTY50_CORE and sym not in ('NIFTY','BANKNIFTY'): continue
        if u in ('banknifty','nifty bank') and sym not in NIFTYBANK_CORE and sym!='BANKNIFTY': continue
        rows.append(r)
    return rows

@app.get('/api/orderflow/market')
def orderflow_market(universe:str='nifty50'):
    ck=f'orderflow:market:{active_broker()}:{universe.lower()}'
    hit=cache_get(ck)
    if hit is not None: return hit
    try:
        contracts=_orderflow_universe_rows(universe)
        rows=[]; missing=[]
        if active_broker()=='kite':
            toks=[int(r['instrument_token']) for r in contracts]
            _orderflow_queue_prev_oi(toks[:250])
            for r in contracts:
                tick=market_state.get(int(r['instrument_token']))
                if not tick or tick.get('last_price') is None:
                    missing.append(r['symbol']); continue
                prev=orderflow_prev_oi.get(int(r['instrument_token']))
                ltp=safe_num(tick.get('last_price')); close=safe_num((tick.get('ohlc') or {}).get('close'))
                chg=((ltp-close)/close*100) if ltp is not None and close else None
                oi=safe_num(tick.get('oi')); poi=safe_num(prev.get('oi')) if prev else None
                d_oi=(oi-poi) if oi is not None and poi is not None else None
                rows.append({**r,'ltp':ltp,'prev_close':close,'price_change_pct':chg,'price_change_abs':(ltp-close) if ltp is not None and close is not None else None,
                             'oi':oi,'prev_oi':poi,'oi_change':d_oi,'oi_change_pct':(d_oi/poi*100) if d_oi is not None and poi else None,
                             'build_up':_orderflow_build_up(chg,d_oi),'timestamp':tick.get('timestamp'),'mode':'LIVE','source':'KITE FULL-MODE WEBSOCKET'})
        else:
            _orderflow_queue_upstox_prev_oi(contracts)
            for r in contracts:
                key=str(r.get('instrument_key')); tick=upstox_market_state.get(key)
                if not tick or tick.get('last_price') is None:
                    missing.append(r['symbol']); continue
                ltp=safe_num(tick.get('last_price')); close=safe_num((tick.get('ohlc') or {}).get('close')); oi=safe_num(tick.get('oi'))
                chg=((ltp-close)/close*100) if ltp is not None and close else None
                prev=upstox_orderflow_prev_oi.get(key); poi=safe_num(prev.get('oi')) if prev else None
                d_oi=(oi-poi) if oi is not None and poi is not None else None
                rows.append({**r,'ltp':ltp,'prev_close':close,'price_change_pct':chg,'price_change_abs':(ltp-close) if ltp is not None and close is not None else None,
                             'oi':oi,'prev_oi':poi,'oi_change':d_oi,'oi_change_pct':(d_oi/poi*100) if d_oi is not None and poi else None,
                             'build_up':_orderflow_build_up(chg,d_oi),'timestamp':tick.get('timestamp'),
                             'mode':'LIVE','source':'UPSTOX V3 WEBSOCKET'})
        rows.sort(key=lambda x:(x.get('price_change_pct') is None, -(x.get('price_change_pct') or 0)))
        up=sum(1 for x in rows if (x.get('price_change_pct') or 0)>0.02); down=sum(1 for x in rows if (x.get('price_change_pct') or 0)<-0.02); flat=len(rows)-up-down
        buildup={k:sum(1 for x in rows if x.get('build_up')==k) for k in ('LONG BUILD-UP','SHORT COVERING','SHORT BUILD-UP','LONG UNWINDING','OI PENDING','NEUTRAL')}
        st=upstox_provider if active_broker()=='upstox' else provider
        result={'mode':'LIVE' if rows else 'WAITING','broker':active_broker(),'source':active_source()+' FUTURES WEBSOCKET','generated_at':iso(),'session':market_session(),
                'universe':universe,'total_contracts':len(contracts),'received':len(rows),'missing_ticks':len(missing),'missing_symbols':missing[:30],
                'breadth':{'up':up,'down':down,'flat':flat},'buildup':buildup,'rows':rows,
                'note':'Build-up requires current futures OI and the previous completed session OI. Until both are available it is labelled OI PENDING; no synthetic OI is generated.',
                'stream_connected':bool(st.get('connected'))}
        return cache_put(ck,result,3)
    except Exception as e:
        return {'mode':'ERROR','broker':active_broker(),'source':active_source(),'error':str(e),'rows':[]}

@app.get('/api/orderflow/detail/{symbol}')
def orderflow_detail(symbol:str, days:int=2):
    sym=symbol.upper().strip(); days=max(1,min(days,5)); contracts=_orderflow_universe_rows('all')
    row=next((x for x in contracts if str(x.get('symbol')).upper()==sym),None)
    if not row: return {'mode':'ERROR','error':f'No active futures contract found for {sym}','symbol':sym}
    try:
        if active_broker()=='kite':
            tok=int(row['instrument_token']); tick=market_state.get(tok) or {}
            _orderflow_queue_prev_oi([tok])
            if not tick and kite_access_token:
                q=require_kite().quote([instrument_key(kite_all[tok])]); tick=q.get(instrument_key(kite_all[tok]),{})
            end=datetime.now(IST); start=end-timedelta(days=days+2)
            candles=require_kite().historical_data(tok,start,end,'5minute',continuous=False,oi=True) or []
            candles=[{'date':str(c.get('date').isoformat() if hasattr(c.get('date'),'isoformat') else c.get('date')),'open':safe_num(c.get('open')),'high':safe_num(c.get('high')),'low':safe_num(c.get('low')),'close':safe_num(c.get('close')),'volume':c.get('volume'),'oi':safe_num(c.get('oi'))} for c in candles]
            oi_prev=orderflow_prev_oi.get(tok); current_oi=safe_num(tick.get('oi')); d_oi=(current_oi-float(oi_prev['oi'])) if current_oi is not None and oi_prev else None
            ltp=safe_num(tick.get('last_price')); prev_close=safe_num((tick.get('ohlc') or {}).get('close')); pchg=((ltp-prev_close)/prev_close*100) if ltp is not None and prev_close else None
            build=_orderflow_build_up(pchg,d_oi)
        else:
            key=str(row.get('instrument_key')); _orderflow_queue_upstox_prev_oi([row]); tick=upstox_market_state.get(key) or {}; ltp=safe_num(tick.get('last_price')); prev_close=safe_num((tick.get('ohlc') or {}).get('close')); pchg=((ltp-prev_close)/prev_close*100) if ltp is not None and prev_close else None
            candles=[]; current_oi=safe_num(tick.get('oi')); oi_prev=upstox_orderflow_prev_oi.get(key); poi=safe_num(oi_prev.get('oi')) if oi_prev else None; d_oi=(current_oi-poi) if current_oi is not None and poi is not None else None; build=_orderflow_build_up(pchg,d_oi)
            try:
                unit='minutes'; interval='5'; today=datetime.now(IST).date(); fr=today-timedelta(days=days+2)
                url=f"https://api.upstox.com/v3/historical-candle/{urlquote(key,safe='')}/{unit}/{interval}/{today.isoformat()}/{fr.isoformat()}"
                rr=requests.get(url,headers=upstox_headers(),timeout=12); rr.raise_for_status()
                for c in (rr.json().get('data') or {}).get('candles') or []:
                    candles.append({'date':str(c[0]),'open':safe_num(c[1]),'high':safe_num(c[2]),'low':safe_num(c[3]),'close':safe_num(c[4]),'volume':c[5] if len(c)>5 else None,'oi':safe_num(c[6]) if len(c)>6 else None})
            except Exception as e: pass
        try:
            opt=options(sym,strikes=10)
            if opt.get('mode')!='LIVE': opt=None
        except Exception: opt=None
        spot_symbol=ORDERFLOW_INDEX_ALIASES.get(sym,sym)
        spot_tick=None
        if active_broker()=='kite':
            sr=kite_by_symbol.get('NSE:'+spot_symbol)
            if sr: spot_tick=market_state.get(int(sr['instrument_token']))
        else:
            sr=upstox_instruments.get(spot_symbol) or upstox_instruments.get(sym)
            if sr: spot_tick=upstox_market_state.get(str(sr.get('instrument_key')))
        spot_change=safe_num(spot_tick.get('change')) if spot_tick else None
        recent=[c for c in candles if c.get('close') is not None]
        last_hour=None
        if len(recent)>=2:
            sample=recent[-13] if len(recent)>=13 else recent[0]
            last_hour=pct(recent[-1]['close'],sample['close'])
        pcr=safe_num(opt.get('pcr')) if opt else None
        checks=[
            {'label':'Futures price + OI confirm','status':True if build in ('LONG BUILD-UP','SHORT BUILD-UP') else (False if build in ('SHORT COVERING','LONG UNWINDING') else None),'detail':build},
            {'label':'Spot confirms direction','status':(spot_change is not None and pchg is not None and (spot_change*pchg)>0) if spot_change is not None and pchg is not None else None,'detail':f'Spot {spot_change:+.2f}% · Future {pchg:+.2f}%' if spot_change is not None and pchg is not None else 'Spot tick unavailable'},
            {'label':'Last-hour price agrees','status':(last_hour is not None and pchg is not None and last_hour*pchg>0) if last_hour is not None and pchg is not None else None,'detail':f'Last-hour {last_hour:+.2f}%' if last_hour is not None else 'Not enough 5-minute candles'},
            {'label':'Options OI skew','status':(pcr>=1 if pcr is not None and pchg is not None and pchg>0 else (pcr<1 if pcr is not None and pchg is not None and pchg<0 else None)),'detail':f'PCR {pcr:.2f}' if pcr is not None else 'Option chain unavailable'},
            {'label':'Sector confirmation','status':None,'detail':'Sector-level futures breadth is not yet available for this instrument'}]
        return {'mode':'LIVE' if tick else 'WAITING','broker':active_broker(),'source':active_source(),'symbol':sym,'contract':row,'quote':{'ltp':ltp,'prev_close':prev_close,'price_change_pct':pchg,'oi':current_oi,'prev_oi':oi_prev.get('oi') if oi_prev else None,'oi_change':d_oi,'oi_change_pct':(d_oi/oi_prev['oi']*100) if d_oi is not None and oi_prev and oi_prev.get('oi') else None,'build_up':build,'timestamp':tick.get('timestamp')},
                'candles':candles,'options':opt,'checks':checks,'conviction':sum(1 for c in checks if c['status'] is True),'conviction_available':sum(1 for c in checks if c['status'] is not None),
                'oi_previous_source':oi_prev.get('source') if oi_prev else None,'note':'Option PCR is open-interest context, not proof of fresh writing. Conviction checks are descriptive and do not constitute a trade signal.'}
    except Exception as e:
        return {'mode':'ERROR','broker':active_broker(),'source':active_source(),'symbol':sym,'error':str(e)}


# ---------------- global / macro data ----------------
GLOBAL_SYMBOLS = {
    'S&P 500':'^GSPC','NASDAQ':'^IXIC','DOW JONES':'^DJI','NIKKEI 225':'^N225',
    'HANG SENG':'^HSI','FTSE 100':'^FTSE','DAX':'^GDAXI','EURO STOXX 50':'^STOXX50E',
    'GOLD FUT':'GC=F','BRENT FUT':'BZ=F','WTI FUT':'CL=F','DXY':'DX-Y.NYB',
    'USD/INR':'INR=X','BITCOIN':'BTC-USD','US 10Y':'^TNX'
}

def yahoo_quote(symbol):
    ck=f'yahoo:{symbol}'
    hit=cache_get(ck)
    if hit is not None: return hit
    url=f'https://query1.finance.yahoo.com/v8/finance/chart/{urlquote(symbol, safe="")}'
    try:
        r=requests.get(url, params={'range':'1d','interval':'5m','includePrePost':'true'}, timeout=7, headers={'User-Agent':'Mozilla/5.0 RioX-Terminal/2.2'})
        r.raise_for_status(); data=r.json()['chart']['result'][0]
        meta=data.get('meta') or {}; price=meta.get('regularMarketPrice') or meta.get('previousClose')
        prev=meta.get('previousClose') or meta.get('chartPreviousClose')
        out={'symbol':symbol,'value':safe_num(price),'change':pct(safe_num(price),safe_num(prev)) if price is not None and prev else 0,'previous_close':prev,'currency':meta.get('currency'),'exchange':meta.get('exchangeName'),'timestamp':iso(),'source':'Yahoo Finance public chart endpoint'}
        return cache_put(ck,out,20)
    except Exception as e:
        return {'symbol':symbol,'value':None,'change':None,'error':str(e)[:120],'source':'Yahoo Finance public chart endpoint'}

@app.get('/api/global-markets')
def global_markets():
    if active_broker()=='upstox':
        load_upstox_global_instruments()
        wanted=['S&P 500','NASDAQ','DOW JONES','NIKKEI 225','HANG SENG','FTSE 100','DAX','EURO STOXX 50','GOLD','OIL (BRENT)','OIL (WTI)','USD INR','BITCOIN']
        rows=[]
        for label in wanted:
            cand=next((r for n,r in upstox_global_instruments.items() if label.upper() in n or n in label.upper()),None)
            if not cand: continue
            key=str(cand.get('instrument_key')); x=upstox_market_state.get(key)
            if not x:
                try:
                    rr=requests.get('https://api.upstox.com/v3/market-quote/ltp',headers=upstox_headers(),params={'instrument_key':key},timeout=8); data=(rr.json().get('data') or {}); raw=data.get(key) or (next(iter(data.values())) if data else {}); lp=safe_num(raw.get('last_price')); cp=safe_num(raw.get('ohlc',{}).get('close')); x={'last_price':lp,'change':pct(lp,cp) if lp is not None and cp else 0}
                except Exception: x={'last_price':None,'change':None}
            rows.append({'name':label,'symbol':cand.get('trading_symbol'),'value':x.get('last_price'),'change':x.get('change'),'timestamp':iso(),'source':'UPSTOX GLOBAL INSTRUMENTS'})
        return {'mode':'LIVE' if any(x.get('value') is not None for x in rows) else 'NO_FEED','generated_at':iso(),'rows':rows,'note':'Global reference feed sourced from Upstox Global Instruments while Upstox is the active broker.'}
    pairs=list(GLOBAL_SYMBOLS.items())
    with ThreadPoolExecutor(max_workers=min(8,len(pairs))) as ex:
        vals=list(ex.map(lambda p:yahoo_quote(p[1]) | {'name':p[0]}, pairs))
    return {'mode':'LIVE' if any(x.get('value') is not None for x in vals) else 'NO_FEED','generated_at':iso(),'rows':vals,'note':'Public market reference feed. Values may be delayed; Kite remains the primary Indian broker feed.'}

def macro_rss():
    out=[]
    feeds=[
        ('Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml','PRIMARY'),
        ('US BLS','https://www.bls.gov/feed/bls_latest.rss','PRIMARY'),
        ('RBI','https://rbi.org.in/pressreleases_rss.xml','PRIMARY'),
    ]
    def fetch(f):
        try: return rss_fetch(f[0],f[1],f[2])
        except Exception: return []
    with ThreadPoolExecutor(max_workers=len(feeds)) as ex:
        for rows in ex.map(fetch,feeds): out.extend(rows)
    out.sort(key=lambda x:x.get('ts',0),reverse=True)
    return out[:40]

@app.get('/api/macro')
def macro():
    releases=macro_rss()
    return {'mode':'LIVE' if releases else 'NO_FEED','generated_at':iso(),'releases':releases,'indicators':[
        {'name':'RBI / India policy','status':'PRIMARY FEED','value':'See latest RBI releases'},
        {'name':'US Federal Reserve','status':'PRIMARY FEED','value':'See latest Fed releases'},
        {'name':'US labour / inflation','status':'PRIMARY FEED','value':'See latest BLS releases'},
        {'name':'India CPI / GDP / IIP','status':'NOT CONNECTED','value':None,'note':'Connect a licensed or government data feed for machine-readable time series.'}
    ]}

@app.get('/api/sectors')
def sectors():
    # Sector map uses index constituents that are already streamed. This remains descriptive,
    # and never fabricates sector data for instruments that have not ticked.
    sector_map={
        'IT':['TCS','INFY','HCLTECH','WIPRO','TECHM','LTIM'],
        'BANKS':['HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','INDUSINDBK'],
        'AUTO':['MARUTI','M&M','TATAMOTORS','EICHERMOT','HEROMOTOCO','BAJAJ-AUTO'],
        'PHARMA':['SUNPHARMA','DRREDDY','CIPLA','DIVISLAB','APOLLOHOSP'],
        'ENERGY':['RELIANCE','ONGC','NTPC','POWERGRID','COALINDIA'],
        'FMCG':['HINDUNILVR','ITC','NESTLEIND','BRITANNIA','TATACONSUM'],
        'METALS':['TATASTEEL','JSWSTEEL','HINDALCO','VEDL','JINDALSTEL'],
        'REALTY':['DLF','LODHA','GODREJPROP','OBEROIRLTY','PHOENIXLTD']
    }
    by={x.get('tradingsymbol'):x for x in equity_snapshot()}
    rows=[]
    for sector,names in sector_map.items():
        xs=[by[n] for n in names if n in by]
        if not xs: continue
        rows.append({'sector':sector,'stocks':len(xs),'change':round(sum(x.get('change',0) for x in xs)/len(xs),2),'advances':sum(x.get('change',0)>0.05 for x in xs),'declines':sum(x.get('change',0)<-0.05 for x in xs),'top_gainer':max(xs,key=lambda x:x.get('change',-999)).get('tradingsymbol'),'top_loser':min(xs,key=lambda x:x.get('change',999)).get('tradingsymbol')})
    rows.sort(key=lambda x:x['change'],reverse=True)
    return {'mode':'LIVE' if rows else provider['mode'],'rows':rows,'note':'Sector view is based on the subset of mapped constituents currently received by the live stream.'}

# ---------------- FII / DII institutional flow ----------------
NSE_FIIDII_URL='https://www.nseindia.com/api/fiidiiTradeReact'
NSE_REPORT_FIIDII='https://www.nseindia.com/reports/fii-dii'
nse_fii_session=requests.Session()
nse_fii_session_lock=threading.RLock()
FIIDII_CACHE_FILE=DATA_DIR / 'fii_dii.json'

def _nse_fii_headers():
    return {
        'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36',
        'Accept':'application/json, text/plain, */*',
        'Accept-Language':'en-IN,en;q=0.9',
        'Referer':'https://www.nseindia.com/reports/fii-dii',
        'Connection':'keep-alive',
    }

def _nse_fii_fetch_raw():
    # NSE's public endpoint requires a primed browser-like session/cookie.
    # Keep the session for reuse and re-prime once if the endpoint rejects it.
    with nse_fii_session_lock:
        h=_nse_fii_headers()
        for attempt in range(2):
            try:
                if attempt==0 or not nse_fii_session.cookies:
                    nse_fii_session.get('https://www.nseindia.com',headers=h,timeout=10)
                r=nse_fii_session.get(NSE_FIIDII_URL,headers=h,timeout=10)
                if r.status_code in (401,403,429):
                    nse_fii_session.cookies.clear()
                    continue
                r.raise_for_status()
                data=r.json()
                if isinstance(data,list): return data
                if isinstance(data,dict):
                    for key in ('data','rows','records'):
                        if isinstance(data.get(key),list): return data[key]
                raise ValueError('Unexpected NSE FII/DII response shape')
            except Exception:
                if attempt==1: raise
    return []

def _fii_num(v):
    try:
        if v is None or v=='': return None
        return float(str(v).replace(',',''))
    except Exception: return None

def _normalize_fii_rows(raw):
    out=[]
    for r in raw or []:
        if not isinstance(r,dict): continue
        category=str(r.get('category') or r.get('Category') or '').strip().upper()
        if category in ('FII/FPI','FII','FPI','FII/FPI INVESTORS'): cat='FII'
        elif category=='DII' or 'DOMESTIC' in category: cat='DII'
        else: continue
        date=str(r.get('date') or r.get('Date') or '').strip()
        buy=_fii_num(r.get('buyValue',r.get('buy_value')))
        sell=_fii_num(r.get('sellValue',r.get('sell_value')))
        net=_fii_num(r.get('netValue',r.get('net_value')))
        if net is None and buy is not None and sell is not None: net=buy-sell
        if date and (buy is not None or sell is not None or net is not None):
            out.append({'date':date,'category':cat,'buy_cr':buy,'sell_cr':sell,'net_cr':net})
    # Combine by date so the frontend receives one row per session.
    grouped={}
    for x in out:
        g=grouped.setdefault(x['date'],{'date':x['date']})
        g[x['category'].lower()]=x
    rows=[]
    for date,g in grouped.items():
        f=g.get('fii',{}); d=g.get('dii',{})
        rows.append({
            'date':date,
            'fii_buy_cr':f.get('buy_cr'),'fii_sell_cr':f.get('sell_cr'),'fii_net_cr':f.get('net_cr'),
            'dii_buy_cr':d.get('buy_cr'),'dii_sell_cr':d.get('sell_cr'),'dii_net_cr':d.get('net_cr'),
        })
    return rows

def _fii_sort_key(row):
    try: return datetime.strptime(row.get('date',''),'%d-%b-%Y')
    except Exception:
        try: return datetime.fromisoformat(row.get('date','')).replace(tzinfo=None)
        except Exception: return datetime.min

def _load_fii_cache():
    try:
        x=load_json_file(FIIDII_CACHE_FILE,{})
        return x.get('rows',[]) if isinstance(x,dict) else []
    except Exception: return []

def _save_fii_cache(rows):
    # Keep a local rolling archive. The NSE public snapshot is recent-session data;
    # merging it into the local cache lets the terminal build a longer history over time.
    try:
        old=_load_fii_cache()
        merged={str(x.get('date')):x for x in old if isinstance(x,dict) and x.get('date')}
        for x in rows:
            if isinstance(x,dict) and x.get('date'):
                merged[str(x['date'])]=x
        all_rows=list(merged.values())
        all_rows.sort(key=_fii_sort_key,reverse=True)
        save_json_file(FIIDII_CACHE_FILE,{'saved_at':iso(),'rows':all_rows[:2500]})
    except Exception: pass

@app.get('/api/fii-dii/history')
def fii_dii_history(days:int=365):
    # History is intentionally served from the local archive so it remains available
    # even when NSE rate-limits the live endpoint. The archive grows whenever the
    # terminal successfully refreshes the NSE snapshot.
    days=max(1,min(int(days or 365),2500))
    cached=_load_fii_cache()
    cached.sort(key=_fii_sort_key,reverse=True)
    rows=cached[:days]
    return {'mode':'ARCHIVE' if rows else 'NO_HISTORY','generated_at':iso(),'days':days,'rows':rows,
            'note':'Local FII/DII archive built from NSE cash-market snapshots. New sessions are appended automatically when the NSE feed is successfully refreshed.',
            'source':'NSE India','sources':[{'name':'NSE FII/FPI & DII','url':NSE_REPORT_FIIDII}]}

@app.get('/api/fii-dii')
def fii_dii():
    cached=cache_get('nse:fii-dii')
    if cached is not None: return cached
    source='NSE India'
    try:
        rows=_normalize_fii_rows(_nse_fii_fetch_raw())
        rows.sort(key=_fii_sort_key,reverse=True)
        if rows: _save_fii_cache(rows)
        mode='LIVE' if rows else 'NO_FEED'
        error=None if rows else 'NSE returned no FII/DII rows.'
    except Exception as e:
        rows=_load_fii_cache()
        rows.sort(key=_fii_sort_key,reverse=True)
        mode='CACHED' if rows else 'NO_FEED'
        error=f'NSE FII/DII feed unavailable: {str(e)[:140]}'
    # Merge fresh NSE rows into the local archive before calculating the dashboard response.
    if rows: _save_fii_cache(rows)
    archive=_load_fii_cache(); archive.sort(key=_fii_sort_key,reverse=True)
    recent=archive[:10]
    latest=recent[0] if recent else {}
    cum10={
        'fii_net_cr':round(sum(float(x.get('fii_net_cr') or 0) for x in recent),2),
        'dii_net_cr':round(sum(float(x.get('dii_net_cr') or 0) for x in recent),2),
    }
    result={'mode':mode,'generated_at':iso(),'updated_date':latest.get('date'),'latest':latest,'rows':recent,'last_10d':cum10,'history_count':len(archive),
            'note':'NSE FII/FPI & DII cash-market data is published after market close and is provisional until finalized. It is not an intraday/live feed.',
            'error':error,'source':source,'sources':[{'name':'NSE FII/FPI & DII','url':NSE_REPORT_FIIDII}]}
    return cache_put('nse:fii-dii',result,300)

# ---------------- watchlists / alerts ----------------
@app.get('/api/watchlists')
def get_watchlists(): return {'watchlists':watchlists}
@app.post('/api/watchlists')
def set_watchlists(payload:dict=Body(...)):
    global watchlists
    name=str(payload.get('name','Default')).strip() or 'Default'; symbols=[str(x).upper().strip() for x in payload.get('symbols',[]) if str(x).strip()]
    watchlists[name]=list(dict.fromkeys(symbols)); save_json_file(WATCH_FILE,watchlists); return {'saved':True,'watchlists':watchlists}
@app.delete('/api/watchlists/{name}')
def delete_watchlist(name:str):
    global watchlists
    if name=='Default': return {'deleted':False,'error':'Default watchlist cannot be deleted'}
    watchlists.pop(name,None); save_json_file(WATCH_FILE,watchlists); return {'deleted':True,'watchlists':watchlists}

@app.get('/api/alerts')
def get_alerts(): return {'alerts':alerts}
@app.post('/api/alerts')
def create_alert(payload:dict=Body(...)):
    global alerts
    symbol=str(payload.get('symbol','')).upper().strip(); kind=str(payload.get('kind','price')).lower(); target=safe_num(payload.get('target'))
    if not symbol or kind not in ('price','change','volume','oi'): return {'saved':False,'error':'symbol and a supported alert kind are required'}
    if target is None: return {'saved':False,'error':'numeric target is required'}
    item={'id':int(time.time()*1000),'symbol':symbol,'kind':kind,'target':target,'direction':payload.get('direction','above'),'enabled':True,'created_at':iso(),'triggered_at':None}
    alerts.append(item); save_json_file(ALERT_FILE,alerts); return {'saved':True,'alert':item}
@app.delete('/api/alerts/{alert_id}')
def delete_alert(alert_id:int):
    global alerts
    before=len(alerts); alerts=[a for a in alerts if int(a.get('id',0))!=alert_id]; save_json_file(ALERT_FILE,alerts); return {'deleted':len(alerts)<before,'alerts':alerts}

def evaluate_alerts():
    global alerts
    changed=False
    bysym={str(x.get('tradingsymbol')).upper():x for x in market_state.values() if x.get('tradingsymbol')}
    for a in alerts:
        if not a.get('enabled') or a.get('triggered_at'): continue
        x=bysym.get(a['symbol']);
        if not x: continue
        field={'price':'last_price','change':'change','volume':'volume','oi':'oi'}.get(a['kind'])
        val=safe_num(x.get(field)); target=safe_num(a.get('target'))
        if val is None or target is None: continue
        hit=(val>=target) if a.get('direction','above')=='above' else (val<=target)
        if hit: a['triggered_at']=iso(); changed=True
    if changed: save_json_file(ALERT_FILE,alerts)

# ---------------- news (parallel, cached, dead feeds removed) ----------------
# NEWS is intentionally MARKET-ONLY. RBI / macro / economy updates belong in Economy.
MARKET_RSS=[
 ('Economic Times Markets','https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms','MEDIA'),
 ('Moneycontrol Markets','https://www.moneycontrol.com/rss/marketreports.xml','MEDIA'),
 ('Mint Markets','https://www.livemint.com/rss/markets','MEDIA'),
 ('Business Standard Markets','https://www.business-standard.com/rss/markets-106.rss','MEDIA'),
 ('CNBC TV18 Markets','https://www.cnbctv18.com/commonfeeds/v1/cne/rss/market.xml','MEDIA'),
 ('Google News: Indian markets','https://news.google.com/rss/search?q=Nifty%20Sensex%20stock%20market&hl=en-IN&gl=IN&ceid=IN:en','MEDIA'),
 ('Google News: FII DII','https://news.google.com/rss/search?q=FII%20DII%20India%20markets&hl=en-IN&gl=IN&ceid=IN:en','MEDIA'),
 ('Google News: Earnings India','https://news.google.com/rss/search?q=India%20earnings%20results%20quarterly&hl=en-IN&gl=IN&ceid=IN:en','MEDIA'),
]
ECONOMY_RSS=[
 ('RBI Press Releases','https://rbi.org.in/pressreleases_rss.xml','PRIMARY'),
 ('Google News: RBI & economy','https://news.google.com/rss/search?q=RBI%20India%20economy%20CPI%20GDP%20inflation&hl=en-IN&gl=IN&ceid=IN:en','MEDIA'),
]
def clean_html(t): return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]*>','',t or ''))).strip()
def rss_fetch(src,url,kind):
    import xml.etree.ElementTree as ET
    r=requests.get(url,timeout=6,headers={'User-Agent':'Mozilla/5.0 RioX-Terminal/2.2'}); r.raise_for_status(); root=ET.fromstring(r.content); out=[]
    for item in root.findall('.//item')[:25]:
        pub=item.findtext('pubDate') or ''
        try: dt=parsedate_to_datetime(pub); dt=dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except Exception: dt=None
        out.append({'title':clean_html(item.findtext('title')),'link':(item.findtext('link') or '').strip(),'published':pub,'ts':dt.timestamp() if dt else 0,'age_minutes':round((time.time()-dt.timestamp())/60) if dt else None,'description':clean_html(item.findtext('description'))[:300],'source':src,'source_type':kind,'primary':kind=='PRIMARY'})
    return out

def _rss_bundle(feed_list, cache_key, label, ttl=120):
    hit=cache_get(cache_key)
    if hit: return hit
    feeds={}; items=[]
    def go(f):
        try: return f[0],rss_fetch(*f),None
        except Exception as e: return f[0],[],str(e)[:80]
    with ThreadPoolExecutor(max_workers=max(1,len(feed_list))) as ex:
        for src,rows,err in ex.map(go,feed_list):
            feeds[src]={'ok':err is None,'count':len(rows),**({'error':err} if err else {})}; items.extend(rows)
    seen=set(); clean=[]
    for x in sorted(items,key=lambda x:x['ts'],reverse=True):
        k=re.sub(r'\W+','',x['title'].lower())[:80]
        if k and k not in seen: seen.add(k); clean.append(x)
    return cache_put(cache_key,{'mode':'LIVE' if clean else 'NO_FEED','source':label,'items':clean[:80],'feeds':feeds},ttl)

def news_all():
    d=_rss_bundle(MARKET_RSS,'news_market','PUBLIC MARKET RSS / ATTRIBUTED MEDIA',120)
    return {**d,'verification_policy':'News tab contains market-focused media only. RBI, macro and economy releases are shown in Economy. Media items are attributed leads; verify important claims against primary sources.'}

def economy_news_all():
    return _rss_bundle(ECONOMY_RSS,'news_economy','RBI PRIMARY + ECONOMY MEDIA',120)

# ---------------- X / social wire ----------------
# Optional X API integration. Never fabricate X data when credentials are absent.
X_BEARER_TOKEN = os.getenv('X_BEARER_TOKEN','').strip()
X_NEWS_ACCOUNTS = [x.strip().lstrip('@') for x in os.getenv('X_NEWS_ACCOUNTS','').split(',') if x.strip()]
X_NEWS_QUERY = os.getenv('X_NEWS_QUERY','').strip()

def x_feed():
    if not X_BEARER_TOKEN:
        return {'mode':'NOT_CONFIGURED','source':'X API','items':[],
                'accounts':X_NEWS_ACCOUNTS,
                'note':'Add X_BEARER_TOKEN and X_NEWS_ACCOUNTS to backend/.env to enable the X Wire.'}
    query_parts=[f'from:{a}' for a in X_NEWS_ACCOUNTS]
    if X_NEWS_QUERY:
        query_parts.append(f'({X_NEWS_QUERY})')
    query=' OR '.join(query_parts) if query_parts else '(NIFTY OR SENSEX OR NSE OR BSE OR stocks OR earnings) lang:en -is:retweet'
    # Avoid an overly broad account-less query unless the user explicitly configured X_NEWS_QUERY.
    if not query_parts and not X_NEWS_QUERY:
        return {'mode':'NOT_CONFIGURED','source':'X API','items':[],
                'accounts':[],
                'note':'Add X_NEWS_ACCOUNTS (comma-separated X handles) to keep the terminal focused on your trusted news accounts.'}
    if X_NEWS_QUERY and query_parts:
        query=f'({" OR ".join(query_parts)}) lang:en -is:retweet'
    hit=cache_get('x_wire')
    if hit: return hit
    try:
        r=requests.get('https://api.x.com/2/tweets/search/recent',
            params={'query':query,'max_results':50,'tweet.fields':'created_at,public_metrics,lang,author_id,attachments','expansions':'author_id','user.fields':'name,username,verified,profile_image_url'},
            headers={'Authorization':f'Bearer {X_BEARER_TOKEN}'},timeout=8)
        if r.status_code != 200:
            detail=r.text[:500]
            return {'mode':'ERROR','source':'X API','items':[],'accounts':X_NEWS_ACCOUNTS,
                    'error':f'X API HTTP {r.status_code}: {detail}'}
        j=r.json(); users={u.get('id'):u for u in (j.get('includes',{}).get('users') or [])}; out=[]
        for t in j.get('data') or []:
            u=users.get(t.get('author_id'),{})
            created=t.get('created_at','')
            try: dt=datetime.fromisoformat(created.replace('Z','+00:00')); ts=dt.timestamp(); age=round((time.time()-ts)/60)
            except Exception: ts=0; age=None
            username=u.get('username') or ''; tid=t.get('id')
            out.append({'id':tid,'text':t.get('text',''),'title':t.get('text',''),'link':f'https://x.com/{username}/status/{tid}' if username and tid else 'https://x.com',
                        'published':created,'ts':ts,'age_minutes':age,'source':f'X · @{username}' if username else 'X',
                        'author':u.get('name') or username,'username':username,'verified':bool(u.get('verified')),'metrics':t.get('public_metrics') or {}})
        out.sort(key=lambda x:x['ts'],reverse=True)
        return cache_put('x_wire',{'mode':'LIVE','source':'X API','items':out[:50],'accounts':X_NEWS_ACCOUNTS,'query':query,
                                  'note':'X posts are shown as an attributed real-time social-news wire. Verify important claims against primary sources.'},15)
    except Exception as e:
        return {'mode':'ERROR','source':'X API','items':[],'accounts':X_NEWS_ACCOUNTS,'error':str(e)[:300]}

@app.get('/api/x-feed')
def x_feed_api():
    return x_feed()

@app.get('/api/news')
def news(category:str|None=None, primary_only:bool=False, q:str=''):
    d=news_all(); items=d['items']
    if primary_only: items=[x for x in items if x['primary']]
    if q: items=[x for x in items if q.lower() in (x['title']+x['description']).lower()]
    return {**d,'items':items}

# ---------------- pre-market ----------------
def safe(fn,*a,**k):
    try: return fn(*a,**k)
    except Exception as e: return {'mode':'ERROR','error':str(e)}
@app.get('/api/premarket')
def premarket():
    mk=markets(); br=breadth(); mv=movers(); opt=safe(options,'NIFTY 50'); nw=news_all()
    return {'mode':'LIVE' if mk.get('mode')=='LIVE' else 'PARTIAL','generated_at':iso(),'session':market_session(),'markets':mk,'breadth':br,'movers':{'gainers':mv.get('gainers',[])[:5],'losers':mv.get('losers',[])[:5]},'options':opt,'news':nw.get('items',[])[:10],
            'checklist':['Overnight global cues (US/Asia/GIFT Nifty)','India indices & VIX','Breadth vs index direction','Options positioning (PCR, max pain, walls)','Fresh market catalysts','Risk: expiry day, gap, event calendar'],
            'note':'Pre-market news is market-focused. RBI and macro releases are available in Economy.'}

# ---------------- portfolio ----------------
def kcall(fn):
    try: return fn(require_kite()),None
    except Exception as e:
        m=str(e)
        if 'TokenException' in m or 'access_token' in m or 'Incorrect' in m: provider.update({'error':'Kite session expired — click CONNECT KITE'})
        return None,m
def portfolio_live():
    ck='portfolio'; hit=cache_get(ck)
    if hit: return hit
    if not kite_access_token: return {'mode':'OFFLINE','error':'Kite is not connected. Click CONNECT KITE first.'}
    (pos,e1),(hold,e2),(mar,e3),(ords,e4)=[kcall(f) for f in (lambda c:c.positions(),lambda c:c.holdings(),lambda c:c.margins(),lambda c:c.orders())]
    errs=[e for e in (e1,e2,e3,e4) if e]
    if len(errs)==4: return {'mode':'ERROR','error':errs[0]}
    net=[p for p in ((pos or {}).get('net') or [])]; hold=hold or []; ords=ords or []
    open_pos=[p for p in net if p.get('quantity')]
    gross=sum(abs(float(p.get('quantity') or 0)*float(p.get('last_price') or 0)) for p in open_pos)
    h_val=h_inv=h_day=0.0
    for h in hold:
        q=float(h.get('quantity') or 0)+float(h.get('t1_quantity') or 0); h_val+=q*float(h.get('last_price') or 0); h_inv+=q*float(h.get('average_price') or 0); h_day+=q*float(h.get('day_change') or 0)
    eq=(mar or {}).get('equity') or {}; com=(mar or {}).get('commodity') or {}
    statuses={}
    for o in ords: statuses[o.get('status','?')]=statuses.get(o.get('status','?'),0)+1
    res={'mode':'PARTIAL' if errs else 'LIVE','errors':errs,'generated_at':iso(),'positions':net,'open_positions':len(open_pos),'holdings':hold,'orders':ords[::-1][:100],'order_status':statuses,'margins':mar,
         'funds':{'net':eq.get('net'),'cash':(eq.get('available') or {}).get('cash'),'used':(eq.get('utilised') or {}).get('debits'),'commodity_net':com.get('net')},
         'gross_exposure':gross,'total_pnl':sum(float(p.get('pnl') or 0) for p in net),'day_pnl_positions':sum(float(p.get('m2m') or 0) for p in net),
         'holdings_value':h_val,'holdings_invested':h_inv,'holdings_pnl':h_val-h_inv,'holdings_pnl_pct':(h_val-h_inv)/h_inv*100 if h_inv else 0,'holdings_day_change':h_day}
    return cache_put(ck,res,5)
@app.get('/api/portfolio')
def portfolio():
    try: return portfolio_live()
    except Exception as e: return {'mode':'ERROR','error':str(e)}

# ---------------- screener / company / economy ----------------
@app.get('/api/portfolio/risk')
def portfolio_risk():
    p=portfolio_live()
    if p.get('mode') not in ('LIVE','PARTIAL'): return {'mode':p.get('mode'),'error':p.get('error'),'metrics':{}}
    positions=[x for x in p.get('positions',[]) if x.get('quantity')]
    gross=sum(abs(float(x.get('quantity') or 0)*float(x.get('last_price') or 0)) for x in positions)
    net=sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions)
    long=sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions if float(x.get('quantity') or 0)>0)
    short=abs(sum(float(x.get('quantity') or 0)*float(x.get('last_price') or 0) for x in positions if float(x.get('quantity') or 0)<0))
    top=sorted([{'symbol':x.get('tradingsymbol'),'exposure':abs(float(x.get('quantity') or 0)*float(x.get('last_price') or 0))} for x in positions],key=lambda x:x['exposure'],reverse=True)[:10]
    return {'mode':p.get('mode'),'metrics':{'gross_exposure':gross,'net_exposure':net,'long_exposure':long,'short_exposure':short,'position_count':len(positions),'concentration_top10_pct':(sum(x['exposure'] for x in top)/gross*100 if gross else 0)},'top_positions':top,'note':'Risk metrics are exposure-based. Portfolio beta, VaR and option Greeks require additional historical/derivatives datasets and are not fabricated.'}

@app.get('/api/screener')
def screener(limit:int=50, sort:str='abs_change', min_price:float=0, min_volume:int=0, direction:str='any'):
    universe=equity_snapshot()
    xs=[x for x in universe if (x.get('last_price') or 0)>=min_price and (x.get('volume') or 0)>=min_volume]
    if direction=='up': xs=[x for x in xs if x.get('change',0)>0]
    elif direction=='down': xs=[x for x in xs if x.get('change',0)<0]
    keys={'abs_change':lambda x:abs(x.get('change') or 0),'change':lambda x:x.get('change') or 0,'volume':lambda x:x.get('volume') or 0,'turnover':lambda x:(x.get('volume') or 0)*(x.get('last_price') or 0)}
    xs.sort(key=keys.get(sort,keys['abs_change']),reverse=True)
    rows=[]
    for x in xs[:max(1,min(limit,300))]:
        r={k:x.get(k) for k in ('instrument_token','tradingsymbol','last_price','change','volume','ohlc')}
        meta=kite_all.get(int(x.get('instrument_token') or 0),{})
        r.update({'name':meta.get('name'),'exchange':meta.get('exchange'),'segment':meta.get('segment'),'instrument_type':meta.get('instrument_type'),'asset_class':'STOCK'})
        rows.append(r)
    return {'mode':'LIVE' if xs else provider['mode'],'rows':rows,'matched':len(xs),'universe':len(universe),'asset_class':'STOCKS','note':'Stocks = NSE cash equities only; ETFs, iNAVs, government securities, bonds and derivatives are excluded.'}


def calc_rsi(closes, period=14):
    if len(closes)<=period: return None
    gains=[]; losses=[]
    for i in range(1,len(closes)):
        d=closes[i]-closes[i-1]; gains.append(max(d,0)); losses.append(max(-d,0))
    ag=sum(gains[-period:])/period; al=sum(losses[-period:])/period
    if al==0: return 100.0
    return round(100-(100/(1+ag/al)),2)

def ema(values,period):
    if len(values)<period: return None
    k=2/(period+1); e=sum(values[:period])/period
    for v in values[period:]: e=v*k+e*(1-k)
    return e

def sma(values, period):
    return sum(values[-period:])/period if len(values)>=period else None

def macd_values(values):
    if len(values)<35: return None, None, None
    e12=ema(values,12); e26=ema(values,26)
    if e12 is None or e26 is None: return None, None, None
    macd_line=[]
    k12=2/13; k26=2/27; a12=sum(values[:12])/12; a26=sum(values[:26])/26
    for i,v in enumerate(values):
        if i==11: a12=sum(values[:12])/12
        elif i>11: a12=v*k12+a12*(1-k12)
        if i==25: a26=sum(values[:26])/26
        elif i>25: a26=v*k26+a26*(1-k26)
        if i>=25: macd_line.append(a12-a26)
    signal=ema(macd_line,9)
    hist=(macd_line[-1]-signal) if signal is not None else None
    return macd_line[-1], signal, hist

def atr14(candles):
    if len(candles)<15: return None
    trs=[]
    prev=None
    for c in candles:
        h=safe_num(c.get('high')); l=safe_num(c.get('low')); cl=safe_num(c.get('close'))
        if h is None or l is None or cl is None: continue
        trs.append(max(h-l, abs(h-prev), abs(l-prev)) if prev is not None else h-l); prev=cl
    return sum(trs[-14:])/14 if len(trs)>=14 else None

def stochastic(candles, k_period=14, d_period=3):
    if len(candles)<k_period+d_period: return None, None
    ks=[]
    for i in range(k_period-1, len(candles)):
        window=candles[i-k_period+1:i+1]
        hi=max(safe_num(c.get('high')) or 0 for c in window)
        lo=min(safe_num(c.get('low')) or 0 for c in window)
        cl=safe_num(candles[i].get('close')) or 0
        ks.append(100*(cl-lo)/(hi-lo) if hi>lo else 50)
    k=ks[-1]; d=sum(ks[-d_period:])/d_period if len(ks)>=d_period else None
    return round(k,2), (round(d,2) if d is not None else None)

def pivot_points(candles):
    if len(candles)<2: return {}
    prev=candles[-2]
    h=safe_num(prev.get('high')); l=safe_num(prev.get('low')); c=safe_num(prev.get('close'))
    if None in (h,l,c): return {}
    pp=(h+l+c)/3
    return {
        'pivot':round(pp,2),
        'r1':round(2*pp-l,2),'r2':round(pp+(h-l),2),'r3':round(h+2*(pp-l),2),
        's1':round(2*pp-h,2),'s2':round(pp-(h-l),2),'s3':round(l-2*(h-pp),2),
    }

def adx_approx(candles, period=14):
    if len(candles)<period*2: return None, None, None
    plus_dm=[]; minus_dm=[]; trs=[]; prev=None
    for c in candles:
        h=safe_num(c.get('high')); l=safe_num(c.get('low')); cl=safe_num(c.get('close'))
        if None in (h,l,cl): continue
        if prev is None:
            prev=(h,l,cl); continue
        ph,pl,pc=prev
        up=h-ph; down=pl-l
        plus_dm.append(up if up>down and up>0 else 0)
        minus_dm.append(down if down>up and down>0 else 0)
        trs.append(max(h-l, abs(h-pc), abs(l-pc)))
        prev=(h,l,cl)
    if len(trs)<period: return None, None, None
    atr=sum(trs[-period:])/period
    pdi=100*(sum(plus_dm[-period:])/period)/atr if atr else 0
    mdi=100*(sum(minus_dm[-period:])/period)/atr if atr else 0
    dx=100*abs(pdi-mdi)/(pdi+mdi) if (pdi+mdi) else 0
    return round(dx,2), round(pdi,2), round(mdi,2)

def technical_snapshot(symbol):
    ch=chart(symbol,'day',520); cs=ch.get('candles') or []
    if len(cs)<50: return {'mode':'PARTIAL','error':'Not enough daily candles for technical indicators.','basis':'Kite daily candles'}
    closes=[safe_num(c.get('close')) for c in cs]; closes=[x for x in closes if x is not None]
    last=closes[-1]; e20=ema(closes,20); e50=ema(closes,50); e200=ema(closes,200); rsi=calc_rsi(closes,14)
    mline,msignal,mhist=macd_values(closes); a14=atr14(cs)
    ma20=sma(closes,20); sd20=statistics.pstdev(closes[-20:]) if len(closes)>=20 else None
    bb_up=ma20+2*sd20 if ma20 is not None and sd20 is not None else None; bb_dn=ma20-2*sd20 if ma20 is not None and sd20 is not None else None
    avg20=sum((safe_num(c.get('volume')) or 0) for c in cs[-20:])/20; vol=safe_num(cs[-1].get('volume')) or 0
    hi20=max(safe_num(c.get('high')) or last for c in cs[-20:]); lo20=min(safe_num(c.get('low')) or last for c in cs[-20:])
    hi60=max(safe_num(c.get('high')) or last for c in cs[-60:]); lo60=min(safe_num(c.get('low')) or last for c in cs[-60:])
    stoch_k,stoch_d=stochastic(cs)
    pivots=pivot_points(cs)
    adx,pdi,mdi=adx_approx(cs)
    obv=0; obvs=[]
    for i,c in enumerate(cs):
        v=safe_num(c.get('volume')) or 0; cl=safe_num(c.get('close')) or 0
        prev_cl=safe_num(cs[i-1].get('close')) if i>0 else cl
        if cl>prev_cl: obv+=v
        elif cl<prev_cl: obv-=v
        obvs.append(obv)
    obv_slope=None
    if len(obvs)>=20:
        recent=sum(obvs[-10:])/10; prior=sum(obvs[-20:-10])/10
        obv_slope='Rising' if recent>prior*1.02 else 'Falling' if recent<prior*0.98 else 'Flat'
    signals=[]
    if e20 and e50 and e20>e50 and last>e20: signals.append('Price above EMA20 & EMA20>EMA50 (short-term uptrend)')
    if e50 and e200 and e50>e200: signals.append('EMA50 above EMA200 (golden-cross structure)')
    if e50 and e200 and e50<e200: signals.append('EMA50 below EMA200 (death-cross structure)')
    if rsi is not None and rsi>70: signals.append('RSI overbought (>70)')
    if rsi is not None and rsi<30: signals.append('RSI oversold (<30)')
    if stoch_k is not None and stoch_k>80: signals.append('Stochastic overbought')
    if stoch_k is not None and stoch_k<20: signals.append('Stochastic oversold')
    if mhist is not None and mhist>0 and mline and msignal and mline>msignal: signals.append('MACD bullish (line > signal)')
    if mhist is not None and mhist<0 and mline and msignal and mline<msignal: signals.append('MACD bearish (line < signal)')
    if vol and avg20 and vol>avg20*1.5: signals.append('Volume surge (>1.5x 20D avg)')
    if adx is not None and adx>25: signals.append(f'Strong trend (ADX≈{adx})')
    bullish=sum([bool(e20 and last>e20),bool(e50 and last>e50),bool(e200 and last>e200),bool(rsi is not None and rsi>50),bool(mhist is not None and mhist>0)])
    bearish=sum([bool(e20 and last<e20),bool(e50 and last<e50),bool(e200 and last<e200),bool(rsi is not None and rsi<50),bool(mhist is not None and mhist<0)])
    trend='Bullish' if bullish>=4 else 'Bearish' if bearish>=4 else 'Mixed / range-bound'
    return {
        'mode':'LIVE','symbol':symbol.upper(),'last':last,
        'rsi14':rsi,'stoch_k':stoch_k,'stoch_d':stoch_d,
        'ema20':round(e20,2) if e20 else None,'ema50':round(e50,2) if e50 else None,'ema200':round(e200,2) if e200 else None,
        'sma20':round(ma20,2) if ma20 else None,
        'bb_upper':round(bb_up,2) if bb_up else None,'bb_lower':round(bb_dn,2) if bb_dn else None,'bb_mid':round(ma20,2) if ma20 else None,
        'macd':round(mline,3) if mline is not None else None,'macd_signal':round(msignal,3) if msignal is not None else None,'macd_hist':round(mhist,3) if mhist is not None else None,
        'atr14':round(a14,2) if a14 else None,'adx':adx,'plus_di':pdi,'minus_di':mdi,
        'volume':vol,'avg_volume20':avg20,'volume_ratio':round(vol/avg20,2) if avg20 else None,'obv_slope':obv_slope,
        'support_20d':lo20,'resistance_20d':hi20,'support_60d':lo60,'resistance_60d':hi60,
        'pivots':pivots,'signals':signals,
        'trend':trend,'bullish_signals':bullish,'bearish_signals':bearish,
        'basis':'Derived from Kite daily candles (RSI, EMA, MACD, BB, ATR, Stochastic, ADX approx, pivots, OBV)'
    }

@app.get('/api/technicals/{symbol}')
def technicals(symbol:str):
    try: return technical_snapshot(symbol)
    except Exception as e: return {'mode':'ERROR','error':str(e)}

def _yval(x):
    if isinstance(x,dict):
        return x.get('raw', x.get('fmt'))
    return x

def _yahoo_period_value(record):
    value = (record or {}).get('endDate')
    raw = _yval(value)
    if isinstance(raw, (int, float)):
        try: return datetime.fromtimestamp(raw, timezone.utc).date().isoformat()
        except Exception: pass
    return str(raw) if raw is not None else None

def _yahoo_statement_rows(module, list_key, fields):
    rows=[]
    items=(module or {}).get(list_key) or []
    for rec in items:
        if not isinstance(rec, dict): continue
        values={}
        for key in fields:
            raw=_yval(rec.get(key))
            if isinstance(raw,(int,float)) and math.isfinite(raw): values[key]=raw
        period=_yahoo_period_value(rec)
        if period or values: rows.append({'period_end':period,'values':values})
    rows.sort(key=lambda x:x.get('period_end') or '', reverse=True)
    return rows[:12]

def yahoo_fundamentals(symbol):
    """Best-effort public fundamentals. No values are invented if the public feed is unavailable."""
    sym=symbol.upper().strip()
    if sym in ('NIFTY 50','NIFTY BANK','SENSEX','INDIA VIX'): return {'mode':'NOT_APPLICABLE','symbol':sym,'error':'Index fundamentals are not company fundamentals.'}
    ysym=f'{sym}.NS'
    ck=f'fundamentals:{ysym}'
    hit=cache_get(ck)
    if hit is not None: return hit
    out={'mode':'NO_FEED','symbol':sym,'source':'Yahoo Finance public quoteSummary endpoint','metrics':{},'statements':{},'profile':{},'fetched_at':now().isoformat(),'data_quality':'UNAVAILABLE'}
    try:
        url=f'https://query1.finance.yahoo.com/v10/finance/quoteSummary/{urlquote(ysym,safe="")}'
        modules='price,summaryDetail,defaultKeyStatistics,financialData,assetProfile,incomeStatementHistory,incomeStatementHistoryQuarterly,balanceSheetHistory,balanceSheetHistoryQuarterly,cashflowStatementHistory,cashflowStatementHistoryQuarterly,earnings,calendarEvents'
        rr=requests.get(url,params={'modules':modules},timeout=8,headers={'User-Agent':'Mozilla/5.0 RioX-Terminal'})
        if rr.ok:
            result=((rr.json().get('quoteSummary') or {}).get('result') or [])
            if result:
                d=result[0]; metrics={}
                for group in ('price','summaryDetail','defaultKeyStatistics','financialData'):
                    for k,v in (d.get(group) or {}).items():
                        val=_yval(v)
                        if isinstance(val,(int,float)) and math.isfinite(val): metrics[k]=val
                income_fields=['totalRevenue','costOfRevenue','grossProfit','operatingIncome','netIncome','ebit','ebitda','dilutedEPS','basicEPS']
                balance_fields=['cash','shortTermInvestments','netReceivables','inventory','totalCurrentAssets','propertyPlantEquipmentNet','totalAssets','accountsPayable','shortLongTermDebt','longTermDebt','totalCurrentLiabilities','totalLiab','totalStockholderEquity']
                cash_fields=['totalCashFromOperatingActivities','capitalExpenditures','totalCashflowsFromInvestingActivities','totalCashFromFinancingActivities','changeInCash','freeCashFlow']
                statements={
                    'annual_income':_yahoo_statement_rows(d.get('incomeStatementHistory'),'incomeStatementHistory',income_fields),
                    'quarterly_income':_yahoo_statement_rows(d.get('incomeStatementHistoryQuarterly'),'incomeStatementHistory',income_fields),
                    'annual_balance':_yahoo_statement_rows(d.get('balanceSheetHistory'),'balanceSheetStatements',balance_fields),
                    'quarterly_balance':_yahoo_statement_rows(d.get('balanceSheetHistoryQuarterly'),'balanceSheetStatements',balance_fields),
                    'annual_cashflow':_yahoo_statement_rows(d.get('cashflowStatementHistory'),'cashflowStatements',cash_fields),
                    'quarterly_cashflow':_yahoo_statement_rows(d.get('cashflowStatementHistoryQuarterly'),'cashflowStatements',cash_fields),
                }
                ap=d.get('assetProfile') or {}
                profile={k:ap.get(k) for k in ('sector','industry','longBusinessSummary','website','fullTimeEmployees','city','state','country') if ap.get(k) not in (None,'')}
                statement_dates=[r.get('period_end') for rows in statements.values() for r in rows if r.get('period_end')]
                out.update({'mode':'LIVE' if metrics or any(statements.values()) or profile else 'NO_FEED','metrics':metrics,'statements':statements,'profile':profile,'latest_statement_period':max(statement_dates) if statement_dates else None,'data_quality':'PARTIAL' if not all(statements.values()) else 'AVAILABLE'})
        if out['mode']!='LIVE':
            ts=f'https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{urlquote(ysym,safe="")}'
            types='marketCap,enterpriseValue,trailingPe,forwardPe,priceToBook,returnOnEquity,returnOnAssets,profitMargins,operatingMargins,grossMargins,totalRevenue,netIncome,freeCashFlow,totalDebt,totalCash,debtToEquity,earningsGrowth,revenueGrowth,dividendYield,trailingEps'
            rr=requests.get(ts,params={'type':types,'period1':int((now()-timedelta(days=370)).timestamp()),'period2':int(now().timestamp())},timeout=8,headers={'User-Agent':'Mozilla/5.0 RioX-Terminal'})
            if rr.ok:
                j=rr.json(); metrics={}
                for series in (j.get('timeseries') or {}).get('result',[]):
                    for k,v in series.items():
                        if k in ('meta','timestamp'): continue
                        if isinstance(v,list) and v:
                            val=v[-1].get('reportedValue',v[-1]) if isinstance(v[-1],dict) else v[-1]
                            val=_yval(val)
                            if isinstance(val,(int,float)) and math.isfinite(val): metrics[k]=val
                if metrics: out.update({'mode':'LIVE','metrics':metrics,'data_quality':'PARTIAL'})
    except Exception as e: out['error']=str(e)[:180]
    return cache_put(ck,out,3600)

def fundamental_score(metrics):
    if not metrics: return None,[]
    score=50; reasons=[]
    pe=metrics.get('trailingPE'); roe=metrics.get('returnOnEquity'); margin=metrics.get('profitMargins'); debt=metrics.get('debtToEquity'); growth=metrics.get('earningsGrowth')
    if pe is not None:
        if 0<pe<20: score+=10; reasons.append('Valuation looks reasonable on trailing P/E.')
        elif pe>40: score-=10; reasons.append('Trailing P/E is elevated.')
    if roe is not None:
        if roe>0.15: score+=10; reasons.append('ROE is above 15%.')
        elif roe<0.08: score-=8; reasons.append('ROE is below 8%.')
    if margin is not None:
        if margin>0.15: score+=8; reasons.append('Profit margin is healthy.')
        elif margin<0.05: score-=8; reasons.append('Profit margin is thin.')
    if debt is not None:
        if debt<80: score+=7; reasons.append('Debt-to-equity is relatively contained.')
        elif debt>150: score-=8; reasons.append('Debt-to-equity is elevated.')
    if growth is not None:
        if growth>0.10: score+=10; reasons.append('Earnings growth is positive and strong.')
        elif growth<0: score-=8; reasons.append('Earnings growth is negative.')
    return max(0,min(100,score)),reasons

@app.get('/api/analysis/{symbol}')
def full_analysis(symbol:str, ai:bool=True):
    try:
        sym=symbol.upper().strip(); tech=technical_snapshot(sym); fund=yahoo_fundamentals(sym); comp=company(sym)
        fs,freasons=fundamental_score(fund.get('metrics') or {})
        ts=50
        if tech.get('mode')=='LIVE': ts=max(0,min(100,50+(tech.get('bullish_signals',0)-tech.get('bearish_signals',0))*10))
        verdict='Bullish' if ts>=70 and (fs is None or fs>=55) else 'Bearish' if ts<=30 and (fs is None or fs<50) else 'Mixed / watchlist'
        result={'mode':'LIVE' if tech.get('mode')=='LIVE' else tech.get('mode','PARTIAL'),'symbol':sym,'technical':tech,'fundamental':fund,'fundamental_score':fs,'technical_score':ts,'fundamental_reasons':freasons,'verdict':verdict,'market_stats':comp.get('stats',{}),'disclaimer':'Fundamental data is best-effort public data and may be delayed or incomplete. Technical levels are derived from Kite historical candles. This is research, not a guaranteed return or personalized investment recommendation.'}
        if ai and tech.get('mode')=='LIVE':
            context=json.dumps({'symbol':sym,'technical':tech,'fundamental':fund,'technical_score':ts,'fundamental_score':fs,'verdict':verdict},ensure_ascii=False)
            prompt=('Analyze this Indian stock using ONLY the supplied terminal data. Give a concise but deep research note in natural Hinglish. Cover: technical trend, momentum, volume, support/resistance, valuation, profitability, leverage, growth, major positives, major risks, and what would invalidate the thesis. If a fundamental metric is missing, say it is unavailable. Do not invent targets. Do not give a personalized buy/sell order. Return plain text without markdown formatting.\n\nDATA:\n'+context)
            item,err=_gemini_generate(_ai_system_prompt(),[{'role':'user','parts':[{'text':prompt}]}],1100)
            if item: result['ai_analysis']=item
            else:
                backup,berr=_openrouter_generate(_ai_system_prompt(),[{'role':'user','content':prompt}],1100)
                if backup: result['ai_analysis']=backup
                else: result['ai_error']=f'Gemini unavailable ({err}); OpenRouter backup unavailable ({berr}).'
        return result
    except Exception as e: return {'mode':'ERROR','error':str(e)[:300]}



# ---------------- peers / earnings / DES-style fundamentals ----------------
PEER_MAP = {
    'RELIANCE':['ONGC','IOC','BPCL','GAIL','ADANIENT'],
    'TCS':['INFY','HCLTECH','WIPRO','TECHM','LTIM'],
    'INFY':['TCS','HCLTECH','WIPRO','TECHM','PERSISTENT'],
    'HDFCBANK':['ICICIBANK','SBIN','AXISBANK','KOTAKBANK','INDUSINDBK'],
    'ICICIBANK':['HDFCBANK','SBIN','AXISBANK','KOTAKBANK','FEDERALBNK'],
    'SBIN':['HDFCBANK','ICICIBANK','AXISBANK','PNB','BANKBARODA'],
    'ITC':['HINDUNILVR','NESTLEIND','BRITANNIA','TATACONSUM','DABUR'],
    'HINDUNILVR':['ITC','NESTLEIND','BRITANNIA','DABUR','GODREJCP'],
    'MARUTI':['M&M','TATAMOTORS','BAJAJ-AUTO','EICHERMOT','HEROMOTOCO'],
    'SUNPHARMA':['DRREDDY','CIPLA','DIVISLAB','AUROPHARMA','LUPIN'],
    'TATASTEEL':['JSWSTEEL','HINDALCO','VEDL','JINDALSTEL','SAIL'],
    'BHARTIARTL':['IDEA','RCOM'],
    'NTPC':['POWERGRID','ADANIPOWER','TATAPOWER','NHPC'],
    'LT':['SIEMENS','ABB','BHEL','KEC'],
}

@app.get('/api/peers/{symbol}')
def peers(symbol:str):
    """Peer comparison table (Bloomberg RV-style). Uses live Kite ticks + public fundamentals."""
    sym=symbol.upper().strip()
    peer_syms=PEER_MAP.get(sym, [])
    if not peer_syms:
        # fallback: same sector from sector_map if available
        peer_syms=[]
    names=[sym]+peer_syms
    rows=[]
    for s in names[:8]:
        try:
            q=quote(s) if find_instrument(s) else {}
            fund=yahoo_fundamentals(s)
            m=fund.get('metrics') or {}
            tech=None
            try: tech=technical_snapshot(s)
            except Exception: tech={}
            rows.append({
                'symbol':s,
                'last':q.get('last_price') or tech.get('last'),
                'change':q.get('change'),
                'pe':m.get('trailingPE') or m.get('trailingPe'),
                'pb':m.get('priceToBook'),
                'roe':m.get('returnOnEquity'),
                'margin':m.get('profitMargins'),
                'debt_eq':m.get('debtToEquity'),
                'mcap':m.get('marketCap'),
                'rsi':(tech or {}).get('rsi14'),
                'trend':(tech or {}).get('trend'),
                'is_subject':s==sym,
            })
        except Exception as e:
            rows.append({'symbol':s,'error':str(e)[:80],'is_subject':s==sym})
    return {'mode':'LIVE' if rows else 'NO_DATA','symbol':sym,'peers':peer_syms,'rows':rows,'note':'Peers are curated major NSE names. Fundamentals from public Yahoo feed (may be delayed).'}

@app.get('/api/earnings/{symbol}')
def earnings(symbol:str):
    """Earnings / calendar events from public Yahoo modules when available."""
    sym=symbol.upper().strip()
    if sym in ('NIFTY 50','NIFTY BANK','SENSEX','INDIA VIX'):
        return {'mode':'NOT_APPLICABLE','symbol':sym,'error':'Index has no company earnings.'}
    ysym=f'{sym}.NS'
    ck=f'earnings:{ysym}'
    hit=cache_get(ck)
    if hit is not None: return hit
    out={'mode':'NO_FEED','symbol':sym,'source':'Yahoo Finance public quoteSummary','earnings':None,'calendar':None}
    try:
        url=f'https://query1.finance.yahoo.com/v10/finance/quoteSummary/{urlquote(ysym,safe="")}'
        rr=requests.get(url,params={'modules':'earnings,calendarEvents,earningsHistory,earningsTrend'},timeout=8,headers={'User-Agent':'Mozilla/5.0 RioX-Terminal'})
        if rr.ok:
            result=((rr.json().get('quoteSummary') or {}).get('result') or [])
            if result:
                d=result[0]
                out['earnings']=d.get('earnings')
                out['calendar']=d.get('calendarEvents')
                out['earningsHistory']=d.get('earningsHistory')
                out['earningsTrend']=d.get('earningsTrend')
                out['mode']='LIVE'
    except Exception as e:
        out['error']=str(e)[:180]
    return cache_put(ck,out,1800)

@app.get('/api/fundamentals/{symbol}')
def fundamentals_des(symbol:str):
    """Bloomberg DES-style fundamental pack: valuation, profitability, leverage, growth, profile."""
    sym=symbol.upper().strip()
    fund=yahoo_fundamentals(sym)
    m=fund.get('metrics') or {}
    # Normalize key labels for UI
    valuation={
        'Market Cap':m.get('marketCap'),
        'Enterprise Value':m.get('enterpriseValue'),
        'Trailing P/E':m.get('trailingPE') or m.get('trailingPe'),
        'Forward P/E':m.get('forwardPE') or m.get('forwardPe'),
        'PEG Ratio':m.get('pegRatio'),
        'Price / Book':m.get('priceToBook'),
        'Price / Sales':m.get('priceToSalesTrailing12Months'),
        'EV / EBITDA':m.get('enterpriseToEbitda'),
        'EV / Revenue':m.get('enterpriseToRevenue'),
    }
    profitability={
        'Gross Margin':m.get('grossMargins'),
        'Operating Margin':m.get('operatingMargins'),
        'Profit Margin':m.get('profitMargins'),
        'ROE':m.get('returnOnEquity'),
        'ROA':m.get('returnOnAssets'),
        'ROIC':m.get('returnOnCapital'),
        'EPS (TTM)':m.get('trailingEps') or m.get('trailingEPS'),
        'Forward EPS':m.get('forwardEps'),
    }
    leverage={
        'Total Debt':m.get('totalDebt'),
        'Total Cash':m.get('totalCash'),
        'Debt / Equity':m.get('debtToEquity'),
        'Current Ratio':m.get('currentRatio'),
        'Quick Ratio':m.get('quickRatio'),
        'Book Value':m.get('bookValue'),
    }
    growth={
        'Revenue Growth':m.get('revenueGrowth'),
        'Earnings Growth':m.get('earningsGrowth'),
        'Earnings Quarterly Growth':m.get('earningsQuarterlyGrowth'),
        'Revenue (TTM)':m.get('totalRevenue'),
        'Net Income':m.get('netIncomeToCommon') or m.get('netIncome'),
        'Free Cash Flow':m.get('freeCashflow') or m.get('freeCashFlow'),
        'Operating Cash Flow':m.get('operatingCashflow'),
    }
    income={
        'Dividend Yield':m.get('dividendYield'),
        'Dividend Rate':m.get('dividendRate'),
        'Payout Ratio':m.get('payoutRatio'),
        'Ex-Dividend Date':m.get('exDividendDate'),
    }
    fs,reasons=fundamental_score(m)
    return {
        'mode':fund.get('mode','NO_FEED'),
        'symbol':sym,
        'source':fund.get('source'),
        'score':fs,
        'reasons':reasons,
        'valuation':valuation,
        'profitability':profitability,
        'leverage':leverage,
        'growth':growth,
        'income':income,
        'raw_metrics':m,
        'statements':fund.get('statements',{}),
        'profile':fund.get('profile',{}),
        'fetched_at':fund.get('fetched_at'),
        'latest_statement_period':fund.get('latest_statement_period'),
        'data_quality':fund.get('data_quality','UNAVAILABLE'),
        'error':fund.get('error'),
        'note':'Fundamentals and statements are best-effort Yahoo Finance public data, not exchange-certified. Values are shown only when numeric source fields are present; unavailable fields remain blank. Verify reported figures against issuer/NSE/BSE filings before relying on them.',
    }

@app.get('/api/company/{symbol}')
def company(symbol:str):
    try:
        r=find_instrument(symbol)
        if not r: return {'mode':'ERROR','error':'Symbol not found'}
        q=quote(symbol); ch=chart(symbol,'day',400); cs=ch.get('candles') or []; stats={}
        if len(cs)>20:
            cl=[float(c['close']) for c in cs]; last=cl[-1]
            def ret(n): return round((last/cl[-n-1]-1)*100,2) if len(cl)>n else None
            hi=max(float(c['high']) for c in cs[-252:]); lo=min(float(c['low']) for c in cs[-252:])
            lr=[math.log(cl[i]/cl[i-1]) for i in range(max(1,len(cl)-20),len(cl)) if cl[i-1]>0]
            vols=[float(c.get('volume') or 0) for c in cs]
            stats={'last_close':last,'ret_1d':ret(1),'ret_5d':ret(5),'ret_1m':ret(21),'ret_3m':ret(63),'ret_6m':ret(126),'ret_1y':ret(252),'high_52w':hi,'low_52w':lo,'from_52w_high_pct':round((last/hi-1)*100,2),'from_52w_low_pct':round((last/lo-1)*100,2),
                   'vol_20d_annualised_pct':round(statistics.pstdev(lr)*math.sqrt(252)*100,2) if len(lr)>2 else None,'avg_volume_20d':round(sum(vols[-20:])/20) if vols else None,'basis':f'Derived from {active_broker().upper()} daily candles'}
        return {'mode':q.get('mode'),'instrument':{k:(str(v) if k=='expiry' else v) for k,v in r.items()},'quote':q.get('quote'),'stats':stats,'note':'Fundamentals (financials, estimates, ownership) need a licensed data source; this view shows broker market data and derived price statistics only.'}
    except Exception as e: return {'mode':'ERROR','error':str(e)}


# ---------------- heatmap / correlation / option strategies / econ calendar ----------------
@app.get('/api/heatmap')
def heatmap(scope:str='sectors'):
    """Bloomberg-style performance heatmap. Prefer live Kite ticks; fall back to Yahoo .NS quotes."""
    sector_map={
        'IT':['TCS','INFY','HCLTECH','WIPRO','TECHM','LTIM','PERSISTENT'],
        'BANKS':['HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','INDUSINDBK','BANKBARODA','PNB'],
        'AUTO':['MARUTI','M&M','TATAMOTORS','EICHERMOT','HEROMOTOCO','BAJAJ-AUTO','TVSMOTOR'],
        'PHARMA':['SUNPHARMA','DRREDDY','CIPLA','DIVISLAB','APOLLOHOSP','AUROPHARMA'],
        'ENERGY':['RELIANCE','ONGC','NTPC','POWERGRID','COALINDIA','BPCL','IOC'],
        'FMCG':['HINDUNILVR','ITC','NESTLEIND','BRITANNIA','TATACONSUM','DABUR','GODREJCP'],
        'METALS':['TATASTEEL','JSWSTEEL','HINDALCO','VEDL','JINDALSTEL','SAIL'],
        'FINANCE':['BAJFINANCE','BAJAJFINSV','HDFCLIFE','SBILIFE','SHRIRAMFIN','JIOFIN'],
        'INFRA':['LT','ADANIPORTS','ULTRACEMCO','GRASIM','AMBUJACEM'],
        'CONSUMER':['TITAN','TRENT','DMART','ASIANPAINT','NESTLEIND'],
    }
    universe=equity_snapshot()
    by_sym={str(x.get('tradingsymbol')).upper():x for x in universe if x.get('tradingsymbol')}
    # Also pull from watch_items (same live stream the ticker uses) so heatmap matches the top bar.
    for w in watch_items():
        if w.get('kind')!='STOCK': continue
        s=str(w.get('symbol') or '').upper()
        if not s: continue
        by_sym.setdefault(s, {'tradingsymbol':s,'last_price':w.get('value'),'change':w.get('change'),'volume':w.get('volume')})
    source='KITE' if by_sym else 'NONE'
    need_syms=set(NIFTY50_CORE) if scope=='nifty50' else {s for syms in sector_map.values() for s in syms}
    missing=[s for s in need_syms if s not in by_sym]
    if missing:
        def yfetch(s):
            try:
                y=yahoo_quote(f'{s}.NS')
                if y.get('value') is None: return None
                return s, {'tradingsymbol':s,'last_price':y.get('value'),'change':y.get('change'),'volume':None}
            except Exception:
                return None
        with ThreadPoolExecutor(max_workers=12) as ex:
            for r in ex.map(yfetch, sorted(missing)[:80]):
                if r:
                    s,row=r; by_sym.setdefault(s,row)
        if not universe:
            source='YAHOO'
        elif any(s in by_sym for s in missing):
            source='KITE+YAHOO'
    if not by_sym:
        return {'mode':'WAITING','scope':scope,'cells':[],'groups':[],'note':'No prices yet. Connect Kite for live ticks, or wait for public Yahoo fallback.'}
    if scope=='nifty50':
        cells=[]
        for s in sorted(NIFTY50_CORE):
            x=by_sym.get(s)
            if not x: continue
            cells.append({'id':s,'label':s,'change':x.get('change'),'last':x.get('last_price'),'volume':x.get('volume'),'group':'NIFTY 50'})
        return {'mode':'LIVE','scope':'nifty50','source':source,'cells':cells,'groups':[],'generated_at':iso(),
                'note':('Live Kite ticks.' if source=='KITE' else 'Public Yahoo .NS quotes (may be delayed). Connect Kite for true live ticks.')}
    if scope=='niftybank':
        # Nifty Bank is capped at 14 liquid/large banking names. The heatmap
        # is ordered by current full market-cap data when the public fundamentals
        # endpoint is available; a stable constituent-size fallback keeps the UI
        # deterministic if the public fundamentals endpoint is unavailable.
        bank_fallback_order=['HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','INDUSINDBK','BANKBARODA','PNB','CANBK','IDFCFIRSTB','FEDERALBNK','UNIONBANK','AUBANK','YESBANK']
        cap_rows=[]
        def get_bank_cap(s):
            try:
                f=yahoo_fundamentals(s)
                m=(f.get('metrics') or {}).get('marketCap')
                return s, safe_num(m)
            except Exception:
                return s, None
        with ThreadPoolExecutor(max_workers=7) as ex:
            cap_rows=list(ex.map(get_bank_cap, bank_fallback_order))
        cap_map={s:m for s,m in cap_rows if m is not None and m>0}
        rank={s:i for i,s in enumerate(bank_fallback_order)}
        ordered=sorted(NIFTYBANK_CORE, key=lambda s:(0,-cap_map[s]) if s in cap_map else (1,rank.get(s,999)))
        cells=[]
        for s in ordered:
            x=by_sym.get(s)
            if not x: continue
            cells.append({'id':s,'label':s,'change':x.get('change'),'last':x.get('last_price'),'volume':x.get('volume'),'market_cap':cap_map.get(s),'group':'NIFTY BANK'})
        return {'mode':'LIVE','scope':'niftybank','source':source,'cells':cells,'groups':[],'generated_at':iso(),
                'note':('Nifty Bank constituents ordered by market cap; prices from live Kite ticks.' if source=='KITE' else 'Nifty Bank constituents ordered by market cap; prices from public Yahoo .NS quotes (may be delayed). Connect Kite for true live ticks.')}
    groups=[]
    for sec,syms in sector_map.items():
        items=[]; chgs=[]
        for s in syms:
            x=by_sym.get(s)
            if not x: continue
            c=x.get('change')
            items.append({'id':s,'label':s,'change':c,'last':x.get('last_price'),'volume':x.get('volume')})
            if c is not None: chgs.append(c)
        if not items: continue
        avg=sum(chgs)/len(chgs) if chgs else 0
        groups.append({'sector':sec,'avg_change':round(avg,2),'stocks':len(items),'cells':items})
    groups.sort(key=lambda g:g['avg_change'],reverse=True)
    return {'mode':'LIVE','scope':'sectors','source':source,'groups':groups,'cells':[],'generated_at':iso(),
            'note':('Colours = live % change from Kite.' if source=='KITE' else 'Colours from public Yahoo .NS (delayed). Connect Kite for live ticks.')}

# ---------------- treemap heatmap (Nifty 50 / Nifty Bank, two sector taxonomies) ----------------
HM_NSE_SECTORS={
 'Financial Services':['HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','BAJFINANCE','BAJAJFINSV','BSE','JIOFIN','SHRIRAMFIN','SBILIFE','HDFCLIFE'],
 'Oil, Gas & Consumable Fuels':['RELIANCE','ONGC','COALINDIA'],
 'Information Technology':['INFY','TCS','HCLTECH','TECHM'],
 'Automobile and Auto Components':['M&M','MARUTI','BAJAJ-AUTO','EICHERMOT','TMPV'],
 'Fast Moving Consumer Goods':['ITC','HINDUNILVR','NESTLEIND','TATACONSUM'],
 'Telecommunication':['BHARTIARTL'],
 'Construction':['LT'],
 'Metals & Mining':['TATASTEEL','JSWSTEEL','HINDALCO','ADANIENT'],
 'Healthcare':['SUNPHARMA','CIPLA','DRREDDY','APOLLOHOSP','MAXHEALTH'],
 'Consumer Services':['ETERNAL','TRENT'],
 'Power':['NTPC','POWERGRID'],
 'Construction Materials':['ULTRACEMCO','GRASIM'],
 'Consumer Durables':['TITAN','ASIANPAINT'],
 'Services':['INDIGO','ADANIPORTS'],
 'Capital Goods':['BEL'],
}
HM_TV_SECTORS={
 'Finance':['HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','BAJFINANCE','BAJAJFINSV','BSE','JIOFIN','SHRIRAMFIN','SBILIFE','HDFCLIFE'],
 'Energy minerals':['RELIANCE','ONGC','COALINDIA'],
 'Technology services':['TCS','INFY','HCLTECH','TECHM'],
 'Consumer durables':['TITAN','M&M','MARUTI','BAJAJ-AUTO','EICHERMOT','TMPV'],
 'Communications':['BHARTIARTL'],
 'Consumer non-durables':['HINDUNILVR','ITC','NESTLEIND','TATACONSUM'],
 'Transportation':['ADANIPORTS','ETERNAL','INDIGO'],
 'Non-energy minerals':['ULTRACEMCO','TATASTEEL','JSWSTEEL','HINDALCO','GRASIM'],
 'Distribution services':['ADANIENT'],
 'Industrial services':['LT'],
 'Utilities':['NTPC','POWERGRID'],
 'Process industries':['ASIANPAINT'],
 'Health technology':['SUNPHARMA','CIPLA','DRREDDY'],
 'Health services':['APOLLOHOSP','MAXHEALTH'],
 'Electronic technology':['BEL'],
 'Retail trade':['TRENT'],
}
heatmap_caps:dict[str,float]={}
heatmap_caps_state={'at':0.0,'running':False}

def _heatmap_caps_worker(symbols):
    def one(sym):
        try:
            f=yahoo_fundamentals(sym)
            return sym,safe_num((f.get('metrics') or {}).get('marketCap'))
        except Exception:
            return sym,None
    try:
        with ThreadPoolExecutor(max_workers=6) as ex:
            for sym,m in ex.map(one,symbols):
                if m and m>0: heatmap_caps[sym]=m
    finally:
        heatmap_caps_state['at']=time.time(); heatmap_caps_state['running']=False

def _heatmap_start_caps(symbols):
    missing=[x for x in symbols if x not in heatmap_caps]
    age=time.time()-heatmap_caps_state['at']
    if heatmap_caps_state['running'] or not missing or age<300: return
    heatmap_caps_state['running']=True
    threading.Thread(target=_heatmap_caps_worker,args=(sorted(missing),),daemon=True).start()

@app.get('/api/heatmap_tree')
def heatmap_tree(scope:str='nifty50'):
    """Treemap data: price change from the active broker (Yahoo .NS fallback), size = market cap when known. Nothing is invented."""
    scope='niftybank' if scope=='niftybank' else 'nifty50'
    need=set(NIFTYBANK_CORE if scope=='niftybank' else NIFTY50_CORE)
    by_sym={str(x.get('tradingsymbol')).upper():x for x in equity_snapshot() if x.get('tradingsymbol')}
    for w in watch_items():
        if w.get('kind')!='STOCK': continue
        sy=str(w.get('symbol') or '').upper()
        if sy: by_sym.setdefault(sy,{'tradingsymbol':sy,'last_price':w.get('value'),'change':w.get('change')})
    source='KITE' if by_sym else 'NONE'
    missing=[x for x in need if x not in by_sym]
    if missing:
        def yfetch(sy):
            try:
                y=yahoo_quote(f'{sy}.NS')
                if y.get('value') is None: return None
                return sy,{'tradingsymbol':sy,'last_price':y.get('value'),'change':y.get('change')}
            except Exception:
                return None
        with ThreadPoolExecutor(max_workers=12) as ex:
            for r in ex.map(yfetch,sorted(missing)):
                if r: by_sym.setdefault(r[0],r[1])
        source='YAHOO' if source=='NONE' else 'KITE+YAHOO'
    if not any(x in by_sym for x in need):
        return {'mode':'WAITING','scope':scope,'groups':[],'groups_tv':[],'note':'No prices yet. Connect Kite for live ticks, or wait for the public Yahoo fallback.'}
    _heatmap_start_caps(sorted(need))
    def cell(sy):
        x=by_sym.get(sy)
        if not x: return None
        cap=heatmap_caps.get(sy)
        return {'id':sy,'label':sy,'change':x.get('change'),'last':x.get('last_price'),'market_cap':cap,'size_source':'market_cap' if cap else 'median'}
    def build(mapping):
        out=[]
        for name,syms in mapping.items():
            cells=[c for c in (cell(sy) for sy in syms if sy in need) if c]
            if not cells: continue
            chg=[c['change'] for c in cells if c['change'] is not None]
            out.append({'sector':name,'avg_change':round(sum(chg)/len(chg),2) if chg else None,'stocks':len(cells),'cells':cells})
        return out
    if scope=='niftybank':
        cells=[c for c in (cell(sy) for sy in sorted(need)) if c]
        chg=[c['change'] for c in cells if c['change'] is not None]
        avg=round(sum(chg)/len(chg),2) if chg else None
        g_nse=[{'sector':'Financial Services','avg_change':avg,'stocks':len(cells),'cells':cells}]
        g_tv=[{'sector':'Finance','avg_change':avg,'stocks':len(cells),'cells':cells}]
        iname,ysym='NIFTY BANK','^NSEBANK'
    else:
        g_nse=build(HM_NSE_SECTORS); g_tv=build(HM_TV_SECTORS); iname,ysym='NIFTY 50','^NSEI'
    index=None
    for w in watch_items():
        if str(w.get('symbol')).upper()==iname and w.get('value') is not None:
            index={'value':w.get('value'),'change':w.get('change'),'change_abs':w.get('change_abs')}; break
    if index is None:
        y=yahoo_quote(ysym)
        if y.get('value') is not None:
            prev=y.get('previous_close')
            index={'value':y['value'],'change':y.get('change'),'change_abs':(y['value']-prev) if prev else None}
    return {'mode':'LIVE','scope':scope,'source':source,'index':index,'groups':g_nse,'groups_tv':g_tv,'caps_loading':heatmap_caps_state['running'],'generated_at':iso(),
            'note':('Prices: live Kite ticks. ' if source=='KITE' else 'Prices: public Yahoo .NS quotes (may be delayed); connect Kite for live ticks. ')+'Sector grouping is a display grouping, not an official index classification.'}

@app.get('/api/correlation')
def correlation(symbols:str='', days:int=60):
    """Return correlation matrix of daily log-returns for major NSE names (from Kite history)."""
    default=['RELIANCE','TCS','HDFCBANK','INFY','ICICIBANK','SBIN','ITC','BHARTIARTL','LT','AXISBANK']
    syms=[s.strip().upper() for s in (symbols.split(',') if symbols else default) if s.strip()][:12]
    series={}
    for s in syms:
        try:
            ch=chart(s,'day',max(days+5,70)); cs=ch.get('candles') or []
            closes=[safe_num(c.get('close')) for c in cs]
            closes=[x for x in closes if x and x>0]
            if len(closes)<20: continue
            rets=[]
            for i in range(1,len(closes)):
                rets.append(math.log(closes[i]/closes[i-1]))
            series[s]=rets[-days:]
        except Exception:
            continue
    names=list(series.keys())
    if len(names)<2:
        return {'mode':'PARTIAL','symbols':names,'matrix':[],'note':'Need Kite history for at least 2 symbols.'}
    # align lengths
    n=min(len(series[s]) for s in names)
    mat=[]
    for a in names:
        row=[]
        ra=series[a][-n:]
        for b in names:
            rb=series[b][-n:]
            if a==b:
                row.append(1.0); continue
            try:
                ma=sum(ra)/n; mb=sum(rb)/n
                cov=sum((ra[i]-ma)*(rb[i]-mb) for i in range(n))/n
                sa=math.sqrt(sum((x-ma)**2 for x in ra)/n); sb=math.sqrt(sum((x-mb)**2 for x in rb)/n)
                corr=cov/(sa*sb) if sa and sb else 0.0
                row.append(round(corr,3))
            except Exception:
                row.append(None)
        mat.append(row)
    return {'mode':'LIVE','symbols':names,'days':n,'matrix':mat,'generated_at':iso(),'note':'Pearson correlation of daily log-returns from Kite daily candles.'}

@app.get('/api/options/strategy/{underlying}')
def option_strategies(underlying:str, expiry:str|None=None):
    """Strategy board: straddle/strangle cost, PCR regime, OI walls, simple payoff cues."""
    try:
        chain=options(underlying, expiry, strikes=15)
        if chain.get('mode')!='LIVE':
            return {**chain, 'strategies':[]}
        rows=chain.get('rows') or []
        spot=chain.get('spot'); atm=chain.get('atm')
        atm_row=next((r for r in rows if r['strike']==atm), None)
        strategies=[]
        if atm_row and spot:
            ce=atm_row['call'].get('ltp'); pe=atm_row['put'].get('ltp')
            if ce is not None and pe is not None:
                cost=ce+pe
                strategies.append({
                    'name':'ATM Long Straddle',
                    'legs':f"Buy {atm} CE @ {ce} + Buy {atm} PE @ {pe}",
                    'debit':round(cost,2),
                    'breakeven_up':round(atm+cost,2),
                    'breakeven_down':round(atm-cost,2),
                    'view':'Expect a big move either side (event / expiry volatility).',
                    'risk':'Limited to premium paid; needs move > combined premium.'
                })
            # nearest OTM strangle
            otm_calls=[r for r in rows if r['strike']>atm]
            otm_puts=[r for r in rows if r['strike']<atm]
            if otm_calls and otm_puts:
                c=otm_calls[0]; p=otm_puts[-1]
                ce2=c['call'].get('ltp'); pe2=p['put'].get('ltp')
                if ce2 is not None and pe2 is not None:
                    cost2=ce2+pe2
                    strategies.append({
                        'name':'OTM Long Strangle',
                        'legs':f"Buy {c['strike']} CE @ {ce2} + Buy {p['strike']} PE @ {pe2}",
                        'debit':round(cost2,2),
                        'breakeven_up':round(c['strike']+cost2,2),
                        'breakeven_down':round(p['strike']-cost2,2),
                        'view':'Cheaper than straddle; needs larger move.',
                        'risk':'Limited to premium; higher probability of full loss if range-bound.'
                    })
            # short straddle (info only)
            if ce is not None and pe is not None:
                credit=ce+pe
                strategies.append({
                    'name':'ATM Short Straddle (info)',
                    'legs':f"Sell {atm} CE @ {ce} + Sell {atm} PE @ {pe}",
                    'credit':round(credit,2),
                    'breakeven_up':round(atm+credit,2),
                    'breakeven_down':round(atm-credit,2),
                    'view':'Range-bound / premium decay. High risk.',
                    'risk':'UNDEFINED theoretical loss on large move. Margin heavy. Educational only.'
                })
            # bull call spread ATM / next
            if otm_calls and ce is not None:
                c2=otm_calls[0]; ce_sell=c2['call'].get('ltp')
                if ce_sell is not None:
                    debit=round(ce-ce_sell,2)
                    strategies.append({
                        'name':'Bull Call Spread',
                        'legs':f"Buy {atm} CE @ {ce} / Sell {c2['strike']} CE @ {ce_sell}",
                        'debit':debit,
                        'max_profit':round(c2['strike']-atm-debit,2),
                        'breakeven_up':round(atm+debit,2),
                        'view':'Mildly bullish with defined risk.',
                        'risk':f'Limited to debit {debit}.'
                    })
            if otm_puts and pe is not None:
                p2=otm_puts[-1]; pe_sell=p2['put'].get('ltp')
                if pe_sell is not None:
                    debit=round(pe-pe_sell,2)
                    strategies.append({
                        'name':'Bear Put Spread',
                        'legs':f"Buy {atm} PE @ {pe} / Sell {p2['strike']} PE @ {pe_sell}",
                        'debit':debit,
                        'max_profit':round(atm-p2['strike']-debit,2),
                        'breakeven_down':round(atm-debit,2),
                        'view':'Mildly bearish with defined risk.',
                        'risk':f'Limited to debit {debit}.'
                    })
        # OI regime summary
        pcr=chain.get('pcr'); regime='Neutral'
        if pcr is not None:
            if pcr>1.3: regime='Put-heavy (often support bias near put wall)'
            elif pcr<0.7: regime='Call-heavy (often resistance bias near call wall)'
        return {
            'mode':'LIVE',
            'underlying':chain.get('underlying'),
            'expiry':chain.get('expiry'),
            'spot':spot,'atm':atm,'atm_iv':chain.get('atm_iv'),
            'pcr':pcr,'regime':regime,
            'max_pain':chain.get('max_pain'),
            'call_wall':chain.get('call_wall'),'put_wall':chain.get('put_wall'),
            'total_call_oi':chain.get('total_call_oi'),'total_put_oi':chain.get('total_put_oi'),
            'strategies':strategies,
            'disclaimer':'Strategy costs use last traded premiums. This is educational research, not a trade recommendation. Options can expire worthless; short options can lose more than margin.'
        }
    except Exception as e:
        return {'mode':'ERROR','error':str(e)[:300],'strategies':[]}

@app.get('/api/econ-calendar')
def econ_calendar():
    """Aggregated economic / policy calendar from primary RSS + news keywords."""
    releases=macro_rss()
    news=news_all().get('items') or []
    # Tag events
    keywords={
        'RBI / Policy':['mpc','repo','monetary policy','rbi'],
        'Inflation':['cpi','wpi','inflation'],
        'Growth':['gdp','gva','iip'],
        'Labour / Jobs':['payroll','unemployment','jobs report','nonfarm'],
        'Fed / Global':['fomc','federal reserve','fed rate','ecb'],
        'Earnings':['earnings','results','quarterly'],
        'Budget / Fiscal':['budget','fiscal deficit','gst'],
    }
    events=[]
    for r in releases:
        title=(r.get('title') or '')
        low=title.lower()
        tags=[k for k,words in keywords.items() if any(w in low for w in words)] or ['Policy / Release']
        events.append({
            'title':title,'link':r.get('link'),'source':r.get('source'),
            'age_minutes':r.get('age_minutes'),'primary':True,'tags':tags,'ts':r.get('ts',0)
        })
    for n in news[:40]:
        title=(n.get('title') or '')
        low=title.lower()
        tags=[k for k,words in keywords.items() if any(w in low for w in words)]
        if not tags: continue
        events.append({
            'title':title,'link':n.get('link'),'source':n.get('source'),
            'age_minutes':n.get('age_minutes'),'primary':bool(n.get('primary')),'tags':tags,'ts':n.get('ts',0)
        })
    events.sort(key=lambda x:x.get('ts',0),reverse=True)
    # dedupe by title prefix
    seen=set(); clean=[]
    for e in events:
        k=re.sub(r'\W+','',e['title'].lower())[:60]
        if k in seen: continue
        seen.add(k); clean.append(e)
    by_tag={}
    for e in clean[:60]:
        for t in e['tags']:
            by_tag.setdefault(t,[]).append(e)
    return {
        'mode':'LIVE' if clean else 'NO_FEED',
        'generated_at':iso(),
        'events':clean[:50],
        'by_tag':{k:v[:12] for k,v in by_tag.items()},
        'note':'Built from primary releases (RBI/Fed/BLS) + keyword-tagged market news. Not a licensed economic calendar product.'
    }

@app.get('/api/economy')
def economy():
    d=macro()
    econ=economy_news_all()
    rbi=[x for x in d['releases'] if x.get('source')=='RBI'][:10]
    media=[x for x in econ.get('items',[]) if x.get('source')!='RBI'][:12]
    return {'mode':d['mode'],'items':d['indicators'],'rbi_releases':rbi,'economy_news':media,'releases':d['releases'],
            'economy_feeds':econ.get('feeds',{}),
            'note':'Economy contains RBI primary updates plus attributed economy/macro media leads. Machine-readable indicator time series are only shown when a reliable source is connected; no values are invented.'}

# ---------------- AI market brain (Gemini primary, OpenRouter fallback) ----------------
def _clean_ai_text(text: str) -> str:
    """Remove markdown/control formatting so the terminal reads and displays clean conversational text."""
    if not text: return ''
    text=str(text).replace('\r\n','\n').replace('\r','\n')
    # Headings, bold/italic/code markers, markdown links, block quotes and table pipes.
    text=re.sub(r'^\s{0,3}#{1,6}\s*', '', text, flags=re.M)
    text=re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1', text)
    text=re.sub(r'[`*_~]+', '', text)
    text=re.sub(r'^\s*>\s?', '', text, flags=re.M)
    text=re.sub(r'^\s*[-*+]\s+', '• ', text, flags=re.M)
    text=re.sub(r'^\s*\d+[.)]\s+', '', text, flags=re.M)
    text=re.sub(r'\s*\|\s*', '  ', text)
    text=re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()

def _gemini_generate(system: str, contents: list, max_tokens: int = 900):
    key=env('GEMINI_API_KEY')
    if not key:
        return None, 'GEMINI_API_KEY is not configured.'
    model=env('GEMINI_MODEL') or 'gemini-3.5-flash-lite'
    url=f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload={
        'system_instruction': {'parts':[{'text':system}]},
        'contents': contents,
        'generationConfig': {'maxOutputTokens': max_tokens, 'temperature': 0.3},
    }
    try:
        rr=requests.post(url, params={'key':key}, headers={'Content-Type':'application/json'}, json=payload, timeout=30)
        if not rr.ok:
            try: detail=rr.json().get('error',{}).get('message','')
            except Exception: detail=''
            return None, f'Gemini HTTP {rr.status_code}'+(f': {detail}' if detail else '')
        j=rr.json()
        parts=[]
        for c in (j.get('candidates') or []):
            for part in (c.get('content') or {}).get('parts',[]):
                if part.get('text'): parts.append(part['text'])
        txt=_clean_ai_text('\n'.join(parts))
        if not txt: return None, 'Gemini returned an empty response.'
        return {'model':model,'text':txt,'source':'Gemini'}, None
    except Exception as e:
        return None, f'Gemini error: {str(e)[:180]}'

def _openrouter_generate(system: str, messages: list, max_tokens: int = 900):
    key=env('OPENROUTER_API_KEY')
    if not key:
        return None, 'OPENROUTER_API_KEY is not configured.'
    model=env('OPENROUTER_MODEL') or 'openrouter/free'
    try:
        rr=requests.post(
            'https://openrouter.ai/api/v1/chat/completions',
            headers={'Authorization':f'Bearer {key}','Content-Type':'application/json','HTTP-Referer':'http://localhost:3000','X-Title':'RioX Terminal'},
            json={'model':model,'messages':[{'role':'system','content':system}]+messages,'max_tokens':max_tokens},
            timeout=30,
        )
        if not rr.ok:
            try: detail=rr.json().get('error',{}).get('message','')
            except Exception: detail=''
            return None, f'OpenRouter HTTP {rr.status_code}'+(f': {detail}' if detail else '')
        j=rr.json(); txt=_clean_ai_text(((j.get('choices') or [{}])[0].get('message') or {}).get('content') or '')
        if not txt: return None, 'OpenRouter returned an empty response.'
        return {'model':model,'text':txt,'source':'OpenRouter backup'}, None
    except Exception as e:
        return None, f'OpenRouter error: {str(e)[:180]}'

def _ai_system_prompt():
    return (
        'You are the primary AI market analyst inside a personal Indian market terminal. '
        'Use ONLY the supplied terminal context for current market facts; never invent prices, OI, news or levels. '
        'Clearly separate verified data from interpretation and mention uncertainty when data is incomplete. '
        'Explain NIFTY, Bank Nifty, VIX, options, OI, PCR, max pain, breadth, sectors, global markets and headlines when relevant. '
        'Default to natural Hinglish (Roman Hindi mixed with English) for both briefing and chat unless the user explicitly asks for another language. Keep financial terms such as PCR, OI, VIX, support, resistance and max pain in English. Never use Markdown headings, # symbols, asterisks, backticks, tables, or decorative formatting; write clean conversational plain text suitable for speech. '
        'For trading questions, provide analytical scenarios and risks, not personalized buy/sell instructions. '
        'Do not place orders. Keep normal answers concise but useful; go deeper when asked.'
    )

def _market_snapshot(pm):
    mk=pm['markets'].get('items',[]); br=pm['breadth']; opt=pm['options'] if isinstance(pm['options'],dict) else {}
    idx={x['symbol']:x for x in mk}; facts=[]; risks=[]
    for s in ('NIFTY 50','NIFTY BANK','SENSEX','INDIA VIX'):
        if s in idx: facts.append({'label':s,'value':f"{idx[s]['value']:,.2f} ({idx[s]['change']:+.2f}%)",'source':'KITE STREAM'})
    if br.get('total'): facts.append({'label':'BREADTH','value':f"{br['advance']} adv / {br['decline']} dec / {br['unchanged']} unch (of {br['total']})",'source':'KITE STREAM'})
    if opt.get('mode')=='LIVE': facts.append({'label':f"NIFTY OPTIONS {opt['expiry']}",'value':f"spot {opt['spot']} • PCR {opt['pcr']} • max pain {opt['max_pain']} • ATM IV {opt['atm_iv']}%",'source':'KITE + TERMINAL CALC'})
    try:
        gl=global_markets(); topg=[x for x in gl['rows'] if x.get('value') is not None][:6]
        facts.extend({'label':x['name'],'value':f"{x['value']} ({x.get('change'):+.2f}%)",'source':'PUBLIC MARKET FEED'} for x in topg)
    except Exception: pass
    if market_session()=='OPEN' and (tick_age() is None or tick_age()>30): risks.append(f"Data may be stale (last tick {tick_age()}s ago).")
    if not provider['connected']: risks.append('Kite stream is not connected — current-market analysis is incomplete.')
    if br.get('total',0)<200: risks.append('Breadth sample is small.')
    risks += ['Media headlines are attributed leads; verify important claims against primary sources.','Global public reference data may be delayed.','This engine describes market conditions and does not place orders.']
    headlines=[{'title':x['title'],'source':x['source'],'link':x['link'],'primary':x['primary']} for x in pm['news'][:6]]
    return {'facts':facts,'risks':risks,'headlines':headlines}

def _gemini_tts(text: str):
    key=env('GEMINI_API_KEY')
    if not key: return None, 'GEMINI_API_KEY is not configured.'
    model=env('GEMINI_TTS_MODEL') or 'gemini-3.8-flash-lite-tts'
    voice=env('GEMINI_TTS_VOICE') or 'Sulafat'
    clean=_clean_ai_text(text)[:12000]
    payload={
        'model': model,
        'input': [{
            'type':'user_input',
            'content': [{
                'type':'text',
                'text': clean,
                'annotations': [{
                    'type':'speech_metadata',
                    'style':'natural Indian Hinglish conversation; warm, friendly, human-like; relaxed confident market analyst; conversational pacing with short natural pauses; clear pronunciation of English financial terms; not robotic, not announcer-like, not overly dramatic'
                }]
            }]
        }],
        'response_format': {'type':'audio','mime_type':'audio/wav','sample_rate':24000},
        'generation_config': {'speech_config':[{'voice':voice}]}
    }
    try:
        rr=requests.post('https://generativelanguage.googleapis.com/v1beta/interactions', headers={'x-goog-api-key':key,'Content-Type':'application/json'}, json=payload, timeout=45)
        if not rr.ok:
            try: detail=rr.json().get('error',{}).get('message','')
            except Exception: detail=''
            return None, f'Gemini TTS HTTP {rr.status_code}'+(f': {detail}' if detail else '')
        j=rr.json(); data=None
        if j.get('output_audio',{}).get('data'): data=j['output_audio']['data']
        if not data:
            for step in j.get('steps',[]) or []:
                for part in step.get('content',[]) or []:
                    if part.get('type')=='audio' and part.get('data'): data=part['data']
        if not data: return None, 'Gemini TTS returned no audio.'
        return base64.b64decode(data), None
    except Exception as e:
        return None, f'Gemini TTS error: {str(e)[:180]}'

@app.post('/api/ai/tts')
def ai_tts(payload: dict = Body(...)):
    text=str(payload.get('text') or '').strip()
    if not text: return {'error':'Text is required.'}
    if len(text)>12000: text=text[:12000]
    audio,err=_gemini_tts(text)
    if audio:
        return Response(content=audio, media_type='audio/wav', headers={'Cache-Control':'no-store'})
    return {'error':err or 'TTS failed.'}

def ai_brain():
    cached=cache_get('brain')
    if cached: return cached
    pm=premarket(); snap=_market_snapshot(pm)
    res={'mode':pm['mode'],'generated_at':iso(),'session':market_session(),'facts':snap['facts'],'observations':[], 'risks':snap['risks'],'headlines':snap['headlines'], 'disclaimer':'AI analysis is generated from the connected terminal snapshot. Gemini is primary; OpenRouter is the backup provider. Verify important information against primary sources.'}
    prompt=json.dumps(snap,ensure_ascii=False)
    system=_ai_system_prompt()
    briefing_text=f'Generate the current market briefing from this terminal snapshot. Highlight the most important drivers, bullish/bearish scenarios, key levels only when supported by the data, and risks.\n\nTERMINAL SNAPSHOT:\n{prompt}'
    contents=[{'role':'user','parts':[{'text':briefing_text}]}]
    openrouter_messages=[{'role':'user','content':briefing_text}]
    cached_llm=cache_get('brain_llm')
    if cached_llm:
        res['llm_analysis']=cached_llm
    else:
        item,err=_gemini_generate(system,contents,700)
        if item:
            res['llm_analysis']=item
            cache_put('brain_llm',item,600)
        else:
            backup,berr=_openrouter_generate(system,openrouter_messages,700)
            if backup:
                res['llm_analysis']=backup
                cache_put('brain_llm',backup,600)
            else:
                res['llm_error']=f'Gemini unavailable ({err}); OpenRouter backup unavailable ({berr}). Add GEMINI_API_KEY or OPENROUTER_API_KEY to backend/.env.'
    return cache_put('brain',res,10)

@app.get('/api/ai/brain')
def ai_endpoint(request: Request):
    try:
        if request.query_params.get('refresh'):
            cache.pop('brain', None)
            cache.pop('brain_llm', None)
        return ai_brain()
    except Exception as e: return {'mode':'ERROR','error':str(e)}

@app.post('/api/ai/chat')
def ai_chat(payload: dict = Body(...)):
    """Personal AI market chat grounded in the latest terminal snapshot."""
    message=str(payload.get('message') or '').strip()
    if not message: return {'error':'Message is required.'}
    if len(message)>4000: message=message[:4000]
    try:
        pm=premarket(); snap=_market_snapshot(pm)
        context=json.dumps({'mode':pm.get('mode'),'session':market_session(),**snap},ensure_ascii=False)
        system=_ai_system_prompt()+f"\n\nCURRENT TERMINAL CONTEXT:\n{context}"
        history=payload.get('history') or []
        clean=[]
        for h in history[-8:]:
            if isinstance(h,dict) and h.get('role') in ('user','assistant') and h.get('content'):
                clean.append({'role':h['role'],'content':str(h['content'])[:3000]})
        # Gemini conversation format uses role=user/model.
        gem_contents=[]
        for h in clean:
            gem_contents.append({'role':'model' if h['role']=='assistant' else 'user','parts':[{'text':h['content']}]})
        gem_contents.append({'role':'user','parts':[{'text':message}]})
        item,err=_gemini_generate(system,gem_contents,900)
        if item:
            return {'text':item['text'],'model':item['model'],'source':item['source'],'context_at':iso()}
        # OpenRouter is the explicit backup if Gemini is unavailable/rate-limited.
        msgs=clean+[{'role':'user','content':message}]
        backup,berr=_openrouter_generate(system,msgs,900)
        if backup:
            return {'text':backup['text'],'model':backup['model'],'source':backup['source'],'context_at':iso()}
        return {'error':f'Gemini unavailable ({err}); OpenRouter backup unavailable ({berr}). Add GEMINI_API_KEY or OPENROUTER_API_KEY to backend/.env.'}
    except Exception as e:
        return {'error':str(e)[:300]}

@app.get('/api/command-center')
def command_center():
    hit=cache_get('cc')
    if hit: return hit
    nw=safe(news_all)
    res={'mode':provider['mode'],'source':provider['source'],'session':market_session(),'last_update':provider.get('last_update'),'tick_age':tick_age(),'markets':markets(),'breadth':breadth(),'movers':movers(),'options':safe(options,'NIFTY 50'),'news':(nw.get('items') or [])[:6],'portfolio':safe(portfolio_live),'global_markets':safe(global_markets),'sectors':safe(sectors),'alerts':alerts}
    return cache_put('cc',res,2)

@app.websocket('/ws/markets')
async def market_ws(ws:WebSocket):
    import asyncio
    await ws.accept(); ws_clients.add(ws)
    try:
        while True:
            st=upstox_provider if active_broker()=='upstox' else provider
            await ws.send_text(json.dumps({'mode':st['mode'],'source':st['source'],'session':market_session(),'items':watch_items(),'last_update':st.get('last_update')},default=str))
            # Push the latest Kite snapshot frequently. The browser uses this
            # stream for displayed prices; slower REST endpoints remain for
            # heavier analytics/options/news data.
            await asyncio.sleep(0.10)
    except (WebSocketDisconnect,Exception): pass
    finally: ws_clients.discard(ws)

@app.on_event('startup')
def startup():
    global kite_access_token,kite_connected,upstox_access_token,upstox_connected,technical_monitor_worker_started
    kite_access_token=env('KITE_ACCESS_TOKEN'); upstox_access_token=env('UPSTOX_ACCESS_TOKEN'); upstox_connected=bool(upstox_access_token)
    if active_broker()=='upstox':
        if upstox_access_token: threading.Thread(target=start_upstox_stream,daemon=True).start()
    elif kite_access_token and env('KITE_API_KEY'):
        kite_connected=True; threading.Thread(target=start_kite_stream,daemon=True).start()
    if not technical_monitor_worker_started:
        technical_monitor_worker_started=True
        threading.Thread(target=technical_monitor_worker,daemon=True,name='technical-pattern-alerts').start()
