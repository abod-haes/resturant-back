import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {cloneStructure} from "../../scripts/seed-kahraman-core.mjs";
import {cloneSubscription} from "../../scripts/seed-kahraman-subscription.mjs";
function fixture({existing=false,missingImage=false}={}){
 const source={id:randomUUID(),slug:"jubran",branch_mode:"single"};
 const targetId=randomUUID(),branch=randomUUID(),category=randomUUID(),product=randomUUID(),floor=randomUUID(),area=randomUUID(),asset=randomUUID();
 const oldUrl="https://example.test/old.webp",newUrl="https://example.test/new.webp",newAsset=randomUUID();
 const data={branches:[{id:branch,name:"Branch"}],categories:[{id:category,branch_id:branch,image_media_id:asset,image_url:oldUrl}],products:[{id:product,branch_id:branch,category_id:category,price_minor:12345}],product_images:[{id:randomUUID(),branch_id:branch,product_id:product,media_asset_id:asset,url:oldUrl}],floors:[{id:floor,branch_id:branch}],areas:[{id:area,branch_id:branch,floor_id:floor}],restaurant_tables:[{id:randomUUID(),branch_id:branch,area_id:area,qr_enabled:true}],restaurant_call_settings:[{restaurant_id:source.id,enabled:true,waiter_enabled:true,hookah_enabled:true,routing_mode:"department_on_shift",shift_auto_end_minutes:720}],branch_call_settings:[{branch_id:branch,enabled:true,waiter_enabled:true,hookah_enabled:true,routing_mode:"department_on_shift"}]};
 const writes=[];
 const client={async query(sql,values){
  if(sql.startsWith("SELECT id FROM restaurants"))return {rowCount:existing?1:0};
  if(sql.startsWith("SELECT * FROM ")){const table=sql.split(" ")[3];if(table.endsWith("call_settings"))assert.doesNotMatch(sql,/ORDER BY id/);assert.equal(values[0],table==="branch_call_settings"?branch:source.id);return {rows:data[table]};}
  const match=/^INSERT INTO (\w+) \(([^)]+)\) VALUES/.exec(sql);
  assert.ok(match,"Only scoped reads and inserts permitted");
  writes.push({table:match[1],row:Object.fromEntries(match[2].split(",").map((k,i)=>[k,values[i]]))});
  return {rowCount:1};
 }};
 const media={async prepare(){},get:()=>missingImage?undefined:{id:newAsset,url:newUrl}};
 const input={source,targetId,media,qrKey:Buffer.alloc(32,1),ownerHash:"x".repeat(64)};
 return {client,input,writes,data,newAsset,newUrl};
}
test("clone uses new tenant IDs and remaps every relationship",async()=>{
 const f=fixture(),before=structuredClone(f.data);
 const counts=await cloneStructure(f.client,f.input);
 const row=t=>f.writes.find(x=>x.table===t).row;
 assert.equal(row("restaurants").id,f.input.targetId);
 for(const {row:r} of f.writes)if("restaurant_id" in r)assert.equal(r.restaurant_id,f.input.targetId);
 assert.notEqual(row("branches").id,f.data.branches[0].id);
 assert.equal(row("products").category_id,row("categories").id);
 assert.equal(row("products").branch_id,row("branches").id);
 assert.equal(row("products").price_minor,12345);
 assert.equal(row("product_images").product_id,row("products").id);
 assert.equal(row("product_images").media_asset_id,f.newAsset);
 assert.equal(row("product_images").url,f.newUrl);
 assert.equal(row("categories").image_media_id,f.newAsset);
 assert.equal(row("areas").floor_id,row("floors").id);
 assert.equal(row("restaurant_tables").area_id,row("areas").id);
 assert.equal(row("qr_credentials").table_id,row("restaurant_tables").id);
 assert.match(row("qr_credentials").token_hash,/^[a-f0-9]{64}$/);
 assert.equal(row("users").username,"kahraman.owner");
 assert.equal(counts.products,1);
 assert.equal(row("restaurant_call_settings").restaurant_id,f.input.targetId);
 assert.equal(row("branch_call_settings").branch_id,row("branches").id);
 assert.equal(row("restaurant_call_settings").routing_mode,"department_on_shift");
 assert.deepEqual(f.data,before);
});
test("existing target is rejected before inserts",async()=>{
 const f=fixture({existing:true});
 await assert.rejects(cloneStructure(f.client,f.input),/already exists/);
 assert.equal(f.writes.length,0);
});
test("missing independent media aborts clone",async()=>{
 const f=fixture({missingImage:true});
 await assert.rejects(cloneStructure(f.client,f.input),/Independent image copy missing/);
 assert.ok(!f.writes.some(x=>x.table==="products"));
});
test("subscription uses source plan but starts pending",async()=>{
 const source=randomUUID(),target=randomUUID(),plan=randomUUID();
 const client={async query(sql,values){
  if(sql.startsWith("SELECT")){assert.deepEqual(values,[source]);return {rows:[{plan_id:plan,period:"yearly"}]};}
  assert.match(sql,/'pending'/);assert.deepEqual(values,[target,plan,"yearly"]);return {rowCount:1};
 }};
 assert.deepEqual(await cloneSubscription(client,source,target),{status:"pending",period:"yearly"});
});
