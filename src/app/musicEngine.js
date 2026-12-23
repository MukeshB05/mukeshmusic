let _mm4uInitialized = false;
let _mm4uBridge = null;

export function initMusicEngine(cb = {}) {
  if (_mm4uInitialized) return _mm4uBridge;
  _mm4uInitialized = true;

  function openAdminPanel() {
    closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel();
    cb.onOpenAdmin?.();
  }
  function closeAdminPanel() {
    cb.onCloseAdmin?.();
  }

const API_BASE = "https://dreamly5api-three.vercel.app/api/".replace(/\/+$/,'');
const PAGE_SIZE = 40;
const LOGO = 'https://i.ibb.co/FbWXTx0t/Mukesh-Music4-U.jpg';
const OFFLINE_LOGO = '/image/icon-512.png';
const OFF_WIFI_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>';
const OFF_CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
let results_objects = {}, lastSearch = '', page_index = 1, currentPlaylist = [], currentTrackIndex = -1;
let isPlaying = false, shuffle = false, repeatMode = 0, seeking = false, workingEndpoint = 0, extrasToken = 0, searchToken = 0, lists = {album:[],sugg:[]};
let viewLiked = false, downloading = false;
const $ = id => document.getElementById(id);
const audio = $('player'), grid = $('saavn-results'), loadMoreBtn = $('loadmore');

/* ---------- helpers ---------- */
function decode(s){
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return String(s??'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,e)=>{
    const k=e.toLowerCase();
    if(k in named) return named[k];
    if(k[0]==='#'){
      const code=k[1]==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);
      if(Number.isFinite(code)&&code>=0&&code<=0x10ffff) return String.fromCodePoint(code);
    }
    return m;
  });
}
function esc(s){ return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function safeUrl(u){
  if(typeof u!=='string') return '';
  const s=u.trim().replace(/^http:\/\//i,'https://');
  if(!s) return '';
  try{
    const parsed=new URL(s);
    return parsed.protocol==='https:'?parsed.href:'';
  }catch(e){ return ''; }
}
function pickLink(arr,i){
  let out='';
  if(typeof arr==='string') out=arr;
  else if(Array.isArray(arr)&&arr.length){ const it=arr[Math.min(Math.max(i,0),arr.length-1)]; out=(it&&(it.link||it.url))||''; }
  return safeUrl(out);
}
function currentPosSec(){
  return (spCur&&spState)?(spState.position+(spState.paused?0:Date.now()-spState.at))/1000:audio.currentTime;
}
/* ---------- in-page modal dialogs (iframe-safe replacement for alert/confirm/prompt) ---------- */
let mmModalResolve=null;
function mmOpenModal(opts){
  return new Promise(resolve=>{
    if(mmModalResolve){ mmModalResolve(opts.mode==='confirm'?false:null); mmModalResolve=null; }
    const ov=$('mm-modal-ov'), msg=$('mm-modal-msg'), inp=$('mm-modal-in'), ok=$('mm-modal-ok'), cancel=$('mm-modal-cancel');
    msg.textContent=String(opts.message||'');
    inp.style.display=opts.mode==='prompt'?'block':'none';
    inp.value=opts.mode==='prompt'?String(opts.defaultValue||''):'';
    cancel.style.display=opts.mode==='alert'?'none':'inline-block';
    ok.textContent=opts.okText||'OK';
    ov.classList.add('open');
    mmModalResolve=resolve;
    setTimeout(()=>{(opts.mode==='prompt'?inp:ok).focus();},0);
  });
}
function mmCloseModal(result){
  const ov=$('mm-modal-ov'); ov.classList.remove('open');
  if(mmModalResolve){ const r=mmModalResolve; mmModalResolve=null; r(result); }
}
const uiAlert=message=>mmOpenModal({mode:'alert',message});
const uiConfirm=message=>mmOpenModal({mode:'confirm',message,okText:'Confirm'});
const uiPrompt=(message,defaultValue)=>mmOpenModal({mode:'prompt',message,defaultValue,okText:'Save'});
$('mm-modal-ok').addEventListener('click',()=>{
  const isPrompt=$('mm-modal-in').style.display!=='none';
  mmCloseModal(isPrompt?$('mm-modal-in').value:true);
});
$('mm-modal-cancel').addEventListener('click',()=>{
  const isPrompt=$('mm-modal-in').style.display!=='none';
  mmCloseModal(isPrompt?null:false);
});
$('mm-modal-ov').addEventListener('click',e=>{
  if(e.target===$('mm-modal-ov')){
    const isCancelVisible=$('mm-modal-cancel').style.display!=='none';
    const isPrompt=$('mm-modal-in').style.display!=='none';
    mmCloseModal(isCancelVisible?(isPrompt?null:false):true);
  }
});
$('mm-modal-in').addEventListener('keydown',e=>{
  if(e.key==='Enter'){ e.preventDefault(); $('mm-modal-ok').click(); }
});
const bitrateIndex = () => parseInt($('saavn-bitrate').value,10);
function normalize(t){
  if(!t||typeof t!=='object') return null;
  const rawArtists=t.primaryArtists || (t.artists&&t.artists.primary) || t.artist || '';
  const artists=Array.isArray(rawArtists)?rawArtists.map(a=>typeof a==='string'?a:(a&&a.name)||'').filter(Boolean).join(', '):(rawArtists&&typeof rawArtists==='object'?rawArtists.name||'':rawArtists);
  const album = typeof t.album==='string' ? t.album : (t.album&&t.album.name)||'';
  return {...t, name:decode(t.name||t.title||'Unknown'), primaryArtists:decode(artists), album:decode(album), copyright:decode(t.copyright||t.label||''), duration:Number(t.duration)||0, year:t.year||''};
}
/* FORMAT TIME */
function formatTime(sec){ sec=Math.floor(isFinite(sec)?sec:0); return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }
function showLoader(){ grid.innerHTML='<div class="col-span-full text-center"><span class="loader"></span></div>'; }
function showError(m){ grid.innerHTML='<div class="col-span-full text-center text-red-500">'+esc(m)+'</div>'; }
const icon = (el,cls) => el.querySelector('i').className = cls;
let toastT;
function toast(m){ const t=$('toast'); t.textContent=m; t.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),2000); }
function syncScroll(){
  const lock=$('full-player').classList.contains('open')||$('pl-panel').classList.contains('open')||$('tv-panel').classList.contains('open')||$('spotify-panel').classList.contains('open')||Boolean($('admin-panel')?.classList.contains('open'));
  document.body.style.overflow=lock?'hidden':'';
}

/* ---------- API ---------- */
function pickResults(d){
  const c=[d&&d.data&&d.data.results, d&&d.data&&d.data.songs&&d.data.songs.results, d&&d.data&&d.data.songs, d&&d.data, d&&d.results, d&&d.songs, d];
  for(const x of c) if(Array.isArray(x)) return x;
  return [];
}
function endpoints(q,limit,page){
  const e=encodeURIComponent(q);
  return [`${API_BASE}/search/songs?query=${e}&limit=${limit}&page=${page}`,`${API_BASE}/search/songs?q=${e}&limit=${limit}&page=${page}`,
          `${API_BASE}/search?query=${e}&limit=${limit}&page=${page}`,`${API_BASE}/search?q=${e}&limit=${limit}&page=${page}`];
}
async function fetchSearch(q,limit,page){
  const list=endpoints(q,limit,page), order=[workingEndpoint,...list.keys()].filter((v,i,a)=>a.indexOf(v)===i), errs=[];
  for(const i of order){
    try{
      const r=await fetch(list[i]);
      if(!r.ok){ errs.push(r.status+' '+list[i]); continue; }
      const raw=pickResults(await r.json());
      if(raw.length||i===order[order.length-1]){ workingEndpoint=i; return raw; }
    }catch(err){ errs.push(err.message+' '+list[i]); }
  }
  throw new Error('API not reachable. Tried: '+errs.join(' | '));
}
/* FETCH SONG DETAILS */
async function fetchSongDetails(id){
  if(id==null||id==='') return null;
  const sid=encodeURIComponent(String(id));
  for(const u of [`${API_BASE}/songs?id=${sid}`,`${API_BASE}/songs/${sid}`,`${API_BASE}/song?id=${sid}`]){
    try{ const r=await fetch(u); if(!r.ok) continue; const a=pickResults(await r.json()); const n=normalize(a[0]); if(n) return n; }catch(e){}
  }
  return null;
}

/* ---------- home languages & genres ---------- */
const HOME_LANGS=['tamil','malayalam','english','hindi','telugu','kannada'];
const HOME_LANG_KEY='mm4u_home_lang';
const HOME_LANG_GENRES={
  tamil:[
    {label:'All',query:'tamil',icon:'fa-fire'},
    'Best of 90s - Tamil','Hariharan - Tamil','Tamil 2000s','Thalapathy Vijay - Tamil',
    'Anirudh - Tamil','Sid Sriram - Tamil','Yuvan Shankar Raja - Tamil','S.A. Rajkumar - Tamil',
    'Vivek - Tamil','Deva Songs','A. R. Rahman - Tamil','Vidyasagar - Tamil',
    'Ilaiyaraaja - Tamil','Tamil Love Songs','Tamil Kuthu'
  ],
  malayalam:[
    {label:'All',query:'malayalam',icon:'fa-fire'},
    'Best of 2000s - Malayalam','Kalabhavan Mani','Shyam Dharman - Malayalam','Unaroo',
    'Vineeth Sreenivasan','Ouseppachan','Gireesh Puthenchery','M. Jayachandran',
    'Vidyasagar - Malayalam','K. J. Yesudas - Malayalam','K. S. Chithra - Malayalam',
    'Sushin Shyam - Malayalam','Malayalam Melody','Malayalam Hits'
  ],
  english:[
    {label:'All',query:'english',icon:'fa-fire'},
    'Pop Hits','Rock Classics','Hip Hop','EDM Dance','Lo-Fi Chill','Acoustic English',
    '90s English','2000s English','R&B Soul','Indie English','Workout English','Ivan Torrent - Music'
  ],
  hindi:[
    {label:'All',query:'hindi',icon:'fa-fire'},
    'Bollywood 90s','Bollywood 2000s','Arijit Singh','A. R. Rahman - Hindi',
    'Shreya Ghoshal - Hindi','Pritam','Sonu Nigam','KK - Hindi','Atif Aslam',
    'Hindi Melody','Hindi Party Hits','Punjabi Hits'
  ],
  telugu:[
    {label:'All',query:'telugu',icon:'fa-fire'},
    'Telugu 90s','Telugu 2000s','Devi Sri Prasad','Thaman S','Sid Sriram - Telugu',
    'Anirudh - Telugu','S. P. Balasubrahmanyam - Telugu','Keeravani',
    'Telugu Melody','Telugu Mass Hits'
  ],
  kannada:[
    {label:'All',query:'kannada',icon:'fa-fire'},
    'Kannada 90s','Kannada 2000s','Arjun Janya','Vijay Prakash','Sonu Nigam - Kannada',
    'Sanjith Hegde','Raghu Dixit','Charan Raj','Kannada Melody','Kannada Hits'
  ]
};
let homeLang=(()=>{
  try{
    const saved=String(localStorage.getItem(HOME_LANG_KEY)||'').toLowerCase();
    return HOME_LANGS.includes(saved)?saved:'tamil';
  }catch(e){ return 'tamil'; }
})();
const homeLangSel=$('home-lang');
const genreWrap=$('genre-tags'), genreBar=$('genre-bar');
function renderHomeGenres(lang){
  const list=HOME_LANG_GENRES[lang]||HOME_LANG_GENRES.tamil;
  genreWrap.innerHTML='';
  genreWrap.scrollLeft=0;
  list.forEach(item=>{
    const label=typeof item==='string'?item:item.label;
    const query=typeof item==='string'?item:item.query;
    const b=document.createElement('button');
    b.type='button'; b.className='g-chip'; b.dataset.query=query;
    if(typeof item==='object'&&item.icon){
      const ic=document.createElement('i'); ic.className='fas '+item.icon; b.appendChild(ic);
    }
    const sp=document.createElement('span'); sp.textContent=label; b.appendChild(sp);
    b.onclick=()=>{
      $('saavn-search-box').value=query===homeLang?'':query;
      doSaavnSearch(query,true);
    };
    genreWrap.appendChild(b);
  });
}
function setHomeLang(lang,loadSongs){
  const safe=String(lang||'').toLowerCase();
  if(!HOME_LANGS.includes(safe)) return;
  homeLang=safe;
  if(homeLangSel) homeLangSel.value=safe;
  try{ localStorage.setItem(HOME_LANG_KEY,safe); }catch(e){}
  renderHomeGenres(safe);
  if(loadSongs){
    $('saavn-search-box').value='';
    doSaavnSearch(safe,true);
  }
}
if(homeLangSel){
  homeLangSel.value=homeLang;
  homeLangSel.addEventListener('change',()=>{ setHomeLang(homeLangSel.value,true); cb.onLangChange?.(homeLang); });
}
renderHomeGenres(homeLang);
function markGenre(q){
  const target=String(q||'').trim().toLowerCase();
  let activeEl=null;
  genreWrap.querySelectorAll('.g-chip').forEach(b=>{
    const on=!!target&&b.dataset.query.toLowerCase()===target;
    b.classList.toggle('on',on);
    if(on) activeEl=b;
  });
  if(activeEl&&!genreBar.classList.contains('expanded')){
    activeEl.scrollIntoView({inline:'nearest',block:'nearest',behavior:'smooth'});
  }
}
$('gb-prev').onclick=()=>{ genreWrap.scrollBy({left:-260,behavior:'smooth'}); };
$('gb-next').onclick=()=>{ genreWrap.scrollBy({left:260,behavior:'smooth'}); };
$('gb-toggle').onclick=()=>{
  const exp=genreBar.classList.toggle('expanded');
  const btn=$('gb-toggle');
  btn.setAttribute('aria-expanded',String(exp));
  btn.querySelector('span').textContent=exp?'Less':'More';
  btn.querySelector('i').className=exp?'fas fa-chevron-up':'fas fa-chevron-down';
};

/* ---------- cards & lists ---------- */
function trackCoverSrc(t,preferredIdx){
  if(!t) return OFFLINE_LOGO;
  const sid=String(t.id);
  const offUrl=offlineCovers.get(sid);
  if(offUrl) return offUrl;
  if(!isAppOnline()) return OFFLINE_LOGO;
  return pickLink(t.image,preferredIdx)||pickLink(t.image,0)||OFFLINE_LOGO;
}
function createSongCard(t){
  const img=trackCoverSrc(t,2);
  const savedOff=!t.isPlaylist&&!t.isAlbum&&offlineMeta.has(String(t.id));
  const sub=t.isPlaylist
    ?(t.songCount?`${t.songCount} songs`:'Playlist')
    :`${t.year?t.year+' - ':''}${t.isAlbum?'Album':formatTime(t.duration)}`;
  const meta=t.isPlaylist?(t.primaryArtists||'API Playlist'):t.primaryArtists;
  const badge=savedOff?`<span class="off-badge">${OFF_CHECK_SVG}OFFLINE</span>`:'';
  const rmBtn=(curView==='offline'&&savedOff)?`<button type="button" class="off-rm" data-off-rm="${esc(t.id)}" aria-label="Remove offline copy"><i class="fas fa-trash"></i></button>`:'';
  return `<div class="song-card" data-id="${esc(t.id)}" tabindex="0" role="button" aria-label="${esc(t.name)}"><div class="image-container">${badge}${rmBtn}
    <img src="${esc(img)}" class="w-full aspect-square object-cover" alt="${esc(t.name)}" loading="lazy" data-fb-logo="1">
    <div class="play-overlay"><div class="play-button"><i class="fas ${t.isPlaylist?'fa-list-ul':'fa-play'}"></i></div></div></div>
    <div class="p-3"><h3 class="font-medium truncate text-sm">${esc(t.name)}</h3>
    <p class="text-xs text-gray-400 truncate">${esc(meta)}</p>
    <p class="text-xs text-gray-500 mt-1">${esc(sub)}</p></div></div>`;
}
function rowHtml(t){
  const img=trackCoverSrc(t,1);
  return `<div class="row" data-id="${esc(t.id)}"><img src="${esc(img)}" alt="" data-fb-logo="1">
    <div class="min-w-0 flex-1"><div class="text-sm truncate text-gray-200">${esc(t.name)}</div>
    <div class="text-xs truncate text-gray-400">${esc(t.primaryArtists)}</div></div><span class="text-xs text-gray-500">${formatTime(t.duration)}</span></div>`;
}
function register(arr){ arr.forEach(t=>{ results_objects[t.id]={track:t}; }); }
grid.addEventListener('click',async e=>{
  const rm=e.target.closest('[data-off-rm]');
  if(rm){
    e.stopPropagation();
    const id=rm.dataset.offRm;
    if(!(await uiConfirm('Remove this song from Offline Downloads?'))) return;
    await removeOfflineSong(id);
    return;
  }
  const c=e.target.closest('.song-card'); if(!c) return;
  const t=results_objects[c.dataset.id]&&results_objects[c.dataset.id].track;
  if(t&&t.isPlaylist) openApiPlaylist(t);
  else if(t&&t.isAlbum) openAlbum(t);
  else PlayAudio(c.dataset.id);
});
grid.addEventListener('keydown',e=>{
  if((e.key!=='Enter'&&e.key!==' ')||e.target.closest('button,a')) return;
  const c=e.target.closest('.song-card'); if(!c) return;
  e.preventDefault(); c.click();
});
// Keep fixed header & mini-player offsets exact across all devices, zoom levels & orientations
(function(){
  const hdr=document.querySelector('.fixed-header'), mp=$('mini-player');
  const sync=()=>{
    if(hdr) document.documentElement.style.setProperty('--hdr-h',Math.ceil(hdr.getBoundingClientRect().height)+'px');
    if(mp) document.documentElement.style.setProperty('--mp-h',Math.ceil(mp.getBoundingClientRect().height)+'px');
  };
  sync();
  window.addEventListener('resize',sync,{passive:true});
  window.addEventListener('orientationchange',()=>setTimeout(sync,120),{passive:true});
  if(typeof ResizeObserver!=='undefined'){
    const ro=new ResizeObserver(sync);
    if(hdr) ro.observe(hdr);
    if(mp) ro.observe(mp);
  }
})();
[['album-list','album'],['sugg-list','sugg']].forEach(([id,key])=>{
  $(id).addEventListener('click',e=>{
    const r=e.target.closest('.row'); if(!r) return;
    currentPlaylist=lists[key].slice(); PlayAudio(r.dataset.id);
  });
});
function markActive(){
  const id=currentPlaylist[currentTrackIndex]&&String(currentPlaylist[currentTrackIndex].id);
  document.querySelectorAll('.song-card,.row').forEach(el=>el.classList.toggle('active',el.dataset.id===id));
}

/* ---------- offline storage (IndexedDB) + connectivity ---------- */
const OFF_DB='mm4u_offline_v1', OFF_STORE='songs';
let offlineMeta=new Map(), offlineCovers=new Map(), activeBlobUrl=null, activeCoverUrl=null, offPlayTok=0;
function setOfflineCover(id,blob){
  const sid=String(id);
  const old=offlineCovers.get(sid);
  if(old){ URL.revokeObjectURL(old); offlineCovers.delete(sid); }
  if(blob){
    try{ offlineCovers.set(sid,URL.createObjectURL(blob)); }catch(e){}
  }
}
function clearOfflineCovers(){
  for(const u of offlineCovers.values()){ try{ URL.revokeObjectURL(u); }catch(e){} }
  offlineCovers.clear();
}
document.addEventListener('error',e=>{
  const el=e.target;
  if(el&&el.tagName==='IMG'&&!el.dataset.offFb&&(el.dataset.fbLogo==='1'||el.id==='mp-img'||el.id==='fp-art')){
    el.dataset.offFb='1';
    el.src=OFFLINE_LOGO;
  }
},true);
const fmtBytes=b=>{ b=Number(b)||0; if(b<1024) return b+' B'; if(b<1048576) return (b/1024).toFixed(1)+' KB'; return (b/1048576).toFixed(1)+' MB'; };
function offOpen(){
  return new Promise((resolve,reject)=>{
    if(typeof indexedDB==='undefined') return reject(new Error('Offline storage is not supported in this browser'));
    const req=indexedDB.open(OFF_DB,1);
    req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains(OFF_STORE)) db.createObjectStore(OFF_STORE,{keyPath:'id'}); };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error('Could not open offline storage'));
  });
}
async function offTx(mode,fn){
  const db=await offOpen();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(OFF_STORE,mode), store=tx.objectStore(OFF_STORE);
    const out=fn(store);
    tx.oncomplete=()=>{ db.close(); resolve(out&&out.result!==undefined?out.result:out); };
    tx.onerror=()=>{ db.close(); reject(tx.error); };
    tx.onabort=()=>{ db.close(); reject(tx.error); };
  });
}
const offGet=id=>offTx('readonly',s=>s.get(String(id)));
const offPut=rec=>offTx('readwrite',s=>s.put(rec));
const offDel=id=>offTx('readwrite',s=>s.delete(String(id)));
const offClear=()=>offTx('readwrite',s=>s.clear());
const offAll=()=>offTx('readonly',s=>s.getAll());
function setAudioBlob(blob){
  if(activeBlobUrl){ URL.revokeObjectURL(activeBlobUrl); activeBlobUrl=null; }
  activeBlobUrl=URL.createObjectURL(blob);
  audio.src=activeBlobUrl;
}
function clearAudioBlob(){
  if(activeBlobUrl){ URL.revokeObjectURL(activeBlobUrl); activeBlobUrl=null; }
}
function setCoverBlob(blob){
  if(activeCoverUrl){ URL.revokeObjectURL(activeCoverUrl); activeCoverUrl=null; }
  if(!blob) return '';
  activeCoverUrl=URL.createObjectURL(blob);
  return activeCoverUrl;
}
function updateOfflineUi(){
  const n=offlineMeta.size;
  let totalBytes=0;
  for(const m of offlineMeta.values()) totalBytes+=(m.size||0);
  const badge=$('dr-off-count');
  if(badge) badge.textContent=n?String(n):'';
  const sum=$('off-summary');
  if(sum) sum.textContent=n?`${n} song${n===1?'':'s'} saved • ${fmtBytes(totalBytes)}`:'0 songs saved for offline playback';
  const clr=$('off-clear-all');
  if(clr) clr.style.display=n?'inline-flex':'none';
  refreshOfflineBtn();
}
function refreshOfflineBtn(){
  const t=currentSong(), btn=$('ac-download');
  if(!btn) return;
  const saved=!!(t&&!t.spotify&&offlineMeta.has(String(t.id)));
  btn.classList.toggle('on',saved);
  if(!downloading){
    btn.querySelector('i').className=saved?'fas fa-check-circle':'fas fa-download';
    btn.querySelector('span').textContent=saved?'Saved':'Download';
  }
}
async function offInit(){
  try{
    const list=await offAll();
    clearOfflineCovers();
    offlineMeta.clear();
    for(const r of list){
      if(!r||!r.id) continue;
      const sid=String(r.id);
      if(r.coverBlob) setOfflineCover(sid,r.coverBlob);
      offlineMeta.set(sid,{...r,audioBlob:undefined,coverBlob:undefined,mimeHint:(r.coverBlob&&r.coverBlob.type)||''});
    }
  }catch(e){}
  updateOfflineUi();
}
async function saveOfflineLyrics(id,res){
  if(!id||!res||!offlineMeta.has(String(id))) return;
  try{
    const rec=await offGet(id);
    if(!rec) return;
    rec.lyrics=res;
    await offPut(rec);
    const meta=offlineMeta.get(String(id));
    if(meta) meta.lyrics=res;
  }catch(e){}
}
function showOfflineState(title,msg,onRetry){
  grid.innerHTML=`<div class="off-empty-box">${OFF_WIFI_SVG}
    <div class="text-base font-semibold text-white">${esc(title||'No internet connection')}</div>
    <div class="text-sm text-gray-400 mt-1">${esc(msg||'Connect to the internet or play your saved offline songs.')}</div>
    <div class="off-empty-btns">
      <button type="button" class="apl-btn primary" id="off-go-saved"><i class="fas fa-download"></i>Offline Downloads (${offlineMeta.size})</button>
      ${onRetry?'<button type="button" class="apl-btn" id="off-go-retry"><i class="fas fa-redo"></i>Retry</button>':''}
    </div></div>`;
  const b1=$('off-go-saved'); if(b1) b1.onclick=showOffline;
  const b2=$('off-go-retry'); if(b2&&onRetry) b2.onclick=onRetry;
}
let autoOfflineOnLoad=false, swReg=null, forcedOnline=false;
const isAppOnline=()=>navigator.onLine||forcedOnline;
function updateOnlineBanner(){
  const offline=!isAppOnline();
  const bar=$('offline-bar');
  if(bar) bar.classList.toggle('show',offline);
}
function refreshWhenOnline(){
  updateOnlineBanner();
  if(typeof lvBeat==='function') lvBeat();
  if(swReg&&swReg.update) swReg.update().catch(()=>{});
  const hasOffEmpty=!!grid.querySelector('.off-empty-box');
  if(hasOffEmpty){
    if(curView==='new'&&typeof loadNew==='function') loadNew(nrLang);
    else if(curView==='playlists'&&typeof loadApiPlaylists==='function') loadApiPlaylists(aplLang,false);
    else doSaavnSearch(lastSearch||homeLang,true);
  }else if(curView==='offline'&&autoOfflineOnLoad){
    autoOfflineOnLoad=false;
    doSaavnSearch(homeLang,true);
  }
  if(typeof lyTab!=='undefined'&&lyTab&&typeof lyBox!=='undefined'&&lyBox.dataset.id===''){
    const cur=currentSong();
    if(cur&&typeof loadLyrics==='function') loadLyrics(cur);
  }
}
const offBarRetry=$('off-bar-retry');
if(offBarRetry) offBarRetry.addEventListener('click',async()=>{
  offBarRetry.disabled=true; offBarRetry.textContent='Checking...';
  try{
    const r=await fetch('/manifest.json?t='+Date.now(),{cache:'no-store'});
    if(r.ok){
      forcedOnline=true;
      refreshWhenOnline();
      toast('Back online');
    }else toast('Still offline');
  }catch(e){ toast('Still offline'); }
  finally{ offBarRetry.disabled=false; offBarRetry.textContent='Retry'; }
});
window.addEventListener('online',()=>{ forcedOnline=false; refreshWhenOnline(); toast('Back online'); });
window.addEventListener('offline',()=>{ forcedOnline=false; updateOnlineBanner(); toast('No internet connection — Offline Mode'); });
updateOnlineBanner();

/* ---------- playback ---------- */
function blobToDataUrl(blob){
  return new Promise(res=>{
    if(!blob){ res(''); return; }
    try{
      const r=new FileReader();
      r.onload=()=>res(typeof r.result==='string'?r.result:'');
      r.onerror=()=>res('');
      r.readAsDataURL(blob);
    }catch(e){ res(''); }
  });
}
function playOfflineRecord(track,rec,tok){
  if(tok!==offPlayTok) return;
  if(!rec||!rec.audioBlob){
    setIsPlaying(false);
    $('mp-artist').textContent='Offline copy unavailable';
    return;
  }
  const coverUrl=setCoverBlob(rec.coverBlob);
  if(coverUrl){
    $('mp-img').src=$('fp-art').src=coverUrl;
    $('fp-bg').style.backgroundImage=`url("${coverUrl}")`;
  }
  updateMediaSession(track,coverUrl||null,rec.coverBlob&&rec.coverBlob.type);
  // Provide a data: URL for out-of-process mobile/tablet notification shades that reject blob: URLs
  if(rec.coverBlob){
    blobToDataUrl(rec.coverBlob).then(dataUrl=>{
      if(tok===offPlayTok&&dataUrl) updateMediaSession(track,dataUrl,rec.coverBlob.type);
    });
  }
  setAudioBlob(rec.audioBlob);
  audio.play().catch(err=>{
    if(err&&err.name==='AbortError') return;
    console.error(err); setIsPlaying(false); $('mp-artist').textContent='Could not play offline copy.';
  });
}
function PlayAudio(song_id){
  const entry=results_objects[song_id]; if(!entry) return;
  const track=entry.track; if(track.spotify){ spPlayTrack(track); return; }
  const sid=String(song_id), hasOff=offlineMeta.has(sid);
  const url=pickLink(track.downloadUrl,bitrateIndex());
  if(!url&&!hasOff){ $('mp-artist').textContent='No playable link for this song'; return; }
  if($('tv-panel').classList.contains('open')) closeTV();   // music starts: close Live TV so audio doesn't overlap
  if(spLibQueue&&spLibQueue.curId!==sid) spLibQueue=null;   // leaving a Spotify-import web queue
  spCur=false; spPause();                                   // site music takes over from Spotify
  addRecent(track);
  if(!currentPlaylist.some(t=>String(t.id)===sid)) currentPlaylist=[track];
  currentTrackIndex=currentPlaylist.findIndex(t=>String(t.id)===sid);
  updateSongInfo(track);
  resetProgress(track);
  updateMediaSession(track); markActive(); refreshLike();
  if($('full-player').classList.contains('open')){ loadExtras(track); ensureLyrics(); }
  const tok=++offPlayTok;
  if((!isAppOnline()&&hasOff)||!url){
    offGet(sid).then(rec=>playOfflineRecord(track,rec,tok)).catch(()=>{
      if(tok===offPlayTok){ setIsPlaying(false); $('mp-artist').textContent='Could not open offline song.'; }
    });
    return;
  }
  if(!isAppOnline()){
    clearAudioBlob(); audio.removeAttribute('src'); audio.load();
    setIsPlaying(false);
    $('mp-artist').textContent='Offline — save this song when online to play';
    toast('No internet connection');
    return;
  }
  clearAudioBlob();
  audio.src=url;
  audio.play().catch(err=>{
    if(err&&err.name==='AbortError') return;   // skipped to another song quickly: not a real error
    if(hasOff){
      offGet(sid).then(rec=>{ if(rec) playOfflineRecord(track,rec,tok); }).catch(()=>{});
      return;
    }
    console.error(err); setIsPlaying(false);
    $('mp-artist').textContent=!isAppOnline()?'No internet connection':'Could not play. Try another song or lower bitrate.';
  });
}
/* reset bar + times when a new song starts */
function resetProgress(t){
  setSeekUI(0); $('fp-cur').textContent='0:00'; $('fp-dur').textContent=formatTime(t.duration);
  $('mini-progress').firstElementChild.style.width='0%';
}
/* PLAY / PAUSE */
function togglePlay(){
  if(spCur&&spPlayer){ spPlayer.togglePlay(); return; }      // Spotify is the current source
  if(!audio.src) return; audio.paused ? audio.play().catch(e=>{ if(e.name!=='AbortError') console.error(e); }) : audio.pause();
}
function setIsPlaying(p){ isPlaying=p; const c=p?'fas fa-pause':'fas fa-play'; icon($('mp-play'),c); icon($('fp-play'),c); }
function prevSong(){
  if(spCur&&spPlayer){ if(spCtx){ spPlayer.previousTrack(); return; } if((spState&&spState.position>3000)||currentTrackIndex<=0){ spPlayer.seek(0); return; } }
  if(audio.currentTime>3){ audio.currentTime=0; return; }
  if(spLibQueue){ spLibStep(-1); return; }
  if(currentTrackIndex<=0){ audio.currentTime=0; return; }   // first song: restart it
  PlayAudio(currentPlaylist[currentTrackIndex-1].id);
}
function nextSong(){
  if(spCur&&spPlayer&&spCtx){ spPlayer.nextTrack(); return; }
  if(spLibQueue){ spLibStep(1); return; }
  const n=currentPlaylist.length; if(currentTrackIndex<0||!n) return;
  if(shuffle&&n>1){
    let i; do{ i=Math.floor(Math.random()*n); }while(i===currentTrackIndex);
    PlayAudio(currentPlaylist[i].id);
  }else if(currentTrackIndex<n-1) PlayAudio(currentPlaylist[currentTrackIndex+1].id);
  else if(repeatMode===1) PlayAudio(currentPlaylist[0].id);
}
/* SHUFFLE */
function setShuffle(v){
  shuffle=!!v; const b=$('fp-shuffle');
  b.classList.toggle('on',shuffle); b.title=shuffle?'Shuffle on':'Shuffle off';
}
function toggleShuffle(){ if(spCur&&spDevice){ spApi('me/player/shuffle?state='+(!shuffle)+'&device_id='+encodeURIComponent(spDevice),{method:'PUT'}).catch(e=>toast(e.message)); return; } setShuffle(!shuffle); }
/* REPEAT */
function toggleRepeatMode(){
  if(spCur&&spDevice){ spApi('me/player/repeat?state='+['off','context','track'][(repeatMode+1)%3]+'&device_id='+encodeURIComponent(spDevice),{method:'PUT'}).catch(e=>toast(e.message)); return; }
  repeatMode=(repeatMode+1)%3;                       // 0 off, 1 repeat all, 2 repeat one
  const b=$('fp-repeat');
  b.classList.toggle('on',repeatMode>0);
  $('rep-one').style.display=repeatMode===2?'block':'none';
  b.title=['Repeat off','Repeat all','Repeat one'][repeatMode];
}
/* COVER IMAGE RGB BACKGROUND */
function coverColor(src){
  const fp=$('full-player'); if(!src){ fp.style.removeProperty('--bg1'); return; }
  const im=new Image(); im.crossOrigin='anonymous';
  im.onload=()=>{
    try{
      const c=document.createElement('canvas'); c.width=c.height=16;
      const x=c.getContext('2d'); x.drawImage(im,0,0,16,16);
      const d=x.getImageData(0,0,16,16).data; let r=0,g=0,b=0,n=0;
      for(let i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; n++; }
      const k=.65; fp.style.setProperty('--bg1',`rgb(${Math.round(r/n*k)},${Math.round(g/n*k)},${Math.round(b/n*k)})`);
    }catch(e){ fp.style.removeProperty('--bg1'); }   // CORS blocked: blurred cover still colours the background
  };
  im.onerror=()=>fp.style.removeProperty('--bg1');
  im.src=src;
}
/* SONG INFO */
function updateSongInfo(t){
  const img=trackCoverSrc(t,2);
  delete $('mp-img').dataset.offFb;
  delete $('fp-art').dataset.offFb;
  $('mp-name').textContent=$('fp-name').textContent=t.name;
  $('mp-artist').textContent=$('fp-artist').textContent=t.primaryArtists;
  $('mp-img').src=$('fp-art').src=img;
  $('fp-meta').textContent=[t.album,t.year,t.language].filter(Boolean).join(' • ');
  $('fp-bg').style.backgroundImage=img?`url("${img.replace(/["\\\n\r]/g,c=>encodeURIComponent(c))}")`:'none';
  coverColor(img);
  document.title=t.name+' - MUKESH MUSIC 4U';
}

/* ---------- AUDIO EVENTS ---------- */
audio.addEventListener('play',()=>{
  spCur=false; spPause(); setIsPlaying(true);
  if(typeof navigator!=='undefined'&&'mediaSession' in navigator) navigator.mediaSession.playbackState='playing';
  bindMediaActions();
  updatePosition();
});
audio.addEventListener('pause',()=>{
  setIsPlaying(false);
  if(typeof navigator!=='undefined'&&'mediaSession' in navigator) navigator.mediaSession.playbackState='paused';
  updatePosition();
});
audio.addEventListener('waiting',()=>{ icon($('fp-play'),'fas fa-spinner fa-spin'); icon($('mp-play'),'fas fa-spinner fa-spin'); });   // spinner on both players
audio.addEventListener('playing',()=>{
  setIsPlaying(true);
  if(typeof navigator!=='undefined'&&'mediaSession' in navigator) navigator.mediaSession.playbackState='playing';
  bindMediaActions();
  updatePosition();
});
audio.addEventListener('canplay',()=>setIsPlaying(!audio.paused));   // resets a stuck buffering spinner
audio.addEventListener('loadeddata',()=>{ bindMediaActions(); updatePosition(); });
audio.addEventListener('loadedmetadata',()=>{ $('fp-dur').textContent=formatTime(audio.duration); bindMediaActions(); updatePosition(); });
audio.addEventListener('seeked',updatePosition);
audio.addEventListener('ratechange',updatePosition);
audio.addEventListener('timeupdate',()=>{
  syncLyrics(audio.currentTime);
  const d=audio.duration; if(!d||!isFinite(d)) return;
  $('mini-progress').firstElementChild.style.width=(audio.currentTime/d*100)+'%';
  if(!seeking){ setSeekUI(audio.currentTime/d*100); $('fp-cur').textContent=formatTime(audio.currentTime); }
  updatePosition();
});
audio.addEventListener('ended',()=>{
  if(repeatMode===2){ audio.currentTime=0; audio.play().catch(e=>{ if(e.name!=='AbortError') console.error(e); }); }
  else if(spLibQueue) spLibStep(1);
  else if(shuffle||currentTrackIndex<currentPlaylist.length-1||repeatMode===1) nextSong();
  else setIsPlaying(false);
});
audio.addEventListener('error',()=>{ if(audio.getAttribute('src')) $('mp-artist').textContent='Playback error. Try another song.'; });

/* ---------- SEEK ---------- */
function seekTo(pct){ if(spCur&&spPlayer&&spState){ spPlayer.seek(pct/100*spState.duration); return; } if(audio.duration) audio.currentTime=pct/100*audio.duration; }
$('mini-progress').addEventListener('click',e=>{ const r=e.currentTarget.getBoundingClientRect(); const pct=(e.clientX-r.left)/r.width*100; if(spCur&&spPlayer&&spState) spPlayer.seek(pct/100*spState.duration); else seekTo(pct); });
function setSeekUI(pct){ const k=$('fp-seek'); k.value=pct; k.style.setProperty('--pct',pct+'%'); }
$('fp-seek').addEventListener('input',e=>{ seeking=true; e.target.style.setProperty('--pct',e.target.value+'%'); $('fp-cur').textContent=formatTime(e.target.value/100*((spCur&&spState)?spState.duration/1000:(audio.duration||0))); });
$('fp-seek').addEventListener('change',e=>{ seekTo(+e.target.value); seeking=false; });
$('fp-vol').addEventListener('input',e=>{ audio.volume=e.target.value/100; if(spPlayer) spPlayer.setVolume(e.target.value/100).catch(()=>{}); });

/* ---------- MEDIA SESSION (lock-screen & notification controls) ---------- */
function imgMime(src,hint){
  if(hint&&/^image\//.test(hint)) return hint;
  const s=String(src||'').toLowerCase().split('?')[0];
  if(s.endsWith('.png')) return 'image/png';
  if(s.endsWith('.webp')) return 'image/webp';
  if(s.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}
function absUrl(u){
  if(!u) return '';
  try{ return new URL(u,location.origin).href; }catch(e){ return u; }
}
function buildMediaArtwork(t,overrideSrc,mimeHint){
  const list=[], seen=new Set();
  const add=(src,sizes,mime)=>{
    const raw=String(src||'').trim();
    if(!raw) return;
    const full=(raw.startsWith('blob:')||raw.startsWith('data:'))?raw:absUrl(raw);
    if(!full||seen.has(full)) return;
    seen.add(full);
    list.push({src:full,sizes,type:imgMime(raw.startsWith('data:')?'':full,mime||(raw.startsWith('data:')?(raw.match(/^data:(image\/[a-z0-9.+-]+)/i)||[])[1]:''))});
  };
  if(overrideSrc){
    add(overrideSrc,'512x512',mimeHint);
  }
  const sid=t&&t.id!=null?String(t.id):'';
  const offUrl=sid&&offlineCovers.get(sid);
  if(offUrl&&!(overrideSrc&&String(overrideSrc).startsWith('data:'))){
    const meta=offlineMeta.get(sid);
    add(offUrl,'512x512',meta&&meta.mimeHint);
  }
  if(isAppOnline()&&t&&Array.isArray(t.image)){
    const sized=t.image.map((it,idx)=>{
      const url=safeUrl(it&&(it.link||it.url));
      if(!url) return null;
      const q=String(it.quality||'');
      const sm=q.match(/(\d+)\s*x\s*(\d+)/i);
      const w=sm?Number(sm[1]):(idx+1)*200;
      const sz=sm?`${sm[1]}x${sm[2]}`:'500x500';
      return {url,sz,w};
    }).filter(Boolean).sort((a,b)=>b.w-a.w);
    sized.forEach(x=>add(x.url,x.sz));
  }
  // Always append fast local PNG fallbacks so all mobile/tablet browsers display crisp artwork
  add('/image/icon-512.png','512x512','image/png');
  add('/image/icon-192.png','192x192','image/png');
  return list;
}
function bindMediaActions(){
  if(typeof navigator==='undefined'||!('mediaSession' in navigator)) return;
  const h=(a,f)=>{ try{ navigator.mediaSession.setActionHandler(a,f); }catch(e){} };
  h('play',()=>{ if(spCur&&spPlayer) spPlayer.resume(); else audio.play().catch(()=>{}); });
  h('pause',()=>{ if(spCur&&spPlayer) spPlayer.pause(); else audio.pause(); });
  h('previoustrack',prevSong);
  h('nexttrack',nextSong);
  // Clear seekbackward/seekforward/stop so iOS, Android, and tablet lock screens always prioritize Previous / Play-Pause / Next
  h('seekbackward',null);
  h('seekforward',null);
  h('stop',null);
  h('seekto',d=>{
    if(!d||!Number.isFinite(d.seekTime)) return;
    if(spCur&&spPlayer&&spState){
      const ms=Math.max(0,Math.min(spState.duration||0,d.seekTime*1000));
      spPlayer.seek(ms);
    }else if(isFinite(audio.duration)&&audio.duration>0){
      audio.currentTime=Math.max(0,Math.min(audio.duration,d.seekTime));
    }
    updatePosition();
  });
}
let msLastTrackKey='';
function updateMediaSession(t,overrideSrc,mimeHint){
  if(typeof navigator==='undefined'||!('mediaSession' in navigator)||!t) return;
  const key=(t.id!=null?String(t.id):'')+'|'+(t.name||'');
  if(key!==msLastTrackKey){
    msLastTrackKey=key;
    try{ if(navigator.mediaSession.setPositionState) navigator.mediaSession.setPositionState(undefined); }catch(e){}
  }
  try{
    navigator.mediaSession.metadata=new MediaMetadata({
      title:t.name||'Unknown',
      artist:t.primaryArtists||'MUKESH MUSIC 4U',
      album:t.album||'MUKESH MUSIC 4U',
      artwork:buildMediaArtwork(t,overrideSrc,mimeHint)
    });
  }catch(e){}
  bindMediaActions();
  updatePosition();
}
function updatePosition(){
  if(typeof navigator==='undefined'||!('mediaSession' in navigator)||!navigator.mediaSession.setPositionState) return;
  try{
    if(spCur&&spState&&Number.isFinite(spState.duration)&&spState.duration>0){
      const d=spState.duration/1000;
      const p=(spState.position+(spState.paused?0:Date.now()-spState.at))/1000;
      navigator.mediaSession.setPositionState({duration:d,position:Math.max(0,Math.min(p,d)),playbackRate:1});
      return;
    }
    if(isFinite(audio.duration)&&audio.duration>0){
      const d=audio.duration;
      const p=Number.isFinite(audio.currentTime)?audio.currentTime:0;
      navigator.mediaSession.setPositionState({duration:d,position:Math.max(0,Math.min(p,d)),playbackRate:audio.playbackRate||1});
    }
  }catch(e){}
}
bindMediaActions();

/* ---------- MINI / FULL PLAYER ---------- */
function openFull(){
  if(currentTrackIndex<0&&!spCur) return;             // full player is for site songs; Spotify has its own panel
  $('full-player').classList.add('open'); syncScroll(); lyHold=0;
  if(spCur){ $('album-name').textContent=''; $('album-list').textContent='Album list is not available for Spotify songs.'; $('sugg-list').textContent='Suggestions are not available for Spotify songs.'; ensureLyrics(); requestAnimationFrame(()=>syncLyrics(currentPosSec(),true)); return; }
  loadExtras(currentPlaylist[currentTrackIndex]);
  ensureLyrics();
  requestAnimationFrame(()=>syncLyrics(currentPosSec(),true));
}
/* CLOSE */
function closeFull(){ $('full-player').classList.remove('open'); syncScroll(); }
$('mini-open').onclick=$('mp-expand').onclick=openFull;
$('fp-close').onclick=closeFull;
$('mp-play').onclick=$('fp-play').onclick=togglePlay;
$('mp-prev').onclick=$('fp-prev').onclick=prevSong;
$('mp-next').onclick=$('fp-next').onclick=nextSong;
$('fp-repeat').onclick=toggleRepeatMode;
$('fp-shuffle').onclick=toggleShuffle;

/* ---------- ALBUM + SUGGESTIONS ---------- */
async function loadExtras(track){
  const token=++extrasToken, aL=$('album-list'), sL=$('sugg-list');
  aL.textContent='Loading...'; sL.textContent='Loading...'; $('album-name').textContent='';
  const det=await fetchSongDetails(track.id);          // FETCH SONG DETAILS
  if(token!==extrasToken) return;
  if(det){
    if(det.album) track.album=det.album;
    if(det.year&&!track.year) track.year=det.year;
    if(det.copyright&&!track.copyright) track.copyright=det.copyright;
    updateSongInfo(track);
  }
  const album=track.album, artist=(track.primaryArtists||'').split(',')[0].trim();
  try{
    if(album){
      const raw=(await fetchSearch(album,20,1)).map(normalize).filter(t=>t.id);
      if(token!==extrasToken) return;
      const same=raw.filter(t=>t.album===album); lists.album=same.length?same:raw.slice(0,10);
      register(lists.album); $('album-name').textContent='— '+album; aL.innerHTML=lists.album.map(rowHtml).join('');
    }else aL.textContent='Album info not available.';
  }catch(e){ aL.textContent='Could not load album.'; }
  try{
    if(artist){
      const raw=(await fetchSearch(artist,20,1)).map(normalize).filter(t=>t.id&&String(t.id)!==String(track.id));
      if(token!==extrasToken) return;
      lists.sugg=raw; register(raw); sL.innerHTML=raw.map(rowHtml).join('')||'No suggestions found.';
    }else sL.textContent='No suggestions found.';
  }catch(e){ sL.textContent='Could not load suggestions.'; }
  markActive();
}

/* ---------- LYRICS (LRCLIB synced -> lyrics.ovh fallback) ---------- */
const LRCLIB='https://lrclib.net/api', OVH='https://api.lyrics.ovh', enc=encodeURIComponent;
let lyTimes=null,lyCum=null,lyTotal=0,lyEls=[],lyActive=-1,lyToken=0,lyHold=0,lyCache={},lyTab=false;
const lyBox=$('lyrics-box');
const lyClean=s=>String(s||'')
  .replace(/\s*[\(\[].*?[\)\]]/g,'')
  .replace(/\s*[-–|]\s*(from|feat\.?|ft\.?|remix|reprise|original|version|tamil|malayalam|hindi|telugu|kannada|english)\b.*$/i,'')
  .replace(/[“”"'`]+/g,' ')
  .replace(/\s+/g,' ')
  .trim();
// Keep version qualifiers (Remix, Slowed, Acoustic, Unplugged, Live, Reprise...) while removing movie/source labels
const lyCleanKeepVer=s=>String(s||'')
  .replace(/\s*[\(\[]\s*(from|feat\.?|ft\.?|original\s+motion|ost|soundtrack|tamil|malayalam|hindi|telugu|kannada|english)\b[^\)\]]*[\)\]]/gi,'')
  .replace(/[“”"'`]+/g,' ')
  .replace(/\s+/g,' ')
  .trim();
const LY_VER_RE=/\b(remix|slowed|reverb|lofi|lo-fi|acoustic|unplugged|live|reprise|extended|instrumental|karaoke|sped|nightcore|mashup)\b/gi;
const lyVersions=s=>{
  const m=String(s||'').toLowerCase().match(LY_VER_RE)||[];
  return [...new Set(m.map(v=>v==='lo-fi'?'lofi':v))];
};
// Preserve Unicode combining marks (\p{M}) so Tamil/Malayalam/Hindi vowel signs stay intact
const lyNorm=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();

async function getJson(url,ms){
  const c=new AbortController(), to=setTimeout(()=>c.abort(),ms);
  try{
    const r=await fetch(url,{signal:c.signal});
    if(r.status===404) return null;                 // clean miss, not a network failure
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }finally{ clearTimeout(to); }
}
function parseLRC(s){
  const out=[]; let offset=0;
  String(s||'').split(/\r?\n/).forEach(line=>{
    const om=line.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if(om){ offset=(parseInt(om[1],10)||0)/1000; return; }
    const tags=[...line.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if(!tags.length) return;
    const text=line.replace(/\[[^\]]*\]/g,'').trim();
    tags.forEach(m=>{
      const frac=m[3]?parseInt(m[3].padEnd(3,'0'),10)/1000:0;
      out.push({t:Math.max(0,(+m[1])*60+(+m[2])+frac+offset),text});
    });
  });
  out.sort((a,b)=>a.t-b.t);
  return out.filter((l,i)=>l.text||i===0||out[i-1].text);
}
function packLrclib(d){
  if(!d||d.instrumental) return null;
  const synced=d.syncedLyrics?parseLRC(d.syncedLyrics):[];
  if(synced.length>2) return {src:'LRCLIB',synced};
  const plain=String(d.plainLyrics||'')
    .replace(/\r\n?/g,'\n')
    .replace(/^\s*(?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/gm,'')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
  return plain.length>20?{src:'LRCLIB',plain}:null;
}
function scoreLyric(x,baseTitle,dur,artists,verTitle){
  if(!x||x.instrumental||(!x.syncedLyrics&&!x.plainLyrics)||!x.trackName) return -999;
  const ntBase=lyNorm(baseTitle), ntVer=lyNorm(verTitle||baseTitle);
  if(!ntBase&&!ntVer) return -999;
  const xt=lyNorm(x.trackName); if(!xt) return -999;
  const exactVer=!!ntVer&&xt===ntVer;
  const exactBase=!!ntBase&&xt===ntBase;
  const matchesBase=ntBase&&(xt.includes(ntBase)||ntBase.includes(xt));
  const matchesVer=ntVer&&(xt.includes(ntVer)||ntVer.includes(xt));
  if(!exactVer&&!exactBase&&!matchesBase&&!matchesVer) return -999;
  const na=(Array.isArray(artists)?artists:[]).map(lyNorm).filter(Boolean);
  const xa=lyNorm(x.artistName||'');
  const artistHits=na.length&&xa?na.filter(a=>xa.includes(a)||a.includes(xa)).length:0;
  const artistMatch=artistHits>0;
  const durDiff=(dur&&x.duration)?Math.abs(x.duration-dur):999;
  const wantVer=lyVersions(verTitle||baseTitle);
  const gotVer=lyVersions(x.trackName);
  const verMatch=wantVer.every(v=>gotVer.includes(v))&&gotVer.every(v=>wantVer.includes(v));
  const verConflict=wantVer.length!==gotVer.length||!verMatch;
  // Skip clearly mismatched short-title songs unless artist or duration matches closely
  if(!exactVer&&!exactBase&&!artistMatch&&durDiff>15) return -999;
  let score=0;
  if(exactVer) score+=50;
  else if(exactBase) score+=35;
  else score+=12;
  if(wantVer.length){
    const hit=wantVer.filter(v=>gotVer.includes(v)).length;
    score+=hit===wantVer.length?30:-30;
  }else if(gotVer.length){
    score-=25;
  }
  if(artistMatch) score+=30+Math.min(15,(artistHits-1)*5);
  if(x.syncedLyrics) score+=25;
  if(durDiff<=5) score+=25;
  else if(durDiff<=12) score+=18;
  else if(durDiff<=25) score+=6;
  else if(durDiff<999) score-=Math.min(35,durDiff/2.5);
  return {score,verConflict,artistMatch,durDiff,hasSynced:!!x.syncedLyrics};
}
function isStrongSynced(meta,dur,artists){
  if(!meta||!meta.hasSynced||meta.verConflict) return false;
  if(artists.length&&!meta.artistMatch) return false;
  if(dur&&meta.durDiff>15) return false;
  return true;
}
function ovhText(d){
  let t=String(d&&d.lyrics||'').replace(/\r\n?/g,'\n').trim();
  t=t.replace(/^Paroles de la chanson[^\n]*\n+/i,'').replace(/\n{3,}/g,'\n\n');
  return t.length>20?t:'';
}
async function findLyrics(t){
  const rawTitle=String(t.name||'').trim();
  const verTitle=lyCleanKeepVer(rawTitle)||rawTitle;
  const baseTitle=lyClean(rawTitle)||verTitle;
  const hasDistinctVer=lyNorm(verTitle)!==lyNorm(baseTitle);
  const titleList=hasDistinctVer?[verTitle,baseTitle]:[baseTitle];
  const dur=Math.round(t.duration)||0, errs=[];
  const fullArtist=String(t.primaryArtists||'').replace(/\s+/g,' ').trim();
  const artists=[...new Set(fullArtist.split(',').map(lyClean).filter(Boolean))].slice(0,4);
  const getArtists=[...new Set([fullArtist,...artists].filter(Boolean))].slice(0,4);
  const tryit=async fn=>{ try{ return await fn(); }catch(e){ errs.push(e.name==='AbortError'?'Request timed out':e.message); return null; } };

  let bestPack=null, bestScore=-999, bestId=null;
  const consider=cand=>{
    if(!cand) return false;
    const key=cand.id||`${cand.trackName}|${cand.artistName}|${cand.duration}`;
    if(key===bestId) return false;
    const meta=scoreLyric(cand,baseTitle,dur,artists,verTitle);
    if(meta===-999||meta.score<25) return false;
    if(meta.score>bestScore){
      const p=packLrclib(cand);
      if(p){ bestPack=p; bestScore=meta.score; bestId=key; }
    }
    return bestId===key&&isStrongSynced(meta,dur,artists);
  };

  // 1. LRCLIB exact lookup (try full version title like "KALYANI (Remix)" before base title)
  for(const tt of titleList){
    for(const a of getArtists){
      const d=await tryit(()=>getJson(`${LRCLIB}/get?artist_name=${enc(a)}&track_name=${enc(tt)}`,8000));
      if(consider(d)) return {res:bestPack,errs};
    }
  }
  // 2. LRCLIB search (prioritize version title + artist, then secondary artist, then base title)
  const queries=[];
  for(const tt of titleList){
    if(artists[0]) queries.push(`track_name=${enc(tt)}&artist_name=${enc(artists[0])}`);
    if(artists[0]) queries.push(`q=${enc(tt+' '+artists[0])}`);
    if(artists[1]) queries.push(`q=${enc(tt+' '+artists[1])}`);
    queries.push(`q=${enc(tt)}`);
  }
  for(const q of [...new Set(queries)]){
    const arr=await tryit(()=>getJson(`${LRCLIB}/search?${q}`,8000));
    if(Array.isArray(arr)){
      for(const item of arr){
        if(consider(item)) return {res:bestPack,errs};
      }
    }
    // If we already found a strong exact-version synced match after querying the version title, stop early
    if(bestPack&&bestPack.synced&&bestScore>=100) return {res:bestPack,errs};
  }
  if(bestPack) return {res:bestPack,errs};

  // 3. lyrics.ovh direct, then its suggest search (version title first)
  for(const tt of titleList){
    for(const a of artists.slice(0,3)){
      const x=ovhText(await tryit(()=>getJson(`${OVH}/v1/${enc(a)}/${enc(tt)}`,10000)));
      if(x) return {res:{src:'lyrics.ovh',plain:x},errs};
    }
  }
  const s=await tryit(()=>getJson(`${OVH}/suggest/${enc((verTitle+' '+(artists[0]||'')).trim())}`,8000));
  const ntVer=lyNorm(verTitle), ntBase=lyNorm(baseTitle), wantVer=lyVersions(verTitle);
  const hits=(Array.isArray(s&&s.data)?s.data:[]).filter(h=>{
    if(!h||!h.artist||!h.title) return false;
    const ht=lyNorm(h.title);
    return ht&&(ht===ntVer||ht===ntBase||ht.includes(ntVer)||(ntBase&&(ht.includes(ntBase)||ntBase.includes(ht))));
  }).sort((a,b)=>{
    const av=wantVer.length?lyVersions(a.title).filter(v=>wantVer.includes(v)).length:(lyVersions(a.title).length?-1:1);
    const bv=wantVer.length?lyVersions(b.title).filter(v=>wantVer.includes(v)).length:(lyVersions(b.title).length?-1:1);
    return bv-av;
  });
  for(const h of hits.slice(0,3)){
    const x=ovhText(await tryit(()=>getJson(`${OVH}/v1/${enc(h.artist.name)}/${enc(h.title)}`,10000)));
    if(x) return {res:{src:'lyrics.ovh',plain:x},errs};
  }
  return {res:null,errs};
}
function renderLyrics(r,errs){
  lyBox.scrollTop=0; lyEls=[]; lyActive=-1; lyTimes=null; lyCum=null; lyTotal=0;
  if(!r){
    const note=errs&&errs.length?'<br><small>'+esc([...new Set(errs)].join(', '))+'</small>':'';
    lyBox.innerHTML='<div class="ly plain">Lyrics not found for this song'+note+'</div><button type="button" class="ly-retry" id="ly-retry">Retry</button>';
    const rb=$('ly-retry');
    if(rb) rb.onclick=()=>{ const cur=currentSong(); if(cur){ delete lyCache[cur.id]; lyBox.dataset.id=''; loadLyrics(cur); } };
    return;
  }
  let html='';
  if(r.synced){
    lyTimes=r.synced.map(l=>l.t);
    html=r.synced.map((l,idx)=>`<div class="ly dim" data-t="${esc(l.t.toFixed(2))}" data-i="${idx}">${esc(l.text||'♪')}</div>`).join('');
  }else{                                              // plain: spread non-empty lines over the song duration (blank lines weigh less)
    const lines=r.plain.split('\n'); const cum=[]; let c=0;
    for(const l of lines){ if(l.trim()){ cum.push(c); c+=1; } else c+=0.35; }
    lyCum=cum; lyTotal=Math.max(1,c);
    html=lines.map(l=>l.trim()?`<div class="ly dim plain">${esc(l)}</div>`:'<div class="ly gap" aria-hidden="true"></div>').join('');
  }
  lyBox.innerHTML=html+`<div class="ly-src">${r.synced?'Synced lyrics':'Lyrics'} • ${esc(r.src)}</div>`;
  lyEls=[...lyBox.querySelectorAll('.ly:not(.gap)')];
  requestAnimationFrame(()=>syncLyrics(currentPosSec(),true));
}
async function loadLyrics(t){
  if(!t) return;
  const token=++lyToken;
  lyBox.dataset.id=String(t.id); lyTimes=null; lyCum=null; lyEls=[]; lyActive=-1;
  if(lyCache[t.id]!==undefined){ renderLyrics(lyCache[t.id]); return; }
  if(offlineMeta.has(String(t.id))){
    try{
      const rec=await offGet(t.id);
      if(token!==lyToken) return;
      if(rec&&rec.lyrics){ lyCache[t.id]=rec.lyrics; renderLyrics(rec.lyrics); return; }
    }catch(e){}
  }
  if(!isAppOnline()){
    lyBox.dataset.id='';
    lyBox.innerHTML='<div class="ly plain">No internet connection — lyrics unavailable offline</div><button type="button" class="ly-retry" id="ly-retry">Retry</button>';
    const rb=$('ly-retry'); if(rb) rb.onclick=()=>{ const cur=currentSong(); if(cur){ lyBox.dataset.id=''; loadLyrics(cur); } };
    return;
  }
  lyBox.innerHTML='<div class="ly plain">Loading lyrics...</div>';
  const {res,errs}=await findLyrics(t);
  if(token!==lyToken) return;                       // user changed song meanwhile
  if(res){
    const keys=Object.keys(lyCache);
    if(keys.length>=50) delete lyCache[keys[0]];
    lyCache[t.id]=res;
    saveOfflineLyrics(t.id,res);
  }else lyBox.dataset.id='';                        // failures aren't cached, so reopening retries
  renderLyrics(res,errs);
}
// load lyrics only while the Lyrics tab is showing and the song changed
function ensureLyrics(){
  const t=spCur?spTrack:currentPlaylist[currentTrackIndex];
  if(lyTab&&t&&lyBox.dataset.id!==String(t.id)) loadLyrics(t);
}
function lastLE(arr,v){ let lo=0,hi=arr.length-1,i=-1; while(lo<=hi){ const m=(lo+hi)>>1; if(arr[m]<=v){ i=m; lo=m+1; } else hi=m-1; } return i; }
function syncLyrics(time,force){
  if(!lyTab||!lyEls.length) return;
  let i;
  if(lyTimes) i=lastLE(lyTimes,time+0.2);            // synced: real timestamps
  else if(lyCum){                                    // plain: follows song duration, one line at a time
    const cur=currentSong();
    const d=(spCur&&spState)?spState.duration/1000:((isFinite(audio.duration)&&audio.duration>0)?audio.duration:(cur&&cur.duration||0));
    if(!d||!isFinite(d)) return;
    i=lastLE(lyCum,Math.min(1,Math.max(0,(time/d-0.05)/0.85))*lyTotal);
  }else return;
  if(i===lyActive&&!force) return;
  if(lyEls[lyActive]) lyEls[lyActive].classList.remove('now');
  lyActive=i;
  if(i<0){
    if(force||Date.now()>=lyHold) lyBox.scrollTo({top:0,behavior:force?'auto':'smooth'});
    return;
  }
  const el=lyEls[i]; el.classList.add('now');
  if(force||Date.now()>=lyHold){
    const top=Math.max(0,el.offsetTop-lyBox.clientHeight/2+el.clientHeight/2);
    lyBox.scrollTo({top,behavior:force?'auto':'smooth'});
  }
}
lyBox.addEventListener('click',e=>{
  const line=e.target.closest('.ly[data-t]'); if(!line) return;
  const sec=parseFloat(line.dataset.t); if(!Number.isFinite(sec)) return;
  lyHold=0;
  if(spCur&&spPlayer) spPlayer.seek(sec*1000);
  else if(audio.getAttribute('src')) audio.currentTime=sec;
  syncLyrics(sec,true);
});
['wheel','touchmove'].forEach(ev=>lyBox.addEventListener(ev,()=>{ lyHold=Date.now()+3500; },{passive:true}));
function showTab(tab){
  lyTab=tab==='lyrics';
  $('cover-wrap').style.display=lyTab?'none':'flex'; $('lyrics-wrap').style.display=lyTab?'block':'none';
  $('tab-cover').classList.toggle('on',!lyTab); $('tab-lyrics').classList.toggle('on',lyTab);
  if(lyTab){ ensureLyrics(); lyHold=0; requestAnimationFrame(()=>syncLyrics(currentPosSec(),true)); }
}
$('tab-cover').onclick=()=>showTab('cover'); $('tab-lyrics').onclick=()=>showTab('lyrics');

/* ---------- ACTION BAR / LIKES ---------- */
const likes=(()=>{ try{ const a=JSON.parse(localStorage.getItem('mm4u_likes')||'[]'); return new Set(Array.isArray(a)?a.map(String):[]); }catch(e){ return new Set(); } })();
let likedMap=(()=>{ try{ const o=JSON.parse(localStorage.getItem('mm4u_liked_tracks')||'{}'); return o&&typeof o==='object'&&!Array.isArray(o)?o:{}; }catch(e){ return {}; } })();
function currentSong(){ return spCur&&spTrack?spTrack:currentPlaylist[currentTrackIndex]; }
function refreshLike(){
  const t=currentSong();
  $('ac-like').classList.toggle('on',!!t&&likes.has(String(t.id)));
  $('ac-pl').classList.toggle('on',!!t&&PL.playlists.some(p=>hasTrack(p,t.id)));   // green when the song is in any playlist
  refreshOfflineBtn();
}
$('ac-like').onclick=()=>{
  const t=currentSong(); if(!t) return; const id=String(t.id);
  if(likes.has(id)){ likes.delete(id); delete likedMap[id]; }
  else{ likes.add(id); likedMap[id]=t; }
  try{
    localStorage.setItem('mm4u_likes',JSON.stringify([...likes]));
    localStorage.setItem('mm4u_liked_tracks',JSON.stringify(likedMap));
  }catch(e){}
  refreshLike();
};

/* ---------- PLAYLISTS (multi category) ---------- */
const slim=t=>({spotify:!!t.spotify,spId:t.spId||'',id:t.id,name:t.name,primaryArtists:t.primaryArtists,album:t.album||'',year:t.year||'',language:t.language||'',duration:t.duration||0,copyright:t.copyright||'',image:t.image,downloadUrl:t.downloadUrl});
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const cleanName=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n||40);
function loadPL(){
  let d=null; try{ d=JSON.parse(localStorage.getItem('mm4u_playlists')||'null'); }catch(e){}
  if(!d||!Array.isArray(d.categories)||!Array.isArray(d.playlists)) d={categories:[],playlists:[]};
  if(!d.categories.some(c=>c.id==='c_default')) d.categories.unshift({id:'c_default',name:'General'});
  d.playlists.forEach(p=>{ if(!Array.isArray(p.tracks)) p.tracks=[]; if(!d.categories.some(c=>c.id===p.catId)) p.catId='c_default'; });
  return d;
}
let PL=loadPL(), plCat='all', plOpen=null;
function savePL(){ try{ localStorage.setItem('mm4u_playlists',JSON.stringify(PL)); }catch(e){ toast('Storage full - could not save playlists'); } }
const getPl=id=>PL.playlists.find(p=>p.id===id);
const catById=id=>PL.categories.find(c=>c.id===id);
const hasTrack=(p,id)=>p.tracks.some(x=>String(x.id)===String(id));
const plCover=p=>{ const t=p.tracks[0]; return (t&&(pickLink(t.image,1)||pickLink(t.image,0)))||LOGO; };

function addCategory(name){
  name=cleanName(name,30); if(!name) return null;
  const ex=PL.categories.find(c=>c.name.toLowerCase()===name.toLowerCase()); if(ex) return ex.id;
  const c={id:uid('c_'),name}; PL.categories.push(c); savePL(); return c.id;
}
function createPlaylist(name,catId){
  name=cleanName(name); if(!name){ toast('Enter a playlist name'); return null; }
  if(!catById(catId)) catId='c_default';
  if(PL.playlists.some(p=>p.catId===catId&&p.name.toLowerCase()===name.toLowerCase())){ toast('That playlist already exists in this category'); return null; }
  const p={id:uid('p_'),name,catId,tracks:[],created:Date.now()}; PL.playlists.push(p); savePL(); return p;
}
/* category <select>s (panel + sheet) */
function catOptions(){ return PL.categories.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')+'<option value="__new__">+ New category…</option>'; }
function fillCats(){
  ['pl-cat','ps-cat'].forEach(id=>{
    const s=$(id), v=s.value; s.innerHTML=catOptions();
    s.value=PL.categories.some(c=>c.id===v)?v:PL.categories[0].id; s.dataset.prev=s.value;
  });
}
async function onCatSelect(e){
  const s=e.target;
  if(s.value!=='__new__'){ s.dataset.prev=s.value; return; }
  const id=addCategory(await uiPrompt('New category name (e.g. Tamil, Malayalam, Workout)'));
  if(!id){ s.value=s.dataset.prev||PL.categories[0].id; return; }
  fillCats(); s.value=id; s.dataset.prev=id;
  if($('pl-panel').classList.contains('open')) renderPanel();
}
$('pl-cat').addEventListener('change',onCatSelect); $('ps-cat').addEventListener('change',onCatSelect);

/* play a list of tracks (playlist) */
function playList(tracks,i,shuf){
  if(!tracks.length){ toast('This playlist is empty'); return; }
  register(tracks); currentPlaylist=tracks.slice();
  if(shuf){ setShuffle(true); i=Math.floor(Math.random()*tracks.length); }
  PlayAudio(currentPlaylist[Math.max(0,i)].id);
}

/* ---- playlists panel (opened from sliding menu) ---- */
function openPanel(){
  closeDrawer(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.(); plOpen=null; fillCats(); renderPanel();
  $('pl-panel').classList.add('open'); syncScroll();
}
function closePanel(){ $('pl-panel').classList.remove('open'); syncScroll(); }
function plRow(p){
  const c=catById(p.catId);
  return `<div class="row pl-row" data-pl="${esc(p.id)}">
    <div class="flex items-center gap-3 flex-1 min-w-0" data-act="open"><img src="${esc(plCover(p))}" alt="">
      <div class="min-w-0"><div class="text-sm truncate text-gray-200">${esc(p.name)}</div>
      <div class="text-xs truncate text-gray-400">${p.tracks.length} song${p.tracks.length===1?'':'s'}${c?' • '+esc(c.name):''}</div></div></div>
    <button class="pl-ic" data-act="play" aria-label="Play"><i class="fas fa-play"></i></button>
    <button class="pl-ic" data-act="rename" aria-label="Rename"><i class="fas fa-pen"></i></button>
    <button class="pl-ic" data-act="del" aria-label="Delete"><i class="fas fa-trash"></i></button></div>`;
}
function plTrackRow(t){
  return `<div class="row" data-id="${esc(t.id)}"><img src="${esc(pickLink(t.image,1)||pickLink(t.image,0))}" alt="">
    <div class="min-w-0 flex-1"><div class="text-sm truncate text-gray-200">${esc(t.name)}</div>
    <div class="text-xs truncate text-gray-400">${esc(t.primaryArtists)}</div></div><span class="text-xs text-gray-500">${formatTime(t.duration)}</span>
    <button class="pl-ic" data-rm="${esc(t.id)}" aria-label="Remove"><i class="fas fa-times"></i></button></div>`;
}
function renderPanel(){
  const body=$('pl-body');
  $('pl-create').style.display=plOpen?'none':'flex';
  icon($('pl-back'),plOpen?'fas fa-arrow-left':'fas fa-times');
  const open=plOpen&&getPl(plOpen);
  if(plOpen&&!open) plOpen=null;
  if(open){
    $('pl-title').textContent='Playlist';
    const c=catById(open.catId);
    body.innerHTML=`<div class="pl-head"><img src="${esc(plCover(open))}" alt="">
        <div class="min-w-0"><div class="text-lg font-semibold truncate">${esc(open.name)}</div>
        <div class="text-xs text-gray-400">${open.tracks.length} song${open.tracks.length===1?'':'s'}${c?' • '+esc(c.name):''}</div></div></div>
      <div class="flex flex-wrap gap-2 my-3 items-center">
        <button class="pl-btn" data-act="playall"><i class="fas fa-play"></i> Play</button>
        <button class="pl-btn sec" data-act="shuffleall"><i class="fas fa-random"></i> Shuffle</button>
        <button class="pl-btn sec" data-act="rename"><i class="fas fa-pen"></i> Rename</button>
        <button class="pl-btn danger" data-act="del"><i class="fas fa-trash"></i> Delete</button>
        <select class="pl-in" id="pl-move" aria-label="Move to category">${PL.categories.map(k=>`<option value="${esc(k.id)}"${k.id===open.catId?' selected':''}>${esc(k.name)}</option>`).join('')}</select>
      </div>
      ${open.tracks.length?open.tracks.map(plTrackRow).join(''):'<div class="text-sm text-gray-500">No songs yet. Open a song and tap Playlist to add it here.</div>'}`;
    markActive(); return;
  }
  $('pl-title').textContent='My Playlists';
  const count=id=>PL.playlists.filter(p=>p.catId===id).length;
  const chips=[`<button class="genre-tag ${plCat==='all'?'on':''}" data-cat="all">All (${PL.playlists.length})</button>`]
    .concat(PL.categories.map(c=>`<button class="genre-tag ${plCat===c.id?'on':''}" data-cat="${esc(c.id)}">${esc(c.name)} (${count(c.id)})</button>`));
  chips.push('<button class="genre-tag" data-act="newcat"><i class="fas fa-plus"></i> Category</button>');
  let h=`<div class="flex flex-wrap">${chips.join('')}</div>`;
  if(plCat!=='all'&&catById(plCat)) h+=`<div class="pl-catbar"><button data-act="rencat">Rename category</button>${plCat!=='c_default'?'<button data-act="delcat">Delete category</button>':''}</div>`;
  else plCat='all';
  PL.categories.filter(c=>plCat==='all'||c.id===plCat).forEach(c=>{
    const list=PL.playlists.filter(p=>p.catId===c.id);
    h+=`<div class="sect">${esc(c.name)} <span class="text-gray-400 font-normal text-sm">${list.length}</span></div>`;
    h+=list.length?list.map(plRow).join(''):'<div class="text-sm text-gray-500">No playlists here yet.</div>';
  });
  body.innerHTML=h; markActive();
}
$('pl-body').addEventListener('click',async e=>{
  const cb=e.target.closest('[data-cat]'); if(cb){ plCat=cb.dataset.cat; renderPanel(); return; }
  const rm=e.target.closest('[data-rm]');
  if(rm){ const p=getPl(plOpen); if(p){ p.tracks=p.tracks.filter(x=>String(x.id)!==rm.dataset.rm); savePL(); renderPanel(); refreshLike(); } return; }
  const a=e.target.closest('[data-act]');
  if(a){
    const act=a.dataset.act, rowEl=a.closest('[data-pl]'), pid=rowEl?rowEl.dataset.pl:plOpen, p=getPl(pid);
    if(act==='newcat'){ const id=addCategory(await uiPrompt('New category name (e.g. Tamil, Malayalam, Workout)')); if(id){ plCat=id; fillCats(); renderPanel(); } }
    else if(act==='rencat'){
      const c=catById(plCat); if(!c) return;
      const n=cleanName(await uiPrompt('Rename category',c.name),30);
      if(n&&!PL.categories.some(k=>k.id!==c.id&&k.name.toLowerCase()===n.toLowerCase())){ c.name=n; savePL(); fillCats(); renderPanel(); }
    }
    else if(act==='delcat'){
      const c=catById(plCat); if(!c||c.id==='c_default') return;
      if(!(await uiConfirm('Delete category "'+c.name+'"? Its playlists move to General.'))) return;
      PL.playlists.forEach(x=>{ if(x.catId===c.id) x.catId='c_default'; });
      PL.categories=PL.categories.filter(k=>k.id!==c.id); plCat='all'; savePL(); fillCats(); renderPanel();
    }
    else if(!p) return;
    else if(act==='open'){ plOpen=p.id; renderPanel(); $('pl-panel').scrollTop=0; }
    else if(act==='play'||act==='playall') playList(p.tracks,0);
    else if(act==='shuffleall') playList(p.tracks,0,true);
    else if(act==='rename'){ const n=cleanName(await uiPrompt('Rename playlist',p.name)); if(n){ p.name=n; savePL(); renderPanel(); } }
    else if(act==='del'){
      if(!(await uiConfirm('Delete playlist "'+p.name+'"?'))) return;
      PL.playlists=PL.playlists.filter(x=>x.id!==p.id); plOpen=null; savePL(); renderPanel(); refreshLike();
    }
    return;
  }
  const tr=e.target.closest('.row[data-id]');
  if(tr&&plOpen){ const p=getPl(plOpen); if(p) playList(p.tracks,p.tracks.findIndex(x=>String(x.id)===tr.dataset.id)); }
});
$('pl-body').addEventListener('change',e=>{
  if(e.target.id!=='pl-move') return;
  const p=getPl(plOpen); if(p){ p.catId=e.target.value; savePL(); renderPanel(); toast('Moved to '+catById(p.catId).name); }
});
$('pl-back').onclick=()=>{ if(plOpen){ plOpen=null; renderPanel(); } else closePanel(); };
function makeFromPanel(){
  const p=createPlaylist($('pl-name').value,$('pl-cat').value); if(!p) return;
  $('pl-name').value=''; plCat='all'; renderPanel(); toast('Playlist created');
}
$('pl-make').onclick=makeFromPanel;
$('pl-name').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); makeFromPanel(); } });
$('dr-playlists').onclick=openPanel;

/* ---- LIVE TV + WAKE LOCK (wake lock is active only while Live TV is open) ---- */
const TV_URL='https://tv23.mukeshlive.workers.dev';
let wakeLock=null, wakeLockStatus='Inactive';      // 'Active' / 'Inactive'

async function requestWakeLock(){
  if(!('wakeLock' in navigator)||wakeLock) return;   // unsupported or already active
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(!$('tv-panel').classList.contains('open')){ lock.release().catch(()=>{}); return; }   // TV was closed while waiting
    wakeLock=lock; wakeLockStatus='Active';
    lock.addEventListener('release',()=>{ if(wakeLock===lock){ wakeLock=null; wakeLockStatus='Inactive'; } });
  }catch(err){ wakeLockStatus='Inactive'; console.warn('Wake lock failed:',err.name,err.message); }
}
async function releaseWakeLock(){
  const lock=wakeLock; wakeLock=null; wakeLockStatus='Inactive';
  if(lock){ try{ await lock.release(); }catch(e){} }
}
/* the browser drops the lock when the tab is hidden; re-take it only if Live TV is still open */
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&$('tv-panel').classList.contains('open')) requestWakeLock();
});

function openTV(){
  closeDrawer(); closeFull(); closePanel(); closeSpotifyPanel(); cb.onCloseAdmin?.();
  audio.pause(); spPause();                           // stop music (site + Spotify) so TV audio doesn't overlap
  const f=$('tv-frame'); if(f.getAttribute('src')!==TV_URL) f.src=TV_URL;   // loads only when opened
  $('tv-panel').classList.add('open'); syncScroll();
  requestWakeLock();                                  // starts on the Live TV click
}
function closeTV(){
  const p=$('tv-panel'); if(!p.classList.contains('open')) return;
  p.classList.remove('open');
  $('tv-frame').src='about:blank';                    // stops the stream
  syncScroll();
  releaseWakeLock();                                  // stops when Live TV closes
}
$('dr-tv').onclick=openTV; $('tv-back').onclick=closeTV; $('hdr-tv').onclick=openTV;
const tvLogo=$('tv-logo');
if(tvLogo){
  const fb=()=>{ if(!tvLogo.dataset.fb){ tvLogo.dataset.fb='1'; tvLogo.src='/image/dreamly5musictv.png'; } };
  tvLogo.addEventListener('error',fb,{once:true});
  if(tvLogo.complete&&tvLogo.naturalWidth===0) fb();
}

/* ---- add-to-playlist sheet (player "Playlist" button) ---- */
function renderSheet(){
  const t=currentSong(); if(!t) return;
  $('ps-song').textContent=t.name+' — '+t.primaryArtists;
  let h='';
  PL.categories.forEach(c=>{
    const list=PL.playlists.filter(p=>p.catId===c.id); if(!list.length) return;
    h+=`<div class="sect">${esc(c.name)}</div>`+list.map(p=>{
      const has=hasTrack(p,t.id);
      return `<div class="row" data-pl="${esc(p.id)}"><i class="ps-tick ${has?'fas fa-check-circle text-green-400':'far fa-circle text-gray-500'}"></i>
        <div class="min-w-0 flex-1"><div class="text-sm truncate text-gray-200">${esc(p.name)}</div>
        <div class="text-xs text-gray-400">${p.tracks.length} song${p.tracks.length===1?'':'s'}</div></div></div>`;
    }).join('');
  });
  $('ps-list').innerHTML=h||'<div class="text-sm text-gray-500 mt-3">No playlists yet. Create one above.</div>';
}
function openSheet(){
  if(!currentSong()) return;
  fillCats(); renderSheet(); $('ps').classList.add('open'); $('ps-ov').classList.add('open');
}
function closeSheet(){ $('ps').classList.remove('open'); $('ps-ov').classList.remove('open'); }
$('ac-pl').onclick=openSheet; $('ps-close').onclick=closeSheet; $('ps-ov').onclick=closeSheet;
$('ps-list').addEventListener('click',e=>{
  const r=e.target.closest('[data-pl]'), t=currentSong(); if(!r||!t) return;
  const p=getPl(r.dataset.pl); if(!p) return;
  if(hasTrack(p,t.id)){ p.tracks=p.tracks.filter(x=>String(x.id)!==String(t.id)); toast('Removed from '+p.name); }
  else{ p.tracks.push(slim(t)); toast('Added to '+p.name); }
  savePL(); renderSheet(); refreshLike(); if($('pl-panel').classList.contains('open')) renderPanel();
});
function makeFromSheet(){
  const t=currentSong(); if(!t) return;
  const p=createPlaylist($('ps-name').value,$('ps-cat').value); if(!p) return;
  p.tracks.push(slim(t)); savePL(); $('ps-name').value='';
  renderSheet(); refreshLike(); if($('pl-panel').classList.contains('open')) renderPanel(); toast('Added to '+p.name);
}
$('ps-make').onclick=makeFromSheet;
$('ps-name').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); makeFromSheet(); } });
fillCats();

/* ---------- DOWNLOAD WITH TAGS (cover, title, album, artist, year, copyright) ---------- */
const u32=n=>new Uint8Array([n>>>24&255,n>>>16&255,n>>>8&255,n&255]);
const cat=(...a)=>{ let l=0; a.forEach(x=>l+=x.length); const o=new Uint8Array(l); let p=0; a.forEach(x=>{o.set(x,p);p+=x.length;}); return o; };
const str4=t=>new Uint8Array([...t].map(c=>c.charCodeAt(0)&255));
const utf16=t=>{ const o=new Uint8Array(2+t.length*2); o[0]=255; o[1]=254; for(let i=0;i<t.length;i++){ const c=t.charCodeAt(i); o[2+i*2]=c&255; o[3+i*2]=c>>8; } return o; };
const id3f=(id,body)=>cat(str4(id),u32(body.length),new Uint8Array(2),body);
const id3t=(id,t)=>id3f(id,cat(new Uint8Array([1]),utf16(t)));
function tagMP3(buf,g){
  let u=buf instanceof Uint8Array?buf:new Uint8Array(buf);
  if(u.length>=10&&u[0]===73&&u[1]===68&&u[2]===51){
    const skip=10+(((u[6]&127)<<21)|((u[7]&127)<<14)|((u[8]&127)<<7)|(u[9]&127));
    if(skip<u.length) u=u.subarray(skip);
  }
  const fr=[id3t('TIT2',g.title),id3t('TPE1',g.artist)];
  if(g.album) fr.push(id3t('TALB',g.album));
  if(g.year) fr.push(id3t('TYER',g.year));
  if(g.copy) fr.push(id3t('TCOP',g.copy));
  if(g.cover) fr.push(id3f('APIC',cat(new Uint8Array([0]),str4(g.cover.mime),new Uint8Array([0,3,0]),g.cover.data)));
  const body=cat(...fr), n=body.length;
  return new Blob([str4('ID3'),new Uint8Array([3,0,0,n>>21&127,n>>14&127,n>>7&127,n&127]),body,u],{type:'audio/mpeg'});
}
async function toMP3(buf,kbps,onPct){
  if(typeof lamejs==='undefined') throw new Error('MP3 encoder (lamejs) did not load');
  const AC=window.AudioContext||window.webkitAudioContext, ctx=new AC();
  let ab; try{ ab=await ctx.decodeAudioData(buf.slice(0)); } finally{ if(ctx.close) ctx.close(); }
  const ch=Math.min(ab.numberOfChannels,2), enc=new lamejs.Mp3Encoder(ch,ab.sampleRate,kbps);
  const i16=f=>{ const o=new Int16Array(f.length); for(let i=0;i<f.length;i++){ const x=Math.max(-1,Math.min(1,f[i])); o[i]=x<0?x*32768:x*32767; } return o; };
  const L=i16(ab.getChannelData(0)), R=ch>1?i16(ab.getChannelData(1)):null, out=[], S=1152*20;
  for(let i=0,n=0;i<L.length;i+=S,n++){
    const d=R?enc.encodeBuffer(L.subarray(i,i+S),R.subarray(i,i+S)):enc.encodeBuffer(L.subarray(i,i+S));
    if(d.length) out.push(new Uint8Array(d));
    if(n%10===0){ onPct(Math.round(i/L.length*100)); await new Promise(res=>setTimeout(res)); }
  }
  const e=enc.flush(); if(e.length) out.push(new Uint8Array(e));
  return cat(...out);
}
async function fetchCover(t){
  const arr=Array.isArray(t.image)?t.image:[]; let src=pickLink(arr,arr.length-1);
  if(!src) return null;
  for(const u of [src.replace(/(50x50|150x150)/,'500x500'),src]){
    try{ const r=await fetch(u); if(!r.ok) continue; const d=new Uint8Array(await r.arrayBuffer());
      return {data:d,mime:(d[0]===137&&d[1]===80)?'image/png':'image/jpeg'}; }catch(e){}
  }
  return null;
}
/* Spotify audio is protected and cannot be saved. For a Spotify song we look for the same title in the site's own library and download that version instead. */
const spClean=n=>lyClean(String(n||'').split('|')[0]).replace(/\s*[-–]\s*(lo-?fi|chill\s?hop|slowed|reverb|sped up|remix|reprise|acoustic|cover|version)\b.*$/i,'').trim();
const lev=(a,b)=>{ const m=[...Array(a.length+1)].map((_,i)=>[i,...Array(b.length).fill(0)]); for(let j=1;j<=b.length;j++) m[0][j]=j;
  for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(a[i-1]===b[j-1]?0:1)); return m[a.length][b.length]; };
const near=(a,b)=>a===b||(a.length>=5&&b.length>=5&&lev(a,b)<=1);          // tolerates one spelling slip (Malayalam/Tamil transliteration)
async function findLibraryMatch(name,artist){
  const title=spClean(name)||String(name||''), ans=String(artist||'').split(',').map(x=>lyNorm(lyClean(x))).filter(Boolean), an=ans[0]||'';
  const toks=x=>lyNorm(x).split(' ').filter(Boolean), tt=toks(title);
  const res={t:null,artistOk:false,title};
  if(!tt.length) return res;
  const score=t=>{
    const n=toks(lyClean(t.name)||t.name); if(!tt.every(w=>n.some(x=>near(w,x)))) return 0;   // every title word must be there
    let sc=(n.length===tt.length&&tt.every((w,i)=>near(w,n[i])))?1:0.8;
    const pa=lyNorm(t.primaryArtists); if(ans.some(x=>pa.includes(x))) sc+=1;                // any listed artist matches
    return sc;
  };
  const seen=new Set(), queries=[...new Set([(title+' '+an).trim(),title,tt.length>2?tt.slice(0,2).join(' '):''].filter(Boolean))]; let best=null, bs=0, fails=0;
  for(const q of queries){
    let list=[]; try{ list=(await fetchSearch(q,30,1)).map(normalize); }catch(e){ fails++; continue; }
    for(const t of list){
      if(!t.id||seen.has(t.id)||!pickLink(t.downloadUrl,0)) continue;
      seen.add(t.id); const sc=score(t); if(sc>bs){ bs=sc; best=t; }
    }
    if(bs>=1.8) break;
  }
  if(fails===queries.length) throw new Error('library is not reachable');
  if(best&&(bs>=1.8||(bs>=1&&(!ans.length||tt.length>=2)))){ res.t=best; res.artistOk=bs>=1.8||!ans.length; }
  return res;
}
async function downloadSpotifyMatch(name,artist){
  if(downloading) return;
  downloading=true;
  const lab=$('ac-download').querySelector('span'); lab.textContent='Finding...'; toast('Looking for this song in the library…');
  let m=null, err='';
  try{ m=await findLibraryMatch(name,artist); }catch(e){ err=e.message; }
  lab.textContent='Download';
  downloading=false;
  if(err){ await uiAlert('Could not search the library: '+err); return; }
  if(!m||!m.t){ await uiAlert('Not found in the library.\nSearched for: "'+(m?m.title:name)+'"\nSo this song cannot be downloaded here.'); return; }
  if(!m.artistOk&&!(await uiConfirm('The exact version was not found.\nDownload "'+m.t.name+'" by '+m.t.primaryArtists+' from the library instead?'))) return;
  toast('Downloading: '+m.t.name);
  await downloadSong(m.t);
}
function triggerFileSave(blob,t){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  const fname=(t.name+' - '+t.primaryArtists).replace(/[\\/:*?"<>|]+/g,'').replace(/^\.+/,'').trim().slice(0,120)||'track';
  a.download=fname+'.mp3';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function downloadSong(track){
  if(!track&&spCur){
    if(!isAppOnline()){ await uiAlert('No internet connection. Connect to the internet to download this song.'); return; }
    if(spTrack) await downloadSpotifyMatch(spTrack.name,spTrack.primaryArtists);
    return;
  }
  if(downloading) return;                                   // ignore double taps while a download is running
  const t=track||currentSong(); if(!t) return;
  const sid=String(t.id);
  const lab=$('ac-download').querySelector('span');
  const done=()=>{ downloading=false; refreshOfflineBtn(); };
  const fail=msg=>{ done(); uiAlert(msg); };

  // If already saved offline, export MP3 directly from IndexedDB (works 100% offline!)
  if(offlineMeta.has(sid)){
    downloading=true;
    lab.textContent='Exporting...';
    try{
      const rec=await offGet(sid);
      if(rec&&rec.audioBlob){
        const raw=new Uint8Array(await rec.audioBlob.arrayBuffer());
        let cover=null;
        if(rec.coverBlob){
          const cd=new Uint8Array(await rec.coverBlob.arrayBuffer());
          cover={data:cd,mime:rec.coverBlob.type||'image/jpeg'};
        }
        const blob=tagMP3(raw,{title:t.name,artist:t.primaryArtists,album:t.album||'',year:String(t.year||''),copy:t.copyright||'',cover});
        triggerFileSave(blob,t);
        done(); toast('Exported offline MP3');
        return;
      }
    }catch(e){}
    downloading=false;
    if(!isAppOnline()) return fail('Could not read the saved offline copy.');
  }

  if(!isAppOnline()){
    await uiAlert('No internet connection. Connect to the internet to download this song for offline playback.');
    return;
  }

  const url=pickLink(t.downloadUrl,bitrateIndex()); if(!url) return;
  let buf;
  downloading=true;
  try{
    lab.textContent='Getting...';
    if(!t.copyright||!t.album){ const d=await fetchSongDetails(t.id); if(d){ t.album=t.album||d.album; t.copyright=t.copyright||d.copyright; t.year=t.year||d.year; } }
    const r=await fetch(url); if(!r.ok) throw new Error('HTTP '+r.status);
    buf=await r.arrayBuffer();
  }catch(err){
    console.error(err);
    return fail(!isAppOnline()
      ?'No internet connection. Please check your network and try again.'
      :'The audio server blocked in-page downloads (CORS), so this song could not be saved.');
  }
  try{
    if(buf.byteLength<4) throw new Error('Empty audio file received');
    const h=new Uint8Array(buf,0,4), isMP3=(h[0]===73&&h[1]===68&&h[2]===51)||(h[0]===255&&(h[1]&224)===224);
    let mp3;
    if(isMP3) mp3=new Uint8Array(buf);
    else mp3=await toMP3(buf,{4:320,3:160,2:96,1:48}[bitrateIndex()]||128,p=>lab.textContent='Convert '+p+'%');   // bitrates match the dropdown labels
    lab.textContent='Saving...';
    const cover=await fetchCover(t);
    const audioBlob=new Blob([mp3],{type:'audio/mpeg'});
    const coverBlob=cover?new Blob([cover.data],{type:cover.mime||'image/jpeg'}):null;
    const savedRec={
      ...slim(t),
      id:sid,
      audioBlob,
      mime:'audio/mpeg',
      coverBlob,
      lyrics:lyCache[t.id]||null,
      size:audioBlob.size+(coverBlob?coverBlob.size:0),
      savedAt:Date.now()
    };
    let savedOffline=false;
    try{
      await offPut(savedRec);
      if(coverBlob) setOfflineCover(sid,coverBlob);
      offlineMeta.set(sid,{...savedRec,audioBlob:undefined,coverBlob:undefined,mimeHint:(coverBlob&&coverBlob.type)||''});
      savedOffline=true;
      updateOfflineUi();
      if(curView==='offline') renderOfflineView();
    }catch(dbErr){ console.warn('Offline save failed:',dbErr); }
    lab.textContent='Tagging...';
    const g={title:t.name,artist:t.primaryArtists,album:t.album||'',year:String(t.year||''),copy:t.copyright||'',cover};
    const blob=tagMP3(mp3,g);
    triggerFileSave(blob,t);
    done(); toast(savedOffline?'Saved for offline & downloaded':'Download started');
  }catch(err){ console.error(err); fail('Could not create the MP3: '+err.message); }
}
$('ac-download').onclick=()=>downloadSong();
$('ac-share').onclick=async()=>{
  const t=currentSong(); if(!t) return;
  const data={title:t.name,text:t.name+' - '+t.primaryArtists+' | MUKESH MUSIC 4U',url:t.spotify?'https://open.spotify.com/track/'+encodeURIComponent(t.spId):location.href};
  try{
    if(navigator.share) await navigator.share(data);
    else if(navigator.clipboard&&navigator.clipboard.writeText){ await navigator.clipboard.writeText(data.text+' '+data.url); toast('Link copied'); }
    else toast('Sharing is not supported in this browser');
  }catch(e){}
};

/* ---------- search ---------- */
async function SaavnSearch(){ const q=$('saavn-search-box').value.trim(); if(!q||q===lastSearch) return; await doSaavnSearch(q); }
async function doSaavnSearch(query,NotScroll,isMore){
  if(!query) return;
  const tok=++searchToken;                           // newest request wins; slow older replies are dropped
  viewLiked=false;
  closeTV(); closePanel(); closeSpotifyPanel(); cb.onCloseAdmin?.();        // searching from Live TV / playlists / Spotify / Admin goes back to results
  setView('home');
  const nextPage=isMore?page_index+1:1;
  if(!isAppOnline()){
    loadMoreBtn.style.display='none';
    if(!isMore) showOfflineState('No internet connection','Check your internet connection or play songs you saved offline.',()=>doSaavnSearch(query,NotScroll,false));
    else toast('No internet connection');
    return;
  }
  if(!isMore) showLoader();
  try{
    const results=(await fetchSearch(query,PAGE_SIZE,nextPage)).map(normalize).filter(t=>t&&t.id);
    if(tok!==searchToken) return;
    if(!results.length){ if(!isMore) showError('No results found'); loadMoreBtn.style.display='none'; return; }
    page_index=nextPage; lastSearch=query; markGenre(query);
    if(isMore) currentPlaylist=currentPlaylist.concat(results);
    else{
      const cur=currentSong(); currentPlaylist=results; currentTrackIndex=-1; results_objects={}; grid.innerHTML='';
      if(cur){
        results_objects[cur.id]={track:cur};
        const i=results.findIndex(t=>String(t.id)===String(cur.id));
        if(i>=0) currentTrackIndex=i; else{ currentPlaylist=[cur,...results]; currentTrackIndex=0; }
      }
    }
    register(results);
    grid.insertAdjacentHTML('beforeend',results.map(createSongCard).join(''));
    if(!NotScroll&&!isMore) grid.scrollIntoView({behavior:'smooth'});
    loadMoreBtn.style.display=results.length<PAGE_SIZE?'none':'inline-block';
    markActive();
  }catch(err){
    if(tok!==searchToken) return;
    console.error(err);
    if(!isAppOnline()&&!isMore) showOfflineState('No internet connection','Check your internet connection or play songs you saved offline.',()=>doSaavnSearch(query,NotScroll,false));
    else isMore?uiAlert('Could not load more: '+err.message):showError(err.message);
  }
}
loadMoreBtn.addEventListener('click',()=>{
  const old=loadMoreBtn.textContent; loadMoreBtn.textContent='Loading...'; loadMoreBtn.disabled=true;
  const job=(curView==='playlists'&&!aplViewingSongs)
    ?loadApiPlaylists(aplLang,true)
    :doSaavnSearch(lastSearch,true,true);
  job.finally(()=>{ loadMoreBtn.textContent=old; loadMoreBtn.disabled=false; });
});
$('saavn-search-trigger').addEventListener('click',SaavnSearch);
$('saavn-search-box').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); SaavnSearch(); } });

/* ---------- shortcuts / bitrate ---------- */
document.addEventListener('keydown',e=>{
  if(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(e.target.tagName)) return;
  if(e.code==='Space'){ e.preventDefault(); togglePlay(); }
  else if(e.code==='ArrowLeft'&&e.ctrlKey) prevSong();
  else if(e.code==='ArrowRight'&&e.ctrlKey) nextSong();
});
let pendingSeekHandler=null;
$('saavn-bitrate').addEventListener('change',()=>{
  const t=currentSong(); if(!t||spCur||!audio.getAttribute('src')) return;
  const pos=audio.currentTime, was=!audio.paused, u=pickLink(t.downloadUrl,bitrateIndex()); if(!u) return;
  if(pendingSeekHandler){ audio.removeEventListener('loadedmetadata',pendingSeekHandler); pendingSeekHandler=null; }
  audio.src=u;
  pendingSeekHandler=function f(){
    if(isFinite(audio.duration)&&audio.duration>0) audio.currentTime=Math.min(pos,audio.duration);
    audio.removeEventListener('loadedmetadata',f);
    if(pendingSeekHandler===f) pendingSeekHandler=null;
  };
  audio.addEventListener('loadedmetadata',pendingSeekHandler);
  if(was) audio.play().catch(e=>{ if(e.name!=='AbortError') console.error(e); });
});

/* ---------- SLIDING MENU ---------- */
const drawer=$('drawer'), dov=$('drawer-ov');
const openDrawer=()=>{ drawer.classList.add('open'); dov.classList.add('open'); };
const closeDrawer=()=>{ drawer.classList.remove('open'); dov.classList.remove('open'); };
$('menu-btn').onclick=openDrawer; dov.onclick=closeDrawer;
/* one Escape handler: closes the top-most layer only */
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape') return;
  if($('splash')&&!$('splash').classList.contains('hide')){ $('splash').click(); return; }
  if($('mm-modal-ov').classList.contains('open')){
    const isCancelVisible=$('mm-modal-cancel').style.display!=='none';
    const isPrompt=$('mm-modal-in').style.display!=='none';
    mmCloseModal(isCancelVisible?(isPrompt?null:false):true);
  }
  else if($('ps').classList.contains('open')) closeSheet();
  else if($('full-player').classList.contains('open')) closeFull();
  else if(drawer.classList.contains('open')) closeDrawer();
  else if($('tv-panel').classList.contains('open')) closeTV();
  else if($('spotify-panel').classList.contains('open')){ if(spDetailItem) closeSpDetail(); else closeSpotifyPanel(); }
  else if($('admin-panel')?.classList.contains('open')) cb.onCloseAdmin?.();
  else if($('pl-panel').classList.contains('open')) closePanel();
});

$('dr-home').onclick=()=>{
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.(); $('saavn-search-box').value='';
  doSaavnSearch(homeLang,true); window.scrollTo({top:0,behavior:'smooth'});
};

function showLiked(){
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.(); viewLiked=true; ++searchToken; markGenre(''); setView('liked');
  const arr=Object.values(likedMap).filter(t=>t&&typeof t==='object'&&t.id); lastSearch=''; loadMoreBtn.style.display='none';
  if(!arr.length){
    grid.innerHTML='<div class="col-span-full text-center text-gray-400">No liked songs yet. Tap Like in the player.</div>';
    return;
  }
  const cur=audio.getAttribute('src')?currentSong():null;
  register(arr);
  if(cur){
    results_objects[cur.id]={track:cur};
    const i=arr.findIndex(t=>String(t.id)===String(cur.id));
    if(i>=0){ currentPlaylist=arr.slice(); currentTrackIndex=i; }
    else{ currentPlaylist=[cur,...arr]; currentTrackIndex=0; }
  }else{ currentPlaylist=arr.slice(); currentTrackIndex=-1; }
  grid.innerHTML=arr.map(createSongCard).join('');
  window.scrollTo({top:0,behavior:'smooth'}); markActive();
}
/* ---------- VIEWS / RECENT / NEW RELEASES ---------- */
let curView='home';
function setView(v){
  curView=v;
  $('nr-bar').classList.toggle('show',v==='new');
  $('apl-bar').classList.toggle('show',v==='playlists');
  $('offline-head').classList.toggle('show',v==='offline');
  $('genre-bar').classList.toggle('hide',v!=='home');
  if(v!=='playlists') aplLoadingAll=false;
  if(v!=='home'&&v!=='playlists') loadMoreBtn.style.display='none';
}
/* show a list of songs/albums in the grid; only playable songs become the queue */
function showList(arr,title){
  register(arr);
  const cur=audio.getAttribute('src')?currentSong():null, songs=arr.filter(t=>!t.isAlbum);
  currentPlaylist=songs.slice(); currentTrackIndex=-1;
  if(cur){
    results_objects[cur.id]={track:cur};
    const i=songs.findIndex(t=>String(t.id)===String(cur.id));
    if(i>=0) currentTrackIndex=i; else{ currentPlaylist=[cur,...songs]; currentTrackIndex=0; }
  }
  grid.innerHTML=(title?`<div class="view-title">${esc(title)}</div>`:'')+arr.map(createSongCard).join('');
  window.scrollTo({top:0,behavior:'smooth'}); markActive();
}
/* Recently played */
const RKEY='mm4u_recent';
let recent=(()=>{ try{ const a=JSON.parse(localStorage.getItem(RKEY)||'[]'); return Array.isArray(a)?a.filter(x=>x&&typeof x==='object'&&x.id):[]; }catch(e){ return []; } })();
function addRecent(t){
  recent=[slim(t),...recent.filter(x=>String(x.id)!==String(t.id))].slice(0,30);
  try{ localStorage.setItem(RKEY,JSON.stringify(recent)); }catch(e){}
}
function showRecent(){
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.(); viewLiked=false; ++searchToken; markGenre(''); lastSearch=''; setView('recent');
  if(!recent.length){ grid.innerHTML='<div class="col-span-full text-center text-gray-400">Nothing played yet.</div>'; return; }
  showList(recent.slice(),'Recently Played');
}
/* New releases: horizontal language bar */
const NR_LANGS=['Tamil','Malayalam','Hindi','English','Telugu','Kannada'];
const NR_ALLOWED=new Set(NR_LANGS.map(l=>l.toLowerCase()));
let nrLang='tamil'; const nrBar=$('nr-bar');
nrBar.innerHTML=NR_LANGS.map(l=>`<button class="genre-tag" data-lang="${l.toLowerCase()}">${l}</button>`).join('');
nrBar.addEventListener('click',e=>{ const b=e.target.closest('[data-lang]'); if(b) loadNew(b.dataset.lang); });
function markLang(){ nrBar.querySelectorAll('.genre-tag').forEach(b=>b.classList.toggle('on',b.dataset.lang===nrLang)); }
function showNew(){
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.(); viewLiked=false; markGenre(''); setView('new');
  window.scrollTo({top:0,behavior:'smooth'}); loadNew(nrLang);
}
async function loadNew(lang){
  const safeLang=String(lang||'').toLowerCase();
  if(!NR_ALLOWED.has(safeLang)) return;
  nrLang=safeLang; markLang(); lastSearch=''; loadMoreBtn.style.display='none';
  if(!isAppOnline()){
    showOfflineState('No internet connection','Connect to the internet to load New Releases, or play your saved offline songs.',()=>loadNew(safeLang));
    return;
  }
  const tok=++searchToken; showLoader();
  try{
    const r=await fetch(`${API_BASE}/new-releases/${encodeURIComponent(safeLang)}`);
    if(!r.ok) throw new Error('HTTP '+r.status);
    const arr=pickResults(await r.json()).map(normalize).filter(t=>t&&t.id);
    if(tok!==searchToken) return;
    arr.forEach(t=>{ t.isAlbum=!pickLink(t.downloadUrl,0); });
    if(!arr.length) return showError('No new releases found');
    showList(arr,'New Releases - '+safeLang.charAt(0).toUpperCase()+safeLang.slice(1));
  }catch(err){
    if(tok!==searchToken) return;
    if(!isAppOnline()) showOfflineState('No internet connection','Connect to the internet to load New Releases, or play your saved offline songs.',()=>loadNew(safeLang));
    else showError('Could not load new releases: '+err.message);
  }
}
/* if the API returns albums instead of songs, open the album's songs */
async function openAlbum(t){
  const tok=++searchToken; showLoader();
  const aid=encodeURIComponent(String(t.id));
  let songs=[];
  for(const u of [`${API_BASE}/albums?id=${aid}`,`${API_BASE}/albums/${aid}`]){
    try{
      const r=await fetch(u); if(!r.ok) continue;
      songs=pickResults(await r.json()).map(normalize).filter(x=>x&&x.id&&pickLink(x.downloadUrl,0));
      if(songs.length) break;
    }catch(e){}
  }
  if(tok!==searchToken) return;
  if(!songs.length) return showError('Could not load songs for this album');
  showList(songs,t.name);
}
/* API Playlists: all playlists across languages with no arbitrary limit */
const APL_PAGE_SIZE=40;
let aplLang='tamil', aplPage=0, aplTotal=0, aplItems=[], aplSeen=new Set(), aplHasMore=false, aplViewingSongs=false, aplLoadingAll=false, aplFetching=false, aplEmptyStreak=0, aplToken=0;
const aplLangs=$('apl-langs'), aplInfo=$('apl-info'), aplBack=$('apl-back'), aplLoadAll=$('apl-loadall');
aplLangs.innerHTML=NR_LANGS.map(l=>`<button type="button" class="genre-tag" data-lang="${l.toLowerCase()}">${l}</button>`).join('');
aplLangs.addEventListener('click',e=>{ const b=e.target.closest('[data-lang]'); if(b) loadApiPlaylists(b.dataset.lang,false); });
function markAplLang(){ aplLangs.querySelectorAll('.genre-tag').forEach(b=>b.classList.toggle('on',b.dataset.lang===aplLang)); }
function updateAplUi(){
  const label=aplLang.charAt(0).toUpperCase()+aplLang.slice(1);
  if(aplViewingSongs){
    aplBack.style.display='inline-flex';
    aplLoadAll.style.display='none';
    loadMoreBtn.style.display='none';
    return;
  }
  aplBack.style.display='none';
  if(!aplItems.length) aplInfo.textContent=label+' Playlists';
  else if(aplTotal>0) aplInfo.textContent=`${label} • Showing ${aplItems.length} of ${aplTotal} playlists`;
  else aplInfo.textContent=`${label} • ${aplItems.length} playlists loaded`;
  loadMoreBtn.style.display=aplHasMore&&!aplLoadingAll?'inline-block':'none';
  if(aplHasMore||aplLoadingAll){
    aplLoadAll.style.display='inline-flex';
    aplLoadAll.innerHTML=aplLoadingAll?'<i class="fas fa-stop"></i>Stop':'<i class="fas fa-layer-group"></i>Load All';
  }else{
    aplLoadAll.style.display='none';
  }
}
function normalizeApiPlaylist(p){
  if(!p||typeof p!=='object'||p.id==null) return null;
  return {
    id:'apl_'+String(p.id),
    aplId:String(p.id),
    isPlaylist:true,
    name:decode(p.name||p.title||'Playlist'),
    primaryArtists:decode(p.subtitle||(p.language?p.language.charAt(0).toUpperCase()+p.language.slice(1)+' Playlist':'Playlist')),
    songCount:Number(p.songCount||p.list_count||0)||0,
    language:p.language||aplLang,
    image:p.image||[],
    downloadUrl:[]
  };
}
function showApiPlaylists(){
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.();
  viewLiked=false; markGenre(''); setView('playlists');
  window.scrollTo({top:0,behavior:'smooth'});
  loadApiPlaylists(aplLang,false);
}
function renderAplGrid(){
  results_objects={};
  register(aplItems);
  grid.innerHTML=aplItems.map(createSongCard).join('');
  markActive();
}
async function loadApiPlaylists(lang,isMore){
  const safeLang=String(lang||'').toLowerCase();
  if(!NR_ALLOWED.has(safeLang)) return;
  if(isMore&&aplFetching) return;
  if(!isMore){
    aplLoadingAll=false; aplEmptyStreak=0;
    aplLang=safeLang; aplPage=0; aplTotal=0; aplItems=[]; aplSeen=new Set(); aplHasMore=false; aplViewingSongs=false;
    markAplLang(); lastSearch=''; loadMoreBtn.style.display='none'; aplBack.style.display='none'; aplLoadAll.style.display='none';
    if(!isAppOnline()){
      aplInfo.textContent='No internet connection';
      showOfflineState('No internet connection','Connect to the internet to browse Playlists, or play your saved offline songs.',()=>loadApiPlaylists(safeLang,false));
      return;
    }
    aplInfo.textContent=`Loading ${safeLang.charAt(0).toUpperCase()+safeLang.slice(1)} playlists...`;
    showLoader();
  }
  const tok=isMore?aplToken:++aplToken;
  const sTok=++searchToken;
  const nextPage=aplPage+1;
  aplFetching=true;
  try{
    const r=await fetch(`${API_BASE}/search/playlists?query=${encodeURIComponent(safeLang)}&page=${nextPage}&limit=${APL_PAGE_SIZE}`);
    if(!r.ok) throw new Error('HTTP '+r.status);
    const j=await r.json();
    if(tok!==aplToken||sTok!==searchToken||curView!=='playlists') return;
    const raw=pickResults(j);
    const total=Number(j&&j.data&&j.data.total||j&&j.total||0)||0;
    if(total>0) aplTotal=total;
    const added=[];
    for(const item of raw){
      const pl=normalizeApiPlaylist(item);
      if(!pl||aplSeen.has(pl.aplId)) continue;
      aplSeen.add(pl.aplId);
      aplItems.push(pl);
      added.push(pl);
    }
    aplPage=nextPage;
    aplEmptyStreak=added.length?0:aplEmptyStreak+1;
    aplHasMore=raw.length>=APL_PAGE_SIZE&&(aplTotal===0||aplPage*APL_PAGE_SIZE<aplTotal)&&aplEmptyStreak<3;
    if(!isMore){
      if(!aplItems.length){ showError('No playlists found'); updateAplUi(); return; }
      renderAplGrid();
    }else if(added.length){
      register(added);
      grid.insertAdjacentHTML('beforeend',added.map(createSongCard).join(''));
      markActive();
    }
    updateAplUi();
  }catch(err){
    if(tok!==aplToken||sTok!==searchToken) return;
    aplLoadingAll=false;
    if(!isAppOnline()&&!isMore){ aplInfo.textContent='No internet connection'; showOfflineState('No internet connection','Connect to the internet to browse Playlists, or play your saved offline songs.',()=>loadApiPlaylists(safeLang,false)); }
    else if(isMore){ toast('Could not load more playlists: '+err.message); updateAplUi(); }
    else{ aplInfo.textContent='Could not load playlists'; showError('Could not load playlists: '+err.message); }
  }finally{
    if(tok===aplToken) aplFetching=false;
  }
}
aplLoadAll.addEventListener('click',async()=>{
  if(aplLoadingAll){ aplLoadingAll=false; updateAplUi(); return; }
  if(!aplHasMore||aplViewingSongs) return;
  aplLoadingAll=true;
  const tok=aplToken;
  updateAplUi();
  while(aplLoadingAll&&aplHasMore&&tok===aplToken&&curView==='playlists'&&!aplViewingSongs){
    await loadApiPlaylists(aplLang,true);
  }
  if(tok===aplToken){ aplLoadingAll=false; updateAplUi(); }
});
aplBack.addEventListener('click',()=>{
  if(!aplItems.length){ loadApiPlaylists(aplLang,false); return; }
  ++searchToken;
  aplViewingSongs=false;
  renderAplGrid();
  updateAplUi();
  window.scrollTo({top:0,behavior:'smooth'});
});
async function openApiPlaylist(pl){
  if(!pl||!pl.aplId) return;
  aplLoadingAll=false;
  aplViewingSongs=true;
  aplInfo.textContent=`Loading "${pl.name}"...`;
  updateAplUi();
  const tok=++searchToken;
  const pid=encodeURIComponent(pl.aplId);
  showLoader();
  const songs=[], seenIds=new Set();
  try{
    for(let page=1;;page++){
      const r=await fetch(`${API_BASE}/playlists?id=${pid}&page=${page}&limit=100`);
      if(!r.ok) break;
      const j=await r.json();
      if(tok!==searchToken) return;
      const arr=j&&j.data&&Array.isArray(j.data.songs)?j.data.songs:pickResults(j);
      if(!arr.length) break;
      let added=0;
      for(const raw of arr){
        const n=normalize(raw);
        if(!n||!n.id||seenIds.has(String(n.id))||!pickLink(n.downloadUrl,0)) continue;
        seenIds.add(String(n.id));
        songs.push(n);
        added++;
      }
      if(!added||arr.length<50) break;
    }
    if(tok!==searchToken) return;
    if(!songs.length){ aplInfo.textContent=pl.name; showError('No playable songs found in this playlist'); return; }
    aplInfo.textContent=`${pl.name} • ${songs.length} songs`;
    showList(songs,pl.name);
  }catch(err){
    if(tok===searchToken){ aplInfo.textContent=pl.name; showError('Could not load playlist: '+err.message); }
  }
}
function renderOfflineView(){
  const list=[...offlineMeta.values()].sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
  updateOfflineUi();
  if(!list.length){
    grid.innerHTML='<div class="off-empty-box"><i class="fas fa-download" style="color:#818cf8"></i><div class="text-base font-semibold text-white">No offline songs yet</div><div class="text-sm text-gray-400 mt-1">Open any song online and tap Download to save it here for offline playback.</div></div>';
    return;
  }
  showList(list,'');
}
async function removeOfflineSong(id){
  try{ await offDel(id); }catch(e){}
  setOfflineCover(id,null);
  offlineMeta.delete(String(id));
  updateOfflineUi();
  if(curView==='offline') renderOfflineView();
  toast('Removed from offline downloads');
}
function showOffline(isAuto){
  autoOfflineOnLoad=isAuto===true;
  closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); cb.onCloseAdmin?.();
  viewLiked=false; ++searchToken; markGenre(''); lastSearch=''; setView('offline');
  renderOfflineView();
  window.scrollTo({top:0,behavior:'smooth'});
}
$('dr-offline').onclick=()=>showOffline(false);
$('off-bar-btn').onclick=()=>showOffline(false);
$('off-clear-all').onclick=async()=>{
  if(!offlineMeta.size||!(await uiConfirm('Delete all saved offline songs?'))) return;
  try{ await offClear(); }catch(e){}
  clearOfflineCovers();
  offlineMeta.clear();
  updateOfflineUi();
  if(curView==='offline') renderOfflineView();
  toast('Offline downloads cleared');
};
$('dr-recent').onclick=showRecent;
$('dr-new').onclick=showNew;
$('dr-api-playlists').onclick=showApiPlaylists;
$('dr-clear-recent').onclick=async e=>{
  e.preventDefault(); if(!(await uiConfirm('Clear recently played?'))) return;
  recent=[]; try{ localStorage.removeItem(RKEY); }catch(_){}
  if(curView==='recent') showRecent();
};
$('dr-liked').onclick=showLiked;
$('dr-dev').onclick=()=>$('dev-sub').classList.toggle('open');

const clearBtn=$('dr-clear');
if(clearBtn) clearBtn.onclick=async e=>{
  e.preventDefault();
  if(!(await uiConfirm('Remove all liked songs?'))) return;
  likes.clear(); likedMap={};
  try{ localStorage.removeItem('mm4u_likes'); localStorage.removeItem('mm4u_liked_tracks'); }catch(_){}
  refreshLike();
  if(viewLiked) showLiked();
};

const runOnLoad=(fn)=>{
  if(document.readyState!=='loading') fn();
  else window.addEventListener('DOMContentLoaded',fn,{once:true});
};
runOnLoad(async()=>{
  await offInit();
  updateOnlineBanner();
  if(!isAppOnline()){
    if(offlineMeta.size) showOffline(true);
    else showOfflineState('No internet connection','Connect to the internet to browse music, or download songs when online to play offline.',()=>doSaavnSearch(homeLang,true));
    return;
  }
  doSaavnSearch(homeLang,true);
});
// Register service worker for offline app shell (always check server for updates when online)
if('serviceWorker' in navigator){
  runOnLoad(()=>{
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
      swReg=reg;
      if(isAppOnline()) reg.update().catch(()=>{});
    }).catch(()=>{});
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'&&swReg&&isAppOnline()) swReg.update().catch(()=>{});
  });
}
// In-app install prompt (works across Android, iOS/iPadOS, Tablet & Desktop browsers)
(function(){
  const btn=$('dr-install'); if(!btn) return;
  const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
  if(isStandalone()){ btn.style.display='none'; return; }
  btn.style.display='flex';
  const ua=(navigator.userAgent||'').toLowerCase();
  const isIOS=/iphone|ipad|ipod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const isFirefox=/firefox|fxios/.test(ua);
  const isSamsung=/samsungbrowser/.test(ua);
  const isEdge=/edga|edgios|edg\//.test(ua);
  const isAndroid=/android/.test(ua);
  let deferred=null;
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault(); deferred=e; btn.style.display='flex';
  });
  window.addEventListener('appinstalled',()=>{ deferred=null; btn.style.display='none'; toast('App installed'); });
  btn.addEventListener('click',async()=>{
    closeDrawer();
    if(deferred){
      try{
        await deferred.prompt();
        const c=await deferred.userChoice;
        if(c&&c.outcome==='accepted') btn.style.display='none';
      }catch(e){}
      deferred=null;
      return;
    }
    if(isIOS){
      await uiAlert('To install on iPhone / iPad:\n1. Open this page in Safari (or Chrome).\n2. Tap the Share button.\n3. Tap "Add to Home Screen", then "Add".');
    }else if(isFirefox&&isAndroid){
      await uiAlert('To install in Firefox Android:\n1. Tap the Menu (⋮) button.\n2. Tap "Install" or "Add to Home screen".');
    }else if(isSamsung){
      await uiAlert('To install in Samsung Internet:\n1. Tap the Menu (≡) or the + icon in the address bar.\n2. Tap "Add page to" → "Home screen".');
    }else if(isEdge){
      await uiAlert('To install in Microsoft Edge:\n1. Tap the Menu (⋯) button.\n2. Tap "Add to phone" (or "Apps" → "Install this site as an app" on desktop).');
    }else if(isAndroid){
      await uiAlert('To install this app:\n1. Tap the browser Menu (⋮) button.\n2. Tap "Install app" or "Add to Home screen".');
    }else{
      await uiAlert('To install this app on desktop:\nClick the Install icon in your browser address bar, or open the browser menu and select "Install MukeshMusic".');
    }
  });
})();

/* ---------- SPOTIFY (login + in-page playback with the Web Playback SDK, Premium) ---------- */
// PKCE only. Never put the Client Secret in this file.
const SP_CLIENT_ID='aacf097cea96428aadab6b7c45bf5bd1';
const SP_REDIRECT=location.pathname==='/'?location.origin:(location.origin+location.pathname);
const SP_SCOPES='streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative';
const SP_TOK='mm4u_spotify_token_v1', SP_KEY='mm4u_spotify_imports_v1';
const SP_TYPES=[['track','Tracks','fa-music'],['album','Albums','fa-compact-disc'],['playlist','Playlists','fa-list'],['artist','Artists','fa-user']];
let spPlayer=null, spDevice=null, spReady=null, spState=null, spPlaying=null, spCur=false, spSeeking=false, spTrack=null, spCtx=false, spLastId='', spMemToken=null, spAuthReturn=false;
let spLibCache=new Map(), spLibQueue=null, spLibTok=0;

const spConnected=()=>!!(spMemToken&&spMemToken.access_token);
const spIsMobile=()=>/android|iphone|ipod|ipad|mobile/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const spWebUrl=(type,id)=>`https://open.spotify.com/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
function spMobileNote(show,openUrl){
  const box=$('sp-mobile-note'), link=$('sp-open-app');
  if(!box) return;
  box.classList.toggle('show',!!show);
  if(link){
    const u=safeUrl(openUrl||'');
    if(u){ link.href=u; link.classList.remove('hidden'); }
    else{ link.href='https://open.spotify.com'; link.classList.add('hidden'); }
  }
}
function spResetPlayer(){
  if(spPlayer){ try{ spPlayer.disconnect(); }catch(e){} }
  spPlayer=null; spDevice=null; spReady=null; spState=null; spPlaying=null; spCur=false; spTrack=null; spLastId=''; spCtx=false;
  $('sp-player').classList.remove('show');
}
function spClearToken(){ spMemToken=null; try{ localStorage.removeItem(SP_TOK); sessionStorage.removeItem(SP_TOK); }catch(e){} }
function spStatus(m,err){ const el=$('spotify-status'); el.textContent=m; el.style.color=err?'#fca5a5':'#94a3b8'; }
function spUI(){
  const c=spConnected();
  $('spotify-connect').style.display=c?'none':'inline-block';
  $('spotify-disconnect').style.display=c?'inline-block':'none';
  if(spIsMobile()&&!spDevice) spMobileNote(true,'');
  else if(!spIsMobile()&&!c) spMobileNote(false,'');
}
const spRand=(n=32)=>{ const a=new Uint8Array(n); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
async function spChallenge(v){
  const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));
  return btoa(String.fromCharCode(...new Uint8Array(d))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
/* ---- login (OAuth PKCE; access token held in JS memory only) ---- */
async function spConnect(){
  try{
    if(!isAppOnline()){ spStatus('No internet connection. Reconnect to sign in to Spotify.',true); toast('No internet connection'); return; }
    if(!crypto||!crypto.subtle){ spStatus('Use an up-to-date browser over HTTPS.',true); return; }
    const verifier=spRand(64), state=spRand(16), challenge=await spChallenge(verifier);
    sessionStorage.setItem('mm4u_sp_verifier',verifier); sessionStorage.setItem('mm4u_sp_state',state);
    const p=new URLSearchParams({client_id:SP_CLIENT_ID,response_type:'code',redirect_uri:SP_REDIRECT,code_challenge_method:'S256',code_challenge:challenge,state,scope:SP_SCOPES});
    location.assign('https://accounts.spotify.com/authorize?'+p);
  }catch(e){ spStatus('Could not start Spotify sign-in: '+e.message,true); }
}
async function spFinishAuth(){
  const q=new URLSearchParams(location.search), code=q.get('code'), st=q.get('state'), err=q.get('error');
  if(!code&&!err) return;
  spAuthReturn=true;
  try{ history.replaceState({},document.title,location.pathname+location.hash); }catch(e){}
  const exp=sessionStorage.getItem('mm4u_sp_state'), ver=sessionStorage.getItem('mm4u_sp_verifier');
  sessionStorage.removeItem('mm4u_sp_state'); sessionStorage.removeItem('mm4u_sp_verifier');
  openSpotifyPanel();
  if(err){ spStatus('Spotify sign-in cancelled or denied: '+err,true); return; }
  if(!exp||st!==exp||!ver){ spStatus('Sign-in validation failed. Connect again.',true); return; }
  try{
    const body=new URLSearchParams({client_id:SP_CLIENT_ID,grant_type:'authorization_code',code,redirect_uri:SP_REDIRECT,code_verifier:ver});
    const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
    const d=await r.json(); if(!r.ok) throw new Error(d.error_description||d.error||'Token exchange failed');
    spMemToken={...d,expires_at:Date.now()+(Number(d.expires_in)||3600)*1000};
    spUI(); spStatus('Spotify connected for this session. Import a link, then tap Play.');
    spInit().then(()=>spMobileNote(false,'')).catch(e=>{
      const msg=String(e&&e.message||'Could not start Spotify player.');
      if(!/premium|login|session expired|connect again|not reachable|no internet|offline/i.test(msg)&&(spIsMobile()||/eme|keysystem|initializ|browser|support/i.test(msg))){
        spMobileNote(true,'');
        spStatus('Spotify connected. In-page playback needs a desktop browser or Desktop site mode; you can also open items in the Spotify app.',false);
      }else spStatus(msg,true);
    });
  }catch(e){ spStatus('Spotify connection failed: '+e.message,true); }
}
let spRefreshing=null;
async function spToken(){
  const x=spMemToken;
  if(!x) throw new Error('Connect Spotify first.');
  if(x.expires_at>Date.now()+30000) return x.access_token;
  const lost=()=>{ spClearToken(); spUI(); return new Error('Spotify session expired. Connect again.'); };
  if(!x.refresh_token) throw lost();
  if(!spRefreshing) spRefreshing=(async()=>{        // one refresh at a time (Spotify rotates refresh tokens)
    const body=new URLSearchParams({client_id:SP_CLIENT_ID,grant_type:'refresh_token',refresh_token:x.refresh_token});
    let r,d;
    try{ r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body}); d=await r.json().catch(()=>({})); }
    catch(e){ throw new Error('Spotify is not reachable. Check your internet and try again.'); }   // offline: keep the login
    if(!r.ok||!d.access_token){
      if(r.status===400||r.status===401) throw lost();                                           // refresh token really expired/revoked
      throw new Error('Spotify is busy. Try again in a moment.');                                // temporary error: keep the login
    }
    spMemToken={...x,...d,refresh_token:d.refresh_token||x.refresh_token,expires_at:Date.now()+(Number(d.expires_in)||3600)*1000};
    return spMemToken.access_token;
  })().finally(()=>{ spRefreshing=null; });
  return spRefreshing;
}
async function spApi(path,opts={}){
  const t=await spToken();
  const r=await fetch('https://api.spotify.com/v1/'+path,{...opts,headers:{Authorization:'Bearer '+t,...(opts.headers||{})}});
  if(r.status===401){ spClearToken(); spUI(); throw new Error('Spotify session expired. Connect again.'); }
  if(r.status===204) return null;
  const d=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error((d.error&&d.error.message)||('Spotify error '+r.status));
  return d;
}
/* ---- in-page player (no embed): this page becomes a Spotify device ---- */
function spInit(){
  if(spReady) return spReady;
  spReady=new Promise((res,rej)=>{
    let settled=false;
    const timer=setTimeout(()=>fail(new Error('Spotify player timed out. Try again.')),15000);
    const okDone=v=>{ if(!settled){ settled=true; clearTimeout(timer); spMobileNote(false,''); res(v); } };
    const fail=e=>{ if(!settled){ settled=true; clearTimeout(timer); if(spPlayer){ try{ spPlayer.disconnect(); }catch(_){} spPlayer=null; spDevice=null; } rej(e); } };
    const build=()=>{
      const p=new Spotify.Player({name:'Mukesh Music 4U',getOAuthToken:cb=>spToken().then(cb).catch(()=>{}),volume:1});
      p.addListener('ready',({device_id})=>{ spDevice=device_id; okDone(p); });
      p.addListener('not_ready',()=>{ spDevice=null; });
      p.addListener('initialization_error',e=>fail(new Error(e&&e.message||'Browser does not support in-page Spotify playback.')));
      p.addListener('authentication_error',()=>{ spClearToken(); spUI(); fail(new Error('Spotify login problem. Connect again.')); });
      p.addListener('account_error',()=>fail(new Error('Spotify Premium is required to play inside this page.')));
      p.addListener('autoplay_failed',()=>spStatus('Tap Play again to start Spotify audio in this browser.',true));
      p.addListener('playback_error',e=>spStatus((e&&e.message)||'Spotify playback error.',true));
      p.addListener('player_state_changed',spOnState);
      p.connect().then(ok=>{ if(!ok) fail(new Error('Could not start the Spotify player.')); }).catch(e=>fail(e||new Error('Could not start the Spotify player.')));
      spPlayer=p;
    };
    if(window.Spotify) build();
    else{
      window.onSpotifyWebPlaybackSDKReady=build;
      const s=document.createElement('script'); s.src='https://sdk.scdn.co/spotify-player.js';
      s.onerror=()=>fail(new Error('Spotify player script could not load.')); document.head.appendChild(s);
    }
  });
  spReady.catch(()=>{ spReady=null; });
  return spReady;
}
function spMk(t){
  const im=(t.album&&t.album.images)||[];
  const artists=Array.isArray(t.artists)?t.artists.map(a=>a&&a.name||'').filter(Boolean).join(', '):'';
  return {id:'sp_'+t.id,spId:t.id,spotify:true,name:t.name||'Unknown',primaryArtists:artists,album:(t.album&&t.album.name)||'',year:'',language:'',duration:0,copyright:'',image:im.slice().reverse().map(i=>({link:safeUrl(i&&i.url),quality:i&&i.width&&i.height?`${i.width}x${i.height}`:''})).filter(i=>i.link),downloadUrl:[]};
}
function spOnState(s){
  const prev=spState;
  spState=s?{position:s.position,duration:s.duration,paused:s.paused,at:Date.now()}:null;
  if(!s) return;
  const t=s.track_window&&s.track_window.current_track; if(!t) return;
  const tr=spMk(t); tr.duration=s.duration/1000;
  const changed=spLastId!==tr.id; spTrack=tr;
  $('sp-title').textContent=tr.name; $('sp-artist').textContent=tr.primaryArtists; $('sp-img').src=pickLink(tr.image,2)||LOGO;
  $('sp-dur').textContent=formatTime(tr.duration);
  icon($('sp-play'),s.paused?'fas fa-play':'fas fa-pause');
  $('sp-player').classList.add('show');
  if(spCur){                                   // Spotify drives the site's mini + full player + media notification
    if(changed){ spLastId=tr.id; updateSongInfo(tr); addRecent(tr); updateMediaSession(tr); if($('full-player').classList.contains('open')) ensureLyrics(); if($('sp-detail').classList.contains('show')) document.querySelectorAll('#sp-d-list .sp-trow').forEach(el=>el.classList.toggle('active',el.dataset.spTid===tr.spId)); }
    if(typeof navigator!=='undefined'&&'mediaSession' in navigator) navigator.mediaSession.playbackState=s.paused?'paused':'playing';
    updatePosition();
    $('fp-dur').textContent=formatTime(tr.duration);
    const c=s.loading?'fas fa-spinner fa-spin':(s.paused?'fas fa-play':'fas fa-pause');
    icon($('mp-play'),c); icon($('fp-play'),c); isPlaying=!s.paused;
    setShuffle(s.shuffle); repeatMode=s.repeat_mode||0;
    const rb=$('fp-repeat'); rb.classList.toggle('on',repeatMode>0); $('rep-one').style.display=repeatMode===2?'block':'none'; rb.title=['Repeat off','Repeat all','Repeat one'][repeatMode];
    refreshLike();
    if(prev&&!prev.paused&&s.paused&&s.position===0&&!spCtx&&repeatMode!==2&&(shuffle||repeatMode===1||currentTrackIndex<currentPlaylist.length-1)) nextSong();   // site list: go to next song
  }
  spShowPos();
}
function spShowPos(){
  if(!spState) return;
  const pos=spState.position+(spState.paused?0:Date.now()-spState.at), d=spState.duration||1, pct=Math.min(100,pos/d*100);
  if(!spSeeking){ $('sp-cur').textContent=formatTime(pos/1000); $('sp-seek').value=pct; }
  if(spCur){
    $('mini-progress').firstElementChild.style.width=pct+'%';
    if(!seeking){ setSeekUI(pct); $('fp-cur').textContent=formatTime(pos/1000); }
    syncLyrics(pos/1000);
    if(!spState.paused) updatePosition();
  }
}
setInterval(spShowPos,500);
function spPause(){ if(spPlayer&&spState&&!spState.paused) spPlayer.pause().catch(()=>{}); }
const spCleanArtist=s=>(s&&!/^(Track|Album|Playlist|Artist)$/i.test(String(s).trim()))?String(s).trim():'';
async function playSpotifyInSite(name,artist,opts={}){
  const tok=++spLibTok;
  const title=String(name||'').trim(), art=spCleanArtist(artist);
  if(!title) return false;
  if(!isAppOnline()){
    spStatus('No internet connection. Connect to play this song.',true);
    toast('No internet connection');
    return false;
  }
  const key=lyNorm(title)+'||'+lyNorm(art);
  let matched=spLibCache.get(key)||null;
  if(!matched){
    if(!opts.silent){ spStatus(`Finding "${title}" in this website…`); toast(`Finding "${title}"…`); }
    ['mp-play','fp-play'].forEach(i=>icon($(i),'fas fa-spinner fa-spin'));
    let m=null;
    try{ m=await findLibraryMatch(title,art); }
    catch(e){
      if(tok!==spLibTok) return false;
      setIsPlaying(!audio.paused);
      spStatus('Could not search website library: '+e.message,true);
      toast('Could not search library');
      return false;
    }
    if(tok!==spLibTok) return false;
    if(!m||!m.t){
      setIsPlaying(!audio.paused);
      if(!opts.silent){
        spStatus(`"${title}" not found in website library. Tap Open in Spotify to listen there.`,true);
        toast('Not found in library — open in Spotify');
      }
      return false;
    }
    matched=m.t;
    spLibCache.set(key,matched);
  }
  if(tok!==spLibTok) return false;
  const sid=String(matched.id);
  results_objects[sid]={track:matched};
  if(opts.queue&&Array.isArray(opts.queue.tracks)&&opts.queue.tracks.length){
    spLibQueue={tracks:opts.queue.tracks,index:Number(opts.queue.index)||0,curId:sid};
    currentPlaylist=[matched];
    currentTrackIndex=0;
  }else{
    spLibQueue=null;
    if(!currentPlaylist.some(x=>String(x.id)===sid)){ currentPlaylist=[matched]; currentTrackIndex=0; }
  }
  if(opts.spId&&$('sp-detail').classList.contains('show')){
    document.querySelectorAll('#sp-d-list .sp-trow').forEach(el=>el.classList.toggle('active',el.dataset.spTid===opts.spId));
  }
  PlayAudio(sid);
  if(opts.openPlayer!==false) openFull();
  spMobileNote(false,'');
  spStatus(`Playing here: ${matched.name}${matched.primaryArtists?' — '+matched.primaryArtists:''}`);
  return true;
}
async function spLibStep(dir){
  if(!spLibQueue||!Array.isArray(spLibQueue.tracks)||!spLibQueue.tracks.length) return;
  const q=spLibQueue, n=q.tracks.length;
  for(let attempt=0;attempt<Math.min(5,n);attempt++){
    let nextIdx;
    if(shuffle&&n>1&&dir>0){
      do{ nextIdx=Math.floor(Math.random()*n); }while(nextIdx===q.index&&n>1);
    }else{
      nextIdx=q.index+dir;
      if(nextIdx<0){
        if(repeatMode===1) nextIdx=n-1;
        else{ audio.currentTime=0; return; }
      }else if(nextIdx>=n){
        if(repeatMode===1) nextIdx=0;
        else{ setIsPlaying(false); return; }
      }
    }
    const cand=q.tracks[nextIdx];
    q.index=nextIdx;
    if(!cand) continue;
    const ok=await playSpotifyInSite(cand.name,cand.primaryArtists,{spId:cand.spId,queue:{tracks:q.tracks,index:nextIdx},openPlayer:false,silent:true});
    if(ok) return;
  }
  setIsPlaying(false);
  toast('Could not find next song in website library');
}
async function spStart(body,ctx,item,fallback){
  if(!spConnected()){
    if(fallback&&fallback.name){ await playSpotifyInSite(fallback.name,fallback.artist,{spId:fallback.spId,queue:fallback.queue,openPlayer:fallback.openPlayer}); return; }
    spStatus('Connect Spotify (Premium) to play directly from Spotify, or open a song to play it here.',true); toast('Connect Spotify or pick a song'); return;
  }
  const openUrl=item?spWebUrl(item.type,item.id):(body&&body.uris&&body.uris[0]?spWebUrl('track',String(body.uris[0]).split(':').pop()):'');
  if(spPlayer&&spPlayer.activateElement) spPlayer.activateElement();   // must run inside the tap (mobile browsers)
  ['mp-play','fp-play','sp-play'].forEach(i=>icon($(i),'fas fa-spinner fa-spin'));   // loading spinner
  try{
    spStatus('Starting Spotify…');
    await spInit();
    if(!spDevice) throw new Error('Spotify player device is not ready yet. Try again.');
    if($('tv-panel').classList.contains('open')) closeTV();
    spLibQueue=null;
    audio.pause(); spCur=true; spCtx=ctx; spLastId=''; spPlaying=item?{id:item.id,type:item.type}:null;
    const go=()=>spApi('me/player/play?device_id='+encodeURIComponent(spDevice),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    try{ await go(); }catch(e){ await new Promise(r=>setTimeout(r,900)); await go(); }   // device can need a moment after ready
    spMobileNote(false,'');
    spRender(); spStatus('Playing inside this page.');
    if(fallback&&fallback.openPlayer!==false) openFull();
  }catch(e){
    spCur=false; setIsPlaying(false); icon($('sp-play'),'fas fa-play');
    const msg=String(e&&e.message||'Could not play Spotify.');
    if(fallback&&fallback.name){
      const ok=await playSpotifyInSite(fallback.name,fallback.artist,{spId:fallback.spId,queue:fallback.queue,openPlayer:fallback.openPlayer});
      if(ok) return;
    }
    const sdkBlocked=!/premium|login|session expired|connect again|not reachable|no internet|offline/i.test(msg)&&(spIsMobile()||/eme|keysystem|initializ|browser|support/i.test(msg));
    if(sdkBlocked){
      // Fall back to an active Spotify Connect device (e.g. Spotify mobile/desktop app)
      try{
        const dv=await spApi('me/player/devices');
        const devs=Array.isArray(dv&&dv.devices)?dv.devices:[];
        const target=devs.find(d=>d&&d.is_active)||devs[0];
        if(target&&target.id){
          await spApi('me/player/play?device_id='+encodeURIComponent(target.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          spPlaying=item?{id:item.id,type:item.type}:null; spRender();
          spStatus('Playing on your Spotify device: '+(target.name||'Spotify')+'.');
          toast('Playing on '+(target.name||'Spotify'));
          return;
        }
      }catch(_){}
      spMobileNote(true,openUrl);
      spStatus('In-page Spotify playback needs Desktop site mode on this phone browser. Open in Spotify app instead, or turn on Desktop site.',true);
      toast('Use Desktop site or Open in Spotify');
      return;
    }
    spStatus(msg,true); toast(msg);
  }
}
function spPlay(item){
  if(item.type==='track'){
    const art=spCleanArtist(item.sub);
    if(!spConnected()||(spIsMobile()&&!spDevice)){
      return playSpotifyInSite(item.name,art,{spId:item.id,openPlayer:true});
    }
    return spStart({uris:['spotify:track:'+item.id]},true,item,{name:item.name,artist:art,spId:item.id,openPlayer:true});
  }
  if(!spConnected()){ return openSpDetail(item); }
  return spStart({context_uri:`spotify:${item.type}:${item.id}`},true,item);
}
function spPlayTrack(track){            // a Spotify song opened from Liked / Playlists / Recent
  if(!spConnected()||(spIsMobile()&&!spDevice)){
    return playSpotifyInSite(track.name,track.primaryArtists,{spId:track.spId,openPlayer:true});
  }
  let i=currentPlaylist.findIndex(x=>String(x.id)===String(track.id));
  if(i<0){ currentPlaylist=[track]; i=0; }
  currentTrackIndex=i;
  return spStart({uris:['spotify:track:'+track.spId]},false,null,{name:track.name,artist:track.primaryArtists,spId:track.spId,openPlayer:true});
}
/* ---- saved imports (folders) ---- */
const spImg=a=>safeUrl(((Array.isArray(a)&&(a[1]||a[0]))||{}).url||'');
function spParse(v){
  v=String(v||'').trim(); const ok=/^[A-Za-z0-9]{22}$/;
  let m=v.match(/^spotify:(track|album|playlist|artist):([A-Za-z0-9]{22})$/);
  if(m) return {type:m[1],id:m[2]};
  try{
    const u=new URL(v);
    if(u.protocol!=='https:'||!['open.spotify.com','www.open.spotify.com'].includes(u.hostname)) return null;
    const p=u.pathname.split('/').filter(Boolean), i=p.findIndex(x=>SP_TYPES.some(t=>t[0]===x));
    if(i<0||!ok.test(p[i+1]||'')) return null;
    return {type:p[i],id:p[i+1]};
  }catch(e){ return null; }
}
function spItems(){
  const ok=/^[A-Za-z0-9]{22}$/;
  try{ const a=JSON.parse(localStorage.getItem(SP_KEY)||'[]'); return Array.isArray(a)?a.filter(x=>x&&typeof x==='object'&&ok.test(String(x.id||''))&&SP_TYPES.some(t=>t[0]===x.type)):[]; }catch(e){ return []; }
}
function spSave(a){
  try{ localStorage.setItem(SP_KEY,JSON.stringify(a.slice(0,200))); return true; }
  catch(e){ spStatus('Browser storage is full. Remove some saved items.',true); return false; }
}
async function spMeta(ref){
  const {type,id}=ref;
  if(spConnected()){
    try{
      if(type==='track'){ const d=await spApi('tracks/'+id); return {name:d.name||'',sub:(d.artists||[]).map(a=>a.name).join(', '),image:spImg(d.album&&d.album.images)}; }
      if(type==='album'){ const d=await spApi('albums/'+id); const n=Number(d.total_tracks||0); return {name:d.name||'',sub:((d.artists||[]).map(a=>a.name).join(', ')||'Album')+(n?` • ${n} song${n===1?'':'s'}`:''),image:spImg(d.images)}; }
      if(type==='playlist'){
        const d=await spApi('playlists/'+id+'?fields=name,images,owner(display_name),tracks(total),items(total)');
        const n=Number((d.items&&d.items.total!=null?d.items.total:d.tracks&&d.tracks.total)||0);
        const owner=(d.owner&&d.owner.display_name)||'Playlist';
        return {name:d.name||'',sub:owner+(n?` • ${n} song${n===1?'':'s'}`:''),image:spImg(d.images)};
      }
      const d=await spApi('artists/'+id); return {name:d.name||'',sub:'Artist',image:spImg(d.images)};
    }catch(e){ /* fall back to public oEmbed below */ }
  }
  try{
    const r=await fetch('https://open.spotify.com/oembed?url='+encodeURIComponent(`https://open.spotify.com/${type}/${id}`));
    if(!r.ok) throw new Error(); const d=await r.json();
    return {name:d.title||'',sub:type[0].toUpperCase()+type.slice(1),image:safeUrl(d.thumbnail_url||'')};
  }catch(e){ return {name:'',sub:type,image:''}; }
}
/* ---- all songs view for playlists / albums / artists ---- */
let spDetailItem=null, spDetailTracks=[], spDetailTok=0, spDetailTotal=0;
function spNextPath(nextUrl){
  if(!nextUrl) return '';
  try{
    const u=new URL(nextUrl);
    if(u.origin!=='https://api.spotify.com'||!u.pathname.startsWith('/v1/')) return '';
    return u.pathname.slice(4)+u.search;
  }catch(e){ return ''; }
}
function spNormTrack(raw,fallbackImg,idx){
  if(!raw||typeof raw!=='object') return null;
  if(raw.is_local) return null;
  if(raw.type&&raw.type!=='track') return null;
  const id=String(raw.id||'');
  if(!/^[A-Za-z0-9]{22}$/.test(id)) return null;
  const im=(raw.album&&Array.isArray(raw.album.images)&&raw.album.images.length)?raw.album.images:(fallbackImg?[{url:fallbackImg}]:[]);
  const artists=Array.isArray(raw.artists)?raw.artists.map(a=>a&&a.name||'').filter(Boolean).join(', '):'';
  return {
    id:'sp_'+id,spId:id,spotify:true,pos:idx,
    name:raw.name||'Unknown',primaryArtists:artists,
    album:(raw.album&&raw.album.name)||'',year:'',language:'',
    duration:(Number(raw.duration_ms)||0)/1000,copyright:'',
    image:im.slice().reverse().map(i=>({link:safeUrl(i&&i.url),quality:i&&i.width&&i.height?`${i.width}x${i.height}`:''})).filter(i=>i.link),
    downloadUrl:[]
  };
}
function renderSpDetailTracks(loading){
  const listEl=$('sp-d-list'), countEl=$('sp-d-count');
  const q=($('sp-d-filter').value||'').trim().toLowerCase();
  const shown=q?spDetailTracks.filter(t=>String(t.name||'').toLowerCase().includes(q)||String(t.primaryArtists||'').toLowerCase().includes(q)):spDetailTracks;
  const tot=Math.max(spDetailTotal||0,spDetailTracks.length);
  if(countEl){
    if(loading) countEl.textContent=tot?`Loading songs… ${spDetailTracks.length} / ${tot}`:`Loading songs… ${spDetailTracks.length}`;
    else if(q) countEl.textContent=`Showing ${shown.length} of ${spDetailTracks.length} song${spDetailTracks.length===1?'':'s'}`;
    else countEl.textContent=`${spDetailTracks.length} song${spDetailTracks.length===1?'':'s'}`;
  }
  if(!shown.length){
    if(loading){ listEl.innerHTML='<div class="sp-dempty"><i class="fas fa-spinner fa-spin" style="margin-right:.4rem"></i>Loading all songs…</div>'; return; }
    listEl.innerHTML=`<div class="sp-dempty">${q?'No matching songs found.':'No playable songs found.'}</div>`;
    return;
  }
  listEl.innerHTML=shown.map(t=>{
    const act=spTrack&&spTrack.spId===t.spId;
    const img=pickLink(t.image,0)||safeUrl(spDetailItem&&spDetailItem.image)||LOGO;
    const lk=likes.has(String(t.id));
    return `<div class="sp-trow${act?' active':''}" data-sp-tid="${esc(t.spId)}">
      <span class="sp-tnum">${t.pos+1}</span>
      <img src="${esc(img)}" alt="" loading="lazy">
      <div class="min-w-0 flex-1">
        <div class="text-sm truncate">${esc(t.name)}</div>
        <div class="sp-muted truncate">${esc(t.primaryArtists||'Spotify')}</div>
      </div>
      <span class="sp-tdur">${t.duration>0?formatTime(t.duration):''}</span>
      <button type="button" class="pl-ic" data-sp-tplay aria-label="Play"><i class="fas fa-play"></i></button>
      <a class="pl-ic" href="${esc(spWebUrl('track',t.spId))}" target="_blank" rel="noopener noreferrer" aria-label="Open in Spotify" title="Open in Spotify"><i class="fab fa-spotify" style="color:#1db954"></i></a>
      <button type="button" class="pl-ic" data-sp-tdl aria-label="Download" title="Download match"><i class="fas fa-download"></i></button>
      <button type="button" class="pl-ic${lk?' liked':''}" data-sp-tlike aria-label="${lk?'Unlike':'Like'}" title="${lk?'Unlike':'Like'}"><i class="fa${lk?'s':'r'} fa-heart"></i></button>
    </div>`;
  }).join('');
}
function closeSpDetail(){
  ++spDetailTok;
  spDetailItem=null; spDetailTracks=[]; spDetailTotal=0;
  $('sp-detail').classList.remove('show');
  $('sp-list-view').style.display='';
  $('sp-d-filter').value='';
}
async function openSpDetail(item){
  const tok=++spDetailTok;
  spDetailItem=item; spDetailTracks=[]; spDetailTotal=0;
  $('sp-list-view').style.display='none';
  $('sp-detail').classList.add('show');
  $('sp-d-img').src=safeUrl(item.image)||LOGO;
  $('sp-d-title').textContent=item.name||('Spotify '+item.type);
  $('sp-d-sub').textContent=item.sub||(item.type[0].toUpperCase()+item.type.slice(1));
  $('sp-d-open').href=spWebUrl(item.type,item.id);
  $('sp-d-filter').value='';
  $('sp-d-connect').style.display=spConnected()?'none':'inline-block';
  $('spotify-panel').scrollTop=0;
  if(!isAppOnline()){
    $('sp-d-count').textContent='Offline';
    $('sp-d-list').innerHTML='<div class="sp-dempty">No internet connection. Reconnect to view all songs.<div class="mt-3"><button type="button" class="sp-btn sec" id="sp-d-retry">Retry</button></div></div>';
    return;
  }
  if(!spConnected()){
    $('sp-d-count').textContent='Connect Spotify to view all songs';
    $('sp-d-list').innerHTML='<div class="sp-dempty">Spotify requires login to load every song inside this playlist.<div class="mt-3">Tap <strong>Connect Spotify</strong> above, or tap <strong>Open in Spotify</strong>.</div></div>';
    return;
  }
  renderSpDetailTracks(true);
  try{
    if(item.type==='playlist'){
      // Try newer /items endpoint first, then fall back to /tracks for older apps/tiers
      let firstPath=`playlists/${item.id}/items?limit=100&offset=0`;
      let page;
      try{ page=await spApi(firstPath); }
      catch(err){
        const m=String(err&&err.message||'');
        if(/session expired|connect again|not reachable/i.test(m)) throw err;
        page=await spApi(`playlists/${item.id}/tracks?limit=100&offset=0`);
      }
      if(tok!==spDetailTok) return;
      // Refresh header details if available (name/owner/cover/total)
      spDetailTotal=Number(page&&page.total)||0;
      let pages=0;
      while(page&&tok===spDetailTok&&pages<50){
        const rows=Array.isArray(page.items)?page.items:[];
        for(const entry of rows){
          const raw=entry&&(entry.track||entry.item||null);
          const tr=spNormTrack(raw,item.image,spDetailTracks.length);
          if(tr) spDetailTracks.push(tr);
        }
        renderSpDetailTracks(!!page.next);
        if(!page.next||pages>=49) break;
        const nextPath=spNextPath(page.next);
        if(!nextPath) break;
        pages++;
        page=await spApi(nextPath);
      }
      if(tok===spDetailTok) renderSpDetailTracks(false);
    }else if(item.type==='album'){
      let page=await spApi(`albums/${item.id}/tracks?limit=50&offset=0`);
      if(tok!==spDetailTok) return;
      spDetailTotal=Number(page&&page.total)||0;
      let pages=0;
      while(page&&tok===spDetailTok&&pages<50){
        const rows=Array.isArray(page.items)?page.items:[];
        for(const raw of rows){
          const tr=spNormTrack(raw,item.image,spDetailTracks.length);
          if(tr){ if(!tr.album) tr.album=item.name||''; spDetailTracks.push(tr); }
        }
        renderSpDetailTracks(!!page.next);
        if(!page.next||pages>=49) break;
        const nextPath=spNextPath(page.next);
        if(!nextPath) break;
        pages++;
        page=await spApi(nextPath);
      }
      if(tok===spDetailTok) renderSpDetailTracks(false);
    }else if(item.type==='artist'){
      const d=await spApi(`artists/${item.id}/top-tracks`);
      if(tok!==spDetailTok) return;
      const rows=Array.isArray(d&&d.tracks)?d.tracks:[];
      for(const raw of rows){
        const tr=spNormTrack(raw,item.image,spDetailTracks.length);
        if(tr) spDetailTracks.push(tr);
      }
      spDetailTotal=spDetailTracks.length;
      renderSpDetailTracks(false);
    }
    // Keep saved playlist subtitle song count fresh in localStorage
    if(tok===spDetailTok&&item.type==='playlist'&&spDetailTracks.length){
      const all=spItems(), idx=all.findIndex(x=>x.id===item.id&&x.type===item.type);
      if(idx>=0){
        const baseSub=String(all[idx].sub||'Playlist').replace(/\s*•\s*\d+\s*songs?$/i,'').trim()||'Playlist';
        const nextSub=`${baseSub} • ${spDetailTracks.length} song${spDetailTracks.length===1?'':'s'}`;
        if(all[idx].sub!==nextSub){ all[idx].sub=nextSub; spSave(all); $('sp-d-sub').textContent=nextSub; spRender(); }
      }
    }
  }catch(e){
    if(tok!==spDetailTok) return;
    $('sp-d-connect').style.display=spConnected()?'none':'inline-block';
    const msg=String(e&&e.message||'Could not load songs from Spotify.');
    const friendly=/403|forbidden|404|not found/i.test(msg)?'Spotify did not allow reading this playlist tracklist from the API. Tap Open in Spotify to view all songs.':msg;
    $('sp-d-count').textContent='Unable to load songs';
    $('sp-d-list').innerHTML=`<div class="sp-dempty">${esc(friendly)}</div>`;
  }
}
function spRender(){
  const items=spItems();
  const closed=new Set([...document.querySelectorAll('#spotify-saved details:not([open])')].map(d=>d.dataset.folder));
  $('spotify-saved').innerHTML=SP_TYPES.map(([type,label,ic])=>{
    const list=items.filter(x=>x.type===type);
    const isCol=type!=='track';
    const rows=list.length?list.map(x=>{
      const act=spPlaying&&spPlaying.id===x.id&&spPlaying.type===x.type;
      const img=safeUrl(x.image)||LOGO;
      return `<div class="sp-item${act?' active':''}${isCol?' sp-openable':''}" data-sp-id="${esc(x.id)}" data-sp-type="${esc(x.type)}">
        <img src="${esc(img)}" alt="" loading="lazy">
        <div class="min-w-0 flex-1"><div class="text-sm truncate">${esc(x.name||('Spotify '+x.type))}</div><div class="sp-muted truncate">${esc(x.sub||label.slice(0,-1))}</div></div>
        ${isCol?'<button type="button" class="pl-ic" data-sp-view aria-label="View all songs" title="View all songs"><i class="fas fa-list"></i></button>':''}
        <button type="button" class="pl-ic" data-sp-play aria-label="Play" title="Play"><i class="fas fa-play"></i></button>
        <a class="pl-ic" href="${esc(spWebUrl(x.type,x.id))}" target="_blank" rel="noopener noreferrer" aria-label="Open in Spotify" title="Open in Spotify"><i class="fab fa-spotify" style="color:#1db954"></i></a>
        ${type==='track'?'<button type="button" class="pl-ic" data-sp-dl aria-label="Download" title="Download match"><i class="fas fa-download"></i></button>':''}
        <button type="button" class="pl-ic" data-sp-rm aria-label="Remove" title="Remove"><i class="fas fa-trash"></i></button></div>`;
    }).join(''):`<div class="sp-muted sp-empty">No ${label.toLowerCase()} saved yet.</div>`;
    return `<details class="sp-folder" data-folder="${type}"${closed.has(type)?'':' open'}><summary><span><i class="fas ${ic}" style="color:#1db954;margin-right:.5rem"></i>${label}</span><span class="sp-muted">${list.length}</span></summary>${rows}</details>`;
  }).join('');
}
async function importSpotify(){
  const ref=spParse($('spotify-url').value);
  if(!ref){ spStatus('Paste a valid open.spotify.com track, album, playlist or artist link.',true); return; }
  const btn=$('spotify-import'); btn.disabled=true; spStatus('Importing…');
  try{
    const m=await spMeta(ref);
    const item={id:ref.id,type:ref.type,name:m.name||('Spotify '+ref.type),sub:m.sub||'',image:safeUrl(m.image||''),added:Date.now()};
    const items=spItems().filter(x=>!(x.id===item.id&&x.type===item.type)); items.unshift(item);
    if(!spSave(items)) return;
    $('spotify-url').value=''; spRender();
    const f=document.querySelector(`#spotify-saved details[data-folder="${ref.type}"]`); if(f) f.open=true;
    spStatus(spConnected()?'Saved. Tap Play to listen here.':'Saved. Connect Spotify (Premium) to play it here.'); toast('Spotify '+ref.type+' saved');
  }finally{ btn.disabled=false; }
}
/* ---- panel + events ---- */
function openSpotifyPanel(){
  closeDrawer(); closeFull(); closePanel(); closeTV(); cb.onCloseAdmin?.();
  $('spotify-panel').classList.add('open'); syncScroll(); spUI(); spRender();
  if(spConnected()) spInit().then(()=>spMobileNote(false,'')).catch(e=>{
    const msg=String(e&&e.message||'Could not start Spotify player.');
    if(!/premium|login|session expired|connect again|not reachable|no internet|offline/i.test(msg)&&(spIsMobile()||/eme|keysystem|initializ|browser|support/i.test(msg))){
      spMobileNote(true,'');
      spStatus('Spotify connected. For in-page playback on a phone, switch to Desktop site mode or open items in the Spotify app.',false);
    }else spStatus(msg,true);
  });
}
function closeSpotifyPanel(){ $('spotify-panel').classList.remove('open'); syncScroll(); }   // music keeps playing
$('dr-spotify').addEventListener('click',openSpotifyPanel);
$('spotify-back').addEventListener('click',()=>{ if(spDetailItem) closeSpDetail(); else closeSpotifyPanel(); });
$('sp-d-back').addEventListener('click',closeSpDetail);
$('sp-d-play').addEventListener('click',()=>{
  if(!spDetailItem) return;
  if(spConnected()&&spDevice&&!(spIsMobile()&&!spDevice)){ spPlay(spDetailItem); return; }
  if(spDetailTracks.length){
    const first=spDetailTracks[0];
    playSpotifyInSite(first.name,first.primaryArtists,{spId:first.spId,queue:{tracks:spDetailTracks,index:0},openPlayer:true});
  }else spPlay(spDetailItem);
});
$('sp-d-connect').addEventListener('click',spConnect);
$('sp-d-filter').addEventListener('input',()=>renderSpDetailTracks(false));
$('sp-d-list').addEventListener('click',e=>{
  if(e.target.closest('a')) return;
  if(e.target.closest('#sp-d-retry')){ if(spDetailItem) openSpDetail(spDetailItem); return; }
  const row=e.target.closest('.sp-trow'); if(!row) return;
  const tid=row.dataset.spTid, trIdx=spDetailTracks.findIndex(t=>t.spId===tid), tr=trIdx>=0?spDetailTracks[trIdx]:null; if(!tr) return;
  if(e.target.closest('[data-sp-tdl]')){ downloadSpotifyMatch(tr.name,tr.primaryArtists); return; }
  if(e.target.closest('[data-sp-tlike]')){
    const id=String(tr.id);
    if(likes.has(id)){ likes.delete(id); delete likedMap[id]; }
    else{ likes.add(id); likedMap[id]=slim(tr); }
    try{ localStorage.setItem('mm4u_likes',JSON.stringify([...likes])); localStorage.setItem('mm4u_liked_tracks',JSON.stringify(likedMap)); }catch(_){}
    refreshLike();
    const btn=row.querySelector('[data-sp-tlike]');
    if(btn){
      const lk=likes.has(id);
      btn.classList.toggle('liked',lk);
      btn.setAttribute('aria-label',lk?'Unlike':'Like');
      btn.title=lk?'Unlike':'Like';
      icon(btn,`fa${lk?'s':'r'} fa-heart`);
    }
    return;
  }
  const item=spDetailItem;
  const queue=spDetailTracks.length?{tracks:spDetailTracks,index:trIdx}:null;
  const fb={name:tr.name,artist:tr.primaryArtists,spId:tr.spId,queue,openPlayer:true};
  if(!spConnected()||(spIsMobile()&&!spDevice)){
    playSpotifyInSite(tr.name,tr.primaryArtists,{spId:tr.spId,queue,openPlayer:true});
    return;
  }
  if(item&&(item.type==='playlist'||item.type==='album')){
    spStart({context_uri:`spotify:${item.type}:${item.id}`,offset:{uri:'spotify:track:'+tr.spId}},true,item,fb);
  }else{
    spStart({uris:['spotify:track:'+tr.spId]},false,item,fb);
  }
});
$('spotify-import').addEventListener('click',importSpotify);
$('spotify-url').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); importSpotify(); } });
$('spotify-connect').addEventListener('click',spConnect);
$('spotify-disconnect').addEventListener('click',()=>{
  closeSpDetail();
  spResetPlayer();
  spClearToken();
  spUI(); spRender(); spStatus('Disconnected. Saved imports stay on this device.');
});
$('spotify-saved').addEventListener('click',e=>{
  if(e.target.closest('a')) return;
  const row=e.target.closest('.sp-item'); if(!row) return;
  const id=row.dataset.spId, type=row.dataset.spType, item=spItems().find(x=>x.id===id&&x.type===type); if(!item) return;
  if(e.target.closest('[data-sp-dl]')){ const art=(item.sub&&!/^(Track|Album|Playlist|Artist)$/i.test(item.sub))?item.sub:''; downloadSpotifyMatch(item.name,art); }
  else if(e.target.closest('[data-sp-rm]')){ if(spDetailItem&&spDetailItem.id===id&&spDetailItem.type===type) closeSpDetail(); spSave(spItems().filter(x=>!(x.id===id&&x.type===type))); spRender(); toast('Removed'); }
  else if(e.target.closest('[data-sp-play]')) spPlay(item);
  else if(e.target.closest('[data-sp-view]')||type!=='track') openSpDetail(item);
  else spPlay(item);
});
$('sp-play').onclick=()=>{ if(spPlayer) spPlayer.togglePlay(); };
$('sp-prev').onclick=()=>{ if(spPlayer) spPlayer.previousTrack(); };
$('sp-next').onclick=()=>{ if(spPlayer) spPlayer.nextTrack(); };
$('sp-seek').addEventListener('input',e=>{ spSeeking=true; if(spState) $('sp-cur').textContent=formatTime(e.target.value/100*spState.duration/1000); });
$('sp-seek').addEventListener('change',e=>{ if(spPlayer&&spState) spPlayer.seek(e.target.value/100*spState.duration); spSeeking=false; });
spClearToken();
spUI(); spRender();
if(new URLSearchParams(location.search).has('code')||new URLSearchParams(location.search).has('error')) spFinishAuth();

/* ---------- LIVE VIEWS COUNT (Firebase Realtime Database, REST) ---------- */
const LV_DB='https://mukeshmusic4u-default-rtdb.firebaseio.com';
const LV_KEY='mm4u_viewer_id', LV_TTL=45000, LV_ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
const makeLvId=()=>'v'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
let LV_ID='';
try{
  const stored=localStorage.getItem(LV_KEY)||'';
  LV_ID=LV_ID_RE.test(stored)?stored:makeLvId();
  localStorage.setItem(LV_KEY,LV_ID);
}catch(e){ LV_ID=makeLvId(); }
async function lvBeat(){
  if(document.visibilityState==='hidden') return;              // hidden tabs are not counted
  try{
    await fetch(`${LV_DB}/live/${encodeURIComponent(LV_ID)}.json`,{method:'PUT',body:String(Date.now())});
    const r=await fetch(`${LV_DB}/live.json`); if(!r.ok) return;
    const all=await r.json();
    if(!all||typeof all!=='object'||Array.isArray(all)) return;
    const now=Date.now(); let n=0;
    for(const [k,v] of Object.entries(all)){
      if(!LV_ID_RE.test(k)) continue;
      const ts=Number(v);
      if(!Number.isFinite(ts)) continue;
      const age=now-ts;
      if(age<LV_TTL) n++;
      else if(age>LV_TTL*4) fetch(`${LV_DB}/live/${encodeURIComponent(k)}.json`,{method:'DELETE'}).catch(()=>{});   // clean old entries
    }
    $('lv-count').textContent=$('lv-count-tv').textContent=Math.max(1,n);
  }catch(e){}
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') lvBeat(); });
window.addEventListener('pagehide',()=>{ fetch(`${LV_DB}/live/${encodeURIComponent(LV_ID)}.json`,{method:'DELETE',keepalive:true}).catch(()=>{}); });
lvBeat(); setInterval(lvBeat,20000);


  $("dr-admin")?.addEventListener("click", openAdminPanel);
  _mm4uBridge = {
    toast,
    uiAlert,
    uiConfirm,
    syncScroll,
    getHomeLang: () => homeLang,
    hasSpAuthReturn: () => Boolean(spAuthReturn),
    closeAllPanels: () => { closeDrawer(); closeFull(); closePanel(); closeTV(); closeSpotifyPanel(); },
  };
  return _mm4uBridge;
}
