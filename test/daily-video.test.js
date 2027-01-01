import test from 'node:test'
import assert from 'node:assert/strict'
import { validateVideo, videoObject } from '../src/dailyVideo.js'
import { verifyPublicVideo } from '../scripts/video-review.mjs'

const issue={issue_id:'GFH-ADS-088',report_date:'2026-03-12'}
const today='2026-03-16'
const base='https://cdn.globalfacthub.com/public/GFH-ADS-088_EN'
const item={
  issue_id:issue.issue_id,language:'en',title:'GlobalFactHub GFH-ADS-088 · Campaign analysis',
  description:'An English review of campaign measures and their limits.',
  upload_date:'2026-03-15',duration_seconds:115,
  public_url:base+'.mp4',thumbnail_url:base+'.jpg',english_verified:true,publication_rights:true,
}
const yt={
  ...item,public_url:'https://www.youtube.com/watch?v=example0001',
  thumbnail_url:'https://i.ytimg.com/vi/example0001/hqdefault.jpg',
}
const valid=(video,owner=issue)=>validateVideo(video,owner,today)
const verify=(video,fetchImpl)=>verifyPublicVideo(video,issue,{today,fetchImpl})

// Tiny in-memory response fixtures cover the metadata reader only. No media
// is created on disk and the test never opens a network connection.
const image=Buffer.concat([Buffer.from('ffd8ffc0000b080168028001011100ffda0008010100003f00','hex'),
  Buffer.alloc(256),Buffer.from('ffd9','hex')])
const response=(data,type,status=200,headers={})=>new Response(data,{
  status,headers:{'Content-Type':type,'Content-Length':String(Buffer.byteLength(data)),...headers},
})
const box=(type,...parts)=>{
  const data=Buffer.concat([Buffer.alloc(4),Buffer.from(type),...parts])
  data.writeUInt32BE(data.length)
  return data
}
function movie({duration=115,narration=true,samples=1,audio='mp4a',noTable=false,badOffset=false}={}) {
  const header=Buffer.alloc(20)
  header.writeUInt32BE(1000,12)
  header.writeUInt32BE(1000*duration,16)
  const num=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
  const track=(name,offset,codec)=>box('trak',box('mdia',box('hdlr',Buffer.alloc(8),Buffer.from(name)),
    noTable?Buffer.alloc(0):box('minf',box('stbl',
      box('stsd',num(0),num(1),box(codec,Buffer.alloc(32))),
      box('stsz',num(0),num(16),num(samples)),
      box('stco',num(0),num(1),num(offset))))))
  const index=offset=>Buffer.concat([box('ftyp',Buffer.from('isom0000')),
    box('moov',box('mvhd',header),track('vide',offset,'avc1'),track(narration?'soun':'text',offset+16,audio))])
  return Buffer.concat([index(badOffset?0:index(0).length+8),box('mdat',Buffer.alloc(32))])
}
function player(changes={}) {
  const config={
    playabilityStatus:{status:'OK',playableInEmbed:true},
    videoDetails:{videoId:'example0001',title:yt.title,lengthSeconds:'115',isPrivate:false},
    microformat:{playerMicroformatRenderer:{publishDate:yt.upload_date,isUnlisted:false}},
    ...changes,
  }
  return '<script>var ytInitialPlayerResponse = '+JSON.stringify(config)+';</script>'
}
function youtube({embed={},html=player()}={}) {
  return async url=>{
    if (url===yt.thumbnail_url) return response(image,'image/jpeg')
    if (url===yt.public_url) return response(html,'text/html; charset=utf-8')
    assert.equal(url,'https://www.youtube.com/oembed?url='+encodeURIComponent(yt.public_url)+'&format=json')
    return response(JSON.stringify({
      title:yt.title,provider_name:'YouTube',type:'video',thumbnail_url:yt.thumbnail_url,...embed,
    }),'application/json')
  }
}

test('English video attachments preserve delayed dates and distinguish playback from download in structured data',()=>{
  assert.equal(videoObject(null),null)
  const schema=videoObject(valid(item))
  assert.equal(schema['@type'],'VideoObject')
  assert.equal(schema.inLanguage,'en')
  assert.equal(schema.duration,'PT115S')
  assert.equal(schema.uploadDate,item.upload_date)
  assert.equal(schema.contentUrl,item.public_url)
  assert.equal(schema.embedUrl,undefined)
  const embed=videoObject(valid(yt))
  assert.equal(embed.embedUrl,'https://www.youtube-nocookie.com/embed/example0001')
  assert.equal(embed.contentUrl,undefined)
})

test('mismatched, unreviewed, stale, future or private video metadata fails before a request',async()=>{
  let requests=0
  const noNetwork=async()=>{requests++}
  for (const patch of [
    {issue_id:'GFH-ADS-087'},{language:'zh'},{publication_rights:false},{english_verified:'true'},
    {duration_seconds:0},{duration_seconds:181},{duration_seconds:91.5},{upload_date:'2026-02-30'},
    {upload_date:'2026-03-11'},{upload_date:'2026-03-17'},{internal_notes:'Private'},
    {title:'Review GFH-ADS-0889'},{description:'广告数据'},{description:'<img src=x>'},
    {title:'Review GFH-ADS-088 GFH-ADS-089'},{public_url:base+'_GFH-ADS-089.mp4'},
    {thumbnail_url:base.replace('public','GFH-ADS-089')+'.jpg'},
    {title:'Review GFH-ADS-088 www.example.org'},{description:'Use sandbox:private'},
    {public_url:'https://cdn.globalfacthub.com.evil.org/GFH-ADS-088_EN.mp4'},
    {public_url:base+'_test.mp4?token=p'},{thumbnail_url:base+'.jpg#private'},
    {thumbnail_url:base.replace('088','087')+'.jpg'},{public_url:base.replace('EN','ZH')+'.mp4'},
    {public_url:'https://ads.globalfacthub.com/../private/GFH-ADS-088_EN.mp4'},
    {public_url:'https://user@cdn.globalfacthub.com/GFH-ADS-088_EN.mp4'},
    {public_url:base.replace('public','auth')+'.mp4'},{public_url:yt.public_url},
    {public_url:'https://127.0.0.1/GFH-ADS-088_EN.mp4'},{public_url:'file:///video.mp4'},
  ]) await assert.rejects(verify({...item,...patch},noNetwork))
  assert.equal(requests,0)
})

test('hosting check accepts declared video and narration tracks with a bounded read and no redirects or credentials',async()=>{
  const calls=[]
  const bytes=movie()
  assert.equal(await verify(item,async(url,opts)=>{
    calls.push(url)
    assert.equal(opts.redirect,'error')
    assert.equal(opts.credentials,'omit')
    assert.ok(opts.signal)
    if (url===item.thumbnail_url) return response(image,'image/jpeg')
    assert.match(opts.headers.Range,/^bytes=0-\d+$/)
    return response(bytes,'video/mp4',206,{'Content-Range':'bytes 0-'+(bytes.length-1)+'/'+bytes.length})
  }),item)
  assert.deepEqual(calls,[item.public_url,item.thumbnail_url])
})

test('missing narration, malformed, redirected, HTML, bad range, length and thumbnail responses stay on hold',async()=>{
  for (const invalid of [
    ()=>response(movie({duration:30}),'video/mp4'),
    ()=>response(movie({narration:false}),'video/mp4'),
    ()=>response(movie({samples:0}),'video/mp4'),
    ()=>response(movie({badOffset:true}),'video/mp4'),
    ()=>response(movie({noTable:true}),'video/mp4'),
    ()=>response(movie({audio:'enca'}),'video/mp4'),
    ()=>response('<html>Login required</html>','video/mp4'),
    ()=>response(movie(),'text/html'),
    ()=>response(movie(),'video/mp4',302),
    ()=>response(movie(),'video/mp4',206,{'Content-Range':'bytes 1-25/26'}),
    ()=>response(movie(),'video/mp4',200,{'Content-Length':'2000'}),
    ()=>response(movie(),'video/mp4',200,{'Content-Disposition':'attachment; filename="report.mp4"'}),
    ()=>response(movie(),'video/mp4',206,{'Content-Range':'bytes 0-'+(movie().length-1)+'/'+movie().length,'Content-Length':'1'}),
    ()=>response(box('ftyp',Buffer.alloc(52)),'video/mp4'),
  ]) await assert.rejects(verify(item,async url=>url===item.public_url?invalid():response(image,'image/jpeg')))
  await assert.rejects(verify(item,async url=>url===item.public_url?response(movie(),'video/mp4'):
    response('<html>Not an image</html>','image/jpeg')),/thumbnail/)
})

test('thumbnail verification checks image data beyond the advertised type and signature',async()=>{
  const verifyPoster=(ext,bytes)=>verify({...item,thumbnail_url:base+'.'+ext},async url=>
    url===item.public_url?response(movie(),'video/mp4'):response(bytes,ext==='jpg'?'image/jpeg':'image/'+ext))
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d494844520000028000000168','hex'),
    Buffer.alloc(13),Buffer.from('IDAT'),Buffer.alloc(110),Buffer.from('0000000049454e44ae426082','hex')])
  const webp=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBPVP8L'),Buffer.alloc(4),
    Buffer.from([0x2f]),Buffer.alloc(127)])
  webp.writeUInt32LE(webp.length-8,4)
  webp.writeUInt32LE(webp.length-20,16)
  await verifyPoster('png',png)
  await verifyPoster('webp',webp)
  await assert.rejects(verifyPoster('png',png.subarray(0,-12)),/thumbnail/)
  await assert.rejects(verifyPoster('webp',webp.subarray(0,-1)),/thumbnail/)
  await assert.rejects(verifyPoster('jpg',Buffer.concat([Buffer.from('ffd8ff','hex'),Buffer.alloc(256),
    Buffer.from('ffd9','hex')])),/thumbnail/)
})

test('YouTube links require matching public metadata in addition to a thumbnail and embed response',async()=>{
  assert.equal(await verify(yt,youtube()),yt)
  for (const stub of [
    {embed:{title:'Another edition'}},{embed:{thumbnail_url:'https://i.ytimg.com/vi/example0002/hqdefault.jpg'}},
    {html:'Please sign in to continue.'},{html:player({playabilityStatus:{status:'LOGIN_REQUIRED'}})},
    {html:player({playabilityStatus:{status:'OK'}})},
    {html:player({playabilityStatus:{status:'OK',playableInEmbed:false}})},
    {html:player({microformat:{playerMicroformatRenderer:{isUnlisted:true,publishDate:yt.upload_date}}})},
    {html:player({videoDetails:{title:yt.title,lengthSeconds:'116',videoId:'example0001'}})},
  ]) await assert.rejects(verify(yt,youtube(stub)))
})
