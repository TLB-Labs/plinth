const https=/^https:\/\/([a-z\d.-]+)(\/[\w./@-]+)(?:[?#][^\s<>"'\\]*)?$/i

// Always rebuild both links from known identifiers. Never copy player flags from a pasted URL.
export function provider(value:unknown) {
  if(typeof value!=='string' || value.length>4096) return
  const parts=https.exec(value.trim())
  if(!parts) return
  const host=parts[1].toLowerCase(), path=parts[2].replace(/\/$/,'')
  if(['youtube.com','www.youtube.com','m.youtube.com','youtu.be','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host)) {
    let id
    if(host==='youtu.be') id=path.slice(1)
    else if(path==='/watch' && !host.endsWith('youtube-nocookie.com')) {
      const values=new URL(value).searchParams.getAll('v')
      if(values.length===1) id=values[0]
    } else id=path.match(/^\/(?:embed|live|shorts)\/([\w-]+)$/)?.[1]
    if(id && /^[\w-]{11}$/.test(id)) return {name:'YouTube',source:'https://www.youtube.com/watch?v='+id,
      frame:'https://www.youtube-nocookie.com/embed/'+id}
  }
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)) {
    const id=path.match(host==='player.vimeo.com'?/^\/video\/([1-9]\d{0,14})$/:/^\/([1-9]\d{0,14})$/)?.[1]
    if(id) return {name:'Vimeo',source:'https://vimeo.com/'+id,frame:'https://player.vimeo.com/video/'+id}
  }
  if(['ted.com','www.ted.com','embed.ted.com'].includes(host) && /^\/talks\/[a-z0-9][a-z0-9_-]{0,249}$/.test(path)) {
    return {name:'TED',source:'https://www.ted.com'+path,frame:'https://embed.ted.com'+path}
  }
  if(host==='videopress.com') {
    const id=path.match(/^\/(?:v|embed)\/([a-zA-Z0-9]{8})$/)?.[1]
    if(id) return {name:'VideoPress',source:'https://videopress.com/v/'+id,frame:'https://videopress.com/embed/'+id}
  }
  if(host==='www.tiktok.com' || host==='tiktok.com') {
    const id=path.match(/^\/(?:@[\w.]{0,23}\w\/video|player\/v1)\/([1-9]\d{18})$/)?.[1]
    if(id) return {name:'TikTok',source:'https://www.tiktok.com'+path,frame:'https://www.tiktok.com/player/v1/'+id,portrait:true}
  }
  // Dailymotion requires both the configured Player ID and the video ID.
  if(host==='geo.dailymotion.com' && /^\/player\/x[a-z0-9]{3,10}\.html$/.test(path)) {
    const videos=new URL(value).searchParams.getAll('video')
    if(videos.length===1 && /^x[a-z0-9]{4,10}$/.test(videos[0])) {
      const frame='https://geo.dailymotion.com'+path+'?video='+videos[0]
      return {name:'Dailymotion',source:frame,frame}
    }
  }
  if(host==='mixcloud.com' || host==='www.mixcloud.com') {
    let show=path
    if(path==='/widget/iframe') {
      const feeds=new URL(value).searchParams.getAll('feed')
      if(feeds.length!==1) return
      show=feeds[0].replace(/^https:\/\/(?:www\.)?mixcloud\.com\//,'/').replace(/\/$/,'')
    }
    if(/^\/(?!widget\/|categories\/|tag\/)[\w-]{1,100}\/[\w-]{1,250}$/.test(show)) {
      return {name:'Mixcloud',source:'https://www.mixcloud.com'+show+'/',
        frame:'https://www.mixcloud.com/widget/iframe/?feed='+encodeURIComponent(show+'/'),audio:'compact'}
    }
  }
  if(host==='open.spotify.com') {
    const item=path.match(/^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?((track|album|playlist|artist|show|episode)\/[a-zA-Z0-9]{22})$/)
    if(item) return {name:'Spotify',source:'https://open.spotify.com/'+item[1],frame:'https://open.spotify.com/embed/'+item[1],
      audio:['track','episode'].includes(item[2])?'compact':'collection'}
  }
  if(host==='w.soundcloud.com' && path==='/player') {
    const sources=new URL(value).searchParams.getAll('url')
    if(sources.length===1 && /^https:\/\/(?:api\.)?soundcloud\.com\//.test(sources[0])) return provider(sources[0])
  }
  if((['soundcloud.com','www.soundcloud.com'].includes(host) && /^\/[\w-]{1,100}\/(?:sets\/)?[\w-]{1,200}$/.test(path)) ||
    (host==='api.soundcloud.com' && /^\/(tracks|playlists)\/[1-9]\d{0,15}$/.test(path))) {
    const source='https://'+host.replace(/^www\./,'')+path
    return {name:'SoundCloud',source,frame:'https://w.soundcloud.com/player/?url='+encodeURIComponent(source),
      audio:/\/sets\/|^\/playlists\//.test(path)?'collection':'compact'}
  }
}

export function loadEmbed(button:HTMLElement) {
  const item=provider(button?.dataset?.embedLoad)
  if(!item || !button.isConnected || !button.matches('button.embed-face[data-embed-load]')) return
  const frame=document.createElement('iframe')
  frame.title=button.dataset.embedTitle || item.name
  frame.referrerPolicy='strict-origin-when-cross-origin'
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation')
  frame.allow="autoplay 'none'; encrypted-media; fullscreen"
  frame.src=item.frame
  button.replaceWith(frame)
  frame.focus()
}
