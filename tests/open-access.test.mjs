import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {callBackend} from '../functions/api/commerce.js';
import {handleAdminRequest} from '../functions/api/admin.js';

test('admin gateway permits anonymous session and product operations without origin or secret', async()=>{
 const env={BHUVAMART_ENABLE_ADMIN:'true'};
 const request=action=>new Request('http://localhost/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,input:{}})});
 const session=await handleAdminRequest({env,request:request('adminSession')});
 assert.equal((await session.json()).data.openAccess,true);
 let called;
 const result=await handleAdminRequest({env,request:request('listAdminProducts')},{backend:async(...args)=>{called=args;return {success:true,data:[]};}});
 assert.equal(result.status,200);assert.equal(called[1],'admin:listAdminProducts');assert.equal(called.length,4);
 assert.equal(result.headers.get('set-cookie'),null);
});

test('commerce transport requires URL only and sends unsigned JSON',async()=>{
 const prior=globalThis.fetch;
 try{
 globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);assert.equal(body.action,'catalogue');assert.equal(body.signature,undefined);assert.equal(body.payload,undefined);assert.match(body.clientKey,/^[a-f0-9]{64}$/);return Response.json({success:true,data:{products:[]}});};
 const result=await callBackend({BHUVAMART_APPS_SCRIPT_URL:'https://script.google.com/macros/s/example/exec'},'catalogue',{});
 assert.equal(result.success,true);
 }finally{globalThis.fetch=prior;}
});

test('Apps Script accepts unsigned admin writes without Users or auth schema',async()=>{
 const code=await readFile(new URL('../apps-script/Server.gs',import.meta.url),'utf8');
 const props={getProperty:name=>name==='SCHEMA_VERSION'?'2':null};
 const context={PropertiesService:{getScriptProperties:()=>props},Utilities:{getUuid:()=> 'request-id'},PUBLIC_ALIASES:{},ADMIN_ALIASES:{},ADMIN_ACTIONS:['createProduct'],SCHEMA_VERSION:'2',CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{}})},ContentService:{createTextOutput:text=>({setMimeType:()=>JSON.parse(text)}),MimeType:{JSON:'json'}},runAdmin:(action,input,actor,props,services,role)=>({action,actor,role}),console};
 const runtime=vm.runInNewContext(code+'\nscriptLock = work => work(); sheetServices = () => ({}); ({doPost});',context);
 const body=JSON.stringify({at:Date.now(),action:'admin:createProduct',input:{},clientKey:'a'.repeat(64)});
 const result=runtime.doPost({postData:{contents:body,length:body.length}});
 assert.equal(result.success,true);assert.equal(result.data.action,'createProduct');assert.equal(result.data.role,'OWNER');
});
