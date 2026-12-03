#!/usr/bin/env node
// Explicit clone; never run automatically.
import "dotenv/config";
import pg from "pg";
export async function inspect(client) {
  const {rows:[source]}=await client.query("SELECT id,slug,branch_mode FROM restaurants WHERE slug=$1",["jubran"]);
  if(!source) throw new Error("Source Jubran not found");
  const target=await client.query("SELECT id FROM restaurants WHERE slug=$1 OR subdomain=$1",["kahraman"]);
  if(target.rowCount) throw new Error("Kahraman already exists; refusing to overwrite");
  const counts={};
  for(const table of ["branches","categories","products","floors","areas","restaurant_tables","product_images","media_assets"]){
    const {rows:[row]}=await client.query("SELECT count(*)::int AS total FROM "+table+" WHERE restaurant_id=$1",[source.id]);
    counts[table]=row.total;
  }
  const {rows:[images]}=await client.query(`SELECT count(*)::int AS unmanaged FROM product_images i
    JOIN products p ON p.id=i.product_id AND p.restaurant_id=i.restaurant_id
    LEFT JOIN media_assets m ON m.restaurant_id=i.restaurant_id AND (m.id=i.media_asset_id OR (i.media_asset_id IS NULL AND m.public_url=i.url))
    WHERE i.restaurant_id=$1 AND p.archived_at IS NULL AND (m.id IS NULL OR m.status<>'ready' OR m.kind<>'image')`,[source.id]);
  const {rows:[ready]}=await client.query("SELECT count(*)::int AS total FROM media_assets WHERE restaurant_id=$1 AND kind='image' AND status='ready'",[source.id]);
  return {source:source.slug,branchMode:source.branch_mode,counts,readyImages:ready.total,unmanagedProductImages:images.unmanaged};
}
import {randomUUID,randomBytes} from "node:crypto";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {S3Client} from "@aws-sdk/client-s3";
import {cloneStructure} from "./seed-kahraman-core.mjs";
import {createMediaClone} from "./seed-kahraman-media.mjs";
import {cloneSubscription} from "./seed-kahraman-subscription.mjs";
const require=createRequire(import.meta.url);
export async function finalizeClone(client,media,{apply,targetId}){
 if(apply){
  try{
   const result=await client.query("COMMIT");
   if(result.command!=="COMMIT")throw new Error("Unexpected commit result");
  }catch{throw new Error("COMMIT outcome uncertain; do not rerun or delete images; reconcile target "+targetId);}
 }else{
  await client.query("ROLLBACK");
  await media.cleanup();
 }
}
async function main(){
 const args=process.argv.slice(2);
 const skipImages=args.includes("--without-images");
 const mode=args.filter(a=>a!=="--without-images").join(" ");
 if(args.filter(a=>a==="--without-images").length>1)throw new Error("Duplicate option");
 if(!["--inspect","--dry-run","--apply"].includes(mode))throw new Error("Supported modes: --inspect, --dry-run, --apply.");
 const env=process.env;
 if(!env.DATABASE_URL)throw new Error("DATABASE_URL is required");
 const dry=mode==="--dry-run",apply=mode==="--apply";
 if(apply){
  if(env.SEED_KAHRAMAN_CONFIRM!=="CLONE_JUBRAN_TO_KAHRAMAN"||env.SEED_KAHRAMAN_BACKUP_CONFIRMED!=="yes")throw new Error("Apply requires explicit clone and backup confirmation");
  if(!env.SEED_KAHRAMAN_OWNER_PASSWORD||env.SEED_KAHRAMAN_OWNER_PASSWORD.length<12||env.SEED_KAHRAMAN_OWNER_PASSWORD.length>128)throw new Error("Independent owner password of 12–128 characters required");
 }
 if(dry){
  const db=new URL(env.DATABASE_URL);
  if(env.APP_ENV!=="staging"||env.SEED_KAHRAMAN_CONFIRM!=="ISOLATED_DATABASE_AND_STORAGE"||!db.pathname.endsWith("_test")||(!skipImages&&!env.MEDIA_S3_BUCKET?.endsWith("-test")))throw new Error("Dry run requires isolated staging DB ending _test and bucket ending -test");
 }
 const client=new pg.Client({connectionString:env.DATABASE_URL,connectionTimeoutMillis:5000});
 let storage,media,transaction=false,commitAttempted=false,targetId;
 try{
  await client.connect();
  await client.query((dry||apply)?"BEGIN ISOLATION LEVEL REPEATABLE READ":"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  transaction=true;
  await client.query("SET LOCAL statement_timeout='30s'");
  await client.query("SET LOCAL lock_timeout='5s'");
  const report=await inspect(client);
  if(!dry&&!apply){console.log(JSON.stringify(report,null,2));return;}
  if(!skipImages&&report.unmanagedProductImages)throw new Error("Unmanaged product images require explicit independent import");
  await client.query("SELECT pg_advisory_xact_lock(168456,20261203)");
  const {rows:[source]}=await client.query("SELECT * FROM restaurants WHERE slug=$1 FOR UPDATE",["jubran"]);
  const {parseRuntimeConfig}=require("../dist/common/config/runtime-config.js");
  const {hashPassword}=require("../dist/common/crypto/password.js");
  const config=parseRuntimeConfig(env);
  if((!skipImages&&!config.mediaStorage)||!config.qrEncryptionKey)throw new Error("Media storage and QR configuration required");
  if(!skipImages){
  const s=config.mediaStorage;
  storage=new S3Client({region:s.region,...(s.endpoint?{endpoint:s.endpoint}:{}),forcePathStyle:s.forcePathStyle,credentials:{accessKeyId:s.accessKeyId,secretAccessKey:s.secretAccessKey},maxAttempts:2});
  media=createMediaClone({sourceId:source.id,storage,bucket:s.bucket,publicOrigin:s.publicOrigin});
  }else media={cleanup:async()=>{}};
  targetId=randomUUID();
  const counts=await cloneStructure(client,{source,targetId,media,skipImages,qrKey:Buffer.from(config.qrEncryptionKey,"hex"),ownerHash:await hashPassword(apply?env.SEED_KAHRAMAN_OWNER_PASSWORD:randomBytes(24).toString("base64url"))});
  const subscription=await cloneSubscription(client,source.id,targetId);
  if(apply){
   commitAttempted=true;
   await finalizeClone(client,media,{apply:true,targetId});
   transaction=false;media=null;
   console.log(JSON.stringify({mode,skipImages,targetId,counts,subscription,committed:true,owner:"kahraman.owner"},null,2));
  }else{
   await client.query("ROLLBACK");transaction=false;
   const rollbackMedia=media;media=null;
   await rollbackMedia.cleanup();
   console.log(JSON.stringify({mode,skipImages,counts,subscription,rolledBack:true},null,2));
  }
 }finally{
  try{
   if(!commitAttempted){
    if(transaction){await client.query("ROLLBACK");transaction=false;}
    if(media)await media.cleanup();
   }
  }finally{storage?.destroy();await client.end().catch(()=>{});}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
