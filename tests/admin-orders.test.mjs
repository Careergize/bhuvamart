import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = (await Promise.all(['Commerce','Admin','AdminOrders'].map(name => readFile(new URL('../apps-script/' + name + '.gs', import.meta.url),'utf8')))).join('\n');
function fixture() {
  const api = vm.runInNewContext(source + '\n({editOrderDetails,archiveAdminOrder,dispatchAdmin})');
  const product = ['p1','SKU','product','Product','','','Home',100,50,8,'','',true]; product[15]='Active';product[16]=0;product[22]=1;
  const order = ['o1','key','Buyer','9876543210','','Street','Kochi','Kerala','682001',100,10,110,'cod','pending','received','','2026-12-15',''];
  order[22]=0;order[23]='';order[24]='';order[25]=1;
  const rows = {Products:[product],Orders:[order],Order_Items:[['o1','p1','SKU','Product',2,50,100]],Order_Timeline:[],Inventory_Logs:[],Notification_Queue:[]};
  const ctx = {rows,role:'OWNER',actor:'owner',now:'2026-12-15T12:00:00Z',uuid:()=> 'event',
    append:(name,row)=>rows[name].push(row),patch:(name,index,fields)=>Object.entries(fields).forEach(([key,value])=>rows[name][index][key]=value),
    replace:(name,index,row)=>rows[name][index]=row,enqueue:()=>{}};
  const input = {id:'o1',update:{version:1,items:[{productId:'p1',quantity:3,price:40}],shipping:20,discount:10}};
  return {api,ctx,rows,input};
}
test('editing quantities and prices recomputes totals and adjusts stock',()=>{
  const {api,ctx,rows,input}=fixture();const result=api.editOrderDetails(input,ctx);
  assert.equal(result.total,130);assert.equal(rows.Products[0][9],7);assert.equal(result.items[0].quantity,3);
  assert.equal(result.version,2);assert.equal(rows.Inventory_Logs.length,1);
});
test('removing and adding products restores old stock and deducts new stock',()=>{
  const {api,ctx,rows,input}=fixture(); const second=[...rows.Products[0]];second[0]='p2';second[3]='Second';second[9]=4;rows.Products.push(second);
  input.update.items=[{productId:'p2',quantity:1,price:60}];api.editOrderDetails(input,ctx);
  assert.equal(rows.Products[0][9],10);assert.equal(rows.Products[1][9],3);assert.equal(rows.Order_Items[0][1],'p2');
});
test('stock limits, invalid prices, duplicate products, empty items and stale versions are rejected',()=>{
  for (const patch of [{items:[]},{version:0},{items:[{productId:'p1',quantity:99,price:40}]},{items:[{productId:'p1',quantity:1,price:-1}]},{items:[{productId:'p1',quantity:1,price:1},{productId:'p1',quantity:1,price:1}]}]) {
    const {api,ctx,input}=fixture();assert.throws(()=>api.editOrderDetails({...input,update:{...input.update,...patch}},ctx));
  }
});
test('online and shipped orders reject financial changes',()=>{
  for (const patch of [{12:'razorpay',13:'paid'},{14:'shipped'},{13:'collected'}]) {
    const {api,ctx,rows,input}=fixture();Object.assign(rows.Orders[0],patch);assert.throws(()=>api.editOrderDetails(input,ctx),/unshipped, unpaid COD/);
  }
});
test('customer address edits remain possible without changing an online payment',()=>{
  const {api,ctx,rows}=fixture();rows.Orders[0][12]='razorpay';rows.Orders[0][13]='paid';
  const result=api.editOrderDetails({id:'o1',update:{version:1,delivery:{name:'New buyer',phone:'9876543210',email:'',address:'New street',city:'Kochi',state:'Kerala',pincode:'682001'}}},ctx);
  assert.equal(result.customer.name,'New buyer');assert.equal(result.delivery.address,'New street');assert.equal(result.total,110);
});
test('delete and restore preserve stock, payment history and financial totals',()=>{
  const {api,ctx,rows}=fixture();const deleted=api.archiveAdminOrder({id:'o1',version:1},ctx,false);
  assert.equal(deleted.archived,true);assert.ok(rows.Orders[0][26]);assert.equal(rows.Products[0][9],8);assert.equal(rows.Orders[0][11],110);
  assert.equal(api.dispatchAdmin('listOrders',{},ctx).items.length,0);
  assert.equal(api.dispatchAdmin('listOrders',{deleted:true},ctx).items.length,1);
  assert.throws(()=>api.editOrderDetails({id:'o1',update:{version:2}},ctx),/Restore/);
  api.archiveAdminOrder({id:'o1',version:2},ctx,true);assert.equal(rows.Orders[0][26],'');assert.equal(api.dispatchAdmin('listOrders',{},ctx).items.length,1);
});
test('staff cannot delete orders',()=>{
  const {api,ctx}=fixture();ctx.role='STAFF';assert.throws(()=>api.archiveAdminOrder({id:'o1',version:1},ctx,false),/manager/);
});
