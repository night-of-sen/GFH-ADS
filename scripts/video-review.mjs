import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { validateVideo, youtubeId } from '../src/dailyVideo.js'
import { extractIssue } from './daily-intake.mjs'

const requireValue=(ok,message)=>{ if (!ok) throw Error(message) }
const maxHeader=2*1024*1024

// Only called with a validated permanent URL or a fixed YouTube path. Block
// redirects, cookies and authorization. Do not load a full movie into memory.
async function inspect(fetchImpl,url,mime,limit,partial=false) {
  const response=await fetchImpl(url,{
    redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000),
    headers:partial?{Range:'bytes=0-'+(limit-1),'Accept-Encoding':'identity'}:{},
  })
  const reader=response.body?.getReader()
  try {
    requireValue(reader && !response.redirected && (!response.url || response.url===url) &&
      (response.status===200 || (partial && response.status===206)) &&
      !/^\s*attachment\b/i.test(response.headers.get('content-disposition')) &&
      response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()===mime,
    'The video resource is unavailable, redirected or has the wrong media type.')
    let total=Number(response.headers.get('content-length'))
    if (response.status===206) {
      const parts=/^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range'))
      requireValue(parts && Number(parts[1])+1===Math.min(limit,Number(parts[2])) &&
        (!response.headers.has('content-length') || total===Number(parts[1])+1),
        'The media server returned a partial or inconsistent video range.')
      total=Number(parts[2])
    }
    if (partial) requireValue(Number.isSafeInteger(total) && total>0 &&
      (response.headers.get('content-encoding') || 'identity').toLowerCase()==='identity',
    'The original movie bytes and file size are required.')
    const chunks=[]
    let length=0
    while (true) {
      const {done,value}=await reader.read()
      if (done) break
      if (partial && length+value.length>=limit) {
        chunks.push(value.subarray(0,limit-length))
        break
      }
      length+=value.length
      requireValue(length<=limit,'The metadata exceeds the verification size limit.')
      chunks.push(value)
    }
    const data=Buffer.concat(chunks)
    if (partial) requireValue(data.length===Math.min(total,limit),'Truncated movie response.')
    return {data,total}
  } finally {
    await reader?.cancel().catch(()=>{})
  }
}

// Require both tracks and a matching duration from an MP4 prepared for
// progressive playback. Leave files with a trailing movie index on hold.
function checkMovie({data,total},seconds) {
  function boxes(from,to) {
    const result=[]
    let pos=from
    while (pos<to) {
      requireValue(pos+8<=data.length && result.length<4096,'Video metadata is incomplete.')
      const size=data.readUInt32BE(pos)
      const type=data.toString('latin1',pos+4,pos+8)
      requireValue(size>=8 && pos+size<=to,'Invalid video box.')
      result.push({type,start:pos+8,end:pos+size})
      pos+=size
      if (type==='mdat') break
    }
    return result
  }
  const root=boxes(0,total)
  const movie=root.find(b=>b.type==='moov')
  const payload=root.find(b=>b.type==='mdat')
  requireValue(root[0]?.type==='ftyp' && root[0].end>=16 &&
    payload && payload.end>payload.start && movie && movie.end<=data.length,
  'Expected a streaming MP4 with the movie index at the front.')
  const parts=boxes(movie.start,movie.end)
  const meta=parts.find(b=>b.type==='mvhd')
  requireValue(meta && data[meta.start]<=1,'Missing movie header.')
  const version=data[meta.start]
  const scale=meta.start+(version?20:12)
  requireValue(scale+(version?12:8)<=meta.end,'Truncated movie header.')
  const units=version?Number(data.readBigUInt64BE(scale+4)):data.readUInt32BE(scale+4)
  const actual=units/data.readUInt32BE(scale)
  requireValue(actual>0 && Math.round(actual)===seconds,'Movie duration does not match the review.')
  // A handler alone is insufficient. Both tracks must describe real samples
  // and point into the media payload. This is a bounded check, not a decoder.
  const child=(parent,type)=>parent && boxes(parent.start,parent.end).find(b=>b.type===type)
  const tracks=new Map()
  for (const track of parts.filter(b=>b.type==='trak')) {
    const media=child(track,'mdia')
    const handler=child(media,'hdlr')
    if (!handler || handler.start+12>handler.end) continue
    const kind=data.toString('latin1',handler.start+8,handler.start+12)
    if (!['vide','soun'].includes(kind)) continue
    const table=child(child(media,'minf'),'stbl')
    const sizes=child(table,'stsz')
    const offsets=child(table,'stco') || child(table,'co64')
    const descriptions=child(table,'stsd')
    requireValue(sizes && sizes.start+12<=sizes.end && offsets && offsets.start+8<=offsets.end &&
      descriptions && descriptions.start+16<=descriptions.end && data.readUInt32BE(descriptions.start+4)>0,
    'The MP4 needs complete audio and video sample tables.')
    const codec=boxes(descriptions.start+8,descriptions.end)[0].type
    requireValue(kind==='vide'?['avc1','avc3','hvc1','hev1','av01','vp09'].includes(codec):
      ['mp4a','Opus','ac-3','ec-3'].includes(codec),'Unrecognized or encrypted MP4 track. Prefer H.264 and AAC.')
    const fixed=data.readUInt32BE(sizes.start+4)
    const count=data.readUInt32BE(sizes.start+8)
    const step=offsets.type==='stco'?4:8
    const chunks=data.readUInt32BE(offsets.start+4)
    requireValue(chunks>0 && chunks<=count && offsets.start+8+step*chunks===offsets.end &&
      sizes.start+12+(fixed?0:4*count)===sizes.end,'The MP4 sample count or chunk table is inconsistent.')
    const size=fixed || data.readUInt32BE(sizes.start+12)
    const start=step===4?data.readUInt32BE(offsets.start+8):Number(data.readBigUInt64BE(offsets.start+8))
    requireValue(size>0 && start>=payload.start && start+size<=payload.end,
      'The first MP4 sample is empty or outside the media payload.')
    tracks.set(kind,start)
  }
  requireValue(tracks.has('vide') && tracks.has('soun') && tracks.get('vide')!==tracks.get('soun'),
    'The MP4 needs distinct video and narration tracks.')
}

// A successful watch-page response can be a sign-in prompt, consent wall or
// unlisted video. Read metadata only. Never evaluate scripts or follow links.
function checkPlayer(page,id,v) {
  const raw=page.match(/(?:var\s+)?ytInitialPlayerResponse\s*=\s*(\{.*?\})\s*;\s*(?:<\/script>|var\s)/s)?.[1]
  requireValue(raw,'No public YouTube player metadata. Hold the attachment for review.')
  const player=JSON.parse(raw)
  const info=player.videoDetails
  const meta=player.microformat?.playerMicroformatRenderer
  const date=meta?.publishDate ?? meta?.uploadDate
  requireValue(player.playabilityStatus?.status==='OK' && player.playabilityStatus.playableInEmbed===true &&
    info?.videoId===id && !info.isPrivate && !info.isLiveContent && meta?.isUnlisted===false &&
    info.title===v.title && Number(info.lengthSeconds)===v.duration_seconds &&
    typeof date==='string' && date.slice(0,10)===v.upload_date,'Verify public YouTube status, identity, date and duration.')
}

// Reject a login page, a renamed file or a header-only placeholder even when
// the server advertises the requested MIME type.
function isPoster(image,ext) {
  if (image.length<128) return false
  const tag=offset=>image.toString('latin1',offset,offset+4)
  const dimensions=(w,h)=>w>0 && h>0 && w*h<=64*1024*1024
  if (ext==='jpg') {
    if (image.readUInt16BE(0)!==0xffd8 || image.readUInt16BE(image.length-2)!==0xffd9) return false
    let frame=false,pos=2
    while (pos+4<image.length && image[pos]===0xff) {
      const code=image[pos+1]
      const size=image.readUInt16BE(pos+2)
      if (size<2 || pos+2+size>image.length-2) return false
      if ([0xc0,0xc1,0xc2].includes(code) && size>=8)
        frame=dimensions(image.readUInt16BE(pos+5),image.readUInt16BE(pos+7))
      if (code===0xda) return frame && size>=6 && pos+2+size<image.length-2
      pos+=2+size
    }
    return false
  }
  if (ext==='png') return image.subarray(0,8).toString('hex')==='89504e470d0a1a0a' &&
    image.readUInt32BE(8)===13 && tag(12)==='IHDR' && dimensions(image.readUInt32BE(16),image.readUInt32BE(20)) &&
    image.indexOf('IDAT',33)>=0 && image.subarray(-12).toString('hex')==='0000000049454e44ae426082'
  if (tag(0)!=='RIFF' || tag(8)!=='WEBP' || image.readUInt32LE(4)+8!==image.length) return false
  for (let pos=12;pos+8<=image.length;) {
    const size=image.readUInt32LE(pos+4)
    if (pos+8+size>image.length) return false
    if (tag(pos)==='VP8 ') return size>10 && image.readUIntBE(pos+11,3)===0x9d012a &&
      dimensions(image.readUInt16LE(pos+14)&0x3fff,image.readUInt16LE(pos+16)&0x3fff)
    if (tag(pos)==='VP8L') return size>5 && image[pos+8]===0x2f
    pos+=8+size+(size%2)
  }
  return false
}

export async function verifyPublicVideo(video,issue,{fetchImpl=fetch,today}={}) {
  const v=validateVideo(video,issue,today)
  const id=youtubeId(v.public_url)
  if (id) {
    const endpoint='https://www.youtube.com/oembed?url='+encodeURIComponent(v.public_url)+'&format=json'
    const info=JSON.parse((await inspect(fetchImpl,endpoint,'application/json',32768)).data.toString())
    requireValue(info.type==='video' && info.provider_name==='YouTube' && info.title===v.title &&
      info.thumbnail_url===v.thumbnail_url,'YouTube metadata does not identify this edition.')
    const page=await inspect(fetchImpl,v.public_url,'text/html',6*1024*1024)
    checkPlayer(page.data.toString(),id,v)
  } else {
    checkMovie(await inspect(fetchImpl,v.public_url,'video/mp4',maxHeader,true),v.duration_seconds)
  }
  const ext=v.thumbnail_url.split('.').at(-1)
  const thumb=await inspect(fetchImpl,v.thumbnail_url,ext==='jpg'?'image/jpeg':'image/'+ext,4*1024*1024)
  requireValue(isPoster(thumb.data,ext),'The thumbnail is incomplete or does not match its image type.')
  return v
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [path,report,...more]=process.argv.slice(2)
    requireValue(path && !more.length,'Use node scripts/video-review.mjs <video.json> [report.json]')
    const video=extractIssue(readFileSync(path,'utf8'))
    requireValue(typeof video.issue_id==='string' && /^GFH-ADS-\d{3,8}$/.test(video.issue_id),'Invalid issue ID.')
    const source=report || new URL('../content/daily/'+video.issue_id+'.json',import.meta.url)
    const issue=extractIssue(readFileSync(source,'utf8'))
    await verifyPublicVideo(video,issue)
    console.log('Verified public media for '+video.issue_id+'. Editorial approval covers language and rights.')
  } catch {
    console.error('English media verification failed. Hold the attachment and keep the written edition.')
    process.exitCode=1
  }
}
