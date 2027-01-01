// English editions can arrive later than the report. Never infer a video
// from a draft attachment, a Chinese edition or the article date.
const fields=[
  'issue_id','language','title','description','public_url','thumbnail_url',
  'upload_date','duration_seconds','english_verified','publication_rights',
]
const youtube=/^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/
const asset=/^https:\/\/(?:ads|cdn)\.globalfacthub\.com\/(?:[A-Za-z0-9_-]+\/)*([A-Za-z0-9_-]+)\.(mp4|jpg|png|webp)$/
const date=day=>typeof day==='string' && /^20\d\d-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day
const text=(s,max)=>typeof s==='string' && s.trim()===s && s.length<=max && /[a-z]/i.test(s) &&
  !/[^ \p{Script=Latin}\p{M}\p{P}\p{N}\p{Sc}+%=]|[<>]|(?:https?|data|javascript|file|sandbox|mailto):|www\.|@|(?:api[_-]?key|access[_-]?token|password)\s*[:=]/iu.test(s)

export function youtubeId(url) {
  return typeof url==='string' ? youtube.exec(url)?.[1] : undefined
}

// An approval for one edition cannot also identify another edition.
const exactIssue=(s,id)=>s.match(/GFH-ADS-\d+/gi)?.every(token=>token===id)

export function validateVideo(v,issue,today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)) {
  if (!v || Object.getPrototypeOf(v)!==Object.prototype || Object.keys(v).length!==fields.length ||
      !fields.every(k=>Object.hasOwn(v,k))) throw Error('Invalid English video fields.')
  if (typeof v.issue_id!=='string' || !/^GFH-ADS-(?!000$)(?:\d{3}|[1-9]\d{3,7})$/.test(v.issue_id) ||
      v.issue_id!==issue?.issue_id) throw Error('The video must belong to its report.')
  if (v.language!=='en' || v.english_verified!==true || v.publication_rights!==true)
    throw Error('Confirm the public English edition and publication rights before submission.')
  if (!date(v.upload_date) || !date(issue.report_date) || !date(today) ||
      v.upload_date<issue.report_date || v.upload_date>today) throw Error('Check the video publication date.')
  if (!Number.isInteger(v.duration_seconds) || v.duration_seconds<1 || v.duration_seconds>180)
    throw Error('Use the measured video duration in seconds, up to three minutes.')
  if (!text(v.title,140) || !v.title.split(/[^a-z0-9-]+/i).includes(v.issue_id) ||
      !exactIssue(v.title,v.issue_id) || !text(v.description,500))
    throw Error('Use an English title containing the exact issue ID and a plain English description.')

  const id=youtubeId(v.public_url)
  if (id) {
    if (v.thumbnail_url!=='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg')
      throw Error('The YouTube thumbnail must match the video ID.')
  } else {
    for (const [url,types] of [[v.public_url,['mp4']],[v.thumbnail_url,['jpg','png','webp']]]) {
      const path=typeof url==='string' && url.length<=480 && asset.exec(url)
      if (!path || !types.includes(path[2]) || !exactIssue(url,v.issue_id) ||
          !new RegExp('(?:^|[_-])'+v.issue_id+'(?:$|[_-])').test(path[1]) ||
          !/(?:^|[_-])EN(?:$|[_-])/.test(path[1]) || /\/(?:private|auth|token|login|drafts?|api|account)\//i.test(url))
        throw Error('Use a permanent public video and thumbnail with the exact issue ID and EN in both filenames.')
    }
  }
  return v
}

export function videoObject(video) {
  if (!video) return null
  const id=youtubeId(video.public_url)
  return {
    '@context':'https://schema.org','@type':'VideoObject',inLanguage:'en',
    name:video.title,description:video.description,thumbnailUrl:video.thumbnail_url,
    uploadDate:video.upload_date,duration:'PT'+video.duration_seconds+'S',
    ...(id ? {embedUrl:'https://www.youtube-nocookie.com/embed/'+id} : {contentUrl:video.public_url}),
  }
}
