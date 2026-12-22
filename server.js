import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
const {MONGO_URI,APP_PASSWORD,JWT_SECRET,PORT=3000}=process.env
if(!MONGO_URI||!APP_PASSWORD||!JWT_SECRET) throw new Error('.env mein MONGO_URI, APP_PASSWORD, JWT_SECRET likhein')
const model=(n,s)=>mongoose.model(n,new mongoose.Schema(s))
const Item=model('Item',{name:{type:String,required:true},price:{type:Number,min:0},stock:{type:Number,min:0},code:String})
const Sale=model('Sale',{t:Date,lines:[{name:String,price:Number,n:Number}],disc:Number,total:Number,due:Number})
const Khata=model('Khata',{t:Date,name:String,phone:String,amt:Number})
const app=express()
app.use(express.json())
let tries=0; setInterval(()=>tries=0,600000).unref()
app.post('/api/login',(req,res)=>{
  if(tries>=10) return res.status(429).json({error:'10 minute baad koshish karein'})
  if(req.body.password!==APP_PASSWORD){tries++;return res.status(401).json({error:'Password ghalat hai'})}
  res.json({token:jwt.sign({},JWT_SECRET,{expiresIn:'30d'})})
})
app.use('/api',(req,res,next)=>{
  try{jwt.verify((req.headers.authorization||'').slice(7),JWT_SECRET);next()}
  catch{res.status(401).json({error:'Dobara login karein'})}
})
const h=f=>(req,res)=>f(req,res).catch(e=>res.status(400).json({error:e.message}))
const pick=({name,price,stock,code})=>({name,price,stock,code})
app.get('/api/data',h(async(_,res)=>{
  const [items,sales,khata]=await Promise.all([Item.find(),Sale.find().sort({t:-1}).limit(500),Khata.find()])
  res.json({items,sales,khata})
}))
app.post('/api/items',h(async(req,res)=>res.json(await Item.create(pick(req.body)))))
app.put('/api/items/:id',h(async(req,res)=>res.json(await Item.findByIdAndUpdate(req.params.id,pick(req.body),{runValidators:true}))))
app.delete('/api/items/:id',h(async(req,res)=>res.json(await Item.findByIdAndDelete(req.params.id))))
app.post('/api/sales',h(async(req,res)=>{
  const {cart,disc=0,cash=0,udhaar,name,phone}=req.body
  let sale
  // transaction: stock, sale aur khata ek saath save hon ya kuch bhi nahi
  await mongoose.connection.transaction(async session=>{
    const lines=[]
    for(const {id,n} of cart){
      if(!Number.isInteger(n)||n<1) throw new Error('Quantity ghalat hai')
      const i=await Item.findOneAndUpdate({_id:id,stock:{$gte:n}},{$inc:{stock:-n}},{session})
      if(!i) throw new Error('Stock kam hai')
      lines.push({name:i.name,price:i.price,n})
    }
    if(!lines.length) throw new Error('Cart khali hai')
    const total=Math.max(0,lines.reduce((s,l)=>s+l.price*l.n,0)-Math.max(0,disc))
    const due=udhaar?Math.max(0,total-cash):0
    if(udhaar&&!name) throw new Error('Customer ka naam likhein')
    if(!udhaar&&cash&&cash<total) throw new Error('Cash kam hai')
    ;[sale]=await Sale.create([{t:new Date(),lines,disc,total,due}],{session})
    if(due) await Khata.create([{t:sale.t,name,phone,amt:due}],{session})
  })
  res.json(sale)
}))
app.post('/api/khata',h(async(req,res)=>{
  const {name,amount}=req.body
  if(!name||!(amount>0)) throw new Error('Raqam sahi likhein')
  res.json(await Khata.create({t:new Date(),name,amt:-amount}))
}))
app.use(express.static('client/dist'))
await mongoose.connect(MONGO_URI)
app.listen(PORT,()=>console.log('http://localhost:'+PORT))
