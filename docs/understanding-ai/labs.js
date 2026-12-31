'use strict';
// Every calculation uses local, illustrative inputs. No model/API or network calls.
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, digits=2) => Number.isFinite(n) ? Math.abs(n)>=1e12 ? n.toExponential(2) : n.toLocaleString('en-US',{maximumFractionDigits:digits}) : 'Undefined';
const percent = n => Number.isFinite(n) ? fmt(n*100,2)+'%' : 'Undefined';
const softmax = scores => {
  const m = Math.max(...scores), weights = scores.map(x => Math.exp(x-m)), sum=weights.reduce((a,b)=>a+b,0);
  return weights.map(w=>w/sum);
};
const stats = rows => '<div class="stats">'+rows.map(([label,value])=>'<div class="stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>').join('')+'</div>';
const bars = rows => '<div class="bars">'+rows.map(([label,amount,display])=>'<div><div class="bar-label"><span>'+esc(label)+'</span><strong>'+esc(display)+'</strong></div><div class="track" aria-hidden="true"><div class="bar" style="width:'+Math.max(0,Math.min(100,amount*100))+'%"></div></div></div>').join('')+'</div>';
const pieces = list => '<div class="pieces">'+list.map(x=>'<span class="piece">'+esc(x)+'</span>').join('')+'</div>';
// Small SVG plots. The numbers beside each plot carry the same information as text.
const svg = (w,h,label,body) => '<svg class="plot" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'">'+body+'</svg>';
const path = (points,cls) => '<path class="'+cls+'" d="'+points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join('')+'"/>';
function reluPlot(z){
  const X=v=>180+v*15, Y=v=>150-v*12, shown=Math.max(-11,Math.min(11,z));
  return svg(360,175,'ReLU curve with the current weighted sum marked',path([[X(-11.5),Y(0)],[X(11.5),Y(0)]],'ax')+path([[X(0),Y(-1.2)],[X(0),Y(11.5)]],'ax')+path([[X(-11.5),Y(0)],[X(0),Y(0)],[X(11.5),Y(11.5)]],'cv')+'<circle class="now" cx="'+X(shown)+'" cy="'+Y(Math.max(0,shown))+'" r="7"/><text x="350" y="168" text-anchor="end">weighted sum z</text><text x="188" y="18">output</text>');
}
function descentPlot(ws){
  const X=w=>30+(w+1)*37.5, Y=l=>165-l*9, curve=[];
  for(let w=-1;w<=7;w+=.1)curve.push([X(w),Y((w-3)**2)]);
  const seen=ws.slice(-12).filter(w=>w>=-1&&w<=7).map(w=>[X(w),Y((w-3)**2)]), last=ws[ws.length-1], inside=last>=-1&&last<=7;
  return svg(360,190,'Loss curve with recent weights marked',path([[20,165],[345,165]],'ax')+path(curve,'cv')+(seen.length>1?path(seen,'tr'):'')+seen.map(([x,y],i)=>'<circle class="'+(inside&&i===seen.length-1?'now':'pt')+'" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(inside&&i===seen.length-1?7:4)+'"/>').join('')+'<text x="345" y="184" text-anchor="end">weight w (minimum at 3)</text><text x="60" y="16">loss</text>')+(inside?'':'<p><strong>The weight has left the plotted range.</strong></p>');
}
function slopePlot(w,h){
  const X=v=>30+(v+1)*37.5, Y=l=>165-l*9, L=v=>(v-3)**2, curve=[], m=slopeEstimate(w,h), ends=[-1,8].map(v=>[v,L(w)+m*(v-w)]);
  for(let v=-1;v<=7;v+=.1)curve.push([X(v),Y(L(v))]);
  // Keep the straight line inside the plot.
  const clip=([v,l])=>{const y=Math.max(-1.5,Math.min(17,l));return m&&y!==l?[w+(y-L(w))/m,y]:[v,l];};
  return svg(360,190,'Loss curve with a straight line through the chosen point',path([[20,165],[345,165]],'ax')+path(curve,'cv')+path(ends.map(clip).map(([v,l])=>[X(v),Y(l)]),'tr')+'<circle class="now" cx="'+X(w)+'" cy="'+Y(L(w))+'" r="7"/><text x="345" y="184" text-anchor="end">weight w</text><text x="60" y="16">loss</text>');
}
function vectorPlot(q,docs){
  const X=v=>135+v*115, Y=v=>130-v*105, place={'Car maintenance':[11,14,'start'],'Bus schedules':[4,-12,'end'],'Cycling':[0,21,'middle'],'Cooking':[11,4,'start']};
  return svg(385,260,'Query and document vectors on two feature axes',path([[X(-1.1),Y(0)],[X(1.1),Y(0)]],'ax')+path([[X(0),Y(-1.15)],[X(0),Y(1.15)]],'ax')+docs.map(([n,[x,y]])=>{const [dx,dy,anchor]=place[n];return path([[X(0),Y(0)],[X(x),Y(y)]],'ax')+'<circle class="doc" cx="'+X(x)+'" cy="'+Y(y)+'" r="6"/><text x="'+(X(x)+dx)+'" y="'+(Y(y)+dy)+'" text-anchor="'+anchor+'">'+esc(n)+'</text>';}).join('')+path([[X(0),Y(0)],[X(q[0]),Y(q[1])]],'cv')+'<circle class="now" cx="'+X(q[0])+'" cy="'+Y(q[1])+'" r="8"/>')+'<p>The filled dot is your query. Transport runs across and food runs up.</p>';
}
const norm = v => Math.hypot(...v);
const cosine = (a,b) => norm(a)*norm(b) ? a.reduce((s,x,i)=>s+x*b[i],0)/(norm(a)*norm(b)) : NaN;
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
const slopeEstimate = (w,h) => ((w+h-3)**2-(w-3)**2)/h;
// A small seeded generator, so the first roll is the same on every visit and in print.
function rollDice(n,seed){
  const counts=[0,0,0,0,0,0];let a=seed>>>0;
  for(let i=0;i<n;i++){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);counts[Math.floor(((t^(t>>>14))>>>0)/4294967296*6)]++;}
  return counts;
}
const safeNumber = el => {const value=el.valueAsNumber; return Number.isFinite(value)?Math.max(+el.min,Math.min(+el.max,value)):Math.max(0,+el.min);};
function values(lab){
  const result={};
  lab.querySelectorAll('[data-key]').forEach(el=>{
    const k=el.dataset.key;
    result[k]=el.type==='range'||el.type==='number'?safeNumber(el):el.type==='checkbox'?el.checked:el.value;
    const label=lab.querySelector('output[data-value="'+k+'"]');
    if(label)label.textContent=String(result[k]);
  });
  return result;
}
const policies=[
 ['Attendance','Students should attend scheduled classes. Contact the instructor about an absence.'],
 ['Homework','Late homework requires instructor approval. Homework deadlines are posted on the course page.'],
 ['Accessibility','Documented accommodations may permit an extension. Contact the accessibility office for assistance.'],
 ['Lab access','Computer lab access requires a valid student ID. Hours are posted outside the lab.']
];
const tokenize = s => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[];
const ratio=(a,b)=>b?a/b:NaN;
function evaluation(v){
  const p=ratio(v.tp,v.tp+v.fp),r=ratio(v.tp,v.tp+v.fn),f=ratio(2*v.tp,2*v.tp+v.fp+v.fn);
  return {p,r,f,acc:ratio(v.tp+v.tn,v.tp+v.tn+v.fp+v.fn)};
}
function cacheBytes(v){return 2*v.layers*v.heads*v.dim*v.seq*v.batch*Number(v.bytes);}
function sampleDistribution(t,k){
  const logits=[4,2.6,1.7,.8,.2];
  return softmax(logits.map((z,i)=>i<k?z/t:-Infinity));
}
function render(lab,state){
 const v=values(lab), kind=lab.dataset.lab, out=lab.querySelector('.lab-result');let html='';
 switch(kind){
 case 'dot': {
   const scores=[80,70,90],w=[v.a,v.b,v.c],total=dot(scores,w),sum=v.a+v.b+v.c,names=['Homework','Midterm','Final'];
   html=stats([['Dot product',fmt(total)],['Weights add up to',fmt(sum)]])+bars(names.map((n,i)=>[n+': '+scores[i]+' × '+fmt(w[i]),scores[i]*w[i]/90,fmt(scores[i]*w[i])]))+'<p>'+(Math.abs(sum-1)<1e-9?'The weights add up to 1, so the result is a grade out of 100.':'The weights do not add up to 1, so the result is a score, not a grade out of 100. The weights inside a neuron do not need to add up to 1.')+'</p>';break;
 }
 case 'slope': {
   const h=Number(v.h),m=slopeEstimate(v.w,h),exact=2*(v.w-3);
   html=stats([['Loss at w',fmt((v.w-3)**2,4)],['Estimated slope',fmt(m,4)],['Exact slope 2(w−3)',fmt(exact,4)]])+slopePlot(v.w,h)+'<p>'+(exact>0?'The slope is positive, so lowering w lowers the loss.':exact<0?'The slope is negative, so raising w lowers the loss.':'The slope is zero. This is the bottom of the curve.')+'</p>';break;
 }
 case 'dice': {
   const n=Number(v.n),counts=rollDice(n,state.seed);
   html=bars(counts.map((c,i)=>['Face '+(i+1),c/n,percent(c/n)]))+'<p>Largest distance from 16.67%: '+fmt(Math.max(...counts.map(c=>Math.abs(c/n-1/6)))*100)+' percentage points.</p>';break;
 }
 case 'neuron': {
   const z=2*v.a+3*v.b+v.c;html=stats([['Weighted sum',fmt(z)],['ReLU output',fmt(Math.max(0,z))]])+reluPlot(z)+'<p>z = 2 × '+fmt(v.a)+' + 3 × '+fmt(v.b)+' + '+fmt(v.c)+'</p>';break;
 }
 case 'descent': {
   const loss=(state.w-3)**2;html=stats([['Step',state.steps],['Weight',fmt(state.w,5)],['Loss',fmt(loss,6)]])+descentPlot(state.ws)+bars(state.history.slice(-7).map((x,i)=>['Step '+(state.steps-Math.min(state.steps,6)+i),x/Math.max(1,...state.history.slice(-7)),fmt(x,5)]))+'<p>Compare the loss across steps. For this objective, a rate of exactly 1 oscillates without improving, and rates above 1 diverge.</p>';break;
 }
 case 'tokens': {
   const text=v.text, words=tokenize(text), points=Array.from(text);const graphemes=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),x=>x.segment):null;
   html=stats([['Word-like groups',words.length],['Graphemes',graphemes?graphemes.length:'Unavailable'],['Code points',points.length],['UTF-8 bytes',new TextEncoder().encode(text).length]])+'<p>Grapheme clusters (or code points when unsupported):</p>'+pieces((graphemes||points).map(x=>x===' '?'␣':x))+'<p>Actual token counts require the model’s own tokenizer.</p>';break;
 }
 case 'similarity': {
   const docs=[['Car maintenance',[1,.02]],['Bus schedules',[.85,.1]],['Cycling',[.65,-.1]],['Cooking',[.04,1]]],rank=docs.map(([n,x])=>[n,cosine([v.x,v.y],x)]).sort((a,b)=>b[1]-a[1]);
   html=norm([v.x,v.y])?vectorPlot([v.x,v.y],docs)+bars(rank.map(([n,s])=>[n,(s+1)/2,fmt(s,3)]))+'<p>Bars map cosine −1…1 to the available width. Vectors are hand-authored for this demonstration.</p>':'<p>The zero vector has no defined cosine similarity.</p>';break;
 }
 case 'attention': {
   const labels=['The','laptop','stopped','because','its','battery','died'],scores=[.1,v.score,.5,.2,1,2,.1],p=softmax(scores.map((x,i)=>v.mask==='causal'&&i>4?-Infinity:x));
   html=bars(labels.map((x,i)=>[x,p[i],percent(p[i])+(v.mask==='causal'&&i>4?' (masked)':'')]))+'<p>Query position: “its”. Causal attention assigns zero probability to future positions.</p>';break;
 }
 case 'sampling': {
   const p=sampleDistribution(v.t,v.k), words=['library','office','classroom','station','café'];html=bars(words.map((x,i)=>[x,p[i],percent(p[i])]));
   if(state.sample!==undefined)html+='<p>Sampled candidate: <strong>'+esc(words[state.sample])+'</strong></p>';break;
 }
 case 'context': {
   const win=+v.window,total=v.system+v.history+v.docs+v.reply;
   html=stats([['Total allocation',fmt(total,0)], [total<=win?'Remaining':'Over budget',fmt(Math.abs(win-total),0)],['Window used',percent(total/win)]])+bars([['Instructions',v.system/win,fmt(v.system,0)],['History',v.history/win,fmt(v.history,0)],['Documents',v.docs/win,fmt(v.docs,0)],['Output reserve',v.reply/win,fmt(v.reply,0)]])+'<p>'+(total>win?'Over budget: remove context or lower the output reserve.':'This illustrative allocation fits the selected window.')+'</p>';break;
 }
 case 'lora': {
   const full=v.din*v.dout,adapt=v.rank*(Number(v.din)+Number(v.dout));html=stats([['Full matrix',fmt(full,0)],['Adapter parameters',fmt(adapt,0)],['Trainable fraction',percent(adapt/full)]])+bars([['Full matrix',1,fmt(full,0)],['Adapter',adapt/full,fmt(adapt,0)]]);break;
 }
 case 'quant': {
   const b=+v.bits,Q=2**(b-1)-1,q=Math.max(-Q,Math.min(Q,Math.round(v.x*Q))),x=q/Q;
   html=stats([['Raw weights (GB)',fmt(v.n*b/8)],['Integer code',q],['Reconstruction',fmt(x,6)],['Absolute error',fmt(Math.abs(v.x-x),6)]])+bars([['Example magnitude',Math.abs(v.x),fmt(v.x,3)],['Reconstructed magnitude',Math.abs(x),fmt(x,6)]])+'<p>Simple signed integer quantization, including the 16-bit option; FP16 is a floating-point format and behaves differently.</p>';break;
 }
 case 'cache': {
   const bytes=cacheBytes(v);html=stats([['Cache (MiB)',fmt(bytes/2**20)],['Cache (GiB)',fmt(bytes/2**30)],['Bytes',fmt(bytes,0)]])+'<p>2 × '+v.layers+' layers × '+v.seq+' tokens × '+v.heads+' KV heads × '+v.dim+' dimensions × '+v.bytes+' bytes × '+v.batch+' batch</p>';break;
 }
 case 'router': {
   const scores=[.4,3,1.6,2.3,.5,.2,1.2,2.8],chosen=scores.map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s).slice(0,v.k).map(x=>x.i),p=softmax(scores.map((x,i)=>chosen.includes(i)?x:-Infinity));
   html=stats([['Total expert weights','800M'],['Selected weights',v.k*100+'M']])+bars(p.map((x,i)=>['Expert '+(i+1),x,chosen.includes(i)?percent(x):'Not selected']));break;
 }
 case 'retrieval': {
   const query=new Set(tokenize(v.query)), ranked=policies.map(([title,body],i)=>{const terms=new Set(tokenize(title+' '+body));return {title,body,i,score:[...query].filter(x=>terms.has(x)).length};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,v.k);
   html=ranked.length?ranked.map(r=>'<p><strong>'+esc(r.title)+'</strong> — '+r.score+' matching terms<br>'+esc(r.body)+'</p>').join(''):'<p>No matching evidence. A grounded answer should abstain or request clarification.</p>';break;
 }
 case 'agent': {
   const steps=['Read the user question','Retrieve public policy evidence','Check evidence and prepare a cited answer','Return the answer and stop'];
   const count=Math.min(state.steps,v.budget,steps.length);html='<ol>'+steps.map((s,i)=>'<li>'+esc(s)+' — '+(i<count?'Complete':'Pending')+'</li>').join('')+'</ol><p>'+(count===steps.length?'Finished.':count>=v.budget?'Stopped: step budget exhausted.':'Ready for the next step.')+'</p>';break;
 }
 case 'coverage': {
   const n=[v.deadline,v.exception,v.approval].filter(Boolean).length;html=stats([['Required facts present',n+' / 3'],['Illustrative coverage',percent(n/3)]])+bars([['Coverage',n/3,percent(n/3)]])+'<p>This checklist measures inclusion only; independently verify each claim.</p>';break;
 }
 case 'metrics': {
   const m=evaluation(v);html='<table><caption>Confusion matrix</caption><thead><tr><th scope="col">Actual</th><th scope="col">Predicted positive</th><th scope="col">Predicted negative</th></tr></thead><tbody><tr><th scope="row">Positive</th><td>'+v.tp+'</td><td>'+v.fn+'</td></tr><tr><th scope="row">Negative</th><td>'+v.fp+'</td><td>'+v.tn+'</td></tr></tbody></table>'+stats([['Accuracy',percent(m.acc)],['Precision',percent(m.p)],['Recall',percent(m.r)],['F1',percent(m.f)]]);break;
 }
 }
 out.innerHTML=html;
}
function initializeLab(lab){
  const state={seed:1,w:0,steps:0,history:[9],ws:[0]};
  const redraw=()=>render(lab,state);
  lab.addEventListener('input',()=>{delete state.sample;redraw();});
  lab.addEventListener('click',event=>{
    const btn=event.target.closest('button');if(!btn)return;
    if(btn.dataset.text!==undefined)lab.querySelector('textarea').value=btn.dataset.text;
    const action=btn.dataset.action,v=values(lab);
    if(action==='roll')state.seed=Math.floor(Math.random()*4294967296);
    if(action==='reset'){state.w=0;state.steps=0;state.history=[9];state.ws=[0];}
    if(lab.dataset.lab==='descent'&&(action==='step'||action==='run')){
      const n=action==='run'?6:1;for(let i=0;i<n&&state.steps<100;i++){state.w-=v.rate*2*(state.w-3);state.steps++;state.history.push((state.w-3)**2);state.ws.push(state.w);}
    }
    if(lab.dataset.lab==='agent'&&action==='step')state.steps=Math.min(state.steps+1,v.budget,4);
    if(action==='sample'){const p=sampleDistribution(v.t,v.k);let r=Math.random();state.sample=p.findIndex(x=>(r-=x)<0);if(state.sample<0)state.sample=v.k-1;}
    redraw();
  });
  // Show the value that was used when a number is outside the allowed range.
  lab.addEventListener('change',event=>{const el=event.target;if(el.type!=='number')return;const used=safeNumber(el),label=el.closest('label');let note=label.querySelector('.range-note');
    if(String(used)!==el.value){el.value=used;if(!note){note=document.createElement('small');note.className='range-note';label.append(note);}note.textContent='Allowed: '+Number(el.min).toLocaleString('en-US')+' to '+Number(el.max).toLocaleString('en-US');redraw();}else if(note)note.remove();});
  redraw();
  // Announce results once the reader pauses, not on every slider movement.
  const status=lab.querySelector('.lab-status'),out=lab.querySelector('.lab-result');let timer;
  const announce=()=>{clearTimeout(timer);timer=setTimeout(()=>{status.textContent=out.innerText.replace(/\s+/g,' ').slice(0,300);},800);};
  lab.addEventListener('input',announce);lab.addEventListener('click',event=>{if(event.target.closest('button'))announce();});
}
function readStorage(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function writeStorage(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Private browsing may prohibit storage. */}}
function describeLab(lab){
  const parts=[...lab.querySelectorAll('[data-key]')].map(el=>{
    const label=el.closest('label'),name=[...label.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
    return name+': '+(el.type==='checkbox'?(el.checked?'yes':'no'):el.tagName==='SELECT'?el.selectedOptions[0].textContent:el.value);
  });
  lab.querySelector('.lab-values').textContent=parts.join('; ');
}
function initializeCopy(){
  document.querySelectorAll('[data-copy]').forEach(b=>{const label=b.textContent;b.addEventListener('click',async()=>{
    const source=document.getElementById(b.dataset.copy);
    try{await navigator.clipboard.writeText(source.textContent);b.textContent='Copied';}
    catch{const range=document.createRange();range.selectNodeContents(source);const s=getSelection();s.removeAllRanges();s.addRange(range);b.textContent='Selected. Press Ctrl+C';}
    setTimeout(()=>{b.textContent=label;},2500);
  });});
}
function initializePrint(){
  let closed=[];
  window.addEventListener('beforeprint',()=>{document.querySelectorAll('.lab').forEach(describeLab);closed=[...document.querySelectorAll('details.check:not([open]),.code-example:not([open]),.deeper:not([open])')];closed.forEach(d=>d.open=true);});
  window.addEventListener('afterprint',()=>closed.forEach(d=>d.open=false));
  document.querySelectorAll('[data-print]').forEach(b=>b.addEventListener('click',()=>window.print()));
}
function initializeBook(){
  document.querySelectorAll('.lab').forEach(describeLab);
  document.querySelectorAll('.code-example').forEach(d=>d.open=true);
  const wanted=new URLSearchParams(location.search).get('module');
  if(!/^[0-6]$/.test(wanted||''))return;
  document.querySelectorAll('main>:not(#module-'+wanted+'):not(#solutions-'+wanted+')').forEach(x=>x.remove());
  document.title='Understanding AI, module '+wanted;
  document.fonts.ready.then(()=>setTimeout(()=>window.print(),300));
}
function initializeProgress(base){
  const key='understanding-ai-progress-v1',links=[...document.querySelectorAll('.toc [data-lesson]')],all=links.map(a=>a.dataset.lesson);
  const stored=readStorage(key,[]);let done=(Array.isArray(stored)?stored:[]).filter(id=>all.includes(id));
  const box=document.querySelector('[data-complete]'),start=document.getElementById('start'),first=start&&[start.textContent,start.getAttribute('href')];
  function show(){
    document.getElementById('progress').value=done.length;document.getElementById('progress-count').textContent=done.length+' of '+all.length;
    document.querySelectorAll('[data-lesson]').forEach(a=>a.classList.toggle('done',done.includes(a.dataset.lesson)));
    if(box)box.checked=done.includes(box.dataset.complete);
    if(start){const next=links.find(a=>!done.includes(a.dataset.lesson));
      if(done.length&&next){start.textContent='Continue with '+next.querySelector('span').textContent;start.href=next.getAttribute('href');}
      else{start.textContent=first[0];start.setAttribute('href',first[1]);}}
  }
  if(box)box.addEventListener('change',()=>{done=done.filter(id=>id!==box.dataset.complete);if(box.checked)done.push(box.dataset.complete);writeStorage(key,done);show();});
  document.getElementById('reset-progress').addEventListener('click',()=>{if(window.confirm('Clear the lessons you marked as finished?')){done=[];writeStorage(key,done);show();}});
  window.addEventListener('storage',event=>{if(event.key===key){done=readStorage(key,[]);show();}});
  show();
}
const words=s=>s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
function searchGuide(index,query){
  const asked=words(query).split(' ').filter(Boolean);if(!asked.length)return[];
  const has=(text,w)=>(' '+text).includes(' '+w);
  return index.map((entry,i)=>{
    const title=words(entry.t),text=title+' '+words(entry.x);
    if(!asked.every(w=>has(text,w)))return null;
    return {entry,i,score:(asked.every(w=>has(title,w))?4:0)+(title.startsWith(asked.join(' '))?2:0)+((' '+text+' ').includes(' '+asked.join(' ')+' ')?1:0)};
  }).filter(Boolean).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,12).map(x=>x.entry);
}
function initializeSearch(base){
  const input=document.getElementById('search'),list=document.getElementById('results'),toc=document.querySelector('.toc'),status=document.getElementById('search-status');let loading;
  const load=()=>loading||(loading=new Promise((ok,fail)=>{const s=document.createElement('script');s.src=base+'search-index.js';s.onload=()=>ok(window.GUIDE_INDEX);s.onerror=()=>{loading=undefined;fail();};document.head.append(s);}));
  input.addEventListener('focus',()=>load().catch(()=>{}));
  input.addEventListener('input',async()=>{
    const q=input.value;
    if(!words(q)){list.hidden=true;toc.hidden=false;status.textContent='';return;}
    let index;try{index=await load();}catch{status.textContent='Search could not load. Check your connection and try again.';return;}
    if(q!==input.value)return;
    const found=searchGuide(index,q);
    list.innerHTML=found.map(x=>'<li><a href="'+base+x.u+'"><span>'+esc(x.n)+'</span>'+esc(x.t)+'</a></li>').join('');
    list.hidden=false;toc.hidden=true;
    status.textContent=found.length?found.length+(found.length===1?' result':' results'):'Nothing found. Try a shorter or different word.';
  });
}
function initializeMenu(){
  const sidebar=document.getElementById('sidebar'),menu=document.getElementById('menu'),scroller=sidebar.querySelector('nav'),behind=[document.querySelector('.cover'),document.getElementById('main')].filter(Boolean);
  const toCurrent=()=>{const a=scroller.querySelector('[aria-current]');if(a)scroller.scrollTop+=a.getBoundingClientRect().top-scroller.getBoundingClientRect().top-scroller.clientHeight/2;};
  const openMenu=open=>{sidebar.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));menu.textContent=open?'Close':'Contents';behind.forEach(x=>{x.inert=open;});if(open)toCurrent();};
  menu.addEventListener('click',()=>openMenu(!sidebar.classList.contains('open')));
  sidebar.addEventListener('click',event=>{if(event.target.closest('a'))openMenu(false);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&sidebar.classList.contains('open')){openMenu(false);menu.focus();}});
  window.matchMedia('(min-width:60.01rem)').addEventListener('change',event=>{if(event.matches)openMenu(false);});
  toCurrent();
}
function init(){
  document.querySelectorAll('[data-lab]').forEach(initializeLab);
  initializeCopy();initializePrint();
  if(document.body.classList.contains('book')){initializeBook();return;}
  const base=document.body.dataset.base,theme=document.getElementById('theme');let dark=readStorage('understanding-ai-theme',window.matchMedia('(prefers-color-scheme: dark)').matches);
  const setTheme=()=>{document.documentElement.dataset.theme=dark?'dark':'light';theme.setAttribute('aria-pressed',String(dark));theme.textContent=dark?'Light mode':'Dark mode';};
  setTheme();theme.addEventListener('click',()=>{dark=!dark;setTheme();writeStorage('understanding-ai-theme',dark);});
  initializeMenu();initializeProgress(base);initializeSearch(base);
}
if(typeof document!=='undefined')init();
if(typeof module!=='undefined')module.exports={dot,slopeEstimate,rollDice,softmax,cosine,evaluation,cacheBytes,sampleDistribution,tokenize,searchGuide};
