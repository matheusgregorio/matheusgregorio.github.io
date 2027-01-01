const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createFetch} = require('../static-search.js');
const {items, details} = require('./fixtures.cjs');
const origin = 'https://example.test';
function setup(overrides = {}) {
  const calls = [];
  const native = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, origin);
    calls.push({url, init, input});
    if (url.pathname === '/api/items/' || url.pathname === '/api/items') return Response.json(items);
    const id = decodeURIComponent(url.pathname.split('/').at(-1));
    if (overrides.detail) return overrides.detail(id, init);
    return Response.json(details[id] ?? {passedThrough: true});
  };
  const fetch = createFetch(native, origin);
  return {calls, fetch, search: async query => (await fetch(origin + '/api/items?' + query)).json()};
}
const ids = result => result.map(item => item.id);
test('each facet is exact, folded, nullable and combined with AND', async () => {
  const {search} = setup();
  for (const [query, expected] of [
    ['category= aulas ', ['synthetic-a','synthetic-c']],
    ['speaker=expositor a', ['synthetic-a','synthetic-c']],
    ['series=serie um', ['synthetic-a']], ['theme=graca', ['synthetic-a']],
    ['book=romanos', ['synthetic-a']], ['passage=joao 3 : 16', ['synthetic-a']],
    ['passage=ROMANOS 8 : 1 - 4', ['synthetic-a']],
    ['category=Aulas&series=Série Dois&theme=Oração&book=João&speaker=Expositor Á&passage=João 1', ['synthetic-c']],
    ['category=Aulas&speaker=Expositor B', []], ['theme=gra', []], ['category=missing', []]
  ]) assert.deepEqual(ids(await search(query)), expected, query);
});
test('query uses accent-insensitive AND/prefix tokens across metadata and all three text fields', async () => {
  const {search} = setup();
  for (const [query, expected] of [
    ['esper fe', ['synthetic-a']], ['girassol resplan', ['synthetic-a']],
    ['esperança girassol', ['synthetic-a']], ['zefiro', ['synthetic-b']],
    ['perola', ['synthetic-c']], ['missing', []], ['!!!', []], ['assol', []]
  ]) assert.deepEqual(ids(await search(new URLSearchParams({q:query}))), expected, query);
  assert.deepEqual(ids(await search('q=girassol&category=Pregações')), []);
  assert.deepEqual(ids(await search('q=girassol&category=Aulas&theme=Graça')), ['synthetic-a']);
});
test('reset and blank fields preserve complete catalogue and do not fetch texts', async () => {
  const {search, calls} = setup();
  assert.deepEqual(await search('category=Aulas'), [items[0],items[2]]);
  assert.deepEqual(await search('q=+&category=+'), items);
  assert.equal(calls.length, 2);
});
test('detail text is fetched lazily only for metadata candidates and cached for subsequent searches', async () => {
  const {search, calls} = setup();
  await search('q=girassol&series=Série Um');
  await search('q=missing&series=Série Um');
  assert.equal(calls.filter(call=>call.url.pathname.endsWith('synthetic-a')).length, 1);
  assert.equal(calls.length, 3);
});
test('unrelated requests, writes, cross-origin URLs and details are passed through unchanged', async () => {
  const {fetch, calls} = setup();
  for (const [url, init] of [
    [origin+'/api/facets', undefined], [origin+'/api/items/synthetic-a', undefined],
    ['https://other.test/api/items?q=x', undefined], [origin+'/api/items?q=x', {method:'POST'}]
  ]) { await fetch(url, init); assert.equal(calls.at(-1).input,url); assert.equal(calls.at(-1).init,init); }
});
test('Request input, signal cancellation and recovery work', async () => {
  const {fetch, search} = setup();
  const request = new Request(origin+'/api/items?category=Pregações');
  assert.deepEqual(ids(await (await fetch(request)).json()), ['synthetic-b']);
  const ctrl = new AbortController(); ctrl.abort();
  await assert.rejects(fetch(origin+'/api/items?q=test', {signal:ctrl.signal}), {name:'AbortError'});
  assert.deepEqual(ids(await search('series=Série Um')), ['synthetic-a']);
});
test('detail failures surface instead of silently hiding matches, and are retryable', async () => {
  let fail = true;
  const {search} = setup({detail: id => fail ? new Response('', {status:503}) : Response.json(details[id])});
  await assert.rejects(search('q=girassol&series=Série Um'), /consultar todos os textos/);
  fail = false;
  assert.deepEqual(ids(await search('q=girassol&series=Série Um')), ['synthetic-a']);
});
test('full-text requests are bounded to four simultaneous loads', async () => {
  let active=0, peak=0;
  const many=Array.from({length:11},(_,i)=>({...items[0],id:'s'+i}));
  const fetch=createFetch(async input=>{
    const url=new URL(input instanceof Request?input.url:input);
    if(url.pathname==='/api/items/')return Response.json(many);
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,5));active--;
    return Response.json({rawTranscript:'needle'});
  },origin);
  assert.equal((await (await fetch(origin+'/api/items?q=needle')).json()).length,11);
  assert.equal(peak,4);
});
test('aborting an in-flight text search does not poison later searches', async () => {
  let started;
  const ready=new Promise(resolve=>{started=resolve;});
  const {fetch,search}=setup({detail:async(id,init)=>{
    started();
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(resolve,30);
      init.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(init.signal.reason);},{once:true});
    });
    return Response.json(details[id]);
  }});
  const ctrl=new AbortController();
  const pending=fetch(origin+'/api/items?q=girassol&series=Série Um',{signal:ctrl.signal});
  await ready;ctrl.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.deepEqual(ids(await search('q=girassol&series=Série Um')),['synthetic-a']);
});
