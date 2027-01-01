import React, { useState } from 'react'
import { ArrowUpRight, PlayCircle } from 'lucide-react'
import { dateLabel } from './dailyFormat.js'
import { videoObject } from './dailyVideo.js'
import './dailyVideo.css'

// Use a local placeholder until the reader asks to load media. The external
// link also works with JavaScript disabled or when embedding is blocked.
export default function DailyVideo({video}) {
  const [loaded,setLoaded]=useState('')
  if (!video) return null
  const {title,description,public_url:url,upload_date:published,duration_seconds:seconds}=video
  const {embedUrl}=videoObject(video)
  return <section className="daily-video" aria-label="English video report">
    <p className="dv-kicker">English video · <time dateTime={published}>{dateLabel(published)}</time>
      {' · '}{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p>
    <h2>{title}</h2>
    <p>{description}</p>
    {loaded===url && (embedUrl ?
      <iframe src={embedUrl} title={title} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture"/> :
      <video aria-label={title} controls playsInline preload="metadata" src={url} poster={video.thumbnail_url}/>)}
    <div className="dv-actions">
      {loaded!==url && <button type="button" onClick={()=>setLoaded(url)}>
        <PlayCircle aria-hidden="true" size={19}/>{embedUrl?'Load YouTube player':'Load video'}
      </button>}
      <a href={url} target="_blank" rel="noreferrer">
        {embedUrl?'Watch on YouTube':'Open English video'} <ArrowUpRight aria-hidden="true" size={15}/>
      </a>
    </div>
  </section>
}
