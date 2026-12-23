import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
import fs from 'fs'
const {MONGO_URI,APP_PASSWORD,JWT_SECRET,PORT=3000}=process.env
if(!MONGO_URI||!APP_PASSWORD||!JWT_SECRET) throw new Error('.env mein MONGO_URI, APP_PASSWORD, JWT_SECRET likhein')
// har record: path (_id), JSON text, aur badlao ka number (seq)
const Doc=mongoose.model('ShopDoc',new mongoose.Schema({_id:String,json:String,seq:{type:Number,index:true},gone:Boolean}))
const app=express()
app.use(express.json({limit:'8mb'}))
app.use(express.urlencoded({extended:false}))
const authed=req=>{try{jwt.verify((req.headers.cookie||'').match(/(?:^|; )t=([^;]+)/)[1],JWT_SECRET);return true}catch{return false}}
const login=msg=>`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shop Manager Pro</title><body style="font:18px system-ui;max-width:320px;margin:60px auto;padding:16px"><h2>Shop Manager Pro</h2><p>${msg}</p><form method="post" action="/login"><input type="password" name="password" placeholder="Password" style="width:100%;padding:12px;box-sizing:border-box" required><button style="width:100%;padding:12px;margin-top:8px">Login</button></form>`
let tries=0;setInterval(()=>tries=0,600000).unref()
app.post('/login',(req,res)=>{
  if(tries>=10) return res.status(429).send(login('10 minute baad koshish karein'))
  if(req.body.password!==APP_PASSWORD){tries++;return res.status(401).send(login('Password ghalat hai'))}
  res.cookie('t',jwt.sign({},JWT_SECRET,{expiresIn:'30d'}),{httpOnly:true,sameSite:'strict',secure:req.headers['x-forwarded-proto']=='https',maxAge:2592e6})
  res.redirect('/')
})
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
