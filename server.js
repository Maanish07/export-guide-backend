require('dotenv').config();
const express = require('express');
const cors = require('cors');
const Razorpay = require('razorpay');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');

const env = process.env;
for (const key of ['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','SHOPIFY_URL','BACKEND_URL','PDF_DRIVE_LINK','DOWNLOAD_SECRET']) {
  if (!env[key]) throw new Error(`Missing environment variable: ${key}`);
}
if (env.DOWNLOAD_SECRET.length < 32 || env.DOWNLOAD_SECRET.startsWith('replace_')) throw new Error('Set a strong random DOWNLOAD_SECRET');
const origins = env.SHOPIFY_URL.split(',').map(s => new URL(s.trim()).origin);
const base = new URL(env.BACKEND_URL).origin;
const drive = new URL(env.PDF_DRIVE_LINK);
if (drive.protocol !== 'https:' || drive.hostname !== 'drive.google.com') throw new Error('Use an HTTPS Google Drive file link');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(cors({origin: origins, methods: ['GET','POST']}));
app.use(express.json({limit:'10kb'}));
app.use('/api', rateLimit({windowMs:60000,limit:30,standardHeaders:true,legacyHeaders:false}));
app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});next();});
const razorpay = new Razorpay({key_id:env.RAZORPAY_KEY_ID,key_secret:env.RAZORPAY_KEY_SECRET});
const PRICE = 4900;
const PRODUCT = 'India Export Guide';
const sign = (payload,expiresIn='24h') => jwt.sign(payload,env.DOWNLOAD_SECRET,{algorithm:'HS256',expiresIn});
const verify = (token,purpose) => {
  const data = jwt.verify(token,env.DOWNLOAD_SECRET,{algorithms:['HS256']});
  if(data.purpose !== purpose) throw new Error('Invalid token');
  return data;
};
app.get('/',(req,res)=>res.json({status:'ok',product:PRODUCT}));
app.post('/api/create-order',async(req,res)=>{
  const {name,email,phone} = req.body || {};
  if(typeof name !== 'string' || !name.trim() || name.length>100 || typeof email !== 'string' || email.length>150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof phone !== 'string' || !/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({error:'Please enter valid customer details.'});
  try {
    const order = await razorpay.orders.create({amount:PRICE,currency:'INR',receipt:'export_'+crypto.randomBytes(10).toString('hex'),notes:{name:name.trim(),email:email.trim(),phone,product:PRODUCT}});
    res.json({success:true,orderId:order.id,orderToken:sign({purpose:'order',orderId:order.id}),amount:PRICE,currency:'INR',key:env.RAZORPAY_KEY_ID});
  } catch {res.status(502).json({error:'Could not create payment order. Try again.'});}
});
app.post('/api/verify-payment',async(req,res)=>{
  const {orderToken,razorpay_order_id,razorpay_payment_id,razorpay_signature} = req.body || {};
  let orderId;
  try {
    orderId=verify(orderToken,'order').orderId;
    if(orderId!==razorpay_order_id || typeof razorpay_payment_id!=='string' || !/^pay_[a-zA-Z0-9]+$/.test(razorpay_payment_id) || typeof razorpay_signature!=='string' || !/^[a-f0-9]{64}$/i.test(razorpay_signature)) throw new Error('Invalid payment');
    const expected=crypto.createHmac('sha256',env.RAZORPAY_KEY_SECRET).update(orderId+'|'+razorpay_payment_id).digest();
    if(!crypto.timingSafeEqual(expected,Buffer.from(razorpay_signature,'hex'))) throw new Error('Invalid signature');
  } catch {return res.status(400).json({error:'Invalid payment verification details.'});}
  try {
    const [payment,order]=await Promise.all([razorpay.payments.fetch(razorpay_payment_id),razorpay.orders.fetch(orderId)]);
    if(payment.status!=='captured' || payment.order_id!==orderId || payment.amount!==PRICE || payment.currency!=='INR' || payment.amount_refunded>0 || order.status!=='paid' || order.amount!==PRICE || order.currency!=='INR' || order.notes?.product!==PRODUCT) return res.status(409).json({error:'Payment is not confirmed yet. Retry verification, not payment.'});
    const token=sign({purpose:'download',paymentId:payment.id});
    res.json({success:true,redirectUrl:base+'/success?token='+encodeURIComponent(token)});
  } catch {res.status(502).json({error:'Verification temporarily unavailable. Retry verification, not payment.'});}
});
app.get('/success',(req,res)=>{
  try {verify(req.query.token,'download');} catch {return res.status(403).send('Invalid or expired download link. Contact the seller with your payment ID.');}
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment Successful</title><style> *{box-sizing:border-box}body{margin:0;background:#faf9f4;color:#12372c;font:16px/1.6 system-ui;min-height:100vh;display:grid;place-items:center;padding:20px}main{background:white;max-width:460px;width:100%;padding:35px;border:1px solid #dce2d4;border-radius:16px;text-align:center}h1{font-family:Georgia}a{display:block;background:#12372c;color:white;padding:16px;border-radius:8px;text-decoration:none;font-weight:bold}.check{font-size:44px}small{color:#52665b}</style></head><body><main><div class="check">&#10003;</div><small>BHARAT EXPORT BLUEPRINT</small><h1>Payment Successful!</h1><p>Thank you for your purchase. Your India Export Guide is ready.</p><p><b>Amount paid: &#8377;49</b></p><a href="/download?token=${encodeURIComponent(req.query.token)}">Download Your PDF</a><p><small>Save a copy for future reference. Your access link expires after 24 hours.</small></p></main></body></html>`);
});
app.get('/download',(req,res)=>{
  try {verify(req.query.token,'download');res.redirect(302,drive.href);} catch {res.status(403).send('Invalid or expired download link. Contact the seller.');}
});
app.use((err,req,res,next)=>{res.status(400).json({error:'Invalid request.'});});
app.listen(env.PORT || 3000,()=>console.log('Export Guide backend running'));
