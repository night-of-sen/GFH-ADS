import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { verifySources } from '../scripts/verify-daily-sources.mjs'
import published from '../content/daily/GFH-ADS-004.json' with {type:'json'}

// Every request in this suite is supplied by a mock, including failure cases.
const lead='This example explains a comparison of reported campaign metrics across two groups of shoppers.'
const html=body=>'<html><head><title>Research</title></head><body><main>'+lead+' '+body+'</main></body></html>'
const response=(body,options={})=>new Response(body,{headers:{'content-type':'text/html; charset=UTF-8'},...options})
const run=(issue,body)=>verifySources(issue,{fetchImpl:async()=>response(html(body))})
function row(value=9,unit='%') {
  const issue=structuredClone(published)
  issue.findings=[{...issue.findings[0],value,unit}]
  return issue
}

test('checks each finding on the original page once and only retains the document digest',async()=>{
  const page=html('<p>ROAS +120 % and cost per purchase −53&#37;.</p>')
  const urls=[]
  const result=await verifySources(published,{fetchImpl:async(url,opts)=>{
    urls.push(url)
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.redirect,'error')
    assert.ok(opts.signal instanceof AbortSignal)
    assert.deepEqual(Object.keys(opts.headers).sort(),['accept','accept-language'])
    return response(page)
  }})
  assert.deepEqual(urls,[published.findings[0].source_url])
  assert.equal(result.issue_id,published.issue_id)
  assert.equal(result.findings,2)
  assert.deepEqual(result.sources[0].findings,[1,2])
  assert.equal(result.sources[0].sha256,createHash('sha256').update(page).digest('hex'))
  assert.doesNotMatch(JSON.stringify(result),/shoppers/)
  await assert.rejects(run(published,'ROAS +120%, cost per purchase 53%.'),/Finding 2/)
})

test('blocks nonpublic addresses and nonarticle paths before any request',async()=>{
  for(const url of ['http://ads.tiktok.com/business/en/inspiration/test',
    'https://ads.tiktok.com.example.org/business/en/inspiration/public',
    'https://ads.tiktok.com/business/en/inspiration/..%2f..%2flogin',
    'https://ads.tiktok.com/business/en/inspiration/%252e%252e%252flogin',
    'https://ads.tiktok.com/business/en/inspiration/path?token=private',
    'https://ads.tiktok.com/login/a','https://www.mastercard.com/account/settings',
    'https://www.mastercard.com:8080/foo','https://127.0.0.1/private',
    'https://localhost/dev','https://name:secret@ads.tiktok.com/abc']) {
    const issue=structuredClone(published)
    issue.findings[1].source_url=url
    let called=false
    await assert.rejects(verifySources(issue,{fetchImpl:async()=>{called=true}}))
    assert.equal(called,false,url)
  }
})

test('rejects hidden markup, snippets from JS and units in attributes',async()=>{
  for(const body of ['<script>const n="9%"</script>', '<p data-value="9%">No numbers</p>',
    '<!-- 9% -->','<section hidden><section>9%</section></section>',
    '<div aria-hidden="true">9%</div>','<p style="display: none">9%</p>',
    '<style>span::before{content:"9%"}</style>','<template>9%</template>',
    '<nav>9%</nav>','<iframe src="some-url">9%</iframe>']) {
    await assert.rejects(run(row(),body),/no matching/)
  }
})

test('does not confuse decimals, percentage points, sign, currency or multipliers',async()=>{
  for (const body of ['9.1%','19%','0.9%', '-9%','− 9%','9x', '9 percentage points',
    '9 percent points','down 9%', '9% lower','0,9%','$9']) {
    await assert.rejects(run(row(),body),/no matching/,body)
  }
  await assert.rejects(run(row(-9),'+9%'),/no matching/)
  await assert.rejects(run(row(-9),'9%'),/no matching/)
  await assert.rejects(run(row(9,'pp'),'9%'),/no matching/)
  await assert.rejects(run(row(9,'USD'),'CAD 9.00'),/no matching/)
  await assert.rejects(run(row(9,'USD'),'USD 9.01'),/no matching/)
  await assert.rejects(run(row(9,'USD'),'$9'),/no matching/)
  await assert.rejects(run(row(9,'x'),'9%'),/no matching/)
  await assert.rejects(run(row(9,'points'),'9 points'),/Unsupported unit/)
})

test('recognizes explicit numbers with editorial signs, Korean text, spacing and British usage',async()=>{
  for (const [value,unit,body] of [
    [13,'%','온라인 식품 주문 (13.0%) 증가'], [9,'%','Sales rose by 9.0 per cent.'],
    [9,'%','<strong>+9</strong>&nbsp;% growth'], [-9,'%','Cost declined by 9%.'],
    [-9,'%','9% lower cost'],[-9,'%','&minus;9.0 percent'],
    [2.1,'x','2.1× purchases'], [9,'pp','9 percentage points'],[9,'EUR','€9.00'],
    [9,'USD','US$9.00'], [9,'clicks','9 clicks'],
  ]) {
    assert.equal((await run(row(value,unit),body)).findings,1,body)
  }
})

test('enforces English copy and stops unresolved markers before any external request',async()=>{
  for(const bad of ['TBD','Lorem ipsum dolor sit amet.','turn546search8', 'GFH_ADS_WEB_EXPORT_V1',
    'Insert here','source number [[5]]','libfile_abc','需要确认','Источник данных','TBC','...']) {
    const issue=row()
    issue.findings[0].limitations=bad
    let fetched=false
    await assert.rejects(verifySources(issue,{fetchImpl:async()=>{fetched=true}}))
    assert.equal(fetched,false)
  }
  const issue=row()
  issue.intro='Este resumen contiene resultados para mercados locales y sus indicadores financieros.'
  await assert.rejects(run(issue,'9%'), /English/)
})

test('blocks challenges, HTTP failures, redirects, invalid encodings and oversized bodies',async()=>{
  const body=html('9%')
  for (const make of [
    ()=>Response.redirect('https://example.org/'),
    ()=>response(body,{status:403}),()=>response(body,{status:500}),
    ()=>response(body,{headers:{'content-type':'application/json'}}),
    ()=>response('9%'),()=>response(html('Verify you are human 9%')),
    ()=>response(Buffer.concat([Buffer.from(body),Buffer.from([255])])),
    ()=>response(body,{headers:{'content-type':'text/html','content-length':'10000000'}}),
    ()=>response(body+' '.repeat(2*1024*1024)),
    ()=>{throw new Error('Request timed out')},
  ]) {
    await assert.rejects(verifySources(row(),{fetchImpl:async()=>make()}),/could not be read/)
  }
})

test('each URL must support its own observations, independent of other pages',async()=>{
  const issue=structuredClone(published)
  issue.findings[1].source_url='https://365retail.co.uk/published-article/'
  await assert.rejects(verifySources(issue,{fetchImpl:async url=>response(
    html(url.includes('tiktok')?'120% and -53%':'120% only'))}),/Finding 2/)
})

test('one bounded retry of the same article on temporary transport failure still verifies the number',async()=>{
  for(const failure of [
    ()=>{throw new TypeError('fetch failed',{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}})},
    ()=>{throw new DOMException('timeout','TimeoutError')},
    ()=>response('gateway unavailable',{status:503}),
  ]) {
    const urls=[]
    const source=await verifySources(row(),{fetchImpl:async(url,opts)=>{
      urls.push(url)
      assert.equal(opts.redirect,'error')
      return urls.length===1?failure():response(html('9%'))
    },delay:async ms=>assert.equal(ms,1800)})
    assert.deepEqual(urls,[source.sources[0].url,source.sources[0].url])
    let attempts=0
    await assert.rejects(verifySources(row(),{fetchImpl:async()=>++attempts===1?failure():response(html('8%')),
      delay:async()=>{}}),/no matching signed value/)
    assert.equal(attempts,2)
  }
})

test('respects throttling, TLS failures and publisher wait instructions, caps repeated timeouts',async()=>{
  for(const [fail,expected] of [
    [()=>response('wait',{status:429}),1],
    [()=>response('wait',{status:503,headers:{'retry-after':'300'}}),1],
    [()=>{throw new TypeError('fetch failed',{cause:{code:'CERT_HAS_EXPIRED'}})},1],
    [()=>{throw new TypeError('fetch failed',{cause:{code:'ECONNRESET'}})},2],
  ]){
    let attempts=0
    await assert.rejects(verifySources(row(),{fetchImpl:async()=>{attempts++;return fail()},delay:async()=>{}}))
    assert.equal(attempts,expected)
  }
})
