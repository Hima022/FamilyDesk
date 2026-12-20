import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { randomUUID } from "node:crypto";

const manifest=JSON.parse(fs.readFileSync("public/manifest.webmanifest","utf8"));
assert.equal(manifest.start_url,"./");
assert.equal(manifest.share_target.action,"./share-target");
assert.equal(manifest.share_target.method,"POST");
assert.equal(manifest.share_target.enctype,"multipart/form-data");
assert.equal(manifest.share_target.params.files[0].name,"files");
for(const icon of manifest.icons){
 const [w,h]=icon.sizes.split("x").map(Number);
 const png=fs.readFileSync("public/"+icon.src.replace(/^\.\//,""));
 assert.equal(png.readUInt32BE(16),w);
 assert.equal(png.readUInt32BE(20),h);
}
const handlers={};
const context=vm.createContext({
  self:{location:{origin:"https://app.test"},registration:{scope:"https://app.test/FamilyDesk/"},addEventListener:(name,fn)=>handlers[name]=fn},
  URL, Response, Request, Blob, FormData, crypto:{randomUUID}, Date
});
vm.runInContext(fs.readFileSync("public/sw.js","utf8"),context);
const form=new FormData();
form.append("title","Application notice");
form.append("text","New job opening");
form.append("url","https://example.com/apply");
form.append("files",new Blob(["a"],{type:"application/pdf"}),"notice.pdf");
let saved;
context.saveDraft=async draft=>{saved=draft};
let response=await context.receiveShare({formData:async()=>form});
assert.equal(response.status,303);
assert.equal(saved.body,"New job opening");
assert.equal(saved.title,"Application notice");
assert.equal(saved.link,"https://example.com/apply");
assert.equal(saved.files[0].name,"notice.pdf");
assert.equal(new URL(response.headers.get("location")).searchParams.get("shared"),saved.id);
assert.ok(!response.headers.get("location").includes("New job opening"));
assert.ok(!response.headers.get("location").includes("example.com"));
const textOnly=new FormData();textOnly.append("text","A note");textOnly.append("url","javascript:alert(1)");
const result=context.normalizeSharedFormData(textOnly);
assert.equal(result.link,"");
assert.ok(result.body.includes("A note"));
const many=new FormData();
for(let i=0;i<6;i++)many.append("files",new Blob(["x"]),i+".txt");
assert.equal(context.normalizeSharedFormData(many).files.length,5);
assert.ok(context.normalizeSharedFormData(many).warnings.length);
const tooLarge=new FormData();
tooLarge.append("files",new Blob([new Uint8Array(10*1024*1024+1)]),"big.pdf");
response=await context.receiveShare({formData:async()=>tooLarge});
assert.equal(new URL(response.headers.get("location")).searchParams.get("shareError"),"size");
response=await context.receiveShare({formData:async()=>new FormData()});
assert.equal(new URL(response.headers.get("location")).searchParams.get("shareError"),"empty");
context.saveDraft=async()=>{throw Error("storage unavailable")};
response=await context.receiveShare({formData:async()=>form});
assert.equal(new URL(response.headers.get("location")).searchParams.get("shareError"),"storage");
let intercepted=false;
handlers.fetch({request:{url:"https://app.test/api/inbox",method:"POST"},respondWith:()=>intercepted=true});
assert.equal(intercepted,false,"normal authenticated API traffic must not be intercepted");
console.log("PASS: manifest, icons, share parsing, private draft redirect, file limits, errors, non-share traffic");
