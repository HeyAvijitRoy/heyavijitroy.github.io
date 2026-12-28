from pathlib import Path
from html import escape as e
import json
root=Path(__file__).parent
sources={
'ml':('Google, Machine Learning Crash Course','https://developers.google.com/machine-learning/crash-course'),
'hf':('Hugging Face, LLM Course','https://huggingface.co/learn/llm-course/chapter1/1'),
'transformer':('Vaswani et al. (2017), Attention Is All You Need','https://arxiv.org/abs/1706.03762'),
'lost':('Liu et al. (2023), Lost in the Middle','https://arxiv.org/abs/2307.03172'),
'lora':('Hu et al. (2021), LoRA','https://arxiv.org/abs/2106.09685'),
'qlora':('Dettmers et al. (2023), QLoRA','https://arxiv.org/abs/2305.14314'),
'dpo':('Rafailov et al. (2023), Direct Preference Optimization','https://arxiv.org/abs/2305.18290'),
'distill':('Hinton et al. (2015), Distilling the Knowledge in a Neural Network','https://arxiv.org/abs/1503.02531'),
'moe':('Fedus et al. (2021), Switch Transformers','https://arxiv.org/abs/2101.03961'),
'rag':('Lewis et al. (2020), Retrieval-Augmented Generation','https://arxiv.org/abs/2005.11401'),
'mcp':('Model Context Protocol documentation','https://modelcontextprotocol.io/'),
'owasp':('OWASP GenAI Security Project','https://genai.owasp.org/'),
'risk':('NIST AI 600-1, Generative Artificial Intelligence Profile','https://doi.org/10.6028/NIST.AI.600-1'),
'judge':('Zheng et al. (2023), Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena','https://arxiv.org/abs/2306.05685')}
modules=[]
for line in (root/'lessons.txt').read_text().splitlines():
    if not line: continue
    p=line.split('|')
    if line.startswith('@'):
        modules.append((p[0][1:],p[1],p[2],[]))
    else:
        assert len(p) in (11,12), (p[0],len(p))
        modules[-1][3].append(p)
def link(k):
    name,url=sources[k];return f'<a href="{e(url)}">{e(name)}</a>'
def range_input(label,key,a,b,step,val):
    return f'<label>{e(label)} <input type="range" data-key="{key}" min="{a}" max="{b}" step="{step}" value="{val}"><output data-value="{key}">{val}</output></label>'
def number(label,key,a,b,val):
    return f'<label>{e(label)} <input type="number" data-key="{key}" min="{a}" max="{b}" step="1" value="{val}"></label>'
def select(label,key,options):
    return f'<label>{e(label)} <select data-key="{key}">' + ''.join(f'<option value="{e(str(v))}">{e(t)}</option>' for v,t in options)+'</select></label>'
def textfield(label,key,val):
    return f'<label>{e(label)} <textarea data-key="{key}" rows="3" maxlength="500">{e(val)}</textarea></label>'
L={
'neuron':('A single ReLU neuron','Change weights and observe the preactivation and output. Inputs are fixed at 2 and 3.',range_input('Weight 1','a',-2,2,.1,.5)+range_input('Weight 2','b',-2,2,.1,-.2)+range_input('Bias','c',-2,2,.1,.1)),
'descent':('A one-weight optimization experiment','Adjust the learning rate; step or reset to compare convergence on L(w)=(w−3)².',range_input('Learning rate','rate',.05,1.25,.05,.25)+'<div class="actions"><button data-action="step">One step</button><button data-action="run">Run 6 steps</button><button data-action="reset">Reset</button></div>'),
'tokens':('Text representation explorer','Compare word-like units, Unicode graphemes, code points, and UTF-8 bytes. None is a production-model token count.',textfield('Text (processed in your browser)','text','আমি ভালো আছি — hello world!')+'<div class="actions"><button data-text="Hello, how are you?">English</button><button data-text="আমি ভালো আছি।">Bengali</button><button data-text="total += 1;">Code</button></div>'),
'similarity':('Cosine similarity explorer','Move the query across two illustrative feature dimensions. Rank documents by cosine similarity.',range_input('Transport feature','x',-1,1,.1,1)+range_input('Food feature','y',-1,1,.1,.2)),
'attention':('One attention row','Toggle causal masking and adjust the key score for the laptop. Fixed toy scores, not recorded model weights.',range_input('Laptop key score','score',-2,5,.1,3)+select('Attention mask','mask',[('causal','Causal: only previous and current tokens'),('all','Bidirectional: all positions')])),
'sampling':('A next-token distribution','Change temperature and top-k over fixed illustrative logits. Bars show normalized probabilities.',range_input('Temperature','t',.1,3,.1,1)+range_input('Top-k','k',1,5,1,5)+'<button data-action="sample">Draw one sample</button>'),
'context':('Context budget calculator','Illustrative total-window accounting. Compare against your actual provider’s limits.',select('Window size','window',[(8192,'8,192'),(32768,'32,768'),(131072,'131,072')])+number('System tokens','system',0,100000,512)+number('History tokens','history',0,100000,1800)+number('Documents + question','docs',0,100000,3000)+number('Reserved output','reply',0,100000,2048)),
'lora':('LoRA parameter calculator','Compare one full matrix against a low-rank update; excludes other model components.',select('Matrix input dimension','din',[(4096,'4096'),(2048,'2048'),(8192,'8192')])+select('Matrix output dimension','dout',[(4096,'4096'),(2048,'2048'),(8192,'8192')])+range_input('Rank','rank',1,128,1,8)),
'quant':('Weight storage and quantization','Estimate raw weights, and see one value reconstructed by a signed symmetric toy quantizer with scale 1/Q.',range_input('Parameters (billions)','n',1,70,1,7)+select('Weight bits','bits',[(4,'4-bit'),(8,'8-bit'),(16,'16-bit')])+range_input('Example value','x',-1,1,.01,.37)),
'cache':('KV cache estimator','Raw estimate for equally long sequences; excludes allocation and runtime overhead.',number('Layers','layers',1,128,32)+number('KV heads','heads',1,128,8)+number('Head dimension','dim',1,512,128)+number('Sequence tokens','seq',1,262144,4096)+number('Batch size','batch',1,128,1)+select('Bytes per element','bytes',[(2,'2 (FP16/BF16)'),(1,'1 (8-bit)'),(4,'4 (FP32)')])),
'router':('Sparse expert routing','Fixed router scores for eight equal-size experts; selected experts share normalized weights.',range_input('Selected experts (k)','k',1,8,1,2)),
'retrieval':('Mini document retrieval','Search fictional policies using keyword overlap. This is retrieval only, not an LLM or real syllabus.',textfield('Search question','query','late homework')+range_input('Maximum returned documents','k',1,4,1,2)),
'agent':('Bounded assistant workflow','Step through a deterministic simulation using a fictional course FAQ. Compare the budget with the required steps.',range_input('Step budget','budget',1,6,1,4)+'<div class="actions"><button data-action="step">Next step</button><button data-action="reset">Reset</button></div>'),
'coverage':('Evidence coverage checklist','Select required facts an answer contains. Coverage does not establish truthfulness.', '<fieldset><legend>Which facts does the answer preserve?</legend><label><input type="checkbox" data-key="deadline" checked> Assignments are due Friday</label><label><input type="checkbox" data-key="exception"> Documented accommodations may qualify for extension</label><label><input type="checkbox" data-key="approval"> Extension is not automatic</label></fieldset>'),
'metrics':('Confusion matrix explorer','Change counts. Undefined metrics are explicitly marked when their denominator is zero.', ''.join(number(l,k,0,10000,v) for l,k,v in [('True positive','tp',30),('False positive','fp',10),('False negative','fn',20),('True negative','tn',40)]))
}
def lab(k):
    title,desc,controls=L[k]
    return f'<section class="lab" data-lab="{k}" aria-labelledby="lab-{k}"><p class="eyebrow">Interactive lab</p><h4 id="lab-{k}">{e(title)}</h4><p>{e(desc)}</p><div class="lab-controls">{controls}</div><div class="lab-result" aria-live="polite"><p>Enable JavaScript to explore; the worked example above explains the same idea.</p></div></section>'
n=sum(len(m[3]) for m in modules)
sidebar=''.join(f'<details open><summary>{e(title)}</summary><ul>'+''.join(f'<li><a href="#{p[0]}">{e(p[1])}</a></li>' for p in rows)+'</ul></details>' for _,title,_,rows in modules)
module_cards=''.join(f'<a href="#module-{i}" class="module-card"><span class="module-num">{i.zfill(2)}</span><strong>{e(title)}</strong><span>{e(desc)}</span><small>{len(rows)} lessons</small></a>' for i,title,desc,rows in modules)
def special_figure(id):
    diagrams={
        'neurons':('<div class="neuron-figure"><div><span class="node">x₁ = 2</span><span class="node">x₂ = 3</span><span class="node">bias = 0.1</span></div><div class="connectors"><span>× 0.5 →</span><span>× −0.2 →</span><span>+ 0.1 →</span></div><div class="node">Σ = 0.5</div><span>→</span><div class="node emphasis">ReLU = 0.5</div></div>','A worked neuron: 2 × 0.5 + 3 × −0.2 + 0.1 = 0.5; the ReLU output is 0.5.'),
        'tokenization':('<div class="token-strip"><span>Teach</span><span>ing</span><span> AI</span><span>!</span></div><div class="token-strip token-ids"><span>101</span><span>202</span><span>303</span><span>404</span></div>','Illustrative segmentation of “Teaching AI!” and arbitrary example IDs, not an actual tokenizer vocabulary.'),
        'embeddings':('<div class="vector-map" role="img" aria-label="Illustrative 2D feature space. Car and bus close near right, cooking near top; cycling between car and origin."><span class="point" style="left:87%;bottom:16%">Car</span><span class="point" style="left:72%;bottom:27%">Bus</span><span class="point" style="left:53%;bottom:12%">Bike</span><span class="point" style="left:16%;bottom:78%">Food</span><span class="axis-x">Transport feature →</span><span class="axis-y">Food feature ↑</span></div>','Illustrative two-dimensional feature space; real embedding spaces have learned, often uninterpretable dimensions. Distance and similarity depend on the metric.'),
        'attention':('<div class="matrix-wrap"><table class="attention-matrix"><caption>Causal attention mask (allowed = ●)</caption><thead><tr><th scope="col">Query / key</th>'+''.join(f'<th scope="col">{j}</th>' for j in range(1,6))+'</tr></thead><tbody>'+''.join(f'<tr><th scope="row">{i}</th>'+''.join(f'<td class="{ "allowed" if j<=i else "blocked"}">{ "●" if j<=i else "×"}</td>' for j in range(1,6))+'</tr>' for i in range(1,6))+'</tbody></table></div>','A causal mask permits each query position to attend only to itself and preceding positions, never future keys.'),
        'context':('<div class="context-strip"><span style="flex:1">System<br>512</span><span style="flex:3">History<br>1,800</span><span style="flex:5">Documents<br>3,000</span><span style="flex:3.4">Output<br>2,048</span><span style="flex:1.4">Free<br>832</span></div>','Example: 8,192-token total window with 7,360 allocated and 832 remaining. Segment widths are approximate.'),
        'quantization':('<div class="storage-example"><div><strong>16-bit</strong><div class="track"><div class="bar" style="width:100%"></div></div><span>14 GB</span></div><div><strong>8-bit</strong><div class="track"><div class="bar" style="width:50%"></div></div><span>7 GB</span></div><div><strong>4-bit</strong><div class="track"><div class="bar" style="width:25%"></div></div><span>3.5 GB</span></div></div>','Raw storage for 7 billion weights, decimal GB. Lower precision cuts raw storage, not necessarily peak runtime memory.'),
        'moe':('<div class="expert-figure"><span class="node">Router</span><span>→</span><div class="experts">'+''.join(f'<span class="node {"emphasis" if i in (2,5) else ""}">Expert {i} {"selected" if i in (2,5) else "skipped"}</span>' for i in range(1,7))+'</div><span>→</span><span class="node">Combine</span></div>','Top-2 routing example: experts 2 and 5 are used; all experts remain part of the model.'),
        'hallucinations':('<div class="compare"><div><strong>Evidence</strong><p>Due Friday; accommodations may allow an extension.</p></div><div class="warn"><strong>Contradiction</strong><p>Due Monday.</p></div><div class="warn"><strong>Omission</strong><p>Due Friday. <em>Exception missing.</em></p></div></div>','A wrong date contradicts the evidence; leaving out the exception can be an omission even when the date is correct.')
    }
    if id not in diagrams:return ''
    markup,caption=diagrams[id]
    return f'<figure class="concept detailed">{markup}<figcaption>{e(caption)}</figcaption></figure>'
code_examples={
 'training': ("Implement the update in Python", """w = 0.0
eta = 0.25
for step in range(6):
    grad = 2 * (w - 3)
    w -= eta * grad
    print(step + 1, w, (w - 3)**2)""","Change eta to 1.1 and explain the larger loss."),
 'embeddings': ("Compute cosine similarity", """from math import sqrt
a = [1.0, 0.2]
b = [0.85, 0.1]
dot = sum(x*y for x, y in zip(a, b))
norm = lambda v: sqrt(sum(x*x for x in v))
if norm(a) and norm(b):
    print(dot / (norm(a)*norm(b)))""","Multiply b by 10 and predict the result before running."),
 'generation': ("Calculate a stable softmax", """from math import exp
logits = [3, 2, 1]
temperature = 0.5
scores = [z/temperature for z in logits]
offset = max(scores)
weights = [exp(z-offset) for z in scores]
print([w/sum(weights) for w in weights])""","Why subtract the maximum? Try unusually large logits."),
 'rag': ("Build a tiny lexical baseline", """documents = ["late homework requires approval",
             "lab access requires student ID",
             "homework is due Friday"]
query = set("late homework".lower().split())
scores = [len(query & set(d.lower().split()))
          for d in documents]
ranked = sorted(zip(scores, documents),
                key=lambda pair: pair[0], reverse=True)
print([d for s, d in ranked if s > 0])""","Try synonyms that share no words. Which retrieval failure do you observe?"),
 'evaluation': ("Compute classification metrics", """tp, fp, fn, tn = 30, 10, 20, 40
def divide_or_none(a, b):
    return a/b if b else None
print("Precision:", divide_or_none(tp, tp+fp))
print("Recall:", divide_or_none(tp, tp+fn))
print("F1:", divide_or_none(2*tp, 2*tp+fp+fn))
print("Accuracy:",
      divide_or_none(tp+tn, tp+tn+fp+fn))""","Change all predicted positives to zero. Which scores are undefined?")
}
def code_example(id):
    if id not in code_examples:return ''
    title,code,challenge=code_examples[id]
    return f'<details class="code-example"><summary>{e(title)} (optional Python exercise)</summary><pre><code>{e(code)}</code></pre><p>{e(challenge)}</p></details>'
body=[]
for i,title,desc,rows in modules:
    body.append(f'<section class="module" id="module-{i}"><header class="module-header"><p class="eyebrow">Module {i}</p><h2>{e(title)}</h2><p>{e(desc)}</p></header>')
    for p in rows:
        id,title,objective,idea,depth,example,myth,q,a,diagram,source,*labs=p
        nodes=''.join(f'<li>{e(s.strip())}</li>' for s in diagram.split(' / '))
        extra= ' · '+link('qlora') if id=='lora' else ''
        body.append(f'''<article id="{id}" class="lesson" data-title="{e(title)}">
<header><h3>{e(title)}</h3><p class="objective"><strong>Learning objective:</strong> {e(objective)}</p></header>
<figure class="concept"><ol class="flow">{nodes}</ol><figcaption>Conceptual view of {e(title.lower())}. Read from left to right; the labels describe the stages.</figcaption></figure>
{special_figure(id)}<h4>The concept</h4><p>{e(idea)}</p><h4>Under the hood</h4><p>{e(depth)}</p>
<h4>Worked example</h4><p>{e(example)}</p>
{lab(labs[0]) if labs else ''}{code_example(id)}
<aside class="note"><strong>Common misconception</strong><p>{e(myth)}</p></aside>
<details class="check"><summary>Knowledge check: {e(q)}</summary><p><strong>Answer:</strong> {e(a)}</p></details>
<p class="references"><strong>Further reading:</strong> {link(source)}{extra}</p>
<label class="complete"><input type="checkbox" data-complete="{id}"> Mark lesson complete</label>
</article>''')
    body.append('</section>')
meta={"@context":"https://schema.org","@type":"LearningResource","name":"Understanding AI: From Fundamentals to Intelligent Systems","url":"https://avijitroy.com/docs/understanding-ai/","description":"An interactive, self-paced guide to machine learning, LLMs, AI engineering, security and evaluation.","author":{"@type":"Person","name":"Avijit Roy","url":"https://avijitroy.com/"},"inLanguage":"en","isAccessibleForFree":True,"learningResourceType":["Guide","Interactive learning resource"],"educationalLevel":["Undergraduate","Graduate introductory"],"dateModified":"2026-12-28","license":"https://creativecommons.org/licenses/by/4.0/"}
html=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Understanding AI | Avijit Roy</title><meta name="description" content="{e(meta['description'])}">
<link rel="canonical" href="{meta['url']}"><meta property="og:title" content="Understanding AI | Avijit Roy"><meta property="og:description" content="{e(meta['description'])}"><meta property="og:url" content="{meta['url']}"><meta property="og:type" content="website">
<link rel="icon" href="../../assets/favicons/favicon.ico"><link rel="stylesheet" href="style.css"><script src="labs.js" defer></script>
<script type="application/ld+json">{json.dumps(meta)}</script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="top"><div class="top-inner"><a class="brand" href="../../">Avijit <strong>Roy</strong></a><nav aria-label="Site"><a href="../../teaching/">Teaching</a><a href="#curriculum">Contents</a><a href="#educators">For educators</a></nav><button id="theme" type="button" aria-pressed="false">Dark mode</button></div></header>
<div class="layout"><aside class="sidebar"><nav aria-label="Lesson navigation"><a class="toc-home" href="#main">Understanding AI</a><label for="search">Find a lesson</label><input id="search" type="search" placeholder="e.g. attention" autocomplete="off"><p id="search-status" role="status"></p><details class="toc-group" open><summary>Browse all chapters</summary><div class="toc">{sidebar}</div></details></nav><div class="progress"><label for="progress">Your progress <span id="progress-count">0 of {n}</span></label><progress id="progress" value="0" max="{n}"></progress><button id="reset-progress" type="button">Reset progress</button></div></aside>
<main id="main"><header class="hero"><p class="eyebrow">Open learning · Computer science</p><h1>Understanding <em>AI.</em></h1><p class="subtitle">From fundamentals to intelligent systems</p><p>Learn how modern AI works, how to build applications around it, and how to test their reliability. A practical, vendor-neutral guide for students and curious developers.</p><div class="hero-meta"><span>{n} lessons</span><span>{len(L)} interactive labs</span><span>6 modules</span><span>No account or API key</span></div><a class="primary" href="#module-1">Start learning</a><a class="secondary" href="#curriculum">Browse chapters</a><div class="hero-graphic" aria-label="Learning path: data, models, systems, evidence"><div><span>01</span>Data<small>Learn from examples</small></div><div><span>02</span>Models<small>Represent &amp; predict</small></div><div><span>03</span>Systems<small>Retrieve &amp; act</small></div><div><span>04</span>Evidence<small>Measure &amp; verify</small></div></div></header>
<section id="curriculum" class="intro"><h2>Curriculum</h2><p>Start in order if you are new to machine learning. Each chapter includes a worked example, misconception, self-check and further reading. Programming experience helps but is not required for the browser labs.</p><div class="module-grid">{module_cards}</div></section>
<div id="lessons">{''.join(body)}</div>
<section id="educators" class="intro"><h2>For students and educators</h2><p>Use individual chapter links in a course syllabus or print sections for offline reading. All interactive labs use illustrative data and local computations; none sends your input to an AI provider or stores it on a server. Completion status is stored only in your browser when storage is available.</p><h3>Suggested teaching plan</h3><ol><li>Week 1: Foundations and datasets; use the neuron and gradient descent labs.</li><li>Week 2: Tokenization, embeddings, attention and sampling; compare representation and prediction.</li><li>Week 3: Adaptation and efficient inference; compare adapter size, quantization and cache memory.</li><li>Week 4: RAG and tool boundaries; design a fictional question-answering application.</li><li>Week 5: Evaluate omissions, security and metrics; submit a small reproducible experiment.</li></ol><h3>Capstone</h3><p>Design a fictional campus FAQ assistant with four public policy documents. Define an evidence retrieval baseline, test ten held-out questions (including missing evidence and conflicting documents), record retrieval success and answer completeness, and write a short error analysis. Do not use private student records.</p><h3>Accessibility and reuse</h3><p>All lessons and answer explanations are readable without JavaScript. Diagrams have text equivalents, controls have labels, and the page includes print styles. Original educational text and diagrams are licensed under <a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. The accompanying JavaScript and generator code are licensed under <a href="LICENSE-CODE.txt">MIT</a>. Linked external resources retain their own terms.</p><p><button type="button" id="print">Print / save as PDF</button> <a href="https://github.com/HeyAvijitRoy/heyavijitroy.github.io">Source repository</a></p><p class="citation"><strong>Suggested citation:</strong> Roy, A. (2026). Understanding AI: From fundamentals to intelligent systems. Version 1.0. https://avijitroy.com/docs/understanding-ai/</p></section>
<footer><a href="../../teaching/">Return to Teaching</a><span>Version 1.0 · December 2026 · <a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></span><a href="#main">Back to top</a></footer></main></div></body></html>'''
(root/'index.html').write_text(html)
print(n,'lessons',len(L),'labs',len(html),'bytes-ish')
