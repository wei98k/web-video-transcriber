const sites={
  'www.xiaohongshu.com':{
    accepts:({pathname})=>/^\/(?:explore|discovery\/item)\/[a-f0-9]{24}\/?$/i.test(pathname),
    player:'.note-container,#noteContainer,.note-detail-mask,.player-container,.xgplayer,xg-player',
    captions:'xg-text-track,.subtitle-item-text,.video-subtitle,.xgplayer-subtitle',
    live:'.live-badge,.live-player',
    detail:'.note-container,#noteContainer,.note-detail-mask,.player-container'
  },
  'www.tiktok.com':{
    accepts:({pathname})=>/^\/@[\w.-]+\/video\/\d+\/?$/.test(pathname),
    player:'[data-e2e="browse-video"],[data-e2e="feed-video"],[class*="DivVideoContainer"],.xgplayer',
    captions:'[data-e2e="video-subtitle"],[data-e2e="video-caption"],[class*="DivSubtitle"],xg-text-track',
    live:'[data-e2e="live-badge"],[data-e2e="live-player"]'
  },
  'www.youtube.com':{
    accepts:({pathname,searchParams})=>pathname==='/watch'
      ? /^[\w-]{11}$/.test(searchParams.get('v'))
      : /^\/shorts\/[\w-]{11}\/?$/.test(pathname),
    player:'#movie_player,.html5-video-player',
    captions:'.ytp-caption-segment',
    live:'.ytp-live,.ytp-live-badge',
    tabOnly:true
  }
}
const site=sites[location.hostname]
function videoPage(){
  const u=new URL(location.href)
  if(u.protocol!=='https:' || u.port) return false
  if(site) return site.accepts(u)
  if(u.hostname==='www.bilibili.com') return /^\/video\/(BV\w+|av\d+)\/?$/.test(u.pathname)
  return u.hostname==='www.douyin.com' &&
    (/^\/video\/\d+\/?$/.test(u.pathname) || /^\d+$/.test(u.searchParams.get('modal_id')))
}

function visibleArea(v){
  const r=v.getBoundingClientRect()
  return (Math.min(innerWidth,r.right)-Math.max(0,r.left))*
    (Math.min(innerHeight,r.bottom)-Math.max(0,r.top))
}
