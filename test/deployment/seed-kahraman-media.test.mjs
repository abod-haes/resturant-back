import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {createMediaClone} from "../../scripts/seed-kahraman-media.mjs";
function fixture({corrupt=false}={}){
 const sourceId=randomUUID(),targetId=randomUUID(),branchId=randomUUID(),destBranch=randomUUID(),id=randomUUID();
 const key="r/"+sourceId+"/"+id+".webp",url="https://cdn.example.test/"+key;
 const bytes=Buffer.from("RIFF0000WEBPpayload"),objects=new Map([[key,bytes]]);
 const deletes=[],inserts=[];
 const storage={async send(command){
  const {Key,Body}=command.input;
  switch(command.constructor.name){
   case "GetObjectCommand":{const b=objects.get(Key);if(!b)throw Error("missing");return {ContentLength:b.length,Body:{transformToByteArray:async()=>b}};}
   case "PutObjectCommand":assert.ok(Key.startsWith("r/"+targetId+"/"));objects.set(Key,corrupt?Buffer.from("RIFF0000WEBPcorrupt"):Buffer.from(Body));return {};
   case "DeleteObjectCommand":assert.ok(Key.startsWith("r/"+targetId+"/"));deletes.push(Key);objects.delete(Key);return {};
   default:throw Error("unexpected command");
  }
 }};
 const client={async query(sql,args){
  if(sql.startsWith("SELECT")){assert.deepEqual(args,[sourceId]);return {rows:[{id,branch_id:branchId,object_key:key,public_url:url,content_type:"image/webp",byte_size:bytes.length,width:1,height:1,original_name:"test.webp"}]};}
  assert.match(sql,/^INSERT INTO media_assets/);assert.equal(args[1],targetId);assert.equal(args[2],destBranch);inserts.push(args);return {rowCount:1};
 }};
 const media=createMediaClone({sourceId,storage,bucket:"media-test",publicOrigin:"https://cdn.example.test"});
 return {media,client,branches:new Map([[branchId,destBranch]]),targetId,objects,key,id,url,bytes,deletes,inserts};
}
test("media clone copies identical bytes to a separate key and cleans only destination",async()=>{
 const f=fixture();await f.media.prepare(f.client,f.branches,f.targetId);
 const asset=f.media.get(f.id);assert.notEqual(asset.id,f.id);assert.notEqual(asset.url,f.url);assert.deepEqual(f.media.get(f.url),asset);
 assert.equal(f.inserts.length,1);assert.deepEqual(f.objects.get(f.inserts[0][3]),f.bytes);
 await f.media.cleanup();assert.equal(f.deletes.length,1);assert.deepEqual([...f.objects.keys()],[f.key]);assert.deepEqual(f.objects.get(f.key),f.bytes);
});
test("checksum mismatch blocks database insert and permits destination cleanup",async()=>{
 const f=fixture({corrupt:true});await assert.rejects(f.media.prepare(f.client,f.branches,f.targetId),/checksum mismatch/);
 assert.equal(f.inserts.length,0);await f.media.cleanup();assert.deepEqual([...f.objects.keys()],[f.key]);
});
