/* Continuous fields and persistent particles: no animation cycle or reset keyframe.
 * Each world gets its own choreography, and every world listens to the session
 * through one shared scene state (timer, progress, pointer and short events). */
(function () {
  'use strict';
  const TAU=Math.PI*2, states=new WeakMap(), travelers=new WeakMap();
  const palette={petals:['#c86898','#e6a0b9','#aa7baf','#fff7ef'],stars:['#f2d5ac','#b0a8f3','#85ded7','#e8d6ff'],fireflies:['#e5f5a0','#a6e3b4','#81d9c5'],paint:['#e999a8','#83bebb','#ebcda4','#a18cb6','#d2d6b4']};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const mix=(a,b,u)=>a+(b-a)*u;
  const smooth=x=>{x=clamp(x,0,1);return x*x*x*(x*(x*6-15)+10);};
  const sessionSeed=Math.floor(Math.random()*2147483647);
  function random(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
  function hash(n,seed){let v=Math.imul(n^seed,0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);return((v^(v>>>16))>>>0)/4294967296;}
  // Smooth, nonperiodic variation: neighboring frames share the same flow,
  // without returning to the start of a precomputed sine-wave animation.
  function noise(t,seed=0){const n=Math.floor(t),u=smooth(t-n);return(hash(n,seed)*(1-u)+hash(n+1,seed)*u)*2-1;}
  const realSeconds=()=>(typeof performance!=='undefined'&&performance.now?performance.now():Date.now())/1000;

  /* ---------- the session, as the artwork hears it ---------- */
  // `story` trails timer progress so each world can tell the arc of a block;
  // `energy` sets the pace (calm focus, open breaks, a slow breath when paused).
  function makeScene(over){
    return Object.assign({running:false,mode:'focus',progress:0,story:0,energy:1,target:1,now:0,last:null,stepped:null,
      pointer:{x:.5,y:.5,vx:0,vy:0,active:0,at:-1e9},events:[]},over||{});
  }
  const scene=makeScene();
  function setTimer(s){
    if(!s)return;
    scene.running=!!s.running;scene.mode=s.mode||'focus';
    if(Number.isFinite(s.progress))scene.progress=clamp(s.progress,0,1);
    scene.target=!scene.running?.4:scene.mode==='focus'?1:1.2;
  }
  function emit(name,detail){
    // With motion turned off, nothing flourishes.
    const root=typeof document!=='undefined'&&document.documentElement;if(root&&root.dataset&&root.dataset.motion==='false')return;
    detail=detail||{};
    scene.events.push({name,x:Number.isFinite(detail.x)?detail.x:.5,y:Number.isFinite(detail.y)?detail.y:.5,at:Number.isFinite(detail.at)?detail.at:realSeconds()});
    if(scene.events.length>12)scene.events.shift();
  }
  function step(now,sc=scene){
    const s=now/1000;
    if(sc.last===null){sc.last=s;sc.now=s;return sc;}
    const dt=clamp(s-sc.last,0,.25);sc.now=Math.max(sc.now,s);if(dt<=0)return sc;sc.last=s;
    sc.energy+=(sc.target-sc.energy)*(1-Math.exp(-dt*1.4));
    sc.story+=(sc.progress-sc.story)*(1-Math.exp(-dt*1.6));
    const p=sc.pointer;p.active=clamp(1-(s-p.at)/1.6,0,1);
    if(sc.events.length&&s-sc.events[0].at>8)sc.events=sc.events.filter(e=>s-e.at<8);
    return sc;
  }
  // The most recent live event of a kind, as {u: 0..1 through its duration, x, y, at}.
  function flourish(sc,name,duration){
    if(!sc||!sc.events)return null;
    for(let i=sc.events.length-1;i>=0;i--){
      const e=sc.events[i];if(e.name!==name)continue;
      const age=sc.now-e.at;return age>=0&&age<duration?{u:age/duration,age,x:e.x,y:e.y,at:e.at}:null;
    }
    return null;
  }
  // The pointer, in this canvas's pixels, when it should influence the scene.
  function pointerIn(sc,w,h,bubble){
    if(bubble||!sc||!sc.pointer||!(sc.pointer.active>0))return null;
    const p=sc.pointer;return {x:p.x*w,y:p.y*h,vx:p.vx*w,vy:p.vy*h,active:p.active};
  }
  if(typeof window!=='undefined'&&window.addEventListener){
    window.addEventListener('pointermove',e=>{
      if(e.pointerType&&e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
      const root=document.documentElement;if(root&&root.dataset.motion==='false')return;
      const w=window.innerWidth||1,h=window.innerHeight||1,x=e.clientX/w,y=e.clientY/h,s=realSeconds(),p=scene.pointer,dt=Math.max(.016,s-p.at);
      if(s-p.at<.25){p.vx=mix(p.vx,(x-p.x)/dt,.35);p.vy=mix(p.vy,(y-p.y)/dt,.35);}else{p.vx=0;p.vy=0;}
      p.x=x;p.y=y;p.at=s;
    },{passive:true});
    window.addEventListener('pointerdown',e=>{
      const t=e.target;if(t&&t.closest&&t.closest('button,a,input,select,textarea,label,summary,[data-magnet],#cadence-music,.ex-card'))return;
      emit('tap',{x:e.clientX/(window.innerWidth||1),y:e.clientY/(window.innerHeight||1)});
    },{passive:true});
  }

  function createClock(start=24){
    let time=start,last=null,active=true,pace=1;
    return {sample(now,moving=true,speed=1){
      if(!Number.isFinite(now))return time;
      if(last!==null && now>last && active && moving)time+=Math.min(.1,(now-last)/1000)*pace;
      last=last===null?now:Math.max(last,now);active=moving;pace=clamp(Number(speed)||1,.35,2);
      return time;
    }};
  }
  const clock=createClock();
  function time(now){
    const root=document.documentElement;
    if(Number.isFinite(now)&&now!==scene.stepped){scene.stepped=now;step(now);}
    const pace=(Number(root&&root.dataset.flowSpeed)||1)*scene.energy;
    return clock.sample(now,(!root||root.dataset.motion!=='false')&&!document.hidden,pace);
  }
  // Independently born travelers retain their state. Each arrival gets a new
  // size, route and speed; recycling is hidden by a smooth entrance/exit fade.
  function travel(c,t,key,count,minSpeed,maxSpeed){
    const canvas=c.canvas||c;let map=travelers.get(canvas);if(!map){map=new Map();travelers.set(canvas,map);}
    let s=map.get(key);
    if(!s){let seed=sessionSeed;for(const char of key)seed=Math.imul(seed,31)^char.charCodeAt(0);s={t,rand:random(seed),points:[]};map.set(key,s);}
    const spawn=p=>Object.assign(p,{u:0,x:s.rand(),size:s.rand(),speed:minSpeed+s.rand()*(maxSpeed-minSpeed),seed:Math.floor(s.rand()*1000000),phase:s.rand()*TAU});
    while(s.points.length<count){const p=spawn({});p.u=s.rand();s.points.push(p);}
    const dt=clamp(t-s.t,0,.12);s.t=Math.max(t,s.t);
    for(const p of s.points){p.u+=p.speed*dt;if(p.u>=1){const excess=p.u-1;spawn(p);p.u=excess;}p.alpha=smooth(p.u/.09)*smooth((1-p.u)/.12);}
    return s.points;
  }
  // Persistent, per-canvas state for worlds that integrate their own creatures.
  function memory(c,key,create){
    const canvas=c.canvas||c;let map=travelers.get(canvas);if(!map){map=new Map();travelers.set(canvas,map);}
    let s=map.get(key);if(!s){let seed=sessionSeed;for(const char of key)seed=Math.imul(seed,31)^char.charCodeAt(0);s=create(random(seed));map.set(key,s);}
    return s;
  }
  function glow(c,x,y,r,color){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);}
  // `tumble` squashes the petal across its width, so it reads as turning in 3D.
  function petal(c,x,y,s,a,color,tumble=1){c.save();c.translate(x,y);c.rotate(a);c.scale(tumble,1);c.fillStyle=color;c.beginPath();c.moveTo(0,-s);c.bezierCurveTo(s*1.3,-s*.6,s*.6,s*.7,0,s);c.bezierCurveTo(-s*.7,s*.4,-s*1.2,-s*.7,0,-s);c.fill();c.restore();}

  /* ---------- three distinct motion languages ---------- */
  // Wind with a temper: long calm spells, then gusts that sweep everything along.
  function gust(t){const g=noise(t*.085,4091)*.5+.5;return .22+1.9*smooth((g-.4)/.45);}
  function petalField(x,y,t,g=gust(t)){
    const turb=Math.sin(y*7.1+t*.6+Math.sin(x*4.3-t*.27))*.35+noise(t*.5+x*3,77)*.25;
    return [.28+g*.9+turb*.3,.16+turb*.35*(1+g*.4)+Math.sin(x*5+t*.4)*.12*g];
  }
  // Keplerian flow around the dial: inner paths run fast, outer paths drift.
  function orbitField(x,y,t){
    const dx=(x-.5)/1.25,dy=(y-.46)/.62,r=Math.max(.05,Math.hypot(dx,dy)),v=.22/Math.sqrt(r);
    return [-dy/r*v*1.25+noise(t*.2+y*2,13)*.05,dx/r*v*.62+noise(t*.2+x*2,31)*.05];
  }
  // A slow woodland meander: no current, only wandering.
  function meanderField(x,y,t){return [Math.sin(y*3.3+t*.13+Math.sin(x*2.1))*.22+noise(t*.21+x,5)*.12,Math.cos(x*2.7-t*.11)*.14+noise(t*.19+y,9)*.1];}
  // The original curl field, kept for the pigment fallback.
  function curlField(x,y,t){
    let vx=Math.sin(y*6.3+Math.sin(x*3.7+t*.39)+t*.27)*.7,vy=Math.cos(x*5.1+Math.sin(y*4.3-t*.31)-t*.23)*.55;
    for(let i=0;i<3;i++){
      const ax=.5+.34*noise(t*(.073+i*.019),i*71+19),ay=.5+.3*noise(t*(.061+i*.023),i*83+67),dx=x-ax,dy=y-ay,r2=dx*dx+dy*dy+.045;
      vx+=-dy/r2*(i%2?-.25:.3);vy+=dx/r2*(i%2?-.25:.3);
    }
    return [vx*1.6,vy*1.6];
  }
  function field(x,y,t,flavor){return flavor==='petals'?petalField(x,y,t):flavor==='stars'?orbitField(x,y,t):flavor==='fireflies'?meanderField(x,y,t):curlField(x,y,t);}

  // Mean-field Kuramoto coupling. A spatial lag turns a synchronized grove into
  // a wave of light that travels across it. Returns the order parameter (0..1).
  function kuramoto(points,dt,K,lag=0,width=1){
    if(!points.length)return 0;
    let sx=0,sy=0;for(const p of points){sx+=Math.cos(p.theta);sy+=Math.sin(p.theta);}
    const R=Math.hypot(sx,sy)/points.length,psi=Math.atan2(sy,sx);
    if(dt>0)for(const p of points){p.theta+=(p.omega+K*R*Math.sin(psi-p.theta-lag*(p.x/width)))*dt;if(p.theta>TAU*64)p.theta-=TAU*64;}
    return R;
  }

  function makeState(c,w,h,t,kind,bubble,story=0){
    const rand=random(sessionSeed+(kind==='petals'?8219:kind==='stars'?71071:kind==='fireflies'?9293:3131)+(bubble?991:0));
    const trail=document.createElement('canvas');trail.width=Math.ceil(w);trail.height=Math.ceil(h);
    const count=bubble?(kind==='fireflies'?34:70):Math.round((kind==='stars'?950:kind==='paint'?750:kind==='petals'?260:170)*clamp(w/1000,.55,1.4));
    const s={w,h,kind,bubble,t,trail,ink:trail.getContext('2d'),rand,points:[],ground:[],shoot:null,sync:0};
    for(let i=0;i<count;i++){const p={};reborn(s,p,true);p.color=palette[kind][i%palette[kind].length];s.points.push(p);}
    // Opening mid-block shows the block so far: a settled pile, a grove already in step.
    if(kind==='petals'&&!bubble)for(let i=Math.round(story*(w<700?70:150));i>0;i--)s.ground.push({x:rand()*w,y:h*(.958+rand()*.04),a:rand()*TAU,size:.7+rand()*1.7,color:palette.petals[i%4],alpha:1,tumble:.35+rand()*.65});
    if(kind==='fireflies'){const k=Math.pow(story,1.4);for(const p of s.points)p.theta=p.theta*(1-k)-2.2*(p.x/w)*k;}
    return s;
  }
  function reborn(s,p,initial){
    const {w,h,kind,bubble,rand}=s,life=18+rand()*30;
    Object.assign(p,{vx:0,vy:0,age:initial?rand()*life:0,life,size:.7+rand()*1.7,phase:rand()*TAU,color:palette[kind][Math.floor(rand()*palette[kind].length)]});
    if(kind==='petals'){
      p.spin=rand()*TAU;p.spinRate=1.2+rand()*2.4;
      if(bubble||initial){p.x=rand()*w;p.y=rand()*h;}else{p.x=w*(.02+rand()*.29);p.y=h*(.10+rand()*.42);}
    }else if(kind==='stars'){
      p.r=.08+Math.pow(rand(),.7)*.5;p.a=rand()*TAU;p.tilt=(rand()-.5)*1.5;p.ecc=rand()*.35;p.x=NaN;p.y=NaN;
    }else if(kind==='fireflies'){
      p.x=rand()*w;p.y=h*(.12+rand()*.86);p.heading=rand()*TAU;p.speed=.4+rand()*.8;p.omega=TAU/(2.8+rand()*.8);if(initial||!Number.isFinite(p.theta))p.theta=rand()*TAU;
    }else{p.x=rand()*w;p.y=rand()*h;}
  }
  function particles(c,w,h,t,kind,bubble=false,sc){
    const key=c.canvas||c;let map=states.get(key);if(!map){map=new Map();states.set(key,map);}
    const id=kind+':'+bubble;let s=map.get(id);
    if(!s){s=makeState(c,w,h,t,kind,bubble,sc?clamp(sc.story||0,0,1):0);map.set(id,s);}
    if(s.w!==w||s.h!==h){
      const trail=document.createElement('canvas');trail.width=Math.ceil(w);trail.height=Math.ceil(h);const ink=trail.getContext('2d');ink.drawImage(s.trail,0,0,w,h);
      for(const p of s.points){p.x*=w/s.w;p.y*=h/s.h;p.vx*=w/s.w;p.vy*=h/s.h;}
      for(const g of s.ground){g.x*=w/s.w;g.y*=h/s.h;}
      Object.assign(s,{w,h,trail,ink});
    }
    const dt=clamp(t-s.t,0,.12);s.t=Math.max(t,s.t);
    const ink=s.ink,scale=Math.min(w,h),story=sc?clamp(sc.story||0,0,1):0,ptr=pointerIn(sc,w,h,bubble);
    const done=flourish(sc,'complete',kind==='petals'?3.4:3);
    if(dt>0){ink.save();ink.globalCompositeOperation='destination-out';ink.fillStyle='rgba(0,0,0,'+(1-Math.pow(1-(kind==='paint'?.025:kind==='stars'?.10:kind==='fireflies'?.16:.19),dt*60))+')';ink.fillRect(0,0,w,h);ink.restore();}
    if(kind==='petals')petals(c,s,t,dt,scale,story,ptr,done);
    else if(kind==='stars')stars(c,s,t,dt,scale,story,ptr,done);
    else if(kind==='fireflies')fireflies(c,s,t,dt,scale,story,ptr,done);
    else pigment(c,s,t,dt,scale);
    c.globalAlpha=1;
  }
  function trace(s,p,oldX,oldY,style,width){
    if(!(Math.abs(p.x-oldX)<s.w*.08&&Math.abs(p.y-oldY)<s.h*.08))return;
    s.ink.strokeStyle=style;s.ink.lineWidth=width;s.ink.beginPath();s.ink.moveTo(oldX,oldY);s.ink.lineTo(p.x,p.y);s.ink.stroke();
  }
  function lifeAlpha(p){return clamp(smooth(p.age*1.5)*smooth((p.life-p.age)*.6),0,1);}

  // Cherry Blossom: gusts, tumbling petals, a pile that grows through the block,
  // and a whirlwind that lifts everything at completion.
  function petals(c,s,t,dt,scale,story,ptr,done){
    const {w,h,bubble}=s,g=gust(t),speed=bubble?scale*.15:scale*.075,target=bubble?0:Math.round(story*(w<700?70:150));
    const wind=done?Math.sin(Math.PI*done.u):0,cx=done?(bubble?w*.5:done.x*w):0,cy=done?(bubble?h*.5:done.y*h):0;
    for(const p of s.points){
      const oldX=p.x,oldY=p.y,f=petalField(p.x/w,p.y/h,t,g),blend=1-Math.exp(-dt*(3+wind*2));
      let tx=f[0]*speed,ty=f[1]*speed;
      if(wind>0){
        // A whirlwind: petals orbit the centre and are lifted, rather than blown away.
        const dx=p.x-cx,dy=p.y-cy,d=Math.hypot(dx,dy)+1,spin=2.6*Math.exp(-d/(scale*.75));
        tx=tx*(1-wind)+(-dy*spin-dx*.15)*wind;ty=ty*(1-wind)+(dx*spin-dy*.15-scale*.12)*wind;
      }
      p.vx+=(tx-p.vx)*blend;p.vy+=(ty-p.vy)*blend;
      if(ptr){const dx=p.x-ptr.x,dy=p.y-ptr.y,d=Math.hypot(dx,dy)+1,r=scale*.16;if(d<r){const k=Math.pow(1-d/r,2)*scale*5*ptr.active*dt;p.vx+=dx/d*k+ptr.vx*.08*dt;p.vy+=dy/d*k+ptr.vy*.08*dt;}}
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.age+=dt;p.spin+=p.spinRate*dt*(1+g*.8+wind*2);
      const gathered=wind>.3&&Math.hypot(p.x-cx,p.y-cy)>scale*.55&&s.rand()<dt*2.2;
      if(gathered||p.x<-30||p.x>w+30||p.y<-30||p.y>h+30||p.age>p.life||(!bubble&&p.y>h*.955&&s.ground.length<target)){
        if(!bubble&&s.ground.length<target&&(p.y>h*.9||s.rand()<.15))s.ground.push({x:p.y>h*.9?p.x:s.rand()*w,y:h*(.958+s.rand()*.04),a:s.rand()*TAU,size:p.size,color:p.color,alpha:0,tumble:.35+s.rand()*.65});
        reborn(s,p,false);
        if(wind>.2){const a=s.rand()*TAU,r=scale*(.08+s.rand()*.38);p.x=cx+Math.cos(a)*r;p.y=cy+Math.sin(a)*r;p.age=1;}
      }else if(dt>0)trace(s,p,oldX,oldY,p.color+'35',.65);
    }
    // Far behind (a restored timer, a resumed tab), the pile catches up quickly.
    if(!bubble&&wind<.15&&s.ground.length<target-8&&s.rand()<dt*10)s.ground.push({x:s.rand()*w,y:h*(.958+s.rand()*.04),a:s.rand()*TAU,size:.7+s.rand()*1.7,color:palette.petals[Math.floor(s.rand()*4)],alpha:0,tumble:.35+s.rand()*.65});
    c.drawImage(s.trail,0,0);
    // The pile settles in through the block and blows away when it ends.
    for(let i=s.ground.length-1;i>=0;i--){
      const gp=s.ground[i],leaving=i>=target||wind>.15;
      gp.alpha=clamp(gp.alpha+(leaving?-1.6:.8)*dt,0,1);
      if(leaving&&gp.alpha<=0){s.ground.splice(i,1);continue;}
      c.globalAlpha=gp.alpha*.75;petal(c,gp.x,gp.y-(leaving&&wind>0?(1-gp.alpha)*h*.08:0),2.4*gp.size,gp.a,gp.color,gp.tumble);
    }
    for(const p of s.points){
      const tumble=Math.cos(p.spin),flat=Math.sign(tumble||1)*Math.max(.16,Math.abs(tumble));
      c.globalAlpha=lifeAlpha(p)*(.55+.25*Math.abs(tumble));
      petal(c,p.x,p.y,(bubble?1.5:2.6)*p.size,p.phase+p.spin*.35+Math.sin(t*.7+p.phase)*.4,p.color,flat);
    }
  }

  // Stardust: true orbits that precess around the dial. Scattered paths gather
  // into a single ring as a block progresses; completion brings a meteor shower.
  function stars(c,s,t,dt,scale,story,ptr,done){
    const {w,h,bubble}=s,cx=w*.5,cy=h*(bubble?.5:.46),R=bubble?Math.min(w,h)*.95:scale*1.05,ring=bubble?.42:.33,order=smooth(story);
    const prec=t*.012;
    for(const p of s.points){
      if(p.age>p.life){const color=p.color;reborn(s,p,false);p.color=color;}
      const oldX=p.x,oldY=p.y,r=mix(p.r,ring+(p.r-ring)*.18,order),tilt=p.tilt*(1-.85*order)+prec,ecc=p.ecc*(1-.8*order);
      p.a+=.55*Math.pow(.18/Math.max(r,.05),1.5)*dt;p.age+=dt;
      const rr=r*R*(1-ecc*Math.cos(p.a)),lx=Math.cos(p.a)*rr*1.25,ly=Math.sin(p.a)*rr*.62,ct=Math.cos(tilt),st=Math.sin(tilt);
      p.x=cx+lx*ct-ly*st;p.y=cy+lx*st+ly*ct;
      if(ptr){const dx=p.x-ptr.x,dy=p.y-ptr.y,d=Math.hypot(dx,dy)+1,L=scale*.12;if(d<L*3){const push=L*L/(d+L*.4)*.35*ptr.active;p.x+=dx/d*push;p.y+=dy/d*push;}}
      if(dt>0&&Number.isFinite(oldX))trace(s,p,oldX,oldY,p.color+'72',p.size*.65);
    }
    // An occasional shooting star, written into the fading trail.
    if(!bubble&&dt>0){
      const slot=Math.floor(t/7);
      if(!s.shoot&&s.lastShoot!==slot&&hash(slot,991)<.35){s.lastShoot=slot;const a=.35+hash(slot,17)*.5;s.shoot={x:w*(.1+hash(slot,23)*.6),y:h*(.05+hash(slot,29)*.3),vx:Math.cos(a)*scale*.9,vy:Math.sin(a)*scale*.9,life:1.1};}
      if(s.shoot){const m=s.shoot,ox=m.x,oy=m.y;m.x+=m.vx*dt;m.y+=m.vy*dt;m.life-=dt;s.ink.strokeStyle='#fff3dccc';s.ink.lineWidth=1.4;s.ink.beginPath();s.ink.moveTo(ox,oy);s.ink.lineTo(m.x,m.y);s.ink.stroke();if(m.life<=0)s.shoot=null;}
    }
    c.drawImage(s.trail,0,0);
    for(const p of s.points){
      c.globalAlpha=lifeAlpha(p)*.7;
      if(p.size>2.25)glow(c,p.x,p.y,p.size*(bubble?3:5),p.color+'26');
      c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,p.size*(bubble?.6:.65),0,TAU);c.fill();
    }
    if(done){
      // Meteor shower: deterministic streaks staggered through the flourish.
      const n=bubble?10:28;c.save();c.globalCompositeOperation='lighter';c.lineCap='round';
      for(let i=0;i<n;i++){
        const v=(done.u-hash(i,301)*.55)/.4;if(v<=0||v>=1)continue;
        const a=.55+hash(i,307)*.25,len=scale*(.2+hash(i,311)*.25),x0=w*(hash(i,313)*1.1-.15),y0=h*(hash(i,317)*.45-.1);
        const hx=x0+Math.cos(a)*len*2.2*v,hy=y0+Math.sin(a)*len*2.2*v,g=c.createLinearGradient(hx-Math.cos(a)*len,hy-Math.sin(a)*len,hx,hy);
        g.addColorStop(0,'transparent');g.addColorStop(1,'rgba(255,240,215,'+(.85*(1-v))+')');
        c.strokeStyle=g;c.lineWidth=bubble?1:1.6;c.globalAlpha=1;c.beginPath();c.moveTo(hx-Math.cos(a)*len,hy-Math.sin(a)*len);c.lineTo(hx,hy);c.stroke();
      }
      c.restore();
    }
  }

  // Firefly Grove: slow wandering lights whose blinks pull into step.
  // Coupling follows the block: scattered at the start, a travelling wave by the end.
  function fireflies(c,s,t,dt,scale,story,ptr,done){
    const {w,h,bubble}=s,burst=done&&done.u<.7;
    const K=burst?9:.1+2.6*Math.pow(story,1.4);
    s.sync=kuramoto(s.points,dt,K,burst?0:2.2,w);
    for(const p of s.points){
      const oldX=p.x,oldY=p.y;
      p.heading+=noise(t*.3+p.phase,Math.floor(p.phase*1000))*dt*1.4;
      let speed=p.speed*scale*(bubble?.05:.025);
      if(ptr){const dx=ptr.x-p.x,dy=ptr.y-p.y,d=Math.hypot(dx,dy);if(d<scale*.35){const want=Math.atan2(dy,dx);let turn=want-p.heading;turn=Math.atan2(Math.sin(turn),Math.cos(turn));p.heading+=turn*dt*1.8*ptr.active;speed*=1+ptr.active*.8;}}
      p.vx=Math.cos(p.heading)*speed;p.vy=Math.sin(p.heading)*speed*.7;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.age+=dt;
      if(p.x<-20||p.x>w+20||p.y<-20||p.y>h+20||p.age>p.life)reborn(s,p,false);
      else if(dt>0)trace(s,p,oldX,oldY,p.color+'30',p.size*.6);
    }
    c.drawImage(s.trail,0,0);
    const lift=done?Math.sin(Math.PI*Math.min(1,done.u*1.4)):0;
    for(const p of s.points){
      const flash=Math.pow(Math.max(0,Math.cos(p.theta)),8);
      c.globalAlpha=lifeAlpha(p)*clamp(.2+.8*flash+lift*.5,0,1);
      glow(c,p.x,p.y,p.size*(bubble?3:5)*(1+flash*.8+lift),p.color+'2e');
      c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,p.size*(bubble?.6:.65),0,TAU);c.fill();
    }
  }

  function pigment(c,s,t,dt,scale){
    const {w,h,bubble}=s,speed=bubble?scale*.15:scale*.095;
    for(const p of s.points){
      const oldX=p.x,oldY=p.y,f=curlField(p.x/w,p.y/h,t),blend=1-Math.exp(-dt*3);
      p.vx+=(f[0]*speed-p.vx)*blend;p.vy+=(f[1]*speed-p.vy)*blend;p.x+=p.vx*dt;p.y+=p.vy*dt;p.age+=dt;
      if(p.x<-30||p.x>w+30||p.y<-30||p.y>h+30||p.age>p.life)reborn(s,p,false);
      else if(dt>0)trace(s,p,oldX,oldY,p.color+'b0',p.size*(bubble?1.8:4));
    }
    c.drawImage(s.trail,0,0);
  }

  /* ---------- start / pause / tap ripples, one style per world ---------- */
  const rippleStyles={
    nebula:{color:'#d7b5f6',second:'#83d9e5',kind:'rings'},horizon:{color:'#ffd9a0',second:'#000000',kind:'lens'},
    valley:{color:'#5d5a44',second:'#8c7290',kind:'ink'},abyss:{color:'#9de5e7',second:'#cdafee',kind:'waves'},
    lantern:{color:'#ffc98f',second:'#e793a1',kind:'bloom'},sakura:{color:'#c86898',second:'#e6a0b9',kind:'petals'},
    solstice:{color:'#ffc59b',second:'#83bebb',kind:'spectrum'},aurora:{color:'#e8d6ff',second:'#85ded7',kind:'sparks'},
    tidal:{color:'#d9f29a',second:'#82c8a7',kind:'motes'}
  };
  function ripples(c,w,h,sc,id,bubble=false){
    if(!sc||!sc.events||!sc.events.length)return;
    const style=rippleStyles[id]||rippleStyles.nebula,S=Math.min(w,h);
    c.save();
    for(const e of sc.events){
      if(e.name!=='start'&&e.name!=='pause'&&e.name!=='tap')continue;
      const dur=e.name==='tap'?1.2:1.8,age=sc.now-e.at;if(age<0||age>=dur)continue;
      const u=age/dur,out=e.name==='pause'?1-smooth(u):1-Math.pow(1-u,3),fade=Math.pow(1-u,1.6)*(e.name==='pause'?.6:1);
      const x=bubble?w*.5:e.x*w,y=bubble?h*.5:e.y*h,R=(bubble?S*.5:S*(e.name==='tap'?.18:.42))*(.15+out*.95);
      c.globalAlpha=fade;c.lineCap='round';
      if(style.kind==='rings'){c.globalCompositeOperation='screen';for(let k=0;k<2;k++){c.strokeStyle=k?style.second:style.color;c.lineWidth=(k?1:2)*(1-u)+.4;c.beginPath();c.arc(x,y,R*(1-k*.18),0,TAU);c.stroke();}glow(c,x,y,R*.6,style.color+'22');}
      else if(style.kind==='lens'){c.strokeStyle='#000000aa';c.lineWidth=S*.012*(1-u);c.beginPath();c.arc(x,y,R*.96,0,TAU);c.stroke();c.strokeStyle=style.color;c.lineWidth=1.2;c.beginPath();c.arc(x,y,R,0,TAU);c.stroke();}
      else if(style.kind==='ink'){c.globalCompositeOperation='multiply';c.strokeStyle=style.color+'55';c.lineWidth=S*.02*(1-u)+1;c.beginPath();for(let k=0;k<=64;k++){const a=k/64*TAU,r=R*(1+.06*Math.sin(a*5+e.at)+.03*Math.sin(a*11));k?c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r):c.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r);}c.stroke();}
      else if(style.kind==='waves'){c.globalCompositeOperation='screen';for(let k=0;k<3;k++){const v=clamp(out-k*.16,0,1);if(!v)continue;c.strokeStyle=k===1?style.second:style.color;c.globalAlpha=fade*(1-k*.25);c.lineWidth=1.2;c.beginPath();c.ellipse(x,y,R*v/out,R*v/out*.82,0,0,TAU);c.stroke();}}
      else if(style.kind==='bloom'){c.globalCompositeOperation='screen';glow(c,x,y,R*1.1,style.color+'55');c.strokeStyle=style.color+'90';c.lineWidth=1;c.beginPath();c.arc(x,y,R*.8,0,TAU);c.stroke();}
      else if(style.kind==='petals'){for(let k=0;k<12;k++){const a=k/12*TAU+u*1.4;petal(c,x+Math.cos(a)*R,y+Math.sin(a)*R,(bubble?2.2:3.4)*(1-u*.4),a+u*3,k%2?style.second:style.color,Math.cos(a*2+u*6));}}
      else if(style.kind==='spectrum'){c.globalCompositeOperation='screen';const colors=['#e999a8','#83bebb','#ebcda4','#a18cb6'];c.lineWidth=2.5*(1-u)+.5;colors.forEach((col,k)=>{const a=k/4*TAU+u*2.2;c.strokeStyle=col;c.beginPath();c.arc(x,y,R,a,a+TAU/4*.8);c.stroke();});}
      else if(style.kind==='sparks'){c.globalCompositeOperation='lighter';for(let k=0;k<18;k++){const a=k/18*TAU+hash(k,Math.floor(e.at))*.3,r=R*(.6+.4*hash(k,7)),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r,s2=2.5*(1-u)+.5;c.fillStyle=k%3?style.color:style.second;c.fillRect(px-s2,py-.4,s2*2,.8);c.fillRect(px-.4,py-s2,.8,s2*2);}}
      else{c.globalCompositeOperation='screen';glow(c,x,y,R*.9,style.second+'30');for(let k=0;k<10;k++){const a=k/10*TAU+e.at,r=R*(.7+.3*Math.sin(k*2.3+u*4));glow(c,x+Math.cos(a)*r,y+Math.sin(a)*r,4+3*(1-u),style.color+'aa');}}
      c.globalCompositeOperation='source-over';
    }
    c.restore();
  }

  // Domain-warped pigment on the GPU. Incommensurate time components evolve the
  // topology and lighting continuously; this is not a scrolling texture/video.
  let gpu, failed=false;
  function fluidSurface(){
    if(gpu)return gpu;if(failed||typeof WebGLRenderingContext==='undefined')return null;
    try{
      const canvas=document.createElement('canvas');canvas.width=950;canvas.height=620;
      const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:false});if(!gl){failed=true;return null;}
      const vertex='attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
      const fragment=`precision highp float;
        varying vec2 uv;uniform float time;uniform vec2 size;uniform float bubble;uniform float nebula;uniform float story;uniform float comb;uniform vec4 pointer;
        float hash(vec3 p){p=fract(p*.3183099+vec3(.11,.27,.39));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
        float fbm(vec3 p){float v=0.,a=.52;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec3(3.1,1.7,2.3);a*=.49;}return v;}
        void main(){
          vec2 aspect=vec2(size.x/size.y,1.);
          vec2 p=(uv-.5)*aspect*2.7;
          // The pointer drags the medium like a stylus through wet pigment.
          vec2 pp=(pointer.xy-.5)*aspect*2.7;float pull=exp(-dot(p-pp,p-pp)*2.2);
          p-=pointer.zw*pull*.35;
          float t=time*(nebula>.5?.19:.15);
          if(nebula<.5){
            // Marbling is laminar: stretch the field along the flow before warping it.
            p.y+=sin(p.x*1.3+t*.4)*.18;
            if(comb>=0.){float front=(comb*1.3-.15)*aspect.x*2.7-aspect.x*1.35;float behind=smoothstep(front+.3,front-.3,p.x)*(1.-comb);p.y+=sin(p.x*26.)*.075*behind;p.x+=sin(p.y*9.)*.03*behind;}
          }
          vec2 drift=vec2(sin(t*.37),cos(t*.29))*.6;
          vec2 q=vec2(fbm(vec3(p+drift,t*.27)),fbm(vec3(p+vec2(4.2,1.8)-drift,t*.31)));
          vec2 r=vec2(fbm(vec3(p+3.8*q+vec2(1.7,8.1),t*.41)),fbm(vec3(p+3.6*q+vec2(8.3,2.8),t*.34)));
          float f=fbm(vec3(p+4.8*r,t*.22));
          float veins=.5+.5*sin(f*42.+r.x*13.+q.y*8.+t*.36);
          vec3 plum=vec3(.31,.15,.35),coral=vec3(.91,.39,.49),gold=vec3(.99,.79,.53),teal=vec3(.22,.60,.62),ivory=vec3(.93,.88,.77);
          vec3 color=mix(plum,coral,smoothstep(.22,.61,f));
          color=mix(color,teal,smoothstep(.35,.72,r.x)*.92);
          color=mix(color,gold,smoothstep(.56,.73,q.y)*.9);
          color=mix(color,ivory,pow(veins,16.)*.43);
          color*=.7+.4*smoothstep(.25,.8,r.y);
          // Saturation builds through a focus block.
          float grey=dot(color,vec3(.299,.587,.114));color=mix(vec3(grey),color,.62+.48*story);
          vec2 center=(uv-.5)*aspect;
          float calm=1.-smoothstep(.10,.50,length(center));
          color=mix(color,vec3(.075,.055,.11),calm*(bubble>.5?.53:.38));
          if(nebula>.5){
            float cloud=fbm(vec3(p*1.12+4.2*r,t*.17));
            float ridge=1.-abs(cloud*2.-1.);
            float smoke=pow(smoothstep(.20,.83,cloud),1.7);
            vec3 gas=mix(vec3(.10,.055,.24),vec3(.69,.25,.52),smoothstep(.30,.72,q.x));
            gas=mix(gas,vec3(.18,.68,.73),smoothstep(.33,.72,r.y));
            gas=mix(gas,vec3(.88,.65,.86),pow(ridge,12.)*.46);
            float dust=fbm(vec3(p*3.8+6.*q,t*.22));
            // The cloud breathes: emission swells and eases on a slow, uneven rhythm.
            float breath=.9+.14*sin(time*.31+sin(time*.13)*1.7);
            color=vec3(.025,.035,.095)+gas*smoke*1.6*breath;
            color*=.62+.48*dust;
            color+=vec3(.24,.17,.37)*pow(ridge,9.)*.20*breath;
          }
          gl_FragColor=vec4(color,1.);
        }`;
      function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Fluid shader could not compile.');return s;}
      const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Fluid shader could not link.');
      gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
      const u=name=>gl.getUniformLocation(program,name);
      gpu={canvas,gl,program,time:u('time'),size:u('size'),bubble:u('bubble'),nebula:u('nebula'),story:u('story'),comb:u('comb'),pointer:u('pointer')};
      canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gpu=null;failed=true;});
      return gpu;
    }catch{failed=true;return null;}
  }
  function paint(c,w,h,t,bubble=false,flavor='paint',sc){
    const surface=fluidSurface();if(!surface)return false;
    if(c.canvas&&c.canvas.dataset)c.canvas.dataset.renderer=flavor==='nebula'?'nebula-gas':'fluid';
    const {canvas,gl}=surface,scale=Math.min(1,950/w,620/h),rw=Math.max(2,Math.round(w*scale)),rh=Math.max(2,Math.round(h*scale));
    const ptr=pointerIn(sc,w,h,bubble),sweep=flourish(sc,'complete',3.2);
    // Background, timer and thumbnails share one fixed drawing buffer. Resizing
    // that GPU buffer for every surface used to stall otherwise smooth frames.
    gl.viewport(0,canvas.height-rh,rw,rh);gl.useProgram(surface.program);gl.uniform1f(surface.time,t);gl.uniform2f(surface.size,w,h);gl.uniform1f(surface.bubble,bubble?1:0);gl.uniform1f(surface.nebula,flavor==='nebula'?1:0);
    gl.uniform1f(surface.story,sc?clamp(sc.story||0,0,1):.5);gl.uniform1f(surface.comb,sweep?sweep.u:-1);
    gl.uniform4f(surface.pointer,ptr?ptr.x/w:.5,ptr?1-ptr.y/h:.5,ptr?clamp(ptr.vx/w,-2,2)*ptr.active*.25:0,ptr?clamp(-ptr.vy/h,-2,2)*ptr.active*.25:0);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    c.drawImage(canvas,0,0,rw,rh,0,0,w,h);return true;
  }
  function ring(c,w,h,frac,color,offset=0){
    c.save();c.translate(w*.5,h*.5);c.rotate(offset);c.strokeStyle=color;c.lineWidth=1.6;c.beginPath();c.arc(0,0,w*.465,-Math.PI*.5,-Math.PI*.5+TAU*frac);c.stroke();c.restore();
  }
  function timer(c,w,h,t,id,fraction,sc){
    if(window.CadenceWorlds && window.CadenceWorlds.timer(c,w,h,t,id,fraction,sc)){ripples(c,w,h,sc,id,true);return;}
    const f=clamp(fraction,0,1);c.save();c.clearRect(0,0,w,h);
    const face=c.canvas&&c.canvas.parentElement,done=flourish(sc,'complete',3);
    if(face){
      if(id==='solstice'){
        const a=48+noise(t*.37,341)*7,b=50+noise(t*.29,831)*7,d=47+noise(t*.23,537)*7;
        face.style.borderRadius=a+'% '+(100-a)+'% '+b+'% '+(100-b)+'% / '+d+'% '+a+'% '+(100-d)+'% '+(100-a)+'%';
      }else if(id==='sakura'){
        const a=49+noise(t*.17,347)*3,b=49+noise(t*.23,541)*4;face.style.borderRadius=a+'% '+(100-a)+'% '+b+'% '+(100-b)+'% / 54% 47% 53% 46%';
      }else face.style.borderRadius=id==='tidal'?'47% 47% 35% 35% / 49% 49% 35% 35%':'50%';
    }
    if(id==='solstice'){
      if(!paint(c,w,h,t,true,'paint',sc)){
        const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#c7799755');g.addColorStop(.5,'#74bebd55');g.addColorStop(1,'#e7bb8a77');c.fillStyle=g;c.fillRect(0,0,w,h);
        for(let j=0;j<22;j++){c.strokeStyle=['#eec4a4','#b8d8cb','#dd93b2'][j%3]+'50';c.lineWidth=4;c.beginPath();for(let x=0;x<=w;x+=5){const y=h*(j/22)+Math.sin(x/w*7+t*.8+j*.4)*h*.08;x?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();}
        particles(c,w,h,t,'paint',true,sc);
      }
      const sheen=c.createLinearGradient(0,0,w,h);sheen.addColorStop(0,'#fff5d72c');sheen.addColorStop(.45,'transparent');sheen.addColorStop(1,'#5ed5ce24');c.fillStyle=sheen;c.fillRect(0,0,w,h);
      if(done){const x=w*(done.u*1.6-.3),g=c.createLinearGradient(x-w*.2,0,x+w*.2,h);g.addColorStop(0,'transparent');g.addColorStop(.5,'rgba(255,244,222,'+(.45*Math.sin(Math.PI*done.u))+')');g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(0,0,w,h);}
      ring(c,w,h,f,'#ffdecaaa',t*.035);
    }else if(id==='sakura'){
      const g=c.createRadialGradient(w*.5,h*.48,w*.08,w*.5,h*.5,w*.52);g.addColorStop(0,'#fff8f4ee');g.addColorStop(.58,'#fff2efc7');g.addColorStop(1,'#e7afc577');c.fillStyle=g;c.fillRect(0,0,w,h);
      c.save();c.translate(w*.5,h*.5);c.rotate(t*.045);
      const open=1+(done?Math.sin(Math.PI*done.u)*.25:0);
      for(let i=0;i<5;i++){c.rotate(TAU/5);c.fillStyle='#d98daa24';c.beginPath();c.ellipse(0,-h*.28*open,w*.16,h*.25,0,0,TAU);c.fill();}
      c.restore();
      for(let i=0;i<42;i++){const spin=t*.075+(done?Math.sin(Math.PI*done.u)*2.5*done.u:0),a=i/42*TAU+spin+noise(t*.17,i+737)*.06,r=w*(.40+.028*noise(t*.73,i+953)+(done?.08*Math.sin(Math.PI*done.u):0));c.globalAlpha=i/42<f?.9:.15;petal(c,w*.5+Math.cos(a)*r,h*.5+Math.sin(a)*r,2.4+(i%3),a+t*.25,['#bd6592','#e0a3ba','#aa86ad'][i%3],Math.cos(a*3+t*.9));}
      c.globalAlpha=1;ring(c,w,h,f,'#aa5f8b80');
    }else if(id==='aurora'){
      c.fillStyle='#080f20bd';c.fillRect(0,0,w,h);glow(c,w*.5,h*.5,w*.55,'#8061bd30');
      c.save();c.translate(w*.5,h*.5);c.rotate(t*.12);
      for(let i=0;i<3;i++){c.rotate(1.1);c.strokeStyle=['#b0a6ed55','#8fd9d84d','#e8ceac55'][i];c.lineWidth=.8;c.beginPath();c.ellipse(0,0,w*(.42-i*.025+noise(t*.13,i+179)*.01),h*(.32+i*.025+noise(t*.11,i+431)*.015),0,0,TAU);c.stroke();}
      c.restore();particles(c,w,h,t,'stars',true,sc);ring(c,w,h,f,'#ded0ffba',-.12*t);
    }else if(id==='tidal'){
      const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#082627c7');g.addColorStop(1,'#234c3dcd');c.fillStyle=g;c.fillRect(0,0,w,h);
      for(let j=0;j<14;j++){
        const x=w*(j<7?.04+j*.028:.78+(j-7)*.028),height=h*(.08+(j%7)*.032)*(.5+f*.5),bend=noise(t*.9,j+347)*7;
        c.strokeStyle='#91c39b65';c.lineWidth=.8;c.beginPath();c.moveTo(x,h);c.quadraticCurveTo(x+bend,h-height*.7,x+bend*2,h-height);c.stroke();
        for(let k=0;k<3;k++){c.fillStyle='#80ad8a3d';c.beginPath();c.ellipse(x+bend*(1+k*.2),h-height*(.4+k*.2),7,2.5,j%2?.5:-.5,0,TAU);c.fill();}
      }
      particles(c,w,h,t,'fireflies',true,sc);ring(c,w,h,f,'#c9e9a884');
    }
    // Keep the numerals readable as the surrounding artwork evolves.
    if(id!=='sakura'){const veil=c.createRadialGradient(w*.5,h*.48,w*.07,w*.5,h*.5,w*.39);veil.addColorStop(0,'#08121b9c');veil.addColorStop(1,'transparent');c.fillStyle=veil;c.fillRect(0,0,w,h);}
    c.restore();
    ripples(c,w,h,sc,id,true);
  }
  window.CadenceFlow={particles,paint,timer,field,noise,travel,memory,time,createClock,scene,makeScene,setTimer,emit,step,flourish,pointerIn,ripples,gust,kuramoto,glow,petal,hash,smooth,clamp,mix};
})();
