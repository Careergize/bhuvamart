import test from 'node:test';
import assert from 'node:assert/strict';

test('Meta consent, route tracking, money, deduplication and admin isolation', async t => {
  const previous = Object.fromEntries(['window','document','location','localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis,key)]));
  const storage = new Map();
  const scripts = [];
  const events = new EventTarget();
  globalThis.window = events;
  globalThis.location = { pathname:'/' };
  globalThis.localStorage = { getItem:key=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,value) };
  globalThis.document = { createElement:()=>({remove(){}}), head:{appendChild:script=>scripts.push(script)} };
  try {
    const pixel = await import('../src/commerce/meta-pixel.ts?test=isolated');
    pixel.configureMetaPixel(pixel.defaultMetaPixelId);
    await t.test('no script or events before consent', () => {
      pixel.trackPageView('/');
      assert.equal(pixel.trackMeta('AddToCart',{value:10}),false);
      assert.equal(scripts.length,0);
      assert.equal(window.fbq,undefined);
    });
    await t.test('one script/init and one page view per route visit', () => {
      pixel.setMarketingConsent(true);
      pixel.trackPageView('/'); pixel.trackPageView('/');
      pixel.trackPageView('/cart');
      assert.equal(scripts.length,1);
      assert.equal(scripts[0].src,'https://connect.facebook.net/en_US/fbevents.js');
      assert.equal(window.fbq.queue.filter(call=>call[0]==='init').length,1);
      assert.equal(window.fbq.queue.filter(call=>call[2]==='PageView').length,2);
      assert.ok(window.fbq.queue.some(call=>call[0]==='set' && call[1]==='autoConfig' && call[2]===false));
    });
    await t.test('purchase uses INR rupees, product IDs, stable event ID and one event per order', () => {
      const receipt={orderId:'test-order',total:69900,items:[{productId:'sku-id',quantity:1,unitPrice:69900}]};
      pixel.trackPurchase(receipt); pixel.trackPurchase(receipt);
      const purchases=window.fbq.queue.filter(call=>call[2]==='Purchase');
      assert.equal(purchases.length,1);
      assert.equal(purchases[0][3].value,699);
      assert.equal(purchases[0][3].currency,'INR');
      assert.deepEqual(purchases[0][3].contents,[{id:'sku-id',quantity:1,item_price:699}]);
      assert.equal(purchases[0][4].eventID,'purchase:test-order');
      assert.equal(JSON.stringify(purchases).includes('customer'),false);
    });
    await t.test('persisted purchase marker suppresses refresh duplicates',()=>{
      storage.set(`bhuvamart-meta-purchase:${pixel.defaultMetaPixelId}:saved-order`,'sent');
      pixel.trackPurchase({orderId:'saved-order',total:100,items:[]});
      assert.equal(window.fbq.queue.filter(call=>call[2]==='Purchase').length,1);
    });
    await t.test('admin route and blank/invalid configuration do not send events',()=>{
      location.pathname='/admin/orders';
      let length=window.fbq.queue.length;
      pixel.trackPageView('/admin/orders');
      assert.equal(pixel.trackMeta('ViewContent',{}),false);
      assert.equal(window.fbq.queue.length,length);
      location.pathname='/';
      pixel.configureMetaPixel('bad-id'); pixel.trackPageView('/');
      assert.equal(window.fbq.queue.length,length);
      pixel.configureMetaPixel(pixel.defaultMetaPixelId);
    });
    await t.test('revocation prevents later events and purchase markers',()=>{
      pixel.setMarketingConsent(false);
      const length=window.fbq.queue.length;
      pixel.trackPageView('/other');pixel.trackMeta('InitiateCheckout',{});
      pixel.trackPurchase({orderId:'denied-order',total:100,items:[]});
      assert.equal(window.fbq.queue.length,length);
      assert.equal(storage.has(`bhuvamart-meta-purchase:${pixel.defaultMetaPixelId}:denied-order`),false);
      assert.equal(pixel.marketingConsent(),'denied');
    });
  } finally {
    for (const [key,descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor); else delete globalThis[key];
    }
  }
});
