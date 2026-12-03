// Draft clone core. Caller must supply an open transaction and verified independent media.
import {randomUUID,randomBytes,createCipheriv,createHash} from "node:crypto";
const columns={
 branches:["name","currency","is_active"],
 categories:["name","description","sort_order","is_active"],
 products:["name","description","price_minor","old_price_minor","currency","tags","is_visible","is_sold_out","sort_order"],
 floors:["name","sort_order","is_active"],
 areas:["name","sort_order","is_active"],
 restaurant_tables:["label","sort_order","is_active","qr_enabled","calls_enabled"],
 product_images:["alt","sort_order"],
 restaurant_call_settings:["enabled","waiter_enabled","hookah_enabled","routing_mode","shift_auto_end_minutes"],
 branch_call_settings:["enabled","waiter_enabled","hookah_enabled","routing_mode"]
};
const pick=(row,keys)=>Object.fromEntries(keys.map(k=>[k,row[k]]));
async function insert(client,table,row){
 const keys=Object.keys(row);
 await client.query("INSERT INTO "+table+" ("+keys.join(",")+") VALUES ("+keys.map((_,i)=>"$"+(i+1)).join(",")+")",Object.values(row));
}
function mapped(map,id){if(!map.has(id))throw new Error("Missing clone relationship: "+id);return map.get(id);}
function qr(key){
 const token=randomBytes(32).toString("base64url"),nonce=randomBytes(12);
 const cipher=createCipheriv("aes-256-gcm",key,nonce);
 const bytes=Buffer.concat([cipher.update(token,"utf8"),cipher.final()]);
 return {token_hash:createHash("sha256").update(token).digest("hex"),token_box:[nonce,cipher.getAuthTag(),bytes].map(b=>b.toString("base64url")).join(".")};
}
export async function cloneStructure(client,{source,targetId,media,qrKey,ownerHash,skipImages=false}){
 if(source.slug!=="jubran"||source.id===targetId||!Buffer.isBuffer(qrKey)||qrKey.length!==32||typeof ownerHash!=="string"||ownerHash.length<40)throw new Error("Invalid clone inputs");
 const exists=await client.query("SELECT id FROM restaurants WHERE slug=$1 OR subdomain=$1",["kahraman"]);
 if(exists.rowCount)throw new Error("Kahraman already exists");
 const branches=new Map(),cats=new Map(),products=new Map(),floors=new Map(),areas=new Map();
 const counts={};
 const read=async(table,filter="")=>(await client.query("SELECT * FROM "+table+" WHERE restaurant_id=$1 "+filter+" ORDER BY id",[source.id])).rows;
 const add=async(table,row)=>{await insert(client,table,row);counts[table]=(counts[table]||0)+1;};
 const image=(id,url)=>{
  if(skipImages||(!id&&!url))return null;
  const asset=media.get(id||url);
  if(!asset||asset.id===id||asset.url===url)throw new Error("Independent image copy missing");
  return asset;
 };
 await add("restaurants",{id:targetId,name:"مطعم كهرمان",slug:"kahraman",subdomain:"kahraman",domain_status:"pending",logo_url:null,...pick(source,["branch_mode","primary_color","secondary_color","font_family","menu_font_family","is_active"])});
 for(const [i,row] of (await read("branches")).entries()){
  const id=randomUUID();branches.set(row.id,id);
  await add("branches",{id,restaurant_id:targetId,slug:"kahraman-"+(i+1),...pick(row,columns.branches)});
 }
 if(!branches.size)throw new Error("Source has no branches");
 // Media callback must insert only destination assets, after branches exist.
 if(!skipImages)await media.prepare(client,branches,targetId);
 for(const row of await read("categories","AND archived_at IS NULL")){
  const id=randomUUID();cats.set(row.id,id);
  const asset=image(row.image_media_id,row.image_url);
  await add("categories",{id,restaurant_id:targetId,branch_id:mapped(branches,row.branch_id),image_media_id:asset?.id??null,image_url:asset?.url??null,...pick(row,columns.categories)});
 }
 for(const row of await read("products","AND archived_at IS NULL")){
  const id=randomUUID();products.set(row.id,id);
  await add("products",{id,restaurant_id:targetId,branch_id:mapped(branches,row.branch_id),category_id:mapped(cats,row.category_id),...pick(row,columns.products)});
 }
 for(const row of (skipImages?[]:await read("product_images"))){
  if(!products.has(row.product_id))continue;
  const asset=image(row.media_asset_id,row.url);
  await add("product_images",{id:randomUUID(),restaurant_id:targetId,branch_id:mapped(branches,row.branch_id),product_id:mapped(products,row.product_id),media_asset_id:asset.id,url:asset.url,...pick(row,columns.product_images)});
 }
 for(const row of await read("floors","AND archived_at IS NULL")){
  const id=randomUUID();floors.set(row.id,id);
  await add("floors",{id,restaurant_id:targetId,branch_id:mapped(branches,row.branch_id),...pick(row,columns.floors)});
 }
 for(const row of await read("areas","AND archived_at IS NULL")){
  const id=randomUUID();areas.set(row.id,id);
  await add("areas",{id,restaurant_id:targetId,branch_id:mapped(branches,row.branch_id),floor_id:mapped(floors,row.floor_id),...pick(row,columns.areas)});
 }
 for(const row of await read("restaurant_tables","AND archived_at IS NULL")){
  const id=randomUUID(),branch_id=mapped(branches,row.branch_id);
  await add("restaurant_tables",{id,restaurant_id:targetId,branch_id,area_id:mapped(areas,row.area_id),qr_version:1,...pick(row,columns.restaurant_tables)});
  if(row.qr_enabled)await add("qr_credentials",{table_id:id,branch_id,version:1,...qr(qrKey)});
 }
 for(const row of (await client.query("SELECT * FROM restaurant_call_settings WHERE restaurant_id=$1",[source.id])).rows)await add("restaurant_call_settings",{restaurant_id:targetId,...pick(row,columns.restaurant_call_settings)});
 for(const [oldId,newId] of branches){
  const {rows}=await client.query("SELECT * FROM branch_call_settings WHERE branch_id=$1",[oldId]);
  for(const row of rows)await add("branch_call_settings",{branch_id:newId,...pick(row,columns.branch_call_settings)});
 }
 await add("users",{username:"kahraman.owner",display_name:"مالك مطعم كهرمان",password_hash:ownerHash,role:"RESTAURANT_OWNER",restaurant_id:targetId,must_change_password:true});
 return counts;
}
