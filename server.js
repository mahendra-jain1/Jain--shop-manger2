
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();
app.use(cors());
app.use(express.json({limit:"1mb"}));
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(dataDir, {recursive:true});
const db = new Database(path.join(dataDir, "jain-shop.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL, brand TEXT DEFAULT '', sku TEXT DEFAULT '', barcode TEXT DEFAULT '', cost REAL DEFAULT 0, price REAL DEFAULT 0, qty REAL DEFAULT 0, min_qty REAL DEFAULT 0, gst REAL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, product_name TEXT, qty REAL, rate REAL, total REAL, cost_total REAL, customer TEXT DEFAULT '', payment TEXT DEFAULT 'Cash', invoice_no TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS purchases(id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, product_name TEXT, qty REAL, rate REAL, total REAL, supplier TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rates(id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT, brand TEXT DEFAULT '', rate REAL, unit TEXT DEFAULT 'Piece', updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(item,brand));
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT DEFAULT '', gstin TEXT DEFAULT '', address TEXT DEFAULT '');
`);
const count = db.prepare("SELECT COUNT(*) n FROM users").get().n;
if (!count) {
  const username = process.env.ADMIN_USER || "admin";
  const password = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  db.prepare("INSERT INTO users(username,password_hash) VALUES(?,?)").run(username, bcrypt.hashSync(password,10));
  console.log(`Initial login created: ${username} / ${password}`);
}
const auth = (req,res,next) => {
  const token = (req.headers.authorization||"").replace(/^Bearer\s+/,"");
  try { req.user = jwt.verify(token, process.env.JWT_SECRET || "replace-this-secret-before-deploy"); next(); }
  catch { res.status(401).json({error:"Login required"}); }
};
app.post("/api/login",(req,res)=>{
  const {username,password}=req.body||{};
  const user=db.prepare("SELECT * FROM users WHERE username=?").get(username||"");
  if(!user || !bcrypt.compareSync(password||"",user.password_hash)) return res.status(401).json({error:"गलत username या password"});
  res.json({token:jwt.sign({id:user.id,username:user.username},process.env.JWT_SECRET||"replace-this-secret-before-deploy",{expiresIn:"7d"}),username:user.username});
});
app.use("/api",(req,res,next)=>req.path==="/login"?next():auth(req,res,next));
const all=(sql,...args)=>db.prepare(sql).all(...args);
const one=(sql,...args)=>db.prepare(sql).get(...args);
const run=(sql,...args)=>db.prepare(sql).run(...args);

app.get("/api/dashboard",(req,res)=>{
 const today= new Date().toISOString().slice(0,10);
 const totals=one("SELECT COALESCE(SUM(total),0) sales, COALESCE(SUM(cost_total),0) cost, COUNT(*) bills, COALESCE(SUM(qty),0) pieces FROM sales WHERE date(created_at)=date('now','localtime')");
 const stock=one("SELECT COUNT(*) products, COALESCE(SUM(qty*cost),0) stock_value, SUM(CASE WHEN qty<=min_qty THEN 1 ELSE 0 END) low FROM products");
 const low=all("SELECT id,name,category,qty,min_qty FROM products WHERE qty<=min_qty ORDER BY qty ASC LIMIT 20");
 const best=all("SELECT product_name,SUM(qty) qty FROM sales WHERE created_at>=datetime('now','-30 days') GROUP BY product_name ORDER BY qty DESC LIMIT 5");
 res.json({totals,stock,low,best});
});
app.get("/api/products",(req,res)=>res.json(all("SELECT * FROM products ORDER BY name")));
app.post("/api/products",(req,res)=>{
 const p=req.body||{}; if(!p.name) return res.status(400).json({error:"Product name required"});
 const r=run(`INSERT INTO products(name,category,brand,sku,barcode,cost,price,qty,min_qty,gst,updated_at)
 VALUES(@name,@category,@brand,@sku,@barcode,@cost,@price,@qty,@min_qty,@gst,CURRENT_TIMESTAMP)`,{
 name:p.name,category:p.category||"Electrical",brand:p.brand||"",sku:p.sku||"",barcode:p.barcode||"",
 cost:+p.cost||0,price:+p.price||0,qty:+p.qty||0,min_qty:+p.min_qty||0,gst:+p.gst||0
 });
 res.json(one("SELECT * FROM products WHERE id=?",r.lastInsertRowid));
});
app.put("/api/products/:id",(req,res)=>{
 const p=req.body||{}; const id=+req.params.id;
 run(`UPDATE products SET name=@name,category=@category,brand=@brand,sku=@sku,barcode=@barcode,cost=@cost,price=@price,qty=@qty,min_qty=@min_qty,gst=@gst,updated_at=CURRENT_TIMESTAMP WHERE id=@id`,{
 id,name:p.name,category:p.category,brand:p.brand||"",sku:p.sku||"",barcode:p.barcode||"",cost:+p.cost||0,price:+p.price||0,qty:+p.qty||0,min_qty:+p.min_qty||0,gst:+p.gst||0});
 res.json(one("SELECT * FROM products WHERE id=?",id));
});
app.delete("/api/products/:id",(req,res)=>{run("DELETE FROM products WHERE id=?",+req.params.id);res.json({ok:true})});

app.get("/api/sales",(req,res)=>res.json(all("SELECT * FROM sales ORDER BY id DESC LIMIT 500")));
app.post("/api/sales",(req,res)=>{
 const {product_id,qty,rate,customer="",payment="Cash"}=req.body||{};
 const p=one("SELECT * FROM products WHERE id=?",+product_id), q=+qty, r=+rate;
 if(!p) return res.status(404).json({error:"Product not found"});
 if(!(q>0) || q>p.qty) return res.status(400).json({error:"मात्रा गलत है या पर्याप्त stock नहीं है"});
 const invoice="JAIN-"+Date.now();
 const total=q*r, cost_total=q*p.cost;
 const tx=db.transaction(()=>{
   run("UPDATE products SET qty=qty-?,updated_at=CURRENT_TIMESTAMP WHERE id=? ",q,p.id);
   const result=run("INSERT INTO sales(product_id,product_name,qty,rate,total,cost_total,customer,payment,invoice_no) VALUES(?,?,?,?,?,?,?,?,?)",p.id,p.name,q,r,total,cost_total,customer,payment,invoice);
   return one("SELECT * FROM sales WHERE id=?",result.lastInsertRowid);
 });
 res.json(tx());
});
app.delete("/api/sales/:id",(req,res)=>{
 const s=one("SELECT * FROM sales WHERE id=?",+req.params.id);
 if(!s)return res.status(404).json({error:"Sale not found"});
 db.transaction(()=>{run("UPDATE products SET qty=qty+? WHERE id=?",s.qty,s.product_id);run("DELETE FROM sales WHERE id=?",s.id)})();
 res.json({ok:true});
});
app.get("/api/purchases",(req,res)=>res.json(all("SELECT * FROM purchases ORDER BY id DESC LIMIT 500")));
app.post("/api/purchases",(req,res)=>{
 const {product_id,qty,rate,supplier=""}=req.body||{},p=one("SELECT * FROM products WHERE id=?",+product_id),q=+qty,r=+rate;
 if(!p||!(q>0)||r<0)return res.status(400).json({error:"कृपया सही product, quantity और rate चुनें"});
 const tx=db.transaction(()=>{run("UPDATE products SET qty=qty+?,cost=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",q,r,p.id);const x=run("INSERT INTO purchases(product_id,product_name,qty,rate,total,supplier) VALUES(?,?,?,?,?,?)",p.id,p.name,q,r,q*r,supplier);return one("SELECT * FROM purchases WHERE id=?",x.lastInsertRowid)});
 res.json(tx());
});
app.get("/api/rates",(req,res)=>res.json(all("SELECT * FROM rates ORDER BY item")));
app.post("/api/rates",(req,res)=>{
 const {item,brand="",rate,unit="Piece"}=req.body||{};if(!item)return res.status(400).json({error:"Item required"});
 run(`INSERT INTO rates(item,brand,rate,unit,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)
 ON CONFLICT(item,brand) DO UPDATE SET rate=excluded.rate,unit=excluded.unit,updated_at=CURRENT_TIMESTAMP`,item,brand,+rate||0,unit);
 res.json({ok:true});
});
app.get("/api/customers",(req,res)=>res.json(all("SELECT * FROM customers ORDER BY name")));
app.post("/api/customers",(req,res)=>{
 const c=req.body||{};if(!c.name)return res.status(400).json({error:"Customer name required"});
 const x=run("INSERT INTO customers(name,phone,gstin,address) VALUES(?,?,?,?)",c.name,c.phone||"",c.gstin||"",c.address||"");
 res.json(one("SELECT * FROM customers WHERE id=?",x.lastInsertRowid));
});
app.get("/api/reports/summary",(req,res)=>{
 const rows=all("SELECT date(created_at) day, SUM(total) sales, SUM(cost_total) cost, SUM(total-cost_total) profit FROM sales GROUP BY date(created_at) ORDER BY day DESC LIMIT 31");
 res.json(rows);
});
app.get("/api/export/:kind",(req,res)=>{
 const map={products:"products",sales:"sales",purchases:"purchases",rates:"rates",customers:"customers"};
 const table=map[req.params.kind];if(!table)return res.status(404).end();
 const rows=all(`SELECT * FROM ${table}`);
 const keys=rows.length?Object.keys(rows[0]):[];
 const csv=[keys.join(","),...rows.map(row=>keys.map(k=>'"'+String(row[k]??"").replace(/"/g,'""')+'"').join(","))].join("\n");
 res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition",`attachment; filename=jain-${table}.csv`);res.send("\uFEFF"+csv);
});
app.get("/api/health",(req,res)=>res.json({ok:true}));
app.use(express.static(path.join(__dirname,"public")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`Jain Shop Manager running on ${port}`));
