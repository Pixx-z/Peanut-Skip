// ==UserScript==
// @name         Peanut Skip
// @namespace    local.peanut.skip
// @version      1.4.0
// @description  Adjustable local sub and Yoda skips for TheBurntPeanut replays
// @match        https://www.youtube.com/*
// @noframes
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @downloadURL  none
// @updateURL    none
// ==/UserScript==

(() => {
'use strict';
const seed = '8D_LGwHqbac', queue = ['RgCeVr_S9z4','v8qeC-e-AjU','ADAlZ9d-QXo'];
const labels = ['Subs','Yoda'], times = [720,2083], defaults = {lead:[3,0],seconds:[25,20]};
const timingKey='skipTiming';
function validTiming(value){
  const pair=(a,min)=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isInteger(n)&&n>=min&&n<=120);
  return pair(value?.lead,0)&&pair(value?.seconds,1);
}
function timing(value){
  return validTiming(value)?value:defaults;
}
let {lead,seconds}=timing(GM_getValue(timingKey,null));
const skipStart = clip => clip.t + (clip.manual ? 0 : lead[clip.k]);
const skipEnd = clip => skipStart(clip) + seconds[clip.k];
const videoId = () => location.pathname === '/watch' && new URL(location.href).searchParams.get('v');
const get = GM_getValue, put = GM_setValue;
const fmt = s => new Date(Math.max(0,s)*1000).toISOString().slice(11,19);
const url = id => 'https://www.youtube.com/watch?v='+id;
const known = id => get('clips_'+id,id===seed ? times.map((t,k)=>({t,k})) : []);
const job = () => get('queue', {i:0,at:0});
const scanning = () => location.hash==='#peanut-scan' && job().active && queue[job().i]===videoId();
let mode = scanning()?'scan':'watch', id='', v, ui, box, note, progress, toggle, controls;
// YouTube's player can save a manual range across tabs. In the scan document
// only, discard writes to its quality preference before YouTube starts.
function protectQuality(){
  const proto=Storage.prototype, undo=[];
  const restore=()=>{for(const fn of undo)fn();};
  try{
    for(const key of ['setItem','removeItem']){
      const original=proto[key];
      function guarded(name,...args){
        if(this===window.localStorage && /^yt-player-quality(?:-|$)/.test(name))return;
        return Reflect.apply(original,this,[name,...args]);
      }
      proto[key]=guarded;
      undo.push(()=>{if(proto[key]===guarded)proto[key]=original;});
    }
    return restore;
  }catch{restore();return null;}
}
let unguard=mode==='scan'?protectQuality():null;
let nextQualityCheck=0, limitedPlayer=null, previousQuality='auto';
function scanQuality(){
  if(!unguard||mode!=='scan'||!scanReady||!scanning()||v.videoHeight===144||
     v.seeking||v.readyState<2||performance.now()<nextQualityCheck)return;
  nextQualityCheck=performance.now()+15000;
  const player=v.closest('#movie_player');
  try{
    if(!player?.getAvailableQualityLevels?.().includes('tiny')||
       typeof player.setPlaybackQualityRange!=='function')return;
    if(!limitedPlayer){
      previousQuality=player.getPreferredQuality?.()||'auto';
      limitedPlayer=player;
    }
    player.setPlaybackQualityRange('tiny','tiny');
  }catch{/* Keep matching at the available resolution if the player API changes. */}
}
function releaseQuality(){
  if(limitedPlayer?.isConnected){
    try{limitedPlayer.setPlaybackQualityRange(previousQuality,previousQuality);}catch{}
  }
  limitedPlayer=null;nextQualityCheck=0;
  unguard?.();unguard=null;
}
let audio, stream, input, proc, filter, refs=get('prints',[]), clips=[], bypass=-1, undo, hide;
let expanded=false, running=true, busy=false, scanReady=false, lastSave=0, lastFrame=0;
let training=null, trial=null, status='', lastHit=-100, peak=0, checked=0;
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const rate=4, hop=512/12000, size=1024;
const win=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
const bits=Int32Array.from(win,(_,i)=>parseInt(i.toString(2).padStart(10,'0').split('').reverse().join(''),2));
const cos=win.map((_,i)=>Math.cos(-2*Math.PI*i/size)),sin=win.map((_,i)=>Math.sin(-2*Math.PI*i/size));
const re=new Float32Array(size), im=re.slice(), db=re.slice();
// Keep just prominent frequency peaks, never the waveform.
function peaks(frame) {
  im.fill(0);
  for(let i=0;i<size;i++) re[bits[i]]=frame[i]*win[i];
  for(let half=1;half<size;half*=2) {
    for(let a=0;a<size;a+=2*half) for(let b=0;b<half;b++){
      const x=a+b,y=x+half,z=b*512/half;
      const r=re[y]*cos[z]-im[y]*sin[z],m=re[y]*sin[z]+im[y]*cos[z];
      re[y]=re[x]-r;im[y]=im[x]-m;re[x]+=r;im[x]+=m;
    }
  }
  let max=-100;
  for(let i=0;i<460;i++) {
    db[i]=10*Math.log10(re[i]**2+im[i]**2+1e-12);
    if(i>12)max=Math.max(max,db[i]);
  }
  if(max < -60)return [];
  const out=[];
  for(let i=14;i<440;i++){
    if(db[i]<max-41||db[i]<=db[i-1]||db[i]<db[i+1])continue;
    const contrast=db[i]-(db[i-4]+db[i+4]+db[i-8]+db[i+8])/4;
    if(contrast>6)out.push([i,db[i]+.6*Math.min(24,contrast)+4*Math.log10(i)]);
  }
  return out.sort((a,b)=>b[1]-a[1]).slice(0,14).map(x=>x[0]);
}
function indexPrints(samples){
  return samples.map(rows=>rows.map(row=>{
    const bins=new Float32Array(445);
    for(const i of row){bins[i]=1;for(const j of [i-1,i+1])bins[j]=Math.max(bins[j],.48);}
    return bins;
  }));
}
let bank=indexPrints(refs), history=[], ticks=0;
function compare(rows){
  let best=null;
  for(let k=0;k<bank.length;k++){
    const ref=bank[k], scores=[];
    let total=0, high=0, offset=0;
    for(let i=0;i<=ref.length-rows.length;i++){
      let s=0;
      for(let j=0;j<rows.length;j++){
        const bins=ref[i+j],p=rows[j];
        for(let x=0;x<p.length;x++)s+=bins[p[x]];
      }
      scores.push(s);total+=s;
      if(s>high){high=s;offset=i;}
    }
    const avg=total/scores.length;
    const confidence=(high-avg)/(rows.length*14);
    if(!best||confidence>best.confidence)best={confidence,k,offset};
  }
  return best;
}
function reset(){
  history=[];ticks=0;pos=0;lastFrame=0;peak=0;
}
function examine(p,t){
  if(training){
    if(t>=training.start && t<training.start+12) training.rows.push(p);
    return;
  }
  if(!bank.length||t<bypass||t-lastHit<18)return;
  history.push(p);if(history.length>48)history.shift();
  if(history.length<48||++ticks%4)return;
  const hit=compare(history);
  peak=Math.max(peak,hit.confidence);
  if(hit.confidence<.115)return;
  const start=Math.max(0,t-(hit.offset+history.length-1)*hop);
  if(trial){
    if(trial.k===hit.k && Math.abs(start-times[hit.k])<1)trial.ok=hit.confidence;
    return;
  }
  lastHit=t;
  const item={k:hit.k,t:Math.round(start*10)/10};
  if(!clips.some(x=>Math.abs(x.t-start)<12)){
    clips=known(id);
    if(!clips.some(x=>Math.abs(x.t-start)<12)){
      clips.push(item);clips.sort((a,b)=>a.t-b.t);put('clips_'+id,clips);
    }
  }
  if(mode==='watch')due();
  else render();
}
const samples=new Float32Array(size);
let pos=0;
function read(e){
  if(!v||v.paused||v.seeking||v.readyState<2||!running||(!busy&&mode==='scan'&&!scanReady))return;
  if(v.closest('.ad-showing')||videoId()!==id)return;
  const data=e.inputBuffer.getChannelData(0),now=v.currentTime;
  const fast=mode==='scan'||trial?.fast;
  if(fast && (v.playbackRate!==rate||v.preservesPitch))return;
  if(lastFrame && (now<lastFrame-.2||now-lastFrame>1.25))reset();
  lastFrame=now;
  const step=fast?1:4;
  for(let i=0;i<data.length;i+=step){
    samples[pos++]=step===1?data[i]:(data[i]+data[i+1]+data[i+2]+data[i+3])*.25;
    if(pos===size){
      const p=peaks(samples);
      samples.copyWithin(0,512);pos=512;
      if(p.length>3){checked=performance.now();if(mode==='scan')heardAt=now;}
      examine(p,now-(data.length-i-1)*v.playbackRate/48000);
    }
  }
}
function release(){
  if(proc){proc.onaudioprocess=null;proc.disconnect();}
  input?.disconnect();filter?.disconnect();
  stream?.getTracks().forEach(track=>track.stop());
  audio?.close().catch(()=>{});
  audio=input=proc=stream=filter=null;
  reset();
}
function listen(){
  if(audio&&stream?.getAudioTracks().some(x=>x.readyState==='live')){
    if(audio.state==='suspended')audio.resume().catch(()=>{});
    return;
  }
  release();
  stream=v.captureStream();
  stream.getVideoTracks().forEach(track=>track.stop());
  if(!stream.getAudioTracks().length){release();return;}
  audio=new AudioContext({sampleRate:48000});
  input=audio.createMediaStreamSource(stream);
  // Receive audio blocks even when the scanner tab is in the background.
  proc=audio.createScriptProcessor(2048,1,1);
  filter=audio.createGain();filter.gain.value=0;
  proc.onaudioprocess=read;
  input.connect(proc).connect(filter).connect(audio.destination);
  audio.resume().catch(()=>{});
}
function message(s,ms=0){
  status=s;
  clearTimeout(hide);
  if(ms)hide=setTimeout(()=>{status='';undo=null;paint();},ms);
  paint();
}
function jump(item){
  if(!v||busy||mode!=='watch'||!running||v.currentTime<bypass||videoId()!==id)return;
  const end=Math.min(v.duration-.2,skipEnd(item));
  if(v.currentTime>=end-.2)return;
  undo=item;
  v.currentTime=end;
  message(labels[item.k]+' skipped to '+fmt(end),7000);render();
}
function rewind(){
  if(!undo)return;
  bypass=skipEnd(undo);v.currentTime=Math.max(0,undo.t-1);lastHit=-100;
  undo=null;message('Playing this one through',3000);
}
function due(){
  if(!v||v.paused||v.seeking||busy||mode!=='watch'||!running||v.closest('.ad-showing'))return;
  if(v.currentTime>=bypass)bypass=-1;
  const clip=clips.find(c=>v.currentTime>=skipStart(c)&&v.currentTime<skipEnd(c)-.25);
  if(clip)jump(clip);
}
function el(tag,parent,txt){
  const x=document.createElement(tag);if(txt)x.textContent=txt;
  parent.appendChild(x);return x;
}
function button(parent,txt,fn){
  const b=el('button',parent,txt);b.type='button';
  b.onclick=e=>{e.stopPropagation();fn();};return b;
}
let editor,fillTimes,closePanel;
function timingEditor(parent){
  const form=el('form',parent);
  form.noValidate=true;
  form.autocomplete='off';
  const grid=el('div',form);grid.className='timings';
  for(const title of ['Alert','Wait (s)','Skip (s)','Ends at'])el('small',grid,title);
  const fields=labels.map(label=>{
    el('span',grid,label);
    function number(name,min){
      const field=el('input',grid);
      field.setAttribute('aria-label',label+' '+name+' in seconds');
      Object.assign(field,{type:'number',min:String(min),max:'120',step:'1',required:true});
      return field;
    }
    return {delay:number('wait',0),duration:number('skip',1),end:el('span',grid)};
  });
  const save=button(form,'Save times',()=>form.requestSubmit());save.className='save';
  button(form,'Reset to defaults',()=>{fillTimes(defaults);feedback.textContent='Click Save times to use the defaults.';});
  const feedback=el('small',form);feedback.setAttribute('role','status');
  function preview(){
    const draft={lead:[],seconds:[]};
    fields.forEach(({delay,duration,end})=>{
      draft.lead.push(delay.valueAsNumber);draft.seconds.push(duration.valueAsNumber);
      end.textContent=delay.validity.valid&&duration.validity.valid?'+'+(delay.valueAsNumber+duration.valueAsNumber)+' s':'—';
    });
    const valid=validTiming(draft);
    save.disabled=!valid;
    feedback.textContent=valid?'Wait after the alert, then skip.':'Use whole seconds. Wait 0–120, skip 1–120.';
    return draft;
  }
  fillTimes=value=>{
    fields.forEach(({delay,duration},i)=>{
      delay.value=value.lead[i];duration.value=value.seconds[i];
    });
    preview();
  };
  form.addEventListener('input',preview);
  form.addEventListener('submit',e=>{
    e.preventDefault();e.stopPropagation();
    const draft=preview();
    if(!validTiming(draft))return;
    try{put(timingKey,draft);}catch{feedback.textContent='Could not save. Try again.';return;}
    ({lead,seconds}=draft);
    feedback.textContent='Saved for all Peanut replays.';
    render();
  });
  form.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();form.requestSubmit();}
  });
  fillTimes({lead,seconds});
  return form;
}
function openPanel(){
  expanded=true;box.scrollTop=0;fillTimes({lead,seconds});render();
}
function mount(){
  ui=document.createElement('div');ui.id='peanut-skip';
  ui.style.cssText='position:absolute;top:56px;left:14px;z-index:68;text-align:left;pointer-events:auto';
  const root=ui.attachShadow({mode:'open'});
  el('style',root,`
  section{background:#171916f5;color:#f9f9ef;padding:10px 13px;border-radius:12px;max-width:355px;
  max-height:55vh;overflow:auto;box-shadow:0 3px 12px #0004;font:14px/1.5 system-ui}
  button{background:#343732;color:white;border:none;border-radius:7px;padding:6px 9px;margin:3px 4px 3px 0;cursor:pointer;font:600 13px system-ui}
  button:hover,button:focus{background:#4b544d}strong{color:#ffd292}small{display:block;color:#c7ccc1}
  #tab{background:#1b1d1be6;color:#ffda98;opacity:.5}#tab:hover,#tab:focus{opacity:1}
  section{cursor:auto;max-width:min(355px,85vw);overscroll-behavior:contain}
  header{display:flex;justify-content:space-between;align-items:center}
  form{padding:9px 0;border-block:1px solid #464941;margin:9px 0}
  .timings{display:grid;grid-template-columns:auto 72px 72px auto;align-items:center;gap:6px 10px;margin-bottom:7px}
  .timings span{font-variant-numeric:tabular-nums}
  input{box-sizing:border-box;width:100%;background:#242821;color:#fff;border:1px solid #74786c;border-radius:6px;font:600 15px system-ui;padding:5px 7px;color-scheme:dark;user-select:text}
  input:invalid{border-color:#ffa78c}
  button:focus-visible,input:focus{outline:2px solid #ffd292;outline-offset:1px}
  button.save{background:#ffda98;color:#241d0f}button:disabled{opacity:.5;cursor:default}
  [hidden]{display:none!important}a{color:#bfead9;text-decoration:underline;margin-right:10px}
  `);
  toggle=button(root,'Peanut Skip',openPanel);toggle.id='tab';
  box=el('section',root);
  const header=el('header',box);el('strong',header,'Peanut Skip');
  closePanel=button(header,'Close',()=>{expanded=false;undo=null;message('');toggle.focus();});
  note=el('div',box);progress=el('small',box);editor=timingEditor(box);controls=el('div',box);
  v.closest('#movie_player').appendChild(ui);
  for(const type of ['click','dblclick','pointerdown','mousedown','keydown','keyup','keypress']){
    ui.addEventListener(type,e=>e.stopPropagation());
  }
  render();
}
function paint(){
  if(!ui)return;
  box.hidden=!expanded&&!status&&!undo&&mode!=='scan';
  toggle.hidden=!box.hidden;
  editor.hidden=closePanel.hidden=!expanded||busy||mode==='scan';
  note.textContent=status||(mode==='scan'?'Muted scan · '+(queue.indexOf(id)+1)+' of 3':!running?'Paused':!refs.length?'Learn both alerts from the example VOD':audio?.state==='suspended'?'Click to enable sound matching':checked&&performance.now()-checked<3000?'Matching both alerts':v?.paused?'Ready on play':'Waiting for player audio');
  const resolution=v.videoHeight?v.videoHeight+'p':'loading';
  progress.textContent=(mode==='scan'?fmt(v.currentTime)+' / '+fmt(v.duration||0)+' · '+v.playbackRate+'× · '+resolution+' · ':'')+clips.length+' saved here';
}
function render(){
  if(!controls)return;
  controls.replaceChildren();paint();
  if(undo)button(controls,'Undo',rewind);
  if(mode==='scan'){button(controls,'Stop scan',()=>finish(false));return;}
  if(busy)return;
  if(!expanded){if(status)button(controls,'Open',openPanel);return;}
  if(audio?.state==='suspended')button(controls,'Enable audio matching',listen);
  if(id===seed)button(controls,refs.length?'Relearn and test':'Learn and test both',calibrate);
  else if(!refs.length)el('a',controls,'Open example VOD').href=url(seed);
  const j=job();
  if(j.active)el('small',controls,'Scanning VOD '+(j.i+1)+' at '+fmt(j.at));
  else if(refs.length&&get('tested',false))button(controls,j.i>=3?'Scan three again':j.at||j.i?'Resume scan':'Scan next 3',()=>startQueue(j));
  for(const [idx,key] of [seed,...queue,...(!queue.includes(id)&&id!==seed?[id]:[])].entries()){
    const list=known(key);
    const line=el('div',controls);el('small',line,(idx===0?'Example':idx<4?'VOD '+(12+idx):'Here')+' · '+list.length+' skips'+(idx>0&&idx<=j.i?' · scanned':''));
    for(const c of list){
      const a=el('a',line,fmt(c.t)+' '+labels[c.k]);
      a.href=url(key)+'&t='+Math.max(0,Math.floor(c.t)-5)+'s';a.target='_blank';a.rel='noopener';
      if(key===id)button(line,'Play through',()=>{bypass=skipEnd(c);v.currentTime=Math.max(0,c.t-2);v.play();expanded=false;message('Reviewing '+labels[c.k],2500);});
    }
  }
  button(controls,running?'Pause skips':'Enable skips',()=>{running=!running;status='';render();});
  el('small',controls,'Alt + J skips '+seconds[0]+' s · Alt + K skips '+seconds[1]+' s · Alt + U undoes');
}
function speed(fast){
  v.preservesPitch=!fast;
  v.playbackRate=fast?rate:1;
}
async function excerpt(k,test){
  const start=times[k],fast=test;
  lastHit=-100;bypass=-1;
  v.pause();speed(fast);v.currentTime=start-1.5;
  await wait(200);
  reset();training=test?null:{rows:[],start};trial=test?{k,fast,ok:0}:null;
  await v.play();listen();
  const until=performance.now()+35000;
  while(v.currentTime<start+12.2||v.seeking){
    await wait(120);
    if(!busy||id!==seed||videoId()!==seed||performance.now()>until)throw Error('Playback interrupted. Retry with the example tab open.');
    if(v.playbackRate!==(fast?rate:1))speed(fast);
    message((test?'Testing at 4× · ':'Learning · ')+labels[k]+' · '+fmt(v.currentTime));
    if(trial?.ok)break;
  }
  v.pause();
  if(test){
    if(!trial.ok)throw Error(labels[k]+' missed at 4× (peak '+peak.toFixed(3)+').');
    return trial.ok;
  }
  if(training.rows.filter(row=>row.length>3).length<210)throw Error('Too little player audio. Retry learning. '+training.rows.length+' frames.');
  return training.rows;
}
async function calibrate(){
  if(busy||id!==seed)return;
  const old={time:v.currentTime,paused:v.paused,muted:v.muted,rate:v.playbackRate,pitch:v.preservesPitch},player=v;
  busy=true;running=true;undo=null;v.muted=true;message('Starting muted test');render();
  try{
    listen();
    const learned=[await excerpt(0,false),await excerpt(1,false)];
    training=null;refs=learned;bank=indexPrints(refs);put('prints',refs);put('tested',false);
    const a=await excerpt(0,true),b=await excerpt(1,true);
    put('tested',true);
    message('Both detected at 4× · '+a.toFixed(2)+' / '+b.toFixed(2));
  }catch(err){message('Setup · '+err.message);}
  finally{
    training=trial=null;busy=false;reset();
    if(v===player&&videoId()===seed){
      v.pause();v.currentTime=old.time;v.preservesPitch=old.pitch;v.playbackRate=old.rate;v.muted=old.muted;
      if(!old.paused)v.play().catch(()=>{});
    }
    render();
  }
}
function startQueue(j){
  if(j.i>=3)j={i:0,at:0};
  put('queue',{...j,active:true});
  location.assign(url(queue[j.i])+'#peanut-scan');
}
function finish(done){
  if(mode!=='scan')return;
  scanReady=false;v.pause();speed(false);
  const j=job();
  if(done){j.i++;j.at=0;}else j.at=Math.max(j.at,heardAt-12);
  j.active=done&&j.i<queue.length;
  put('queue',j);
  if(j.active){location.replace(url(queue[j.i])+'#peanut-scan');return;}
  mode='watch';expanded=true;release();releaseQuality();
  window.history.replaceState(null,'',location.pathname+location.search);
  message(done?'All three scanned':'Scan stopped · progress saved');render();
}
let heardAt=-1, scanHeight=0, reconnects=0, captureSince=0;
async function beginScan(){
  const j=job();
  v.muted=true;v.currentTime=j.at;speed(true);reset();
  scanReady=true;lastSave=captureSince=performance.now();checked=0;
  heardAt=-1;scanHeight=v.videoHeight;reconnects=0;
  try{listen();await v.play();}catch{message('Press Play to start the muted scan');}
  render();
}
// A resolution change can replace the media source without ending the old
// capture track. Reconnect and overlap the last audio-confirmed checkpoint.
function reconnect(){
  const resume=job().at;
  release();checked=0;heardAt=-1;captureSince=performance.now();
  v.currentTime=resume;
  v.muted=true;speed(true);
  v.play().catch(()=>message('Press Play to resume analysis'));
}
function updateScan(){
  if(!scanReady)return;
  const now=performance.now();
  if(v.ended||v.duration-v.currentTime<.6){
    if(heardAt>=0&&v.duration-heardAt<12)finish(true);
    else if(reconnects++<2)reconnect();
    else {v.pause();message('End not verified · press Play to retry');}
    return;
  }
  v.muted=true;
  scanQuality();
  if(v.videoHeight && scanHeight!==v.videoHeight){
    scanHeight=v.videoHeight;
    if(scanHeight===144){reconnect();return;}
  }
  if(v.playbackRate!==rate||v.preservesPitch)speed(true);
  if(v.paused){message('Paused · press Play to resume');return;}
  if(v.seeking||v.readyState<2){message('Buffering');return;}
  if(audio?.state==='suspended'){message('Click the video to enable analysis');return;}
  if(!checked||now-checked>2500){
    if(now-Math.max(checked,captureSince)>9000){
      if(reconnects>=3){
        v.pause();reconnects=0;message('No audio · press Play to retry');return;
      }
      reconnects++;reconnect();
    }
    message('Connecting player audio');return;
  }
  if(now-lastSave>10000&&heardAt>=0){
    const at=Math.max(0,heardAt-12);
    if(at>job().at){put('queue',{...job(),at});reconnects=0;}
    lastSave=now;
  }
  status='Muted scan · '+(queue.indexOf(id)+1)+' of 3 · Audio '+fmt(heardAt);
  paint();
}
function detach(){
  if(v){v.removeEventListener('seeking',reset);v.removeEventListener('timeupdate',due);}
  release();ui?.remove();ui=null;v=null;id='';busy=false;undo=null;status='';
  lastHit=-100;bypass=-1;scanReady=false;expanded=false;
}
function poll(){
  if(unguard&&!scanning())releaseQuality();
  const key=videoId(),page=document.querySelector('ytd-watch-flexy[video-id="'+CSS.escape(String(key))+'"]');
  const player=page?.querySelector('#movie_player');
  const current=player?.querySelector('video.html5-main-video');
  const owner=page?.querySelector('#owner a[href="/@TheBurntPeanut" i],#owner a[href="/channel/UCMNEVbszv8ZyvSXoTn3yhpQ"]');
  if(!key||!owner||!current||player.classList.contains('ytp-live')||player.classList.contains('ad-showing')||!Number.isFinite(current.duration)){
    if(v&&(id!==key||v!==current||!owner))detach();
    return;
  }
  if(v!==current||id!==key){
    detach();id=key;v=current;mode=scanning()?'scan':'watch';
    clips=known(id);refs=get('prints',[]);bank=indexPrints(refs);
    v.addEventListener('seeking',reset);v.addEventListener('timeupdate',due);
    expanded=mode==='scan'||(!refs.length&&id===seed);
    mount();
    if(mode==='scan')beginScan();
  }
  if(!v.paused&&!v.seeking&&v.readyState>=2&&running&&(refs.length||busy))listen();
  if(mode==='scan')updateScan();
  else if(!busy){due();paint();}
}
document.addEventListener('play',e=>{
  if(mode==='scan'&&scanning()&&e.target.matches?.('video.html5-main-video'))e.target.muted=true;
},true);
document.addEventListener('keydown',e=>{
  if(e.target===ui||!v||busy||mode!=='watch'||!e.altKey||e.repeat||e.ctrlKey||e.target.closest?.('input,textarea,[contenteditable=true]'))return;
  if(e.code==='KeyU')rewind();
  else if(e.code==='KeyJ'||e.code==='KeyK')jump({k:e.code==='KeyJ'?0:1,t:v.currentTime,manual:true});
  else return;
  e.preventDefault();e.stopPropagation();
},true);
document.addEventListener('pointerdown',()=>{if(audio?.state==='suspended')audio.resume().catch(()=>{});},true);
GM_addValueChangeListener(timingKey,(_,old,next,remote)=>{
  if(!remote)return;
  ({lead,seconds}=timing(next));
  if(!ui)return;
  if(!editor.matches(':focus-within'))fillTimes({lead,seconds});
  render();
});
for(const key of [seed,...queue])GM_addValueChangeListener('clips_'+key,(_,old,next,remote)=>{
  if(remote&&id===key){clips=next;render();}
});
setInterval(poll,500);
})();
