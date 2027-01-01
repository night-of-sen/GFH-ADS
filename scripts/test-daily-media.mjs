// Run with --browser for the offline Chromium checks. Node's test discovery
// also finds this filename, so an ordinary test run only needs static rendering.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { build } from 'esbuild'
import { validateVideo, videoObject } from '../src/dailyVideo.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const options={absWorkingDir:root,write:false,bundle:true,loader:{'.css':'empty'}}
const ssr=await build({
  ...options,entryPoints:['src/DailyVideo.jsx'],format:'esm',platform:'node',
  plugins:[{name:'local-dependencies',setup(builder){
    builder.onResolve({filter:/^(react|lucide-react)$/},({path})=>({path:import.meta.resolve(path),external:true}))
  }}],
})
const {default:DailyVideo}=await import('data:text/javascript;base64,'+Buffer.from(ssr.outputFiles[0].contents).toString('base64'))

const issue={issue_id:'GFH-ADS-090',report_date:'2026-03-11'}
const direct={
  issue_id:issue.issue_id,title:'GFH-ADS-090 · How to read the numbers in this advertising report',
  description:'Offline test of a late English edition and the limits of an advertising comparison.',
  language:'en',english_verified:true,publication_rights:true,upload_date:'2026-03-14',duration_seconds:125,
  public_url:'https://cdn.globalfacthub.com/videos/GFH-ADS-090_EN.mp4',
  thumbnail_url:'https://cdn.globalfacthub.com/videos/GFH-ADS-090_EN.jpg',
}
const youtube={
  ...direct,public_url:'https://www.youtube.com/watch?v=example0001',
  thumbnail_url:'https://i.ytimg.com/vi/example0001/hqdefault.jpg',
}

function render(video) {
  if (video) validateVideo(video,issue,'2026-03-15')
  const html=renderToString(React.createElement(DailyVideo,{video}))
  const schema=videoObject(video)
  if (!video) {
    assert.equal(html,'')
    assert.equal(schema,null)
  } else {
    assert.ok(html.includes('href="'+video.public_url+'"'))
    assert.ok(html.replaceAll('<!-- -->','').includes('2:05'))
    assert.doesNotMatch(html,/<(?:video|iframe|link|img|source)\b/i)
    assert.equal(schema['@type'],'VideoObject')
    assert.equal(schema.inLanguage,'en')
    assert.equal(schema.name,video.title)
    assert.equal(schema.uploadDate,video.upload_date)
    assert.equal(schema.duration,'PT125S')
    assert.equal(schema.thumbnailUrl,video.thumbnail_url)
    assert.equal(schema.embedUrl,video===youtube?'https://www.youtube-nocookie.com/embed/example0001':undefined)
    assert.equal(schema.contentUrl,video===direct?direct.public_url:undefined)
  }
  return {video,html,schema}
}
const cases=[undefined,youtube,direct].map(render)
console.log('English media SSR passed for missing, YouTube and MP4 editions, including metadata and no preload.')

async function runBrowser() {
  const {chromium}=await import('playwright')
  const app=await build({
    ...options,platform:'browser',format:'iife',define:{'process.env.NODE_ENV':'"production"'},
    stdin:{resolveDir:root,loader:'jsx',contents:[
      "import React from 'react'",
      "import {hydrateRoot} from 'react-dom/client'",
      "import DailyVideo from './src/DailyVideo.jsx'",
      "function Preview(){React.useEffect(()=>{window.ready=true},[]);return <DailyVideo video={window.fixture}/>}",
      "hydrateRoot(document.getElementById('app'),<Preview/>,{onRecoverableError:e=>console.error(e.message)})",
    ].join('\n')},
  })
  const styles=await Promise.all(['styles','dailyReports','dailyVideo','lumiere'].map(
    name=>readFile(new URL('../src/'+name+'.css',import.meta.url),'utf8')))
  const font=await readFile(new URL('../public/lumiere/manrope.woff2',import.meta.url))
  const css=styles.join('\n').replaceAll('/lumiere/manrope.woff2','data:font/woff2;base64,'+font.toString('base64'))
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined})
  try {
    for (const {video,html,schema} of cases) {
      const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:320,height:800}})
      const requests=[],errors=[]
      const pending=Promise.withResolvers()
      // Every fetch is intercepted. Respond with empty local stand-ins. This
      // verifies opt-in and resource selection, never third-party playback.
      await context.route('**/*',async route=>{
        const url=route.request().url()
        requests.push(url)
        if (url===schema?.embedUrl)
          return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Offline frame</title>'})
        if (url===direct.thumbnail_url)
          return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'})
        await pending.promise
        return route.fulfill({contentType:'video/mp4',body:''})
      })
      const page=await context.newPage()
      page.setDefaultTimeout(8000)
      page.on('pageerror',error=>errors.push(error.message))
      page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())})
      await page.setContent('<!doctype html><html lang="en"><head><style>'+css+'</style></head>'+
        '<body><main class="wrap daily-desk dr-article"><article id="app">'+html+'</article></main></body></html>')
      await page.evaluate(data=>{window.fixture=data},video)
      await page.addScriptTag({content:app.outputFiles[0].text})
      await page.waitForFunction(()=>window.ready)
      const layout=async()=>{
        for (const width of [320,390,1280]) {
          await page.setViewportSize({width,height:800})
          await page.evaluate(()=>document.fonts.ready)
          const clipped=await page.evaluate(()=>{
            const issues=[...document.querySelectorAll('.daily-video,.daily-video *')].filter(el=>{
              const b=el.getBoundingClientRect()
              return b.width && (b.left<0 || b.right>innerWidth+1 ||
                (el.matches('button,a') && b.height<44))
            }).map(el=>el.tagName)
            if(document.documentElement.scrollWidth>innerWidth) issues.push('document')
            return issues
          })
          assert.deepEqual(clipped,[],'Media layout at '+width+' px')
        }
      }
      await layout()
      assert.equal(await page.locator('.daily-video').count(),Number(Boolean(video)))
      assert.equal(await page.locator('iframe,video').count(),0)
      assert.deepEqual(requests,[],'Unexpected resource before consent')
      if (video) {
        const button=page.locator('.daily-video button')
        const expected=schema.embedUrl || schema.contentUrl
        await page.setViewportSize({width:320,height:800})
        await Promise.all([page.waitForRequest(expected),button.click()])
        const player=page.locator(schema.embedUrl?'iframe':'video')
        assert.equal(await player.getAttribute('src'),expected)
        assert.equal(await button.count(),Number(Boolean(schema.embedUrl)))
        assert.equal(await page.locator('.daily-video a').getAttribute('href'),video.public_url)
        if (video===direct) {
          assert.equal(await player.getAttribute('poster'),direct.thumbnail_url)
          assert.equal(await player.evaluate(el=>el.controls && el.playsInline && !el.autoplay),true)
        } else assert.match(await page.getByRole('status').innerText(),/If playback is blocked/)
        await layout()
        if (video===direct) {
          pending.resolve()
          await page.getByRole('button',{name:'Try again'}).waitFor()
          assert.equal(await player.count(),0)
        } else {
          // Cross-origin iframe playback errors are opaque to the host.
          await page.getByRole('button',{name:'Reload player'}).waitFor()
        }
        assert.match(await page.getByRole('status').innerText(),/read the findings below/)
        assert.equal(await page.locator('.daily-video a').getAttribute('href'),video.public_url)
        await layout()
        await Promise.all([page.waitForRequest(expected),button.click()])
        assert.ok(requests.every(url=>url===expected || (video===direct && url===direct.thumbnail_url)))
      }
      assert.deepEqual(errors,[])
      await context.close()
    }
  } finally { await browser.close() }
  console.log('Offline media passed at 320, 390 and 1280 px, including hydration, click-to-load, error handling and retry.')
}

if (process.argv.includes('--browser')) await runBrowser()
