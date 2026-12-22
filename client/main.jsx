import {useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Html5Qrcode} from 'html5-qrcode'
const rs=n=>'Rs '+Math.round(n).toLocaleString()
const wa=(p,t)=>`https://wa.me/${(p||'').replace(/\D/g,'').replace(/^0/,'92')}?text=${encodeURIComponent(t)}`
async function api(url,method='GET',body){
  const r=await fetch('/api/'+url,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.token},body:body&&JSON.stringify(body)})
  const d=await r.json()
  if(r.status==401&&url!='login'){localStorage.removeItem('token');location.reload()}
  if(!r.ok) throw new Error(d.error)
  return d
}
function Scan({done}){
  const [on,set]=useState(false)
  useEffect(()=>{
    if(!on) return
    const c=new Html5Qrcode('cam'); let hit=false
    const started=c.start({facingMode:'environment'},{fps:10},code=>{if(!hit){hit=true;set(false);done(code)}})
    started.catch(()=>{alert('Camera nahi khula');set(false)})
    return ()=>{started.then(()=>c.stop()).catch(()=>{})}
  },[on])
  return <><button onClick={()=>set(!on)}>{on?'Camera band karein':'Barcode scan karein'}</button>{on&&<div id="cam"/>}</>
}
function App(){
  const [token,setToken]=useState(localStorage.token),[d,setD]=useState({items:[],sales:[],khata:[]})
  const [tab,setTab]=useState('Bill'),[msg,say]=useState(''),[cart,setCart]=useState({})
  const [f,setF]=useState({}),[q,setQ]=useState(''),[last,setLast]=useState(null),[busy,setBusy]=useState(false)
  const load=()=>api('data').then(setD).catch(e=>say(e.message))
  useEffect(()=>{if(!token) return; load(); const t=setInterval(load,5000); return ()=>clearInterval(t)},[token])
  const run=async fn=>{setBusy(true);try{say('');await fn();await load()}catch(e){say(e.message)}setBusy(false)}
  const field=(k,label,type='text')=><input type={type} placeholder={label} value={f[k]??''} onChange={e=>setF({...f,[k]:e.target.value})}/>
  if(!token) return <>{field('password','Password','password')}<button className="main" onClick={()=>run(async()=>{const r=await api('login','POST',f);localStorage.token=r.token;setF({});setToken(r.token)})}>Login</button><p>{msg}</p></>
  const find=id=>d.items.find(i=>i._id==id)
  const lines=Object.entries(cart).filter(([id])=>find(id))
  const total=Math.max(0,lines.reduce((s,[id,n])=>s+find(id).price*n,0)-(+f.disc||0))
  const add=(id,x)=>setCart(c=>{const n=(c[id]||0)+x,o={...c};if(n>find(id).stock){say('Stock khatam hai');return c}n>0?o[id]=n:delete o[id];return o})
  const receipt=s=>['Dukaan POS',...s.lines.map(l=>`${l.name}: ${l.n} x ${l.price}`),'Total: '+rs(s.total),s.due?'Udhaar: '+rs(s.due):''].join('\n')
  const bal={}
  d.khata.forEach(k=>{const c=bal[k.name.toLowerCase()]||={name:k.name,sum:0};c.sum+=k.amt;if(k.phone)c.phone=k.phone})
  const today=d.sales.filter(s=>new Date(s.t).toDateString()==new Date().toDateString())
  return <>
    <nav>{['Bill','Items','Khata','Sales'].map(t=><button key={t} className={t==tab?'on':''} onClick={()=>{setTab(t);setF({});say('')}}>{t}</button>)}</nav>
    <p aria-live="polite">{msg}</p>
    {tab=='Bill'&&<>
      <Scan done={code=>{const i=d.items.find(i=>i.code==code);i?add(i._id,1):say('Barcode nahi mila: '+code)}}/>
      <input placeholder="Item talash karein" value={q} onChange={e=>setQ(e.target.value)}/>
      {d.items.filter(i=>i.name.toLowerCase().includes(q.toLowerCase())).map(i=><button key={i._id} onClick={()=>add(i._id,1)}>{i.name}, {rs(i.price)} ({i.stock})</button>)}
      {lines.map(([id,n])=><div className="row" key={id}><div>{find(id).name} × {n}</div><button onClick={()=>add(id,-1)}>−</button><button onClick={()=>add(id,1)}>+</button></div>)}
      <h2>{rs(total)}</h2>
      {field('disc','Discount','number')}{field('cash','Mila hua cash','number')}{field('name','Customer ka naam')}{field('phone','WhatsApp number','tel')}
      <label><input type="checkbox" checked={!!f.udhaar} onChange={e=>setF({...f,udhaar:e.target.checked})}/> Baqi raqam udhaar</label>
      {f.cash&&<p>{+f.cash>=total?'Wapas dein: '+rs(f.cash-total):'Baqi: '+rs(total-f.cash)}</p>}
      <button className="main" disabled={busy||!lines.length} onClick={()=>run(async()=>{
        const s=await api('sales','POST',{...f,disc:+f.disc||0,cash:+f.cash||0,cart:lines.map(([id,n])=>({id,n}))})
        setLast({...s,phone:f.phone});setCart({});setF({});say('Bill save ho gaya')})}>Bill banayein</button>
      {last&&<p><a href={wa(last.phone,receipt(last))} target="_blank" rel="noopener">WhatsApp par raseed bhejein</a></p>}
    </>}
    {tab=='Items'&&<>
      {field('name','Item ka naam')}{field('code','Barcode')}<Scan done={code=>setF(x=>({...x,code}))}/>
      {field('price','Qeemat','number')}{field('stock','Stock','number')}
      <button className="main" disabled={busy} onClick={()=>run(async()=>{
        if(!f.name||!(+f.price>0)||f.stock===''||f.stock==null) throw new Error('Naam, qeemat aur stock likhein')
        await api(f._id?'items/'+f._id:'items',f._id?'PUT':'POST',f);setF({})})}>Save karein</button>
      {d.items.map(i=><div className="row" key={i._id}><div>{i.name}, {rs(i.price)}, stock {i.stock}</div><button onClick={()=>setF(i)}>Edit</button><button onClick={()=>confirm('Delete karein?')&&run(()=>api('items/'+i._id,'DELETE'))}>Delete</button></div>)}
    </>}
    {tab=='Khata'&&Object.values(bal).map(c=><div className="row" key={c.name}><div>{c.name}: {rs(c.sum)}<br/><a href={wa(c.phone,`${c.name}, aap ka baqaya ${rs(c.sum)} hai.`)} target="_blank" rel="noopener">Yaad dehani</a></div>
      <button onClick={()=>{const amount=+prompt('Kitni raqam mili?');if(amount>0) run(()=>api('khata','POST',{name:c.name,amount}))}}>Raqam mili</button></div>)}
    {tab=='Sales'&&<><h2>Aaj: {rs(today.reduce((s,x)=>s+x.total,0))}</h2>
      {d.sales.map(s=><div className="row" key={s._id}><div>{rs(s.total)}, {new Date(s.t).toLocaleString()}<br/><small>{s.lines.map(l=>l.name+' × '+l.n).join(', ')}</small></div></div>)}</>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
