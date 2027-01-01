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
      response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()===mime,
    'The video resource is unavailable, redirected or has the wrong media type.')
    let total=Number(response.headers.get('content-length'))
    if (response.status===206) {
      const parts=/^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range'))
      requireValue(parts && Number(parts[1])+1===Math.min(limit,Number(parts[2])),
        'The media server returned a partial or inconsistent video range.')
      total=Number(parts[2])
    }
    if (partial) requireValue(Number.isSafeInteger(total) && total>0,'Missing movie size.')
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
  requireValue(root[0]?.type==='ftyp' && root[0].end>=16 &&
    root.some(b=>b.type==='mdat' && b.end>b.start) && movie && movie.end<=data.length,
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
  const tracks=parts.filter(b=>b.type==='trak').map(track=>{
    const media=boxes(track.start,track.end).find(b=>b.type==='mdia')
    const handler=media && boxes(media.start,media.end).find(b=>b.type==='hdlr')
    if (handler && handler.start+12<=handler.end)
      return data.toString('latin1',handler.start+8,handler.start+12)
  })
  requireValue(tracks.includes('vide') && tracks.includes('soun'),'The MP4 needs video and narration tracks.')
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
  requireValue(player.playabilityStatus?.status==='OK' && player.playabilityStatus.playableInEmbed!==false &&
    info?.videoId===id && !info.isPrivate && !info.isLiveContent && meta?.isUnlisted===false &&
    info.title===v.title && Number(info.lengthSeconds)===v.duration_seconds &&
    typeof date==='string' && date.slice(0,10)===v.upload_date,'Verify public YouTube status, identity, date and duration.')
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
  const image=thumb.data
  const valid=ext==='jpg'?image.subarray(0,3).toString('hex')==='ffd8ff' && image.subarray(-2).toString('hex')==='ffd9':
    ext==='png'?image.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && image.toString('latin1',12,16)==='IHDR':
      image.toString('latin1',0,4)==='RIFF' && image.toString('latin1',8,12)==='WEBP'
  requireValue(image.length>=128 && valid,'The thumbnail does not match its image type.')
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
