import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../apps-script/Commerce.gs', import.meta.url), 'utf8');
function fixture() {
  const row = ['product-1']; row[23] = '{}'; row[22] = 1;
  const runtime = vm.runInNewContext(source + '\n({submitProductReview, publicDetails})', {
    availableCatalogue: () => [{id:'product-1'}],
    patchCells: (_tab, _index, fields) => fields,
  });
  const services = {read: () => ({Products:[row], Categories:[]}), tabs:{Products:1},
    hash: value => 'private-' + value, limit: () => {}, uuid: () => 'review-1', now: () => '2026-12-15T00:00:00Z',
    batch: fields => Object.entries(fields).forEach(([key,value]) => row[key] = value)};
  const input = {productId:'product-1', name:'Customer', rating:4, comment:'Good quality product.'};
  return {runtime,services,input,row};
}
test('reviews persist with rating and date while keeping private identifiers out of public data', () => {
  const {runtime,services,input,row} = fixture();
  const saved = runtime.submitProductReview(input, services, 'client');
  assert.equal(saved.rating,4);
  assert.equal(row[22],2);
  const published = runtime.publicDetails(JSON.parse(row[23])).reviews[0];
  assert.equal(published.id,'review-1');
  assert.equal(published.fingerprint,undefined);
  assert.equal(published.source,undefined);
  assert.throws(() => runtime.submitProductReview(input, services, 'client'), /already reviewed/);
});
test('invalid reviews and unavailable products cannot be saved', () => {
  const {runtime,services,input,row} = fixture();
  for (const patch of [{rating:0},{rating:6},{rating:2.5},{comment:'short'},{name:' '},{productId:'missing'}]) {
    assert.throws(() => runtime.submitProductReview({...input,...patch},services,'client'));
  }
  assert.equal(row[23],'{}');
});
