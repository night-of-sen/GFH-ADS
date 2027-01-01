import React, { useState } from 'react'
import { ArrowUpRight, PlayCircle } from 'lucide-react'
import { dateLabel } from './dailyFormat.js'
import { videoObject } from './dailyVideo.js'
import './dailyVideo.css'

// Use a local placeholder until the reader asks to load media. The external
// link also works with JavaScript disabled or when embedding is blocked.
export default function DailyVideo({video}) {
  const [player,setPlayer]=useState(null)
  if (!video) return null
  const {title,description,public_url:url,upload_date:published,duration_seconds:seconds}=video
  const {embedUrl}=videoObject(video)
  const loaded=player?.url===url && !player.failed
  const failed=player?.url===url && player.failed
  function onError() {
    setPlayer(current=>current?.url===url?{url,failed:true}:current)
  }
  return <section className="daily-video" aria-label="English video report">
    <p className="dv-kicker">English video · <time dateTime={published}>{dateLabel(published)}</time>
      {' · '}{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p>
    <h2>{title}</h2>
    <p>{description}</p>
    {loaded && (embedUrl ?
      <iframe key={player.attempt} src={embedUrl} title={title} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture"/> :
      <video aria-label={title} controls playsInline preload="metadata" onError={onError} src={url} poster={video.thumbnail_url}/>)}
    <div role="status" aria-live="polite">
      {failed && <p className="dv-help">The player could not load. Try again, open the video directly or read the findings below.</p>}
      {loaded && embedUrl && <p className="dv-help">If playback is blocked, watch on YouTube or read the findings below.</p>}
    </div>
    <div className="dv-actions">
      {(!loaded || embedUrl) && <button type="button" onClick={()=>setPlayer({url,failed:false,attempt:(player?.attempt||0)+1})}>
        <PlayCircle aria-hidden="true" size={19}/>{loaded?'Reload player':failed?'Try again':embedUrl?'Load YouTube player':'Load video'}
      </button>}
      <a href={url} target="_blank" rel="noreferrer">
        {embedUrl?'Watch on YouTube':'Open English video'} <ArrowUpRight aria-hidden="true" size={15}/>
      </a>
    </div>
  </section>
}
