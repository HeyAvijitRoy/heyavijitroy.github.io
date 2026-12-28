'use strict';
// Every calculation uses local, illustrative inputs. No model/API or network calls.
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, digits=2) => Number.isFinite(n) ? n.toLocaleString('en-US',{maximumFractionDigits:digits}) : 'Undefined';
const percent = n => Number.isFinite(n) ? fmt(n*100,2)+'%' : 'Undefined';
const softmax = scores => {
  const m = Math.max(...scores), weights = scores.map(x => Math.exp(x-m)), sum=weights.reduce((a,b)=>a+b,0);
  return weights.map(w=>w/sum);
};
const stats = rows => '<div class="stats">'+rows.map(([label,value])=>'<div class="stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>').join('')+'</div>';
const bars = rows => '<div class="bars">'+rows.map(([label,amount,display])=>'<div><div class="bar-label"><span>'+esc(label)+'</span><strong>'+esc(display)+'</strong></div><div class="track" aria-hidden="true"><div class="bar" style="width:'+Math.max(0,Math.min(100,amount*100))+'%"></div></div></div>').join('')+'</div>';
const pieces = list => '<div class="pieces">'+list.map(x=>'<span class="piece">'+esc(x)+'</span>').join('')+'</div>';
const norm = v => Math.hypot(...v);
const cosine = (a,b) => norm(a)*norm(b) ? a.reduce((s,x,i)=>s+x*b[i],0)/(norm(a)*norm(b)) : NaN;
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
const tokenize = s => s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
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
 case 'neuron': {
   const z=2*v.a+3*v.b+v.c;html=stats([['Weighted sum',fmt(z)],['ReLU output',fmt(Math.max(0,z))]])+'<p>z = 2 × '+fmt(v.a)+' + 3 × '+fmt(v.b)+' + '+fmt(v.c)+'</p>';break;
 }
 case 'descent': {
   const loss=(state.w-3)**2;html=stats([['Step',state.steps],['Weight',fmt(state.w,5)],['Loss',fmt(loss,6)]])+bars(state.history.slice(-7).map((x,i)=>['Step '+(state.steps-Math.min(state.steps,6)+i),x/Math.max(1,...state.history.slice(-7)),fmt(x,5)]))+'<p>Compare the loss across steps. At rates above 1, this particular objective diverges.</p>';break;
 }
 case 'tokens': {
   const text=v.text, words=tokenize(text), points=Array.from(text);const graphemes=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),x=>x.segment):null;
   html=stats([['Word-like groups',words.length],['Graphemes',graphemes?graphemes.length:'Unavailable'],['Code points',points.length],['UTF-8 bytes',new TextEncoder().encode(text).length]])+'<p>Grapheme clusters (or code points when unsupported):</p>'+pieces((graphemes||points).map(x=>x===' '?'␣':x))+'<p>Actual token counts require the model’s own tokenizer.</p>';break;
 }
 case 'similarity': {
   const docs=[['Car maintenance',[1,.02]],['Bus schedules',[.85,.1]],['Cycling',[.65,-.1]],['Cooking',[.04,1]]],rank=docs.map(([n,x])=>[n,cosine([v.x,v.y],x)]).sort((a,b)=>b[1]-a[1]);
   html=norm([v.x,v.y])?bars(rank.map(([n,s])=>[n,(s+1)/2,fmt(s,3)]))+'<p>Bars map cosine −1…1 to the available width. Vectors are hand-authored for this demonstration.</p>':'<p>The zero vector has no defined cosine similarity.</p>';break;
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
  const state={w:0,steps:0,history:[9]};
  const redraw=()=>render(lab,state);
  lab.addEventListener('input',()=>{delete state.sample;redraw();});
  lab.addEventListener('click',event=>{
    const btn=event.target.closest('button');if(!btn)return;
    if(btn.dataset.text!==undefined)lab.querySelector('textarea').value=btn.dataset.text;
    const action=btn.dataset.action,v=values(lab);
    if(action==='reset'){state.w=0;state.steps=0;state.history=[9];}
    if(lab.dataset.lab==='descent'&&(action==='step'||action==='run')){
      const n=action==='run'?6:1;for(let i=0;i<n&&state.steps<100;i++){state.w-=v.rate*2*(state.w-3);state.steps++;state.history.push((state.w-3)**2);}
    }
    if(lab.dataset.lab==='agent'&&action==='step')state.steps=Math.min(state.steps+1,v.budget,4);
    if(action==='sample'){const p=sampleDistribution(v.t,v.k);let r=Math.random();state.sample=p.findIndex(x=>(r-=x)<0);if(state.sample<0)state.sample=v.k-1;}
    redraw();
  });
  redraw();
}
function readStorage(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function writeStorage(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Private browsing may prohibit storage. */}}
function init(){
 document.querySelectorAll('[data-lab]').forEach(initializeLab);
 const theme=document.getElementById('theme');let dark=readStorage('understanding-ai-theme',window.matchMedia('(prefers-color-scheme: dark)').matches);
 function setTheme(){document.documentElement.dataset.theme=dark?'dark':'light';theme.setAttribute('aria-pressed',String(dark));theme.textContent=dark?'Light mode':'Dark mode';}
 setTheme();theme.addEventListener('click',()=>{dark=!dark;setTheme();writeStorage('understanding-ai-theme',dark);});
 document.getElementById('print').addEventListener('click',()=>window.print());
 const checks=[...document.querySelectorAll('[data-complete]')],progress=document.getElementById('progress'),key='understanding-ai-progress-v1',saved=readStorage(key,[]);
 for(const c of checks)c.checked=Array.isArray(saved)&&saved.includes(c.dataset.complete);
 function update(){const ids=checks.filter(c=>c.checked).map(c=>c.dataset.complete);progress.value=ids.length;document.getElementById('progress-count').textContent=ids.length+' of '+checks.length;document.querySelectorAll('.toc a').forEach(a=>a.classList.toggle('done',ids.includes(a.hash.slice(1))));writeStorage(key,ids);}
 checks.forEach(c=>c.addEventListener('change',update));update();
 document.getElementById('reset-progress').addEventListener('click',()=>{if(window.confirm('Clear your local lesson completion history?')){checks.forEach(c=>c.checked=false);update();}});
 if(window.matchMedia('(max-width: 850px)').matches)document.querySelector('.toc-group').open=false;
 const search=document.getElementById('search'),links=[...document.querySelectorAll('.toc li')];
 search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();if(q)document.querySelector('.toc-group').open=true;let n=0;for(const item of links){const a=item.querySelector('a'),article=document.getElementById(a.hash.slice(1));const match=!q||article.textContent.toLowerCase().includes(q);item.hidden=!match;if(match)n++;}document.querySelectorAll('.toc details').forEach(d=>{d.hidden=![...d.querySelectorAll('li')].some(li=>!li.hidden);if(q&&!d.hidden)d.open=true;});document.getElementById('search-status').textContent=q?n+' matching lessons':'';});
 // Open answer explanations when printing, restoring their previous state afterward.
 let closed=[];window.addEventListener('beforeprint',()=>{closed=[...document.querySelectorAll('.check:not([open])')];closed.forEach(d=>d.open=true);});window.addEventListener('afterprint',()=>closed.forEach(d=>d.open=false));
}
if(typeof document!=='undefined')init();
if(typeof module!=='undefined')module.exports={softmax,cosine,evaluation,cacheBytes,sampleDistribution};
