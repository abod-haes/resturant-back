import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID,randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import pg from "pg";
import {cloneStructure} from "../../scripts/seed-kahraman-core.mjs";
import {cloneSubscription} from "../../scripts/seed-kahraman-subscription.mjs";
const require=createRequire(import.meta.url);
test("Kahraman clone preserves Jubran in disposable PostgreSQL, rolls back and refuses duplicate",async()=>{
 assert.equal(process.env.NODE_ENV,"test");
 const url=new URL(process.env.DATABASE_URL);
 assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname));
 assert.ok(url.pathname.endsWith("_test"));
 const name="kahraman_"+randomBytes(8).toString("hex")+"_test";
 const admin=new pg.Client({connectionString:url.toString()});
 let client,created=false;
 try{
  await admin.connect();await admin.query('CREATE DATABASE "'+name+'"');created=true;
  url.pathname="/"+name;
  const env={...process.env,DATABASE_URL:url.toString(),APP_ENV:"staging",SEED_FULL_CONFIRM:"I_UNDERSTAND_THIS_WRITES_TO_STAGING",SEED_REPLACE_CONFIRM:"DELETE_ALL_RESTAURANT_DATA",SEED_JUBRAN_LOGO_URL:""};
  const run=path=>execFileSync(process.execPath,[new URL("../../scripts/"+path,import.meta.url).pathname],{env,stdio:"pipe"});
  run("migrate.mjs");run("seed-jubran.mjs");
  client=new pg.Client({connectionString:url.toString()});await client.connect();
  const source=(await client.query("SELECT * FROM restaurants WHERE slug='jubran'")).rows[0];
  const tables=["restaurants","branches","categories","products","floors","areas","restaurant_tables","product_images","media_assets","users","subscriptions","restaurant_call_settings","branch_call_settings","qr_credentials","subscription_terms","plans"];
  const snapshot=async()=>{
   const result={};
   for(const t of tables)result[t]=(await client.query("SELECT to_jsonb(x) AS row FROM "+t+" x ORDER BY to_jsonb(x)::text")).rows;
   return result;
  };
  const before=await snapshot();
  const {hashPassword}=require("../../dist/common/crypto/password.js");
  const ownerHash=await hashPassword(randomBytes(24).toString("base64url"));
  const targetId=randomUUID();
  const input={source,targetId,media:{async prepare(){},get(){throw new Error("Unexpected image");}},qrKey:Buffer.from(env.QR_TOKEN_ENCRYPTION_KEY,"hex"),ownerHash};
  async function clone(){
   const counts=await cloneStructure(client,input);await cloneSubscription(client,source.id,targetId);return counts;
  }
  await client.query("BEGIN");
  const counts=await clone();
  assert.equal(counts.products,80);assert.equal(counts.categories,12);assert.equal(counts.restaurant_tables,50);assert.equal(counts.qr_credentials,50);assert.equal(counts.restaurant_call_settings,1);assert.equal(counts.branch_call_settings,1);
  await client.query("ROLLBACK");
  assert.deepEqual(await snapshot(),before);
  await client.query("BEGIN");await clone();await client.query("COMMIT");
  const after=await snapshot();
  for(const table of tables){
   const actual=new Set(after[table].map(r=>JSON.stringify(r)));
   for(const row of before[table])assert.ok(actual.has(JSON.stringify(row)),table+" source row changed");
  }
  const {rows:[target]}=await client.query("SELECT id,slug FROM restaurants WHERE slug='kahraman'");
  assert.equal(target.id,targetId);
  const menu=async id=>(await client.query("SELECT c.name AS category,p.name,p.description,p.price_minor,p.old_price_minor,p.currency,p.tags,p.is_visible,p.is_sold_out,p.sort_order FROM products p JOIN categories c ON c.id=p.category_id WHERE p.restaurant_id=$1 ORDER BY c.name,p.sort_order,p.name",[id])).rows;
  assert.deepEqual(await menu(targetId),await menu(source.id));
  assert.equal((await client.query("SELECT count(*)::int AS n FROM restaurants")).rows[0].n,2);
  await assert.rejects(clone(),/already exists/);
  assert.deepEqual(await snapshot(),after);
 }finally{
  if(client)await client.end();
  try{if(created)await admin.query('DROP DATABASE "'+name+'"');}finally{await admin.end();}
 }
});
