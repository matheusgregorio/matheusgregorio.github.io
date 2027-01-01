const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const {items, details, facets} = require('./fixtures.cjs');
const root = path.resolve(__dirname, '..');

test('published entry point: filters, search, reset, folders, races and mobile layout', async t => {
  const requests = [];
  const server = createServer(async (req,res) => {
    const url = new URL(req.url, 'http://localhost');
    requests.push(url.pathname);
    const json = value => {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
    // Deliberately ignore query parameters just like GitHub Pages.
    if (/^\/api\/items\/?$/.test(url.pathname)) return json(items);
    if (url.pathname === '/api/facets') return json(facets);
    if (url.pathname === '/api/health') return json({archiveAvailable:true});
    if (url.pathname.startsWith('/api/items/')) return json(details[decodeURIComponent(url.pathname.split('/').at(-1))]);
    try {
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!['index.html','static-search.js'].includes(file) && !file.startsWith('_next/')) throw Error('not a UI asset');
      let body = await readFile(path.join(root,file));
      if (process.env.BASELINE && file === 'index.html') body=Buffer.from(body.toString().replace('<script src="/static-search.js"></script>',''));
      res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
      res.end(body);
    } catch {res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const browser=await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const count=async n=>{
    await page.waitForFunction(n=>document.querySelector('.count')?.textContent===`${n} ${n===1?'gravação':'gravações'}`,n,{timeout:5000});
    assert.equal(await page.locator('.recordings > li').count(),n);
  };
  const reset=async()=>{
    const button=page.getByRole('button',{name:'Limpar filtros',exact:true}).first();
    if(await button.count())await button.click();
    await count(4);
    assert.deepEqual(await page.locator('.filter-row select').evaluateAll(xs=>xs.map(x=>x.value)),['','','','','']);
    assert.equal(await page.getByRole('searchbox').inputValue(),'');
    assert.equal(await page.getByLabel('Passagem',{exact:true}).inputValue(),'');
  };
  await count(4);
  for(const [label,value,n] of [['Categoria','Aulas',2],['Palestrante','Expositor B',1],['Tema','Graça',1],['Livro bíblico','Romanos',1],['Série','Série Dois',2]]){
    await page.getByRole('combobox',{name:new RegExp('^'+label)}).selectOption(value);await count(n);await reset();
  }
  await page.getByLabel('Passagem',{exact:true}).fill('joao 3 : 16');await count(1);await reset();
  await page.getByRole('combobox',{name:/^Categoria/}).selectOption('Aulas');
  await page.getByRole('combobox',{name:/^Palestrante/}).selectOption('Expositor Á');
  await page.getByRole('combobox',{name:/^Tema/}).selectOption('Graça');
  await page.getByRole('combobox',{name:/^Livro bíblico/}).selectOption('Romanos');
  await page.getByRole('combobox',{name:/^Série/}).selectOption('Série Um');
  await page.getByLabel('Passagem',{exact:true}).fill('Romanos 8');
  await page.getByRole('searchbox').fill('esper girassol');
  await page.getByRole('searchbox').press('Enter');await count(1);
  assert.equal(await page.locator('.recording strong').textContent(),'Esperança e fé');
  await page.getByRole('combobox',{name:/^Categoria/}).selectOption('Pregações');await count(0);
  assert.equal(await page.getByRole('heading',{name:'Nenhuma gravação encontrada'}).count(),1);await reset();
  for(const word of ['zefiro','perola','girassol']){
    await page.getByRole('searchbox').fill(word);await count(1);await reset();
  }
  await page.getByRole('searchbox').fill('nothing_matches_synthetic');await count(0);await reset();
  // Rapid changes and clearing while an older query may still be resolving.
  await page.getByRole('searchbox').fill('girassol');
  await page.getByRole('searchbox').press('Enter');
  await page.getByRole('searchbox').fill('perola');
  await page.getByRole('searchbox').press('Enter');await count(1);
  assert.equal(await page.locator('.recording strong').textContent(),'Estudo synthetic-c');await reset();
  await page.getByRole('button',{name:'Pastas',exact:true}).click();
  await page.getByRole('combobox',{name:/^Série/}).selectOption('Série Um');
  await page.waitForFunction(()=>document.querySelector('.count')?.textContent==='1 gravação');
  assert.equal(await page.locator('.folder-card').count(),1);
  assert.match(await page.locator('.folder-card').textContent(),/Aulas.*1 gravação/);
  await page.getByRole('button',{name:'Todas',exact:true}).click();await reset();
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:900});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`overflow at ${width}px`);
    await page.getByRole('combobox',{name:/^Tema/}).selectOption('Graça');await count(1);await reset();
  }
  assert.deepEqual(errors,[]);
  assert.equal(requests.some(p=>p.endsWith('/audio')||p==='/api/import'),false);
});
