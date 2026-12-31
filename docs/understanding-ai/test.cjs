const assert=require('node:assert/strict');
const {dot,slopeEstimate,rollDice,softmax,cosine,evaluation,cacheBytes,sampleDistribution,tokenize,searchGuide}=require('./labs.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
near(softmax([3,2,1]).reduce((a,b)=>a+b),1);
assert.equal(softmax([1,-Infinity])[1],0);
near(cosine([1,0],[2,0]),1);assert.ok(Number.isNaN(cosine([0,0],[1,0])));
const m=evaluation({tp:30,fp:10,fn:20,tn:40});near(m.acc,.7);near(m.p,.75);near(m.r,.6);near(m.f,2/3);
assert.ok(Number.isNaN(evaluation({tp:0,fp:0,fn:0,tn:0}).f));
assert.equal(cacheBytes({layers:32,heads:8,dim:128,seq:4096,batch:1,bytes:2}),512*2**20);
assert.equal(sampleDistribution(1,1)[0],1);assert.equal(sampleDistribution(1,2)[2],0);
assert.deepEqual(tokenize('আমি ভালো আছি'),['আমি','ভালো','আছি']);
// Module 0 labs
near(dot([80,70,90],[.3,.3,.4]),81);near(slopeEstimate(5,.1),4.1);near(slopeEstimate(3,.01),.01);
for(const n of[10,10000]){const c=rollDice(n,1);assert.equal(c.reduce((a,b)=>a+b),n);assert.deepEqual(c,rollDice(n,1));}
assert.ok(rollDice(10000,1).every(x=>Math.abs(x/10000-1/6)<.02));
// Lesson 1.3: two layers by hand, checked against slopes measured with a small step
const two=(a,b,x=2,t=5)=>(b*a*x-t)**2,eps=1e-6;
assert.ok(Math.abs((two(.5+eps,3)-two(.5,3))/eps+24)<1e-3&&Math.abs((two(.5,3+eps)-two(.5,3))/eps+4)<1e-3);
assert.ok(Math.abs(two(.74,3.04)-.25)<.005);
// Search: hyphens, word starts, title matches first, glossary included.
global.window={};require('./search-index.js');const find=q=>searchGuide(window.GUIDE_INDEX,q).map(x=>x.t);
assert.ok(find('fine tuning').length&&find('self attention').length&&find('bengali').length);
assert.equal(find('attention')[0],'Attention and the Transformer');assert.ok(find('lora').slice(0,3).some(t=>t.startsWith('LoRA')));
assert.ok(find('confabulation').length&&find('zzz').length===0);
console.log('Numerical assertions passed');
