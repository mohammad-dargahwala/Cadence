/* Cadence's curated worlds. Local canvas art plus a bundled oil-painted valley.
 * Every world has its own motion, tells the story of a focus block through
 * `scene.story`, and marks the end of a block with its own flourish. */
(function () {
  'use strict';
  const TAU = Math.PI * 2, cache = new Map();
  const added = new Set(['nebula','horizon','valley','abyss','lantern','polar','rain','dunes']);
  const aliases = {graphite:'nebula', ember:'lantern', mist:'valley', clay:'valley'};
  const IDLE = {story:0,progress:0,now:0,events:[],pointer:{active:0}};
  const SANS="'Instrument Sans',system-ui,sans-serif", MONO="'IBM Plex Mono',monospace", FRAUNCES="'Fraunces',Georgia,serif", CORMORANT="'Cormorant Garamond',Georgia,serif";
  function svg(path){return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" fill-rule="evenodd" d="'+path+'"/></svg>')+'")';}
  function flower(){
    let d='';for(let i=0;i<5;i++){const a=i/5*TAU-Math.PI/2,c=Math.cos(a),s=Math.sin(a),pt=(x,y)=>(12+x*c-y*s).toFixed(2)+' '+(12+x*s+y*c).toFixed(2);
      d+='M'+pt(1.2,0)+'C'+pt(4,-4.2)+' '+pt(10.5,-2.6)+' '+pt(10,0)+'C'+pt(10.5,2.6)+' '+pt(4,4.2)+' '+pt(1.2,0)+'Z';}
    return d+'M12 10.4a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z';
  }
  // A world's interface: type, shape, easing and a glyph used for the mark and markers.
  const ui = {
    nebula:{display:SANS,label:MONO,rCard:'22px',rBtn:'16px',ease:'cubic-bezier(.34,1.4,.5,1)',glyph:svg('M12 1.5c.7 5.2 3.3 8.3 10.5 10.5-7.2 2.2-9.8 5.3-10.5 10.5-.7-5.2-3.3-8.3-10.5-10.5C8.7 9.8 11.3 6.7 12 1.5z')},
    horizon:{display:MONO,label:MONO,rCard:'4px',rBtn:'3px',ease:'cubic-bezier(.7,0,.2,1)',glyph:svg('M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19zm0 4.5a5 5 0 1 1 0 10a5 5 0 1 1 0-10z')},
    valley:{display:FRAUNCES,label:FRAUNCES,rCard:'26px 18px 24px 20px / 20px 26px 18px 24px',rBtn:'14px 10px 13px 11px / 11px 14px 10px 13px',ease:'cubic-bezier(.45,.05,.25,1)',glyph:svg('M1.5 20 8.2 8.5l4.3 6.4 2.6-3.6L22.5 20z')},
    abyss:{display:SANS,label:MONO,rCard:'30px',rBtn:'999px',ease:'cubic-bezier(.22,1.25,.36,1)',glyph:svg('M3.5 12.5a8.5 8.5 0 0 1 17 0c-2.8 1.1-14.2 1.1-17 0zM6.8 14.6h1.5l-.8 7H6zM11.25 15h1.5v7h-1.5zM15.7 14.6h1.5l.8 7h-1.5z')},
    lantern:{display:CORMORANT,label:CORMORANT,rCard:'14px',rBtn:'10px',ease:'cubic-bezier(.3,1.25,.5,1)',glyph:svg('M8 2h8v2.2c3 1.6 4.2 4.6 4.2 7.8s-1.2 6.2-4.2 7.8V22H8v-2.2c-3-1.6-4.2-4.6-4.2-7.8S5 5.8 8 4.2z')},
    sakura:{display:FRAUNCES,label:FRAUNCES,rCard:'26px',rBtn:'999px',ease:'cubic-bezier(.4,1.3,.5,1)',glyph:svg(flower())},
    solstice:{display:SANS,label:MONO,rCard:'20px',rBtn:'14px',ease:'cubic-bezier(.6,.05,.25,1.15)',glyph:svg('M12 1.5c4.5 5.4 7.5 9.2 7.5 13a7.5 7.5 0 0 1-15 0c0-3.8 3-7.6 7.5-13z')},
    aurora:{display:MONO,label:MONO,rCard:'16px',rBtn:'12px',ease:'cubic-bezier(.25,.8,.3,1)',glyph:svg('M12 1l1.9 7.4L21 5.6l-4.8 5.6L23 12l-6.8.8L21 18.4l-7.1-2.8L12 23l-1.9-7.4L3 18.4l4.8-5.6L1 12l6.8-.8L3 5.6l7.1 2.8z')},
    tidal:{display:SANS,label:MONO,rCard:'30px 12px 30px 12px',rBtn:'18px 6px 18px 6px',ease:'cubic-bezier(.35,1.1,.45,1)',glyph:svg('M3.5 20.5C3.5 9 11 3.8 21.5 2.5c-1 10.6-6.6 18-18 18z')},
    polar:{display:SANS,label:MONO,rCard:'24px',rBtn:'999px',ease:'cubic-bezier(.3,1.2,.4,1)',glyph:svg('M2 20C3.5 11 6 5 7.5 5S9 11 12 11s3-8 4.5-8S21 10 22 20z')},
    rain:{display:SANS,label:MONO,rCard:'10px',rBtn:'8px',ease:'cubic-bezier(.5,0,.3,1)',glyph:svg('M3 3h18v18H3zM5 5v6h6V5zm8 0v6h6V5zM5 13v6h6v-6zm8 0v6h6v-6z')},
    dunes:{display:CORMORANT,label:MONO,rCard:'28px 28px 12px 12px',rBtn:'12px',ease:'cubic-bezier(.45,.05,.3,1)',glyph:svg('M1 19c4-6 8-8 12-6 3 1.5 5 1 10-3v11H1z')}
  };
  function theme(id,name,bg,bg2,accent,accent2,description,status,light=false) {
    return {name,bg,bg2,accent,accent2,description,status,art:true,light,ui:ui[id],
      fg:light?'#302e38':'#f5f1ee',fg2:light?'#53505c':'#e7e4efc4',fg3:light?'#696571':'#c6c4d8ad',
      card:light?'#fffaf0cf':'#111423c7',cardB:light?'#51465a2b':'#ffffff24',pill:light?'#66577616':'#ffffff14',
      btnFg:light?'#fffaf4':bg,glow:accent+'45',ring:accent,wave1:accent+'50',wave2:accent2+'38'};
  }
  const themes = {
    nebula:theme('nebula','Nebula Bloom','#0c0b20','#17132f','#d7b5f6','#83d9e5','Violet gas unfurls through turquoise dust. Each focus block ignites new stars.','between the stars'),
    horizon:theme('horizon','Event Horizon','#07080c','#141219','#f5cb91','#e78553','A dark heart bends the starlight. The disk burns hotter as the block runs down.','a little time dilation'),
    valley:theme('valley','Painted Valley','#e5ddcd','#f4ede0','#68674d','#8c7290','Cloud shadows cross an oil-brushed valley, and the light ripens from morning toward golden hour.','a softer kind of time',true),
    abyss:theme('abyss','Abyssal Ballet','#031925','#092d39','#9de5e7','#cdafee','Jellyfish swim in slow pulses. Focus takes you deeper, where the light comes from within.','below the noise'),
    lantern:theme('lantern','Lantern Drift','#201421','#332033','#f6c089','#e793a1','Paper lanterns sway above a quiet lake. Another is released as each minute passes.','let the moment rise'),
    sakura:theme('sakura','Cherry Blossom','#f6eef3','#fff8fb','#a34b73','#8070b0','Calm spells and sudden gusts. Petals tumble, and gather on the ground as you focus.','in bloom',true),
    solstice:theme('solstice','Rivers of Color','#15131e','#211d2c','#ffc59b','#f38e9a','Marbled pigment you can drag with the cursor. The colour deepens through every block.','a moment in motion'),
    aurora:theme('aurora','Stardust','#080f20','#10192c','#dbc1f2','#9ecbdc','Particles hold true orbits around the dial and gather into a ring as you focus.','a little space to focus'),
    tidal:theme('tidal','Firefly Grove','#061c22','#0c292b','#b3d987','#82c8a7','Fireflies wander and blink, and fall into rhythm with each other the longer you focus.','room to grow'),
    polar:theme('polar','Aurora Veil','#061725','#102b38','#9aeccf','#bd9bea','Silken curtains fold over a frozen lake, gathering into a luminous crown.','under the northern lights'),
    rain:theme('rain','Rainlit Window','#101a29','#1d2939','#b6d8e7','#e5bb9b','Raindrops gather on glass. Beyond them, city lights and passing headlights melt into color.','a quiet place inside'),
    dunes:theme('dunes','Dune Reverie','#e4c6a3','#f5e1c5','#805b43','#a27063','Wind combs warm sand into ripples. A distant dust devil wanders beneath the evening sun.','where time settles',true)
  };
  themes.sakura.fg='#302336';themes.sakura.fg2='#514656';themes.sakura.fg3='#716575';
  function resolve(id){return themes[id]?id:aliases[id]||'nebula';}
  function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
  const F=()=>window.CadenceFlow;
  const drift=(t,seed)=>F().noise(t,seed);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const hex2=v=>Math.round(clamp(v,0,1)*255).toString(16).padStart(2,'0');
  function lerpColor(a,b,u){const p=n=>[1,3,5].map(i=>parseInt(n.slice(i,i+2),16)),A=p(a),B=p(b);return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*u).toString(16).padStart(2,'0')).join('');}
  function hash(n,seed){let v=Math.imul(n^seed,0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);return((v^(v>>>16))>>>0)/4294967296;}
  function coursePoint(points,u){
    const at=u*(points.length-1),i=Math.min(points.length-2,Math.floor(at)),v=at-i;
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
    return b.map((n,axis)=>.5*((2*n)+(-a[axis]+c[axis])*v+(2*a[axis]-5*n+4*c[axis]-d[axis])*v*v+(-a[axis]+3*n-3*c[axis]+d[axis])*v*v*v));
  }
  function glow(c,x,y,r,color){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}
  function gradient(c,w,h,colors){const g=c.createLinearGradient(0,0,0,h);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));c.fillStyle=g;c.fillRect(0,0,w,h);}
  function cached(id,w,h,draw){
    const key=id+':'+Math.round(w)+':'+Math.round(h);if(cache.has(key))return cache.get(key);
    const a=document.createElement('canvas');a.width=Math.ceil(w);a.height=Math.ceil(h);draw(a.getContext('2d'));cache.set(key,a);
    if(cache.size>18)cache.delete(cache.keys().next().value);return a;
  }
  // The flourish centre: the event's position on the page, or the middle of a dial.
  function origin(done,w,h,bubble){return bubble?[w*.5,h*.5]:[done.x*w,done.y*h];}
  function starfield(c,w,h,t,seed=19,count=240){
    const random=rng(seed);for(let i=0;i<count;i++){
      const x=random()*w,y=random()*h,s=.25+random()*1.1,p=.30+.6*(.5+.5*drift(t*(.26+random()*.4),seed+i));
      c.globalAlpha=p;c.fillStyle=i%5?'#d4dcff':'#fff3d1';c.beginPath();c.arc(x,y,s,0,TAU);c.fill();
      if(i%61===0){glow(c,x,y,7,'#c2bdff55');c.fillRect(x-3,y-.3,6,.6);c.fillRect(x-.3,y-3,.6,6);}
    }c.globalAlpha=1;
  }
  function sparkle(c,x,y,s,flare,color){
    glow(c,x,y,s*(4+flare*16),color+hex2(.18+flare*.5));
    c.fillStyle=color;c.beginPath();c.arc(x,y,s*(.8+flare*.6),0,TAU);c.fill();
    const L=s*(3+flare*15);c.fillStyle=color+hex2(.55+flare*.4);c.fillRect(x-L,y-.35,L*2,.7);c.fillRect(x-.35,y-L,.7,L*2);
  }

  /* ---------- Nebula Bloom ---------- */
  function nebula(c,w,h,t,bubble,sc){
    if(!F() || !F().paint(c,w,h,t,bubble,'nebula',sc)){
      gradient(c,w,h,['#080d25','#241435','#0c2034']);
      c.save();c.globalCompositeOperation='screen';
      for(let i=0;i<42;i++){
        const breath=1+.12*Math.sin(t*.31+i*.2),x=w*(.5+.40*Math.sin(i*2.1+t*.027+i*.03)),y=h*(.5+.32*Math.cos(i*1.6-t*.033));
        glow(c,x,y,Math.min(w,h)*(.13+(i%4)*.045)*breath,['#b768a92a','#5485c52c','#69c8c329'][i%3]);
      }c.restore();
    }
    starfield(c,w,h,t,941,bubble?50:230);
    if(!bubble){c.save();c.globalCompositeOperation='screen';glow(c,w*(.3+.1*Math.sin(t*.071)),h*.39,Math.min(w,h)*.18,'#b6a3fa19');c.restore();}
    c.save();c.globalCompositeOperation='lighter';
    // A star is born now and then, flares with diffraction spikes, and settles.
    const slot=Math.floor(t/9.5),u=t/9.5-slot;
    if(hash(slot,4111)<.65){const env=u<.12?smooth(u/.12):Math.exp(-(u-.12)*3.5);sparkle(c,w*(.1+.8*hash(slot,4127)),h*(.1+.8*hash(slot,4133)),bubble?.8:1.4,env,'#f4e6ff');}
    // Stars you made: one ignites for every fortieth of the block, and stays.
    const mem=F().memory(c,'nebula-born:'+bubble,()=>({born:[],gone:[]})),total=bubble?10:40,lit=Math.floor(clamp(sc.story,0,1)*total+1e-6);
    for(let i=0;i<total;i++){
      if(i<lit){if(mem.born[i]==null||mem.gone[i]!=null){mem.born[i]=mem.gone[i]!=null?mem.born[i]:t;mem.gone[i]=null;}}
      else if(mem.born[i]!=null&&mem.gone[i]==null)mem.gone[i]=t;
      if(mem.born[i]==null)continue;
      const age=Math.max(0,t-mem.born[i]),fade=mem.gone[i]!=null?1-smooth((t-mem.gone[i])*.7):1;
      if(fade<=0){mem.born[i]=null;mem.gone[i]=null;continue;}
      const r=rng(7717+i*31),x=.08+.84*r(),y=.08+.84*r(),s=(bubble?.6:1.1)+r()*1.2;
      c.globalAlpha=smooth(age*2)*fade;sparkle(c,x*w,y*h,s,Math.exp(-age*.9),i%3?'#f2e4ff':'#c9f3f6');
    }
    c.globalAlpha=1;
    const done=F().flourish(sc,'complete',3.2);
    if(done){
      // Supernova: a white core, then two coloured shells racing outward.
      const [x,y]=origin(done,w,h,bubble),S=Math.max(w,h),grow=1-Math.pow(1-done.u,3),R=S*(.04+.7*grow),fade=Math.pow(1-done.u,1.4);
      glow(c,x,y,S*.32*(1-done.u),'#fff6ff'+hex2(Math.pow(1-done.u,3)*.9));
      const g=c.createRadialGradient(x,y,R*.82,x,y,R);g.addColorStop(0,'transparent');g.addColorStop(.7,'#d7b5f6'+hex2(fade*.35));g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(x-R,y-R,R*2,R*2);
      c.lineWidth=Math.max(.6,S*.006*(1-done.u));c.strokeStyle='#d7b5f6'+hex2(fade*.9);c.beginPath();c.arc(x,y,R,0,TAU);c.stroke();
      c.strokeStyle='#83d9e5'+hex2(fade*.7);c.beginPath();c.arc(x,y,R*.9,0,TAU);c.stroke();
    }
    c.restore();
  }

  /* ---------- Event Horizon ---------- */
  // Background stars drift slowly; near the hole their light is bent into arcs
  // around the shadow, and a completion shockwave pushes them outward.
  function lensedStars(c,w,h,t,cx,cy,r,count,ptr,shock){
    const random=rng(231),span=w*1.3,lens=r*r*1.6;
    for(let i=0;i<count;i++){
      const bx=random()*span,y0=random()*h,s=.25+random()*1.05,tw=.30+.6*(.5+.5*drift(t*(.26+random()*.4),231+i));
      let x=((bx+t*w*.004)%span)-w*.15,y=y0,dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy)+.001,stretch=0;
      if(d<r*8){const d2=d+lens/Math.max(d,r*.3);stretch=lens/(d*d);x=cx+dx/d*d2;y=cy+dy/d*d2;d=d2;}
      if(shock){const k=r*.7*Math.exp(-Math.pow((d-shock.R)/(r*.6),2))*shock.fade;x+=dx/d*k;y+=dy/d*k;}
      if(ptr){const px=x-ptr.x,py=y-ptr.y,pd=Math.hypot(px,py)+.001,L=Math.min(w,h)*.035;if(pd<L*7){const k=L*L*1.2/Math.max(pd,L*.3)*ptr.active;x+=px/pd*k;y+=py/pd*k;}}
      c.globalAlpha=tw;c.fillStyle=i%5?'#d4dcff':'#fff3d1';
      if(stretch>.12){const a=Math.atan2(y-cy,x-cx)+Math.PI/2,L=s*(1+Math.min(8,stretch*5));c.strokeStyle=c.fillStyle;c.lineWidth=s*1.2;c.beginPath();c.moveTo(x-Math.cos(a)*L,y-Math.sin(a)*L);c.lineTo(x+Math.cos(a)*L,y+Math.sin(a)*L);c.stroke();}
      else{c.beginPath();c.arc(x,y,s,0,TAU);c.fill();}
    }
    c.globalAlpha=1;
  }
  function blackHole(c,w,h,t,bubble,sc){
    gradient(c,w,h,['#05070e','#110e16','#08080d']);
    const heat=smooth(sc.story),tight=1-.16*heat;
    const r=Math.min(w*(bubble?.37:.19),h*(bubble?.37:.225)),cx=w*.5,cy=h*(bubble?.5:.51),done=F().flourish(sc,'complete',3);
    const shock=done?{R:r*(1.2+done.u*9),fade:1-done.u}:null;
    lensedStars(c,w,h,t,cx,cy,r,bubble?25:230,F().pointerIn(sc,w,h,bubble),shock);
    if(window.CadenceSceneEvents)window.CadenceSceneEvents.draw(c,w,h,t,'horizon',bubble);
    c.save();c.translate(cx,cy);c.rotate(-.085+Math.sin(t*.029)*.025);
    glow(c,0,0,r*3.4,'#d16b2d'+hex2(.09+heat*.08));glow(c,0,0,r*1.5,'#ffc37c'+hex2(.23+heat*.2));
    // The far side of the disk is bent up over the shadow, like a luminous crown.
    for(let j=63;j>=0;j--){
      const u=j/63,rr=r*(1.045+u*.49*tight),sh=.45+.55*Math.sin(j*.81+t*.62)**2;
      c.strokeStyle=j<10?'rgba(255,232,185,'+((.20+sh*.35)*(1+heat*.4))+')':'rgba(233,151,78,'+((1-u)*.16*sh)+')';
      c.lineWidth=r*.022;c.beginPath();c.ellipse(0,-r*.015,rr,rr*(.91+u*.07),0,Math.PI*.91,TAU+.08);c.stroke();
    }
    // Relativistic beaming: the side of the disk moving toward us is brighter.
    const beam=c.createLinearGradient(-r*3.3,0,r*3.3,0);
    beam.addColorStop(0,heat>.5?'#fff0d4':'#ffd496');beam.addColorStop(.5,'#f2ab5c');beam.addColorStop(1,'#9a4a2c');
    for(let j=85;j>=0;j--){
      const u=j/85,rx=r*(1.04+u*2.15*tight)*(1+.012*drift(t*.13,j+721)),ry=r*(.10+u*.22*tight)*(1+.03*drift(t*.11,j+411)),alpha=(1-u)**1.2;
      c.globalAlpha=alpha*.32;c.strokeStyle=beam;c.lineWidth=r*.020;c.beginPath();c.ellipse(0,0,rx,ry,0,0,TAU);c.stroke();
      const a=t*(.6/(.6+u))*(1+heat*.5)+j*2.3999+drift(t*.09,j+631)*.24,toward=(1-Math.cos(a+.065))/2;
      c.globalAlpha=Math.min(1,alpha*.65*(.3+1.25*toward)*(1+heat*.35));c.strokeStyle=heat>.6?'#fff6e4':'#ffe9bb';c.lineWidth=r*.012;
      c.beginPath();c.ellipse(0,0,rx,ry,0,a,a+.13+u*.12);c.stroke();
    }
    c.globalAlpha=1;
    // Matter travels from the outer disk to the shadow, which occludes every
    // arrival. Per-particle births fade in; nothing teleports across the hole.
    for(const p of window.CadenceFlow.travel(c,t,'infall:'+bubble,bubble?55:190,.045,.095)){
      const point=u=>{const radius=r*(.70+5.2*(1-u)**1.8),a=p.phase+u*4.7;return [Math.cos(a)*radius,Math.sin(a)*radius*(.24+.22*(1-u))];};
      const [x,y]=point(p.u),[px,py]=point(Math.max(0,p.u-.012));
      c.globalAlpha=p.alpha*(.32+p.size*.65);c.strokeStyle=p.size>.7?'#ffedc6':'#e6a16a';c.lineWidth=bubble?.7:.6+p.size;
      c.beginPath();c.moveTo(px,py);c.lineTo(x,y);c.stroke();
    }c.globalAlpha=1;
    if(window.CadenceSceneEvents)window.CadenceSceneEvents.infall(c,r,t,bubble);
    c.fillStyle='#030407';c.beginPath();c.arc(0,0,r*.99,0,TAU);c.fill();
    const flare=done?Math.sin(Math.PI*Math.min(1,done.u*1.6)):0;
    c.strokeStyle='rgba(255,225,163,'+(.73+flare*.27)+')';c.lineWidth=r*(.016+flare*.07);c.beginPath();c.arc(0,0,r*1.006,0,TAU);c.stroke();
    if(flare){c.globalCompositeOperation='lighter';glow(c,0,0,r*2.4,'#ffe7b8'+hex2(flare*.45));c.globalCompositeOperation='source-over';}
    // Near-side light skims the lower rim, leaving the central shadow legible.
    for(let j=0;j<42;j++){
      const u=j/42,rx=r*(1.03+u*2.1*tight),ry=r*(.11+u*.22*tight);
      c.globalAlpha=(1-u)*.36;c.strokeStyle=beam;c.lineWidth=r*.024;
      c.beginPath();c.ellipse(0,r*.10,rx,ry,0,0,Math.PI);c.stroke();
    }
    c.globalAlpha=1;
    if(shock){c.strokeStyle='rgba(255,236,200,'+(.35*shock.fade)+')';c.lineWidth=1;c.beginPath();c.arc(0,0,shock.R,0,TAU);c.stroke();}
    c.restore();
  }
  function ridge(c,w,h,points,color){c.fillStyle=color;c.beginPath();c.moveTo(0,h);for(const [x,y] of points)c.lineTo(x*w,y*h);c.lineTo(w,h);c.closePath();c.fill();}
  function oilLandscape(c,w,h){
    const random=rng(4928);c.save();c.scale(w/1200,h/800);const W=1200,H=800;
    gradient(c,W,H,['#d2cbdb','#eed6c1','#dccda7']);glow(c,800,160,290,'#fff5cb8c');
    // Broad translucent scumbles remain visible beneath the softened edges.
    for(let i=0;i<1400;i++){
      const x=random()*W,y=random()*H*.45;c.strokeStyle=['#f4d6bd28','#c6bed02e','#f9e6cd32'][i%3];c.lineWidth=3+random()*13;c.lineCap='round';
      c.beginPath();c.moveTo(x,y);c.lineTo(x+15+random()*70,y+(random()-.5)*6);c.stroke();
    }
    const planes=[
      {color:'#9993ab',p:[[0,.43],[.10,.26],[.17,.33],[.24,.19],[.35,.37],[.44,.29],[.54,.39],[.66,.23],[.78,.35],[.86,.20],[1,.40]]},
      {color:'#787f95',p:[[0,.56],[.06,.37],[.16,.45],[.24,.32],[.36,.48],[.48,.42],[.56,.50],[.70,.38],[.82,.31],[.94,.43],[1,.34]]},
      {color:'#6f887d',p:[[0,.48],[.12,.51],[.22,.60],[.36,.62],[.52,.58],[.68,.61],[.78,.49],[.87,.46],[1,.55]]},
      {color:'#738263',p:[[0,.60],[.13,.61],[.26,.70],[.44,.69],[.57,.63],[.70,.69],[.86,.63],[1,.58]]},
      {color:'#4c6a59',p:[[0,.69],[.12,.73],[.30,.83],[.41,.94],[.5,1.02],[.72,.88],[.9,.77],[1,.75]]}
    ];
    planes.forEach((plane,index)=>{
      c.save();c.beginPath();c.moveTo(0,H);for(const [x,y]of plane.p)c.lineTo(x*W,y*H);c.lineTo(W,H);c.closePath();c.clip();
      c.fillStyle=plane.color;c.fillRect(0,0,W,H);
      const tones=index<2?['#dbc7b333','#c3b8c338','#414b662b','#ede0c735']:['#cfba793d','#abc5932e','#374f4833','#cbd4a332'];
      for(let i=0;i<1700;i++){
        const x=random()*W,y=random()*H;c.strokeStyle=tones[i%4];c.lineWidth=2+random()*6;c.lineCap='round';c.beginPath();
        c.moveTo(x,y);c.lineTo(x+(random()-.34)*(index<2?40:24),y+(random()-.1)*(index<2?22:8));c.stroke();
      }c.restore();
    });
    // A river cuts a luminous S through the valley, widening toward the viewer.
    c.strokeStyle='#abc4b4';c.lineWidth=2;c.beginPath();c.moveTo(670,436);c.bezierCurveTo(605,510,780,551,650,601);c.bezierCurveTo(470,650,650,735,435,840);c.stroke();
    for(let i=0;i<190;i++){
      const u=i/189,x=670-190*u+Math.sin(u*10)*70*u,y=436+u*405,width=2+u*u*150;
      c.strokeStyle=['#bdd0bd','#d8d3ae','#8eb1a9','#bdc8a5'][i%4]+'c0';c.lineWidth=2.8;c.beginPath();c.moveTo(x-width*.5,y);c.quadraticCurveTo(x,y-2,x+width*.5,y);c.stroke();
    }
    // Small palette-knife highlights and meadow flowers catch the late light.
    for(let i=0;i<630;i++){
      const x=random()*W,y=H*(.75+random()*.25);if(Math.abs(x-(480+Math.sin(y*.02)*80))<45)continue;
      c.strokeStyle=['#e4d69d70','#c39d7e59','#b5c29670','#e8c2b85c'][i%4];c.lineWidth=1+random()*3;c.beginPath();c.moveTo(x,y);c.lineTo(x+3+random()*7,y-2-random()*4);c.stroke();
    }
    c.restore();
  }
  /* ---------- Painted Valley ---------- */
  let valleyImage;
  function birds(c,w,h,t){
    const period=34,k=Math.floor(t/period),u=t/period-k;
    if(hash(k,51)>.8||u>.6)return;
    const v=u/.6,dir=hash(k,53)<.5?1:-1,lx=dir>0?-.1+1.2*v:1.1-1.2*v,ly=.14+.14*hash(k,57)+Math.sin(v*3+k)*.02,s=Math.max(3,w*.0055);
    c.save();c.strokeStyle='#3d3936a6';c.lineWidth=Math.max(.9,s*.22);c.lineCap='round';
    for(let j=0;j<7;j++){
      const row=Math.ceil(j/2),side=j%2?1:-1,x=(lx-dir*row*.022+drift(t*.7,j+k*13)*.004)*w,y=(ly+side*row*.016+drift(t*.6,j+k*17)*.004)*h,flap=Math.sin(t*6.5+j*1.3)*s*.65;
      c.globalAlpha=smooth(Math.min(v,1-v)*12);c.beginPath();c.moveTo(x-s,y-flap*.3);c.quadraticCurveTo(x-s*.4,y-flap,x,y);c.quadraticCurveTo(x+s*.4,y-flap,x+s,y-flap*.3);c.stroke();
    }
    c.restore();
  }
  function valley(c,w,h,t,bubble,sc){
    if(!valleyImage && typeof Image!=='undefined'){
      valleyImage=new Image();valleyImage.decoding='async';valleyImage.onload=()=>window.dispatchEvent(new Event('cadence-art-ready'));valleyImage.src='/art/painted-valley.png';
    }
    const painted=valleyImage && valleyImage.complete && valleyImage.naturalWidth,day=smooth(sc.story);
    let dx=0,dy=0,dw=w,dh=h;
    c.save();c.filter='blur('+Math.max(.45,Math.min(w,h)*.0018)+'px)';
    if(painted){
      const scale=Math.max(w/valleyImage.naturalWidth,h/valleyImage.naturalHeight)*1.025;
      dw=valleyImage.naturalWidth*scale;dh=valleyImage.naturalHeight*scale;
      dx=(w-dw)*.5+drift(t*.021,237)*w*.004;dy=(h-dh)*.5+drift(t*.017,983)*h*.003;
      c.drawImage(valleyImage,dx,dy,dw,dh);
      if(c.canvas&&c.canvas.dataset)c.canvas.dataset.renderer='oil-painting';
    }else c.drawImage(cached('oil',w,h,ctx=>oilLandscape(ctx,w,h)),-1,-1,w+2,h+2);c.restore();
    // Cloud shadows travel across the land, darkening the paint as they pass.
    if(!bubble){
      c.save();c.globalCompositeOperation='multiply';
      for(let i=0;i<3;i++){
        const x=w*(((t*.006+i*.47+.13*i*i)%1.5)-.25),y=h*(.56+i*.13+drift(t*.03,i+91)*.03);
        c.save();c.translate(x,y);c.scale(1,.32);glow(c,0,0,w*(.22+i*.04),'#56596e'+hex2(.16+.05*i));c.restore();
      }
      c.restore();
    }
    // Gaussian veils and light move over the painting instead of moving mountains.
    c.save();c.globalCompositeOperation='screen';
    for(let j=0;j<4;j++){
      c.save();c.translate(w*(.5+.15*drift(t*(.041+j*.007),j+53)),h*(.43+j*.052));c.scale(1,.09+j*.013);
      glow(c,0,0,w*(.40+j*.03),['#f5ead228','#e8e0df35','#c8d4c12b','#f6debc24'][j]);c.restore();
    }
    const sunX=w*(.62+.16*Math.sin(t*.031)),sunY=h*(.18+.14*day);
    glow(c,sunX,sunY,w*.4,lerpColor('#ffe2ac','#ffb36e',day)+hex2(.10+day*.12));
    glow(c,w*.5,0,w*.8,'#dbe8ff'+hex2(.08*(1-day)));c.restore();
    // The light ripens toward golden hour as the block goes on.
    if(day>.01){c.save();c.globalCompositeOperation='soft-light';const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ffb067'+hex2(day*.45));g.addColorStop(1,'#d9744a'+hex2(day*.3));c.fillStyle=g;c.fillRect(0,0,w,h);c.restore();}
    for(const p of F().travel(c,t,'river:'+bubble,26,.010,.020)){
      const u=p.u;c.globalAlpha=p.alpha;
      let x=w*(.558-.158*u+Math.sin(u*10)*.058*u),y=h*(.545+u*.51),width=w*(.003+u*u*.105);
      if(painted){
        const course=[[.60,.51],[.62,.56],[.55,.61],[.47,.66],[.57,.72],[.78,.79],[.87,.84]],point=coursePoint(course,u);
        x=dx+point[0]*dw;y=dy+point[1]*dh;width=dw*(.0015+u*u*.012)*(.75+p.size*.5);
      }
      c.strokeStyle=painted?'#fff8d425':'#e8ecd359';c.lineWidth=.7;c.beginPath();c.moveTo(x-width*.5,y);c.quadraticCurveTo(x,y-1.5,x+width*.5,y);c.stroke();
    }
    c.globalAlpha=1;
    if(!bubble)birds(c,w,h,t);
    const done=F().flourish(sc,'complete',3.4);
    if(done){
      // Sunbeams break through the mist.
      const env=Math.sin(Math.PI*done.u),bx=bubble?w*.5:sunX,by=bubble?h*.25:sunY,L=Math.max(w,h)*1.3;
      c.save();c.globalCompositeOperation='screen';c.translate(bx,by);c.rotate(done.u*.15);
      for(let i=0;i<9;i++){
        const a=Math.PI*(.18+i*.08),spread=.035+.02*(i%3),g=c.createLinearGradient(0,0,Math.cos(a)*L,Math.sin(a)*L);
        g.addColorStop(0,'#fff4d0'+hex2(env*.4));g.addColorStop(1,'transparent');c.fillStyle=g;
        c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a-spread)*L,Math.sin(a-spread)*L);c.lineTo(Math.cos(a+spread)*L,Math.sin(a+spread)*L);c.closePath();c.fill();
      }
      glow(c,0,0,Math.min(w,h)*.3,'#fff8de'+hex2(env*.5));c.restore();
    }
    if(bubble){const g=c.createRadialGradient(w*.5,h*.47,0,w*.5,h*.5,w*.6);g.addColorStop(0,'#f7eddbce');g.addColorStop(.6,'#f1e5d493');g.addColorStop(1,'#e4d6c600');c.fillStyle=g;c.fillRect(0,0,w,h);}
  }

  /* ---------- Abyssal Ballet ---------- */
  function jelly(c,x,y,s,t,phase,squeeze=0,light=1){
    c.save();c.translate(x,y);c.rotate(drift(t*.27,phase*100|0)*.10);c.scale(1-.15*squeeze,1+.09*squeeze);
    glow(c,0,0,s*2.1,'#81d7dd'+hex2(Math.min(.5,.07*light)));
    // Long independently bending ribbons trail behind the bell.
    for(let j=0;j<11;j++){
      const start=(j/10-.5)*s*1.42*(1-.25*squeeze),len=s*(1.5+(j%4)*.23)*(1+.12*squeeze);c.lineWidth=j%3===0?1.3:.65;c.strokeStyle=['#9cdce47c','#c9b5f089','#87d7d755'][j%3];c.beginPath();c.moveTo(start,0);
      for(let k=1;k<28;k++){const u=k/27,xx=start+Math.sin(u*8-t*(.85+j*.017)+phase+j*.3)*s*.21*u+Math.sin(u*5+t*.31+phase)*s*.2*u;c.lineTo(xx,u*len);}c.stroke();
    }
    const g=c.createRadialGradient(-s*.25,-s*.45,0,0,-s*.1,s*1.15);g.addColorStop(0,'#daf6f4'+hex2(Math.min(.95,.53*light)));g.addColorStop(.5,'#82c8e5'+hex2(Math.min(.7,.24*light)));g.addColorStop(1,'#7e81c80a');c.fillStyle=g;
    c.beginPath();c.moveTo(-s,0);c.bezierCurveTo(-s,-s*1.18,s,-s*1.18,s,0);c.bezierCurveTo(s*.5,s*.16,-s*.5,s*.16,-s,0);c.fill();
    for(let j=0;j<7;j++){const u=j/6;c.strokeStyle='#c0ebed38';c.lineWidth=.65;c.beginPath();c.moveTo((u-.5)*s*1.8,0);c.quadraticCurveTo((u-.5)*s,-s*.95,0,-s*.87);c.stroke();}
    c.strokeStyle='#c8f6e1b0';c.lineWidth=1.2;c.beginPath();c.ellipse(0,0,s,s*.10,0,0,TAU);c.stroke();c.restore();
  }
  // Jet propulsion: each bell contracts, the jelly surges, then coasts on drag.
  function pulseSwim(c,t,count,bubble,ptr,w,h){
    const s=F().memory(c,'jellies:'+bubble,rand=>({rand,t,list:[]}));
    const spawn=(j,initial)=>Object.assign(j,{x:.06+s.rand()*.88,y:initial?s.rand()*1.25:1.3,speed:0,size:s.rand(),period:2.6+s.rand()*1.6,offset:s.rand()*5,phase:s.rand()*TAU,seed:Math.floor(s.rand()*1e6),age:initial?5:0});
    while(s.list.length<count)s.list.push(spawn({},true));
    const dt=clamp(t-s.t,0,.12);s.t=Math.max(t,s.t);
    for(const j of s.list){
      const u=((t+j.offset)%j.period)/j.period;j.squeeze=u<.22?Math.sin(Math.PI*u/.22):0;j.cycle=u;
      if(dt>0){
        j.speed+=j.squeeze*.34*(.7+.6*j.size)*dt;j.speed*=Math.exp(-dt*1.8);
        const heading=-Math.PI/2+drift(t*.05,j.seed)*.45;
        j.x+=Math.cos(heading)*j.speed*dt*(h/w);j.y+=Math.sin(heading)*j.speed*dt;j.age+=dt;
        if(ptr){const dx=j.x*w-ptr.x,dy=j.y*h-ptr.y,d=Math.hypot(dx,dy)+1,r=Math.min(w,h)*.22;if(d<r){const k=(1-d/r)*.18*dt*ptr.active;j.x+=dx/d*k;j.y+=dy/d*k*.6;}}
        if(j.y<-.32)spawn(j,false);
      }
    }
    return s.list;
  }
  function abyss(c,w,h,t,bubble,sc){
    const deep=smooth(sc.story),S=Math.min(w,h),done=F().flourish(sc,'complete',3);
    gradient(c,w,h,[lerpColor('#092c42','#041723',deep),lerpColor('#062332','#020f18',deep),lerpColor('#02141f','#010910',deep)]);
    glow(c,w*.5,-h*.15,w*.7,'#277692'+hex2(.23*(1-.7*deep)));
    if(window.CadenceSceneEvents)window.CadenceSceneEvents.draw(c,w,h,t,'abyss',bubble);
    c.save();c.globalCompositeOperation='screen';
    for(let j=0;j<6;j++){
      const x=w*(.12+j*.17+Math.sin(t*.07+j)*.035),g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#72cfdd'+hex2(.045*(1-.75*deep)));g.addColorStop(1,'transparent');c.fillStyle=g;c.beginPath();c.moveTo(x,0);c.lineTo(x+w*.08,h);c.lineTo(x+w*.20,h);c.lineTo(x+w*.026,0);c.fill();
    }c.restore();
    const wave=done?{R:done.u*1.25*Math.hypot(w,h),x:origin(done,w,h,bubble)[0],y:origin(done,w,h,bubble)[1]}:null;
    for(const j of pulseSwim(c,t,bubble?1:10,bubble,F().pointerIn(sc,w,h,bubble),w,h)){
      const x=w*j.x,y=h*j.y,s=(.027+j.size*.055)*Math.min(w*1.25,h);
      let light=1+deep*.9;
      if(wave){const d=Math.hypot(x-wave.x,y-wave.y);light+=3*Math.exp(-Math.pow((d-wave.R)/(S*.14),2));}
      c.globalAlpha=smooth(j.age/1.5);
      // A ring of light leaves the bell on each contraction.
      if(j.cycle<.6){c.strokeStyle='#a8f0ea'+hex2((1-j.cycle/.6)**2*.3*(1+deep));c.lineWidth=1;c.beginPath();c.ellipse(x,y-s*.3,s*(1.1+j.cycle*3),s*(.5+j.cycle*1.4),0,0,TAU);c.stroke();}
      jelly(c,x,y,s,t,j.phase,j.squeeze,light);
    }
    for(const p of F().travel(c,t,'sea-dust:'+bubble,bubble?16:80,.004,.010)){
      c.globalAlpha=p.alpha;const x=(p.x+drift(t*.11,p.seed)*.012)*w,y=(1.05-p.u*1.1)*h;
      if(deep>.15&&p.size>.72){glow(c,x,y,3+p.size*5,'#8ff5e6'+hex2(deep*.35*(.6+.4*drift(t*.9,p.seed))));}
      c.fillStyle='#9fe4d9'+hex2(.16*(1+2*deep));c.beginPath();c.arc(x,y,.4+p.size*.7,0,TAU);c.fill();
    }c.globalAlpha=1;
    if(wave){c.save();c.globalCompositeOperation='screen';c.strokeStyle='#9de5e7'+hex2(.25*(1-done.u));c.lineWidth=2;c.beginPath();c.arc(wave.x,wave.y,wave.R,0,TAU);c.stroke();c.restore();}
  }

  /* ---------- Lantern Drift ---------- */
  function paperLantern(c,x,y,s,t,phase,flick=1,rot=0){
    c.save();c.translate(x,y);c.rotate(rot);glow(c,0,s*.1,s*2.8,'#f4a451'+hex2(.11*flick));
    const g=c.createLinearGradient(-s,0,s,0);g.addColorStop(0,'#a5534cc9');g.addColorStop(.35,'#f9ca8e');g.addColorStop(.6,'#ffe0a1');g.addColorStop(1,'#bc755ac7');c.fillStyle=g;
    c.beginPath();c.moveTo(-s*.65,-s);c.bezierCurveTo(-s,-s*.2,-s*.77,s*.6,-s*.58,s*.8);c.quadraticCurveTo(0,s, s*.58,s*.8);c.bezierCurveTo(s*.77,s*.6,s,-s*.2,s*.65,-s);c.quadraticCurveTo(0,-s*1.17,-s*.65,-s);c.fill();
    c.strokeStyle='#75444459';c.lineWidth=.7;for(let j=0;j<5;j++){const u=(j/4-.5)*1.2;c.beginPath();c.moveTo(u*s,-s);c.quadraticCurveTo(u*s*1.35,0,u*s*.85,s*.78);c.stroke();}
    c.strokeStyle='#f7b675a1';c.lineWidth=1;c.beginPath();c.ellipse(0,s*.81,s*.58,s*.12,0,0,TAU);c.stroke();glow(c,0,s*.54,s*.45,'#fff4b4'+hex2(.4*flick));
    c.restore();
  }
  // Buoyant lanterns at three depths. More are released from the lake as a
  // block goes on; a burst rises together when it ends.
  const DEPTH=[{scale:.5,alpha:.6,speed:.011},{scale:.72,alpha:.82,speed:.016},{scale:1,alpha:1,speed:.023}];
  function buoyantSway(c,t,bubble,sc,w,h){
    const s=F().memory(c,'lanterns:'+bubble,rand=>({rand,t,list:[],burst:null,next:0,filled:false}));
    const water=bubble?1.15:.86,target=bubble?3:6+Math.round(clamp(sc.story,0,1)*22);
    const release=(l,y,burst)=>Object.assign(l,{x:burst?.38+s.rand()*.24:.04+s.rand()*.92,y,vy:0,depth:burst?1+Math.floor(s.rand()*2):Math.floor(s.rand()*3),size:s.rand(),phase:s.rand()*TAU,seed:Math.floor(s.rand()*1e6),freq:.25+s.rand()*.25,amp:.006+s.rand()*.012,age:0,burst:!!burst,speedJitter:.8+s.rand()*.45});
    if(!s.filled){s.filled=true;for(let i=0;i<target;i++){const l=release({},water-s.rand()*(water+.1));l.age=5;l.vy=-DEPTH[l.depth].speed*l.speedJitter;s.list.push(l);}}
    const done=F().flourish(sc,'complete',3);
    if(done&&s.burst!==done.at){s.burst=done.at;for(let i=0;i<(bubble?3:16);i++){const l=release({},water-.02+s.rand()*.06,true);l.depth=s.rand()<.6?2:1;l.vy=-.08-s.rand()*.07;l.age=.9;s.list.push(l);}}
    const dt=clamp(t-s.t,0,.12);s.t=Math.max(t,s.t);
    if(dt>0){
      const steady=s.list.filter(l=>!l.burst).length;
      if(steady<target&&t>=s.next){const l=release({},water+.02,false);l.vy=-DEPTH[l.depth].speed*.6;s.list.push(l);s.next=t+.45;}
      const wind=drift(t*.07,61)*.6,ptr=F().pointerIn(sc,w,h,bubble);
      for(let i=s.list.length-1;i>=0;i--){
        const l=s.list[i],v=DEPTH[l.depth].speed*l.speedJitter*(l.burst?2.4:1);
        l.vy+=(-v-l.vy)*(1-Math.exp(-dt*(l.burst?.35:.6)));l.y+=l.vy*dt;l.x+=wind*.004*dt*(l.depth+1);l.age+=dt;
        if(ptr){const dx=l.x*w-ptr.x,dy=l.y*h-ptr.y,d=Math.hypot(dx,dy)+1,r=Math.min(w,h)*.18;if(d<r)l.x+=dx/d*(1-d/r)*.05*dt*ptr.active;}
        if(l.y<-.2){if(l.burst||s.list.filter(x=>!x.burst).length>target)s.list.splice(i,1);else release(l,water+.02,false);}
      }
      s.list.sort((a,b)=>a.depth-b.depth);
    }
    s.wind=drift(t*.07,61)*.6;
    return s;
  }
  function lanterns(c,w,h,t,bubble,sc){
    gradient(c,w,h,['#19152b','#493047','#a65c5b']);glow(c,w*.72,h*.52,w*.5,'#ed9c6926');
    const breeze=window.CadenceSceneEvents&&window.CadenceSceneEvents.sample('lantern',t).find(e=>e.type==='breeze'),wind=breeze?Math.sin(breeze.u*Math.PI)*breeze.alpha*.055:0;
    const s=buoyantSway(c,t,bubble,sc,w,h),waterY=h*.81,S=Math.min(w*1.3,h);
    const placed=s.list.map(l=>{const sway=Math.sin(t*l.freq*TAU+l.phase),d=DEPTH[l.depth];
      return {l,x:w*(l.x+sway*l.amp*(.6+.4*Math.abs(s.wind))+wind*(.5+l.size)),y:h*l.y,size:(.010+l.size*.023)*S*d.scale,alpha:d.alpha*clamp(l.age/1.8,0,1),rot:Math.cos(t*l.freq*TAU+l.phase)*.1+s.wind*.05,flick:.78+.22*drift(t*2.7+l.phase*10,l.seed)+.06*drift(t*9,l.seed+1)};});
    if(!bubble){
      ridge(c,w,h,[[0,.72],[.16,.54],[.30,.65],[.48,.58],[.63,.70],[.8,.56],[1,.69]],'#31283b');
      ridge(c,w,h,[[0,.8],[.12,.73],[.29,.82],[.44,.75],[.6,.82],[.78,.72],[1,.78]],'#241e32');
      const water=c.createLinearGradient(0,h*.8,0,h);water.addColorStop(0,'#37263b');water.addColorStop(1,'#211d31');c.fillStyle=water;c.fillRect(0,h*.81,w,h*.2);
      for(let j=0;j<44;j++){const y=h*(.82+j*.0044),x=w*(.62+Math.sin(j*1.8+t*.21)*.06);c.strokeStyle='#dfa178'+(j%3?'25':'3a');c.lineWidth=.6;c.beginPath();c.moveTo(x-w*.07,y);c.lineTo(x+w*.07,y);c.stroke();}
      // Each lantern near the lake writes its own trembling reflection.
      for(const p of placed){
        const above=waterY-p.y;if(above<-p.size)continue;
        const ry=waterY+Math.max(0,above)*.4+p.size,strength=p.alpha*clamp(1-above/(h*.55),0,1)*.6;if(strength<.02||ry>h)continue;
        c.globalAlpha=strength;glow(c,p.x,ry,p.size*2.2,'#f6b77a40');
        for(let k=0;k<4;k++){const yy=ry+k*p.size*.45,wob=Math.sin(t*1.6+k*1.7+p.l.phase)*p.size*.35;c.strokeStyle='#ffcf96'+hex2(.5-k*.1);c.lineWidth=.8;c.beginPath();c.moveTo(p.x-p.size*(.6-k*.08)+wob,yy);c.lineTo(p.x+p.size*(.6-k*.08)+wob,yy);c.stroke();}
      }
      c.globalAlpha=1;
    }
    for(const p of placed){
      c.globalAlpha=p.alpha;if(p.l.depth===0)glow(c,p.x,p.y,p.size*3,'#e9a17018');
      paperLantern(c,p.x,p.y,p.size,t,p.l.phase,p.flick,p.rot);
    }c.globalAlpha=1;
  }
  const extra=id=>(c,w,h,t,bubble)=>window.CadenceExtraWorlds.draw(c,w,h,t,id,bubble);
  const renderers={nebula,horizon:blackHole,valley,abyss,lantern:lanterns,polar:extra('polar'),rain:extra('rain'),dunes:extra('dunes')};
  function draw(c,w,h,t,id,bubble=false,sc){if(!added.has(id))return false;c.save();renderers[id](c,w,h,t,bubble,sc||IDLE);c.restore();return true;}
  function timer(c,w,h,t,id,fraction,sc){
    if(!added.has(id))return false;sc=sc||IDLE;const f=Math.max(0,Math.min(1,fraction)),s=Math.min(w,h),face=c.canvas&&c.canvas.parentElement,done=F()&&F().flourish(sc,'complete',3);
    c.save();c.clearRect(0,0,w,h);
    if(face)face.style.borderRadius=id==='lantern'?'24% 24% 29% 29% / 20% 20% 32% 32%':id==='valley'||id==='dunes'?'44% 56% 51% 49% / 49% 47% 53% 51%':id==='rain'?'35% 35% 40% 40%':id==='abyss'?'48% 48% 44% 44% / 37% 37% 63% 63%':'50%';
    if(id==='lantern'){
      gradient(c,w,h,['#f8dab0','#f0bf8e','#c78870']);
      for(let j=0;j<9;j++){const u=j/8,x=w*(.08+u*.84);c.strokeStyle='#854e4a30';c.lineWidth=1;c.beginPath();c.moveTo(x,0);c.bezierCurveTo(x+(u-.5)*22,h*.3,x+(u-.5)*20,h*.7,x,h);c.stroke();}
      for(let j=0;j<40;j++){c.strokeStyle=j/40<f?'#743d4c94':'#8f5c5125';c.lineWidth=1.7;c.beginPath();c.moveTo(w*.09,h*(.13+j*.019));c.lineTo(w*.12,h*(.13+j*.019));c.stroke();}
      const flare=done?Math.sin(Math.PI*done.u):0,flick=.92+.08*drift(t*3.1,531);
      glow(c,w*(.5+drift(t*.19,773)*.03),h*.9,w*(.6+drift(t*.37,531)*.025+flare*.35),'#ffe3ac'+hex2(.4*flick+flare*.4));
    }else if(id==='abyss'){
      gradient(c,w,h,['#154e60','#0a303f','#11293c']);
      const u=(t%3.4)/3.4,squeeze=u<.22?Math.sin(Math.PI*u/.22):0,light=1+smooth(sc.story)*.6+(done?2.5*Math.sin(Math.PI*done.u):0);
      jelly(c,w*.5,h*.40-squeeze*h*.01,w*.42,t,1.6,squeeze*.6,light);
      for(let i=0;i<38;i++){const a=i/38*TAU;c.fillStyle=i/38<f?'#beeee3':'#bceee329';c.beginPath();c.arc(w*.5+Math.cos(a)*w*.43,h*.52+Math.sin(a)*h*.40,1.3,0,TAU);c.fill();}
    }else if(['polar','rain','dunes'].includes(id))window.CadenceExtraWorlds.timer(c,w,h,t,id,f);
    else draw(c,w,h,t,id,true,sc);
    if(id!=='lantern'&&id!=='valley'&&id!=='dunes'){
      const g=c.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,w*(id==='horizon'?.45:.39));g.addColorStop(0,id==='horizon'?'#030407fc':'#071220c7');if(id==='horizon')g.addColorStop(.80,'#030407f5');g.addColorStop(1,id==='horizon'?'#03040700':'#07122000');c.fillStyle=g;c.fillRect(0,0,w,h);
    }
    if(id!=='lantern'&&id!=='abyss'){
      c.strokeStyle=id==='valley'?'#776c569e':id==='horizon'?'#ffe1a4dd':themes[id].accent;c.lineWidth=id==='horizon'?2:1.4;c.beginPath();c.arc(w*.5,h*.5,s*.455,-Math.PI*.5,-Math.PI*.5+TAU*f);c.stroke();
      if(id==='nebula'){c.save();c.translate(w*.5,h*.5);c.rotate(t*.07);c.strokeStyle='#d6c7ff40';c.lineWidth=.6;c.beginPath();c.ellipse(0,0,w*.48,h*.37,0,0,TAU);c.stroke();c.restore();}
    }
    c.restore();return true;
  }
  window.CadenceWorlds={themes,aliases,resolve,draw,timer,ui};
})();
