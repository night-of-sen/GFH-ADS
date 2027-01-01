import React, {useEffect, useRef, useState} from 'react'
import {Globe2, Megaphone, Pause, Play, Maximize2, Minimize2} from 'lucide-react'
import Globe from './Globe'
import {Mark,channelHref} from './ui'
import {byId} from './catalog'

const featured=['google','meta','tiktok'].map(id=>byId.get(id)).filter(Boolean)

export default function AdExhibit(){
  const [world,setWorld]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const [live,setLive]=useState(false)
  const [paused,setPaused]=useState(false)
  const canvas=useRef(null), scene=useRef(null), pointerX=useRef(null)
  const pausedRef=useRef(null)
  useEffect(()=>{
    if(world)return
    const element=canvas.current
    const pref=matchMedia('(prefers-reduced-motion: reduce)')
    let visible=false,unmounted=false,requested=false
    function update(){scene.current?.animate(!document.hidden&&visible&&!pausedRef.current)}
    function preference(event){
      if(event||pausedRef.current==null)pausedRef.current=pref.matches
      setPaused(pausedRef.current)
      update()
    }
    function stop(){
      scene.current?.dispose()
      scene.current=null
      if(!unmounted)setLive(false)
    }
    async function setup(){
      if (!('WebGL2RenderingContext' in window))return
      try {
        const context=element.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
        if(!context||!context.getExtension('EXT_color_buffer_float'))return
        const {mountScene}=await import('./lumiere/scene')
        if(unmounted||context.isContextLost())return
        scene.current=mountScene(element,context)
        setLive(true)
        update()
      } catch {stop()}
    }
    function loss(e){e.preventDefault();stop()}
    const watch=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting
      if(visible&&!requested){requested=true;setup()}
      update()
    })
    watch.observe(element)
    document.addEventListener('visibilitychange',update)
    pref.addEventListener('change',preference)
    element.addEventListener('webglcontextlost',loss)
    element.addEventListener('webglcontextrestored',setup)
    preference()
    return ()=>{
      unmounted=true
      watch.disconnect()
      document.removeEventListener('visibilitychange',update)
      pref.removeEventListener('change',preference)
      element.removeEventListener('webglcontextlost',loss)
      element.removeEventListener('webglcontextrestored',setup)
      stop()
    }
  },[world])
  useEffect(()=>{scene.current?.expand(expanded)},[live,expanded])
  return (
    <div className="ad-exhibit">
      {world?<Globe/>:<div className="ad-sculpture">
        <img className="ad-poster" src="/lumiere/ads.webp" alt={live?'':'Global Ads megaphone in a glass ring'} width="720" height="720" fetchPriority="high"/>
        <canvas ref={canvas} data-live={live||undefined} aria-hidden={!live} tabIndex={live?0:undefined} role="img"
          aria-label="3D megaphone. Drag horizontally or use the left and right arrows to rotate."
          onPointerDown={e=>{
            if(!live||!e.isPrimary||e.button!==0)return
            pointerX.current=e.clientX
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId))return
            scene.current?.rotate((e.clientX-pointerX.current)*.014)
            pointerX.current=e.clientX
          }}
          onKeyDown={e=>{
            if(['ArrowLeft','ArrowRight'].includes(e.key)){
              e.preventDefault()
              scene.current?.rotate(e.key==='ArrowLeft'?-.32:.32)
            }
          }}
        />
      </div>}
      {featured.map(item=><a key={item.id} className={'ad-channel ad-'+item.id} href={channelHref(item)} aria-label={'Explore '+item.name}>
        <Mark item={item}/><span>{item.name}</span>
      </a>)}
      <div className="art-actions" role="group" aria-label="Display controls">
        <button type="button" aria-label={world?'Show ad sculpture':'Show market globe'} title={world?'Show ad sculpture':'Show market globe'} onClick={()=>{setWorld(!world);setLive(false);setExpanded(false)}}>
          {world?<Megaphone/>:<Globe2/>}
        </button>
        {live&&!world&&<>
          <button type="button" title={expanded?'Fold sculpture':'Unfold sculpture'} aria-label={expanded?'Fold sculpture':'Unfold sculpture'} onClick={()=>setExpanded(!expanded)}>
            {expanded?<Minimize2/>:<Maximize2/>}
          </button>
          <button type="button" title={paused?'Play motion':'Pause motion'} aria-label={paused?'Play motion':'Pause motion'} onClick={()=>{
            pausedRef.current=!paused
            setPaused(!paused)
            scene.current?.animate(paused)
          }}>
            {paused?<Play/>:<Pause/>}
          </button>
        </>}
      </div>
    </div>
  )
}
