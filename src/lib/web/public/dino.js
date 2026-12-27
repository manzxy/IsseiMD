(function(){
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const overlayBox = document.getElementById('overlayBox');
  const bestTop = document.getElementById('bestTop');
  const scoreTop = document.getElementById('scoreTop');
  const soundBtn = document.getElementById('soundBtn');
  const restartBtn = document.getElementById('restartBtn');
  const jumpBtn = document.getElementById('jumpBtn');
  const duckBtn = document.getElementById('duckBtn');

  const W = 800;
  const TALL = window.innerWidth < 680 || window.innerHeight > window.innerWidth;
  const DPR = Math.min(window.devicePixelRatio || 1, TALL ? 1.5 : 2);
  const H = TALL ? 560 : 300;
  const GROUND = H - 42;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  ctx.scale(DPR, DPR);

  const ORB_X = W - 74, ORB_Y = 52;
  const sunGlow = ctx.createRadialGradient(ORB_X,ORB_Y,4,ORB_X,ORB_Y,64);
  sunGlow.addColorStop(0,'rgba(255,213,79,.4)');
  sunGlow.addColorStop(1,'rgba(255,213,79,0)');
  const moonGlow = ctx.createRadialGradient(ORB_X,ORB_Y,4,ORB_X,ORB_Y,52);
  moonGlow.addColorStop(0,'rgba(232,240,255,.22)');
  moonGlow.addColorStop(1,'rgba(232,240,255,0)');

  const BASE_SPEED = 7.4;
  const JUMP_V = -9.6;
  const GRAVITY = 0.54;
  const DINO_X = 72;

  const PAL = {
    skyTopDay:'#4fc3f7', skyBotDay:'#cdeeff',
    skyTopNight:'#070b1f', skyBotNight:'#1b2c52',
    sun:'#ffd54f', moon:'#e8f0ff',
    cloudDay:'#ffffff', cloudNight:'#3b4b6b',
    dinoDay:'#2f3b45', dinoNight:'#e6edf6',
    cactusDay:'#2e8b57', cactusNight:'#46b47a',
    birdDay:'#546e7a', birdNight:'#a9bed4',
    groundDay:'#42525f', groundNight:'#9fb2cc',
    textDay:'#2f3b45', textNight:'#eaf1fb',
    star:'#dce9ff', mountainDay:'#9ec5d6', mountainNight:'#243653'
  };

  let mode = 'ready';
  let score = 0;
  let displayScore = 0;
  let best = 0;
  let speed = BASE_SPEED;
  let distance = 0;
  let frameCount = 0;
  let nightBlend = 0;
  let night = false;
  let shake = 0;
  let spawnTimer = 80;
  let scoreMark = 100;
  let restartLock = 0;
  let muted = false;
  try { muted = localStorage.getItem('dinoMuted') === '1'; } catch(e){}
  let audioCtx = null;
  let paused = false;

  const WEATHER = ['clear','rain','fog','storm','clear'];
  const WEATHER_LABEL = { clear:'☀ CERAH', rain:'☂ HUJAN', fog:'≋ KABUT', storm:'⚡ BADAI' };
  const weatherTop = document.getElementById('weatherTop');
  const rain = [];
  let weather = 'clear';
  let weatherMark = 500;
  let flash = 0;
  let bannerText = '';
  let bannerLife = 0;
  function banner(t){ bannerText = t; bannerLife = 110; }
  function setWeather(w){
    weather = w;
    if(weatherTop) weatherTop.textContent = WEATHER_LABEL[w];
    banner('CUACA: ' + WEATHER_LABEL[w]);
  }
  function realNight(){
    const d = new Date();
    const h = d.getHours() + d.getMinutes()/60;
    if(h >= 19 || h < 5) return 1;
    if(h >= 17) return (h-17)/2;
    if(h >= 5 && h < 7) return 1-(h-5)/2;
    return 0;
  }
  if(weatherTop) weatherTop.textContent = WEATHER_LABEL.clear;

  const dino = { y:GROUND, vy:0, onGround:true, ducking:false, frame:0 };
  const obstacles = [];
  const particles = [];
  const clouds = [];
  const stars = [];
  const tufts = [];

  try { best = parseInt(localStorage.getItem('dinoBest') || '0', 10) || 0; } catch(e){ best = 0; }
  bestTop.textContent = pad(best);

  for (let i=0;i<4;i++) clouds.push(makeCloud(true));
  for (let i=0;i<28;i++) stars.push({ x:Math.random()*W, y:Math.random()*110+8, r:Math.random()*1.2+.4, p:Math.random()*6.28 });
  for (let i=0;i<10;i++) tufts.push({ x:Math.random()*W, s:Math.random()*.6+.5 });

  function pad(n){ return String(Math.floor(n)).padStart(5,'0'); }
  function rand(a,b){ return a + Math.random()*(b-a); }
  function rr(x,y,w,h,r){
    r = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x+r,y);
    ctx.arcTo(x+w,y,x+w,y+h,r);
    ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r);
    ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath();
  }
  function hex(c){ return [parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]; }
  function lerpColor(a,b,t){
    const A=hex(a), B=hex(b);
    return [Math.round(A[0]+(B[0]-A[0])*t),Math.round(A[1]+(B[1]-A[1])*t),Math.round(A[2]+(B[2]-A[2])*t)];
  }
  function rgb(c,a){ return a===undefined ? 'rgb('+c[0]+','+c[1]+','+c[2]+')' : 'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')'; }
  function mix(a,b){ return lerpColor(PAL[a],PAL[b],nightBlend); }
  function makeCloud(initial){
    return { x: initial ? Math.random()*W : W+rand(20,220), y:rand(24,76), s:rand(.6,1.35), a:rand(.3,.75) };
  }

  function ensureAudio(){
    if(!audioCtx){
      const AC = window.AudioContext || window.webkitAudioContext;
      if(AC){ try{ audioCtx = new AC(); }catch(e){ audioCtx = null; } }
    }
    if(audioCtx && audioCtx.state === 'suspended') Promise.resolve(audioCtx.resume()).catch(()=>{});
  }
  function tone(f1,f2,dur,type,vol){
    if(muted || !audioCtx) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1,t);
    if(f2) o.frequency.exponentialRampToValueAtTime(Math.max(20,f2),t+dur);
    g.gain.setValueAtTime(vol,t);
    g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t); o.stop(t+dur+.02);
  }
  function sJump(){ tone(520,900,.12,'square',.045); }
  function sScore(){ tone(880,1320,.1,'sine',.05); }
  function sHit(){ tone(220,55,.35,'sawtooth',.075); }
  function updateSoundBtn(){
    soundBtn.innerHTML = muted ? '&#128263; BISU' : '&#128266; SUARA';
    soundBtn.style.color = muted ? 'var(--muted)' : 'var(--text)';
  }
  updateSoundBtn();

  function overlayHTML(){
    if(mode === 'ready'){
      return '<h2>DINO RUN</h2>'
        + '<p class="blink">TEKAN <kbd>SPACE</kbd> ATAU KETUK LAYAR</p>'
        + '<p><kbd>&uarr;</kbd> lompat &middot; <kbd>&darr;</kbd> jongkok &middot; hindari rintangan</p>';
    }
    if(mode === 'over'){
      return '<h2 style="color:#f87171">GAME OVER</h2>'
        + '<p class="big">SKOR ' + pad(score) + '</p>'
        + '<p>TERBAIK ' + pad(best) + '</p>'
        + '<p class="blink" style="margin-top:10px">TEKAN <kbd>SPACE</kbd> UNTUK ULANG</p>';
    }
    return '<p style="opacity:0">.</p>';
  }
  function refreshOverlay(){
    overlayBox.innerHTML = overlayHTML();
    overlay.classList.toggle('hidden', mode === 'running');
  }
  refreshOverlay();

  function reset(){
    score = 0; displayScore = 0; scoreTop.textContent = '00000'; speed = BASE_SPEED; distance = 0;
    frameCount = 0; nightBlend = 0; night = false; shake = 0;
    spawnTimer = 65; scoreMark = 100; restartLock = 0;
    weatherMark = 500; flash = 0; bannerLife = 0; rain.length = 0;
    if(weather !== 'clear') setWeather('clear');
    dino.y = GROUND; dino.vy = 0; dino.onGround = true; dino.ducking = false; dino.frame = 0;
    obstacles.length = 0; particles.length = 0;
    clouds.length = 0; for(let i=0;i<4;i++) clouds.push(makeCloud(true));
    mode = 'ready';
    refreshOverlay();
  }
  function start(){
    if(mode !== 'ready') return;
    mode = 'running';
    refreshOverlay();
  }
  function jump(){
    if(mode === 'over') return;
    if(mode === 'ready') start();
    if(!dino.onGround || dino.ducking) return;
    dino.vy = JUMP_V;
    dino.onGround = false;
    sJump();
    dust(6);
  }
  function setDuck(on){
    if(mode === 'over') return;
    if(on && mode === 'ready') start();
    dino.ducking = on && dino.onGround;
  }
  function action(){
    ensureAudio();
    if(mode === 'over'){
      if(restartLock <= 0){ reset(); start(); jump(); }
      return;
    }
    jump();
  }
  function dust(n){
    for(let i=0;i<n;i++) particles.push({
      x:DINO_X+rand(0,14), y:GROUND-1, vx:rand(-2.6,-.4), vy:rand(-1.4,-.2),
      g:.05, life:rand(14,26), max:26, s:rand(1.5,3.5), c:'200,205,215', a:.5
    });
  }
  function boom(){
    const cols=['255,213,79','255,112,67','255,255,255','144,202,249'];
    for(let i=0;i<24;i++) particles.push({
      x:DINO_X+22+rand(-8,8), y:GROUND-24+rand(-12,12),
      vx:rand(-5,5), vy:rand(-6,2), g:.22,
      life:rand(24,52), max:52, s:rand(2,5), c:cols[i%cols.length], a:1
    });
  }
  function spawnObstacle(){
    const r = Math.random();
    const hard = score > 400;
    if(score > 180 && r < (hard ? .38 : .26)){
      const lanes = hard ? [20, 44, 70] : [24, 54];
      const lift = lanes[Math.floor(Math.random()*lanes.length)];
      const base = GROUND - lift;
      const count = hard && Math.random() < .35 ? 2 : 1;
      for(let i=0;i<count;i++){
        obstacles.push({ type:'bird', x:W+24+i*70, y:base, base:base, w:38, h:19, phase:rand(0,6.28), bob:rand(2,7) });
      }
    } else if(score > 70 && r < .72){
      const n = Math.random() < (hard ? .55 : .3) ? 3 : 2;
      const gap = rand(32,44);
      for(let i=0;i<n;i++){
        const h = Math.random() < .45 ? 46 : 30;
        obstacles.push({ type:'cactus', x:W+24+i*gap, w:h>38?14:11, h:h, arms:Math.floor(Math.random()*4) });
      }
    } else {
      const h = Math.random() < .45 ? 50 : 32;
      obstacles.push({ type:'cactus', x:W+24, w:h>38?15:12, h:h, arms:Math.floor(Math.random()*4) });
    }
  }
  function hitbox(){
    return dino.ducking
      ? { x:DINO_X+4, y:dino.y-22, w:44, h:20 }
      : { x:DINO_X+5, y:dino.y-44, w:39, h:42 };
  }
  function overlaps(a,b){
    return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  }
  function crash(){
    mode = 'over';
    shake = 14;
    restartLock = 22;
    sHit();
    boom();
    if(score > best){
      best = Math.floor(score);
      try { localStorage.setItem('dinoBest',String(best)); }catch(e){}
      bestTop.textContent = pad(best);
    }
    refreshOverlay();
  }

  function update(){
    frameCount++;
    if(restartLock > 0) restartLock--;
    if(shake > 0) shake *= .86;
    if(shake < .4) shake = 0;

    const targetNight = realNight();
    night = !!targetNight;
    nightBlend += (targetNight - nightBlend) * .006;
    if(bannerLife > 0) bannerLife--;
    if(flash > 0) flash--;

    for(const c of clouds){
      if(mode === 'running') c.x -= speed*.22;
      if(c.x < -90){ const n=makeCloud(false); c.x=n.x; c.y=n.y; c.s=n.s; c.a=n.a; }
    }
    for(const t of tufts){
      if(mode === 'running') t.x -= speed;
      if(t.x < -20) t.x = W + rand(10,180);
    }

    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];
      p.x+=p.vx; p.y+=p.vy; p.vy+=p.g; p.life--;
      if(p.life<=0) particles.splice(i,1);
    }

    if(mode !== 'running') return;

    distance += speed;
    score += speed*.046;
    displayScore = Math.floor(score);
    scoreTop.textContent = pad(displayScore);
    if(score >= scoreMark){
      scoreMark += 100;
      sScore();
    }
    if(score >= weatherMark){
      weatherMark += 500;
      setWeather(WEATHER[Math.floor(Math.random()*WEATHER.length)]);
    }
    if(weather === 'rain' || weather === 'storm'){
      for(let i=0;i<3;i++) rain.push({ x:rand(0,W), y:rand(-H,0), v:rand(9,15), len:rand(8,18) });
    }
    for(let i=rain.length-1;i>=0;i--){
      const d=rain[i];
      d.y += d.v; d.x -= d.v*.35;
      if(d.y > H || d.x < -20) rain.splice(i,1);
    }
    if(weather === 'storm' && Math.random() < .002) flash = 8;

    speed = BASE_SPEED + Math.min(score/110, 9);

    if(!dino.onGround){
      dino.vy += GRAVITY;
      dino.y += dino.vy;
      if(dino.y >= GROUND){ dino.y = GROUND; dino.vy = 0; dino.onGround = true; dust(5); }
    } else {
      dino.frame++;
      if(frameCount % 7 === 0) dust(1);
    }

    spawnTimer--;
    if(spawnTimer <= 0){
      spawnObstacle();
      const minGap = 205 - Math.min(score/18, 72);
      spawnTimer = Math.floor((minGap + Math.random()*110) / (speed/BASE_SPEED));
      spawnTimer = Math.max(26, spawnTimer);
    }

    for(let i=obstacles.length-1;i>=0;i--){
      const o=obstacles[i];
      o.x -= speed;
      if(o.type === 'bird') o.y = o.base + Math.sin(frameCount*.05+o.phase)*o.bob;
      if(o.x + o.w < -30) obstacles.splice(i,1);
    }

    const box = hitbox();
    for(const o of obstacles){
      const ob = o.type==='bird'
        ? { x:o.x+4, y:o.y-8, w:o.w-10, h:o.h-2 }
        : { x:o.x+2, y:GROUND-o.h+2, w:o.w-4, h:o.h-3 };
      if(overlaps(box,ob)){ crash(); break; }
    }
  }

  function drawCloud(c){
    ctx.fillStyle = rgb(mix('cloudDay','cloudNight'), c.a);
    ctx.beginPath();
    ctx.ellipse(c.x,c.y,26*c.s,8*c.s,0,0,Math.PI*2);
    ctx.ellipse(c.x-14*c.s,c.y+3*c.s,14*c.s,7*c.s,0,0,Math.PI*2);
    ctx.ellipse(c.x+13*c.s,c.y+2*c.s,16*c.s,8*c.s,0,0,Math.PI*2);
    ctx.fill();
  }
  function drawEye(ex,ey){
    const blink = frameCount % 190 < 7;
    ctx.fillStyle = '#fff';
    if(blink){ ctx.fillRect(ex-3,ey,7,1.5); return; }
    ctx.beginPath(); ctx.arc(ex,ey,2.7,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(ex+1,ey,1.3,0,Math.PI*2); ctx.fill();
  }
  function drawLegs(x1,x2,w,h,air){
    ctx.fillStyle = rgb(mix('dinoDay','dinoNight'));
    if(air){
      rr(x1,-12,w,9,2); ctx.fill();
      rr(x2,-12,w,9,2); ctx.fill();
      rr(x1-2,-4,w+4,3,1); ctx.fill();
      rr(x2-2,-4,w+4,3,1); ctx.fill();
      return;
    }
    const c = Math.sin(dino.frame*.36)*4;
    rr(x1+c,-h,w,h,2); ctx.fill();
    rr(x1+c-2,-3,w+5,3,1); ctx.fill();
    rr(x2-c,-h,w,h,2); ctx.fill();
    rr(x2-c-2,-3,w+5,3,1); ctx.fill();
  }
  function drawDino(){
    const dead = mode === 'over';
    ctx.save();
    ctx.translate(DINO_X, dino.y);
    if(dead) ctx.rotate(-.12);
    const col = rgb(mix('dinoDay','dinoNight'));
    ctx.fillStyle = col;
    const duck = dino.ducking && dino.onGround;
    const air = !dino.onGround;

    if(duck){
      drawLegs(-4,8,8,9,false);
      ctx.fillStyle = col;
      rr(-8,-24,38,20,5); ctx.fill();
      rr(24,-23,22,14,4); ctx.fill();
      rr(40,-19,12,7,2); ctx.fill();
      rr(16,-14,11,4,2); ctx.fill();
      drawEye(39,-18);
    } else {
      drawLegs(2,15,8,12,air);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(3,-22); ctx.lineTo(-19,-27); ctx.lineTo(-21,-17); ctx.lineTo(3,-9);
      ctx.closePath(); ctx.fill();
      rr(-3,-33,31,26,6); ctx.fill();
      rr(16,-45,15,21,4); ctx.fill();
      rr(25,-49,20,16,5); ctx.fill();
      rr(41,-44,9,7,2); ctx.fill();
      rr(18,-29,12,5,2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-1,-32); ctx.lineTo(4,-40); ctx.lineTo(8,-32); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(9,-31); ctx.lineTo(14,-38); ctx.lineTo(17,-30); ctx.closePath(); ctx.fill();
      drawEye(38,-43);
    }
    ctx.restore();
  }
  function drawCactus(o){
    ctx.fillStyle = rgb(mix('cactusDay','cactusNight'));
    const x=o.x, y=GROUND, h=o.h, w=o.w;
    rr(x,y-h,w,h,Math.min(4,w/2)); ctx.fill();
    if(o.arms & 1){ rr(x-9,y-h+11,10,5,2); ctx.fill(); rr(x-9,y-h+3,5,14,2); ctx.fill(); }
    if(o.arms & 2){ rr(x+w-1,y-h+15,10,5,2); ctx.fill(); rr(x+w+4,y-h+7,5,14,2); ctx.fill(); }
    ctx.fillStyle = 'rgba(0,0,0,.13)';
    rr(x+w*.4,y-h+5,1.6,h-10,1); ctx.fill();
  }
  function drawBird(o){
    ctx.save();
    ctx.translate(o.x+o.w/2,o.y);
    const flap = Math.sin(frameCount*.32+o.phase)*7;
    ctx.fillStyle = rgb(mix('birdDay','birdNight'));
    ctx.beginPath(); ctx.moveTo(-2,0); ctx.lineTo(-20,-7-flap); ctx.lineTo(5,-4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0,2); ctx.lineTo(-16,7+flap); ctx.lineTo(8,4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2,0,12,7,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = '#f5a623';
    ctx.beginPath(); ctx.moveTo(12,-1); ctx.lineTo(24,2); ctx.lineTo(12,5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(7,-2,2.3,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(8,-2,1.1,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  function drawGround(){
    const line = rgb(mix('groundDay','groundNight'));
    ctx.fillStyle = line;
    ctx.fillRect(0,GROUND,W,2);
    const off = mode==='running' ? -(distance%26) : 0;
    for(let x=off;x<W+26;x+=26) ctx.fillRect(x,GROUND+5,11,2);
    for(const t of tufts){
      ctx.globalAlpha = .5;
      ctx.beginPath();
      ctx.moveTo(t.x,GROUND);
      ctx.lineTo(t.x-3*t.s,GROUND-5*t.s);
      ctx.lineTo(t.x,GROUND-2*t.s);
      ctx.lineTo(t.x+3*t.s,GROUND-6*t.s);
      ctx.lineTo(t.x,GROUND);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  let skyGrad = null, skyGradKey = -1;
  function drawSky(){
    const key = Math.round(nightBlend*60);
    if(!skyGrad || key !== skyGradKey){
      skyGradKey = key;
      skyGrad = ctx.createLinearGradient(0,0,0,H);
      skyGrad.addColorStop(0,rgb(lerpColor(PAL.skyTopDay,PAL.skyTopNight,nightBlend)));
      skyGrad.addColorStop(1,rgb(lerpColor(PAL.skyBotDay,PAL.skyBotNight,nightBlend)));
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0,0,W,H);

    ctx.fillStyle = rgb(lerpColor(PAL.mountainDay,PAL.mountainNight,nightBlend));
    ctx.beginPath();
    ctx.moveTo(0,GROUND);
    for(let x=0;x<=W;x+=60){
      const h = 24 + 16*Math.sin(x*.011) + 9*Math.sin(x*.027+1.3);
      ctx.lineTo(x,GROUND-h);
    }
    ctx.lineTo(W,GROUND);
    ctx.closePath();
    ctx.fill();

    if(nightBlend > .02){
      ctx.save();
      ctx.globalAlpha = nightBlend;
      ctx.fillStyle = PAL.star;
      for(const s of stars){
        ctx.globalAlpha = nightBlend*(.35+.65*(.5+.5*Math.sin(frameCount*.04+s.p)));
        ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
      }
      ctx.restore();
    }

    const cx=ORB_X, cy=ORB_Y;
    if(nightBlend > .5){
      ctx.fillStyle=moonGlow; ctx.beginPath(); ctx.arc(cx,cy,52,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = PAL.moon;
      ctx.beginPath(); ctx.arc(cx,cy,17,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(12,20,46,.96)';
      ctx.beginPath(); ctx.arc(cx+8,cy-6,15,0,Math.PI*2); ctx.fill();
    } else {
      ctx.fillStyle=sunGlow; ctx.beginPath(); ctx.arc(cx,cy,64,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = PAL.sun;
      ctx.beginPath(); ctx.arc(cx,cy,17,0,Math.PI*2); ctx.fill();
    }
    for(const c of clouds) drawCloud(c);
  }
  function render(){
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.clearRect(0,0,W,H);
    if(shake>0) ctx.translate(rand(-shake,shake)*.5,rand(-shake,shake)*.5);
    drawSky();
    drawGround();
    for(const o of obstacles){ if(o.type==='bird') drawBird(o); else drawCactus(o); }
    for(const p of particles){
      ctx.fillStyle = 'rgba('+p.c+','+(p.a*p.life/p.max).toFixed(3)+')';
      ctx.fillRect(p.x,p.y,p.s,p.s);
    }
    drawDino();

    if(weather === 'fog'){
      ctx.fillStyle = 'rgba(200,215,235,.16)';
      ctx.fillRect(0,0,W,H);
    } else if(weather === 'rain' || weather === 'storm'){
      ctx.fillStyle = 'rgba(18,30,52,.2)';
      ctx.fillRect(0,0,W,H);
      ctx.strokeStyle = 'rgba(190,220,255,.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for(const d of rain){ ctx.moveTo(d.x,d.y); ctx.lineTo(d.x-d.len*.35,d.y+d.len); }
      ctx.stroke();
    }
    if(flash > 0){
      ctx.fillStyle = 'rgba(255,255,255,'+(flash/8*.35).toFixed(3)+')';
      ctx.fillRect(0,0,W,H);
    }
    if(bannerLife > 0){
      ctx.globalAlpha = Math.min(1,bannerLife/30);
      ctx.fillStyle = '#fff';
      ctx.font = '900 24px ui-monospace,Menlo,monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bannerText,W/2,H*.32);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = rgb(mix('textDay','textNight'));
    ctx.font = '700 14px ui-monospace,Menlo,monospace';
    ctx.textAlign = 'left';
    ctx.fillText('HI '+pad(best),22,30);
    ctx.font = '800 22px ui-monospace,Menlo,monospace';
    ctx.textAlign = 'right';
    ctx.fillText(pad(displayScore),W-22,34);
  }

  const STEP = 1000/60;
  let last = 0, acc = 0;
  function loop(now){
    if(!paused){
      if(!last) last = now;
      const dt = Math.min(now-last, 100);
      last = now;
      acc += dt;
      let steps = 0;
      while(acc >= STEP && steps < 5){
        try { update(); } catch(err){ console.error('DINO', err); break; }
        acc -= STEP; steps++;
      }
      try { render(); } catch(err){ console.error('DINO', err); }
    }
    requestAnimationFrame(loop);
  }
  render();
  requestAnimationFrame(loop);

  window.addEventListener('keydown',function(e){
    if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW'){
      e.preventDefault();
      if(!e.repeat) action();
    } else if(e.code==='ArrowDown'||e.code==='KeyS'){
      e.preventDefault();
      setDuck(true);
    } else if(e.code==='KeyR'){
      e.preventDefault();
      reset(); start(); jump();
    } else if(e.code==='KeyM'){
      toggleSound();
    }
  });
  window.addEventListener('keyup',function(e){
    if(e.code==='ArrowDown'||e.code==='KeyS') setDuck(false);
    if(e.code==='Space'&&mode==='running'&&dino.vy<-4.5) dino.vy*=.5;
  });

  canvas.addEventListener('pointerdown',function(e){
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    if((e.clientY-r.top)/r.height>.68) setDuck(true);
    else action();
  });
  canvas.addEventListener('pointerup',function(){ setDuck(false); });
  canvas.addEventListener('pointercancel',function(){ setDuck(false); });
  canvas.addEventListener('contextmenu',function(e){ e.preventDefault(); });

  jumpBtn.addEventListener('pointerdown',function(e){ e.preventDefault(); action(); });
  duckBtn.addEventListener('pointerdown',function(e){ e.preventDefault(); setDuck(true); });
  duckBtn.addEventListener('pointerup',function(){ setDuck(false); });
  duckBtn.addEventListener('pointerleave',function(){ setDuck(false); });
  duckBtn.addEventListener('pointercancel',function(){ setDuck(false); });

  function toggleSound(){
    muted=!muted;
    try{ localStorage.setItem('dinoMuted',muted?'1':'0'); }catch(e){}
    updateSoundBtn();
    if(!muted){ ensureAudio(); sScore(); }
  }
  soundBtn.addEventListener('click',toggleSound);
  restartBtn.addEventListener('click',function(){ ensureAudio(); reset(); start(); jump(); });

  document.addEventListener('visibilitychange',function(){
    paused=document.hidden;
    if(!paused){ last=0; acc=0; }
    setDuck(false);
  });
})();
