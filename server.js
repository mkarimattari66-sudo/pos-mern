import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
import fs from 'fs'
const {MONGO_URI,APP_PASSWORD,JWT_SECRET,PORT=3000}=process.env
if(!MONGO_URI||!APP_PASSWORD||!JWT_SECRET) throw new Error('Set MONGO_URI, APP_PASSWORD and JWT_SECRET')
// each record: path (_id), JSON text and change number (seq)
const Doc=mongoose.model('ShopDoc',new mongoose.Schema({_id:String,json:String,seq:{type:Number,index:true},gone:Boolean}))
const app=express()
app.use(express.json({limit:'8mb'}))
app.use(express.urlencoded({extended:false}))
const authed=req=>{try{jwt.verify((req.headers.cookie||'').match(/(?:^|; )t=([^;]+)/)[1],JWT_SECRET);return true}catch{return false}}
const login=msg=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shop Manager Pro</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font:16px system-ui,sans-serif;background:radial-gradient(circle at 15% 10%,#6d65ff,transparent 45%),radial-gradient(circle at 90% 90%,#22c3a6,transparent 40%),#111736}
.c{width:100%;max-width:380px;background:#fff;color:#141a2e;border-radius:24px;padding:34px 28px;box-shadow:0 30px 60px #0006;text-align:center}
.i{width:68px;height:68px;margin:auto;border-radius:20px;display:grid;place-items:center;font-size:34px;background:linear-gradient(135deg,#4f46e5,#22c3a6)}
h1{margin:16px 0 4px;font-size:25px}p{margin:0 0 22px;color:#667089}label{display:block;text-align:left;font-size:13px;font-weight:600;margin-bottom:6px}
input[name=password]{width:100%;font:inherit;padding:14px;border:1px solid #d9deea;border-radius:12px;background:#f7f8fc;color:#141a2e}
.s{display:flex;gap:8px;align-items:center;margin:12px 0 18px;font-weight:400;color:#667089}
button{width:100%;font:700 16px system-ui;padding:15px;border:0;border-radius:12px;color:#fff;background:linear-gradient(90deg,#4f46e5,#6d65ff);cursor:pointer}
.e{color:#c4322b;background:#fdecea;border-radius:10px;padding:10px;margin-bottom:14px}</style>
<body><main class="c"><div class="i">🛍️</div><h1>Shop Manager Pro</h1><p>Sign in to your shop</p>${msg?`<div class="e" role="alert">${msg}</div>`:''}
<form method="post" action="/login"><label for="pw">Password</label><input id="pw" type="password" name="password" autocomplete="current-password" required autofocus>
<label class="s"><input type="checkbox" onchange="pw.type=this.checked?'text':'password'"> Show password</label><button>Login</button></form></main>`
let tries=0;setInterval(()=>tries=0,600000).unref()
app.post('/login',(req,res)=>{
  if(tries>=10) return res.status(429).send(login('Try again after 10 minutes'))
  if(req.body.password!==APP_PASSWORD){tries++;return res.status(401).send(login('Wrong password'))}
  res.cookie('t',jwt.sign({},JWT_SECRET,{expiresIn:'30d'}),{httpOnly:true,sameSite:'strict',secure:req.headers['x-forwarded-proto']=='https',maxAge:2592e6})
  res.redirect('/')
})
app.post('/logout',(req,res)=>{res.clearCookie('t');res.json({})})
app.get(['/','/index.html'],(req,res)=>{res.set('Cache-Control','no-store');authed(req)?res.type('html').send(fs.readFileSync('app.html','utf8')):res.send(login(''))})
app.use(express.static('client/public'))
app.use('/api',(req,res,next)=>authed(req)?next():res.status(401).json({code:'login-again'}))
const h=f=>(req,res)=>f(req,res).catch(e=>res.status(400).json({code:e.message}))
let seq=0,queue=Promise.resolve()
const write=(path,change)=>(queue=queue.catch(()=>{}).then(()=>Doc.updateOne({_id:path},{...change,seq:++seq},{upsert:true})))
app.get('/api/db',h(async(req,res)=>{
  const since=+req.query.since||0
  await queue.catch(()=>{})
  const rows=await Doc.find({seq:{$gt:since}}).sort({seq:1}).lean()
  res.json({seq:rows.length?rows.at(-1).seq:since,rows:rows.map(r=>({path:r._id,json:r.json,gone:r.gone}))})
}))
app.put('/api/db',h(async(req,res)=>{await write(req.body.path,{json:req.body.json,gone:false});res.json({})}))
app.delete('/api/db',h(async(req,res)=>{await write(req.body.path,{json:null,gone:true});res.json({})}))
await mongoose.connect(MONGO_URI)
seq=(await Doc.findOne().sort({seq:-1}).lean())?.seq||0
app.listen(PORT,()=>console.log('http://localhost:'+PORT))
