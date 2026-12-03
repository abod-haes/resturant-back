#!/usr/bin/env node
// Read-only preflight for cloning Jubran. No production mutation is implemented here.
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
async function main(){
  if(process.argv.slice(2).join(" ")!=="--inspect") throw new Error("Only --inspect is currently supported; writes are disabled");
  if(!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
  try{
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout='15s'");
    console.log(JSON.stringify(await inspect(client),null,2));
  }finally{
    await client.query("ROLLBACK").catch(()=>{});
    await client.end().catch(()=>{});
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
