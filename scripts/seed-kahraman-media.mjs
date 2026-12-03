// Clone only managed, ready images; never delete or overwrite source objects.
import {randomUUID,createHash} from "node:crypto";
import {GetObjectCommand,PutObjectCommand,DeleteObjectCommand} from "@aws-sdk/client-s3";
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
export function createMediaClone({sourceId,storage,bucket,publicOrigin}){
 const assets=new Map(),created=[];
 const origin=new URL(publicOrigin);
 if(origin.protocol!=="https:"||origin.origin!==publicOrigin||!bucket)throw new Error("Invalid storage configuration");
 const get=async key=>{
  const response=await storage.send(new GetObjectCommand({Bucket:bucket,Key:key}));
  if(!response.Body||response.ContentLength>10485760)throw new Error("Invalid image object");
  const bytes=Buffer.from(await response.Body.transformToByteArray());
  if(!bytes.length||bytes.length>10485760)throw new Error("Invalid image length");
  return bytes;
 };
 return {
  get:key=>assets.get(key),
  async prepare(client,branches,targetId){
   if(sourceId===targetId||!branches.size)throw new Error("Invalid media scope");
   const {rows}=await client.query("SELECT * FROM media_assets WHERE restaurant_id=$1 AND kind='image' AND status='ready' ORDER BY id",[sourceId]);
   for(const row of rows){
    if(!branches.has(row.branch_id)||!row.object_key.startsWith("r/"+sourceId+"/")||!row.public_url||row.content_type!=="image/webp")throw new Error("Invalid source media metadata");
    if(assets.has(row.public_url))throw new Error("Ambiguous source image URL");
    const id=randomUUID(),key="r/"+targetId+"/"+id+".webp",url=publicOrigin+"/"+key;
    const bytes=await get(row.object_key);
    if(bytes.length!==row.byte_size||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WEBP")throw new Error("Source object mismatch");
    // Record attempted keys before upload to allow cleanup on uncertain upload results.
    created.push(key);
    await storage.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:"image/webp",CacheControl:"public,max-age=31536000,immutable",ContentDisposition:"inline"}));
    if(digest(await get(key))!==digest(bytes))throw new Error("Destination image checksum mismatch");
    await client.query("INSERT INTO media_assets(id,restaurant_id,branch_id,kind,object_key,public_url,original_name,content_type,byte_size,width,height,status) VALUES($1,$2,$3,'image',$4,$5,$6,'image/webp',$7,$8,$9,'ready')",[id,targetId,branches.get(row.branch_id),key,url,row.original_name,row.byte_size,row.width,row.height]);
    const asset={id,url};
    assets.set(row.id,asset);assets.set(row.public_url,asset);
   }
  },
  // Call only after confirmed DB rollback, never after an uncertain COMMIT result.
  async cleanup(){
   const failed=[];
   for(const key of created){
    try{await storage.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));}
    catch{failed.push(key);}
   }
   if(failed.length)throw new Error("Destination-only cleanup required: "+failed.join(","));
   created.length=0;
  }
 };
}
