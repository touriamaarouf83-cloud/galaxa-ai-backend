import test from "node:test";
import assert from "node:assert/strict";
import { searchPexels, pexelsAvailable, searchOpenverse, searchAmbient, searchSketchfab,
  searchSmithsonian, searchNasa3d, getNasa3dAsset, getSketchfabAsset } from "../server/extendedMedia.js";
import { createMediaEngine } from "../server/mediaEngine.js";
import { createMediaCache, mediaCacheKey } from "../server/mediaCache.js";

const uid="a".repeat(32), uuid="12345678-1234-1234-1234-123456789abc";
const url="https://example.org/";
test("new adapters normalize metadata, paging and rights",async t => {
  const previous=process.env.PEXELS_API_KEY;
  process.env.PEXELS_API_KEY="fixture";
  t.after(()=>{ if(previous===undefined) delete process.env.PEXELS_API_KEY; else process.env.PEXELS_API_KEY=previous; });
  const seen=[];
  t.mock.method(globalThis,"fetch",async (input,init) => {
    const u=new URL(input); seen.push(u);
    if(u.hostname==="api.pexels.com") {
      assert.equal(init.headers.Authorization,"fixture");
      return Response.json(u.pathname.includes("videos") ? {videos:[{id:2,url, user:{name:"Video creator"},image:url+"thumb",video_files:[{file_type:"video/mp4",link:url+"video",width:1920,height:1080}]}]} :
        {photos:[{id:1,url,photographer:"Photo creator",src:{medium:url+"m",large:url+"l",original:url+"o"},width:1000,height:800}]});
    }
    if(u.hostname==="api.openverse.org") return Response.json({results:[
      {id:uuid,title:"Licensed",foreign_landing_url:url,creator:"Artist",license_url:"https://creativecommons.org/licenses/by/4.0/",url:url+"file"},
      {id:"22345678-1234-1234-1234-123456789abc",title:"Restricted",foreign_landing_url:url+"r",license_url:"https://creativecommons.org/licenses/by-nc/4.0/",url:url+"rfile"}
    ]});
    if(u.hostname==="ambientcg.com") return Response.json({assets:[
      {id:"Wood001",type:"material",title:"Wood",url,thumbnails:{"512-WEBP":url+"thumb"},downloads:[{attributes:"1K-JPG",url:url+"zip"}]},
      {id:"Sky001",type:"hdri",url}
    ]});
    if(u.hostname==="api.sketchfab.com") {
      const model={uid,name:"Mesh",viewerUrl:url,user:{displayName:"Maker"},license:{label:"CC BY",url:"https://creativecommons.org/licenses/by/4.0/"},thumbnails:{images:[{url:url+"thumb",width:200}]}};
      return Response.json(u.pathname.includes("search")?{results:[model]}:model);
    }
    if(u.hostname==="3d-api.si.edu") return Response.json({rows:[
      {url:"3d_package:"+uuid,title:"Object",content:{uri:"https://3d-api.si.edu/file.glb"}},
      {url:"other",content:{uri:"https://3d-api.si.edu/file.glb"}}
    ]});
    if(u.hostname==="api.github.com") return Response.json(u.pathname.endsWith("Apollo") ?
      [{name:"apollo.obj",download_url:url+"mesh"},{name:"preview.png",download_url:url+"preview"}] :
      [{type:"dir",name:"Apollo",html_url:url+"apollo"}]);
    throw Error("unexpected URL");
  });
  const p=await searchPexels("sea",{page:2,limit:3});
  assert.equal(p.length,2); assert.equal(p[0].creator,"Photo creator"); assert.equal(p[1].format,"mp4");
  assert.ok(seen.some(u=>u.searchParams.get("page")==="3"));
  const ov=await searchOpenverse("sea",{type:"image",page:1,limit:3,license:"by"});
  assert.equal(ov[0].license,"CC BY"); assert.equal(ov[0].downloadUrl,url+"file");
  assert.equal(ov[1].commercialUse,null); assert.equal(ov[1].downloadUrl,"");
  assert.equal(seen.at(-1).searchParams.get("license"),"by");
  const a=await searchAmbient("wood",{page:2,limit:4});
  assert.deepEqual(a.map(x=>x.assetKind),["material","hdri"]); assert.equal(a[0].license,"CC0");
  assert.equal(seen.at(-1).searchParams.get("offset"),"8");
  const s=await searchSketchfab("mesh",{page:1,limit:4});
  assert.equal(s[0].authRequired,true); assert.equal(s[0].downloadUrl,"");
  assert.equal((await getSketchfabAsset("sketchfab:"+uid)).downloadUrl,"");
  const si=await searchSmithsonian("object",{page:1,limit:5});
  assert.equal(si.length,1); assert.equal(si[0].license,"CC0");
  const nasa=await searchNasa3d("Apollo"); assert.equal(nasa[0].needsReview,true);
  assert.equal((await getNasa3dAsset(nasa[0].id)).format,"obj");
});
test("missing Pexels key is unavailable and never makes a request",async t=>{
  const old=process.env.PEXELS_API_KEY; delete process.env.PEXELS_API_KEY;
  t.after(()=>{if(old!==undefined) process.env.PEXELS_API_KEY=old;});
  t.mock.method(globalThis,"fetch",async()=>{throw Error("unexpected fetch");});
  assert.equal(pexelsAvailable(),false);
  await assert.rejects(searchPexels("test",{type:"image"}));
});
test("engine filters licenses, coalesces searches and deduplicates across providers",async()=>{
  let calls=0;
  const entry={id:"a",title:"Same",type:"image",sourceUrl:url,previewUrl:url+"img",license:"CC0",commercialUse:true,needsReview:false};
  const providers={wikimedia:{search:async()=>{calls++;return [entry];}},
    nasa:{search:async()=>[{...entry,id:"b"}]}};
  const engine=createMediaEngine({providers,cache:createMediaCache({env:{},log:()=>{}})});
  const r=await engine.search({q:"sea",type:"image",license:"cc0"});
  assert.equal(r.items.length,1);
  await engine.search({q:"sea",type:"image",license:"cc0"});
  assert.equal(calls,1);
  assert.notEqual(mediaCacheKey({provider:"openverse",query:"x",license:"cc0"}),mediaCacheKey({provider:"openverse",query:"x",license:"by"}));
});
test("upstream failure is isolated and Freesound stays gated",async()=>{
  const engine=createMediaEngine({providers:{openverse:{search:async()=>{throw Error("offline");}},
    freesound:{available:()=>false,search:async()=>{throw Error("must not run");}}},
    cache:createMediaCache({env:{},log:()=>{}})});
  const r=await engine.search({q:"test"});
  assert.equal(r.providers.openverse.status,"error"); assert.equal(r.providers.freesound.status,"unavailable");
});
