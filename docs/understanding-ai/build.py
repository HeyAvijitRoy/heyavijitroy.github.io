"""Build every page of the guide from lessons.txt, figures.py, glossary.txt and sources.json.

Run: python build.py, then python build_pdf.py for the PDF.
"""
from pathlib import Path
from html import escape as e
import json
import re

from figures import FIGURES

root = Path(__file__).parent
# Lessons in the self-study layout also have entries in extras.txt, exercises.txt and boxes.txt.
def table(name, fields):
    rows = [l.split('|') for l in (root / name).read_text(encoding='utf-8').splitlines() if l]
    for x in rows:
        assert len(x) == fields, (name, x[0], len(x))
    return rows


sources = json.loads((root / 'sources.json').read_text(encoding='utf-8'))

# The guide in one sentence: each phrase is the highlighted opener of a module.
PHRASES = {
    '1': 'A model learns patterns from examples,',
    '2': 'reads and writes language as tokens,',
    '3': 'is adapted to the task at hand,',
    '4': 'runs within limits of memory and time,',
    '5': 'works with sources and tools,',
    '6': 'and has to be tested before it is trusted.',
}
# Shown at the end of each lesson: why the next one follows.
BRIDGES = {
    'vectors': 'You can now read a formula and work it out. Next, see how a whole list of numbers can be handled at once.',
    'slope': 'A dot product turns two lists into one number. The next idea is how that number changes when you move one of the inputs.',
    'probability': 'Slope describes change. Models also have to describe uncertainty, and that needs probability.',
    'python': 'That is all the math you need to begin. If you want to run the short programs in this book, one more lesson helps. Otherwise, go straight to Module 1.',
    'ai-ml': 'You have the tools. Now meet the ideas they are for, starting with what the words AI and machine learning mean.',
    'neurons': 'You have seen that a model learns parameters. Next, look at what those parameters do inside a network.',
    'training': 'A neuron is only as useful as its weights. The next question is how training finds good ones.',
    'generalization': 'Training can lower the loss on examples the model has seen. Now check whether that carries over to examples it has not.',
    'tokenization': 'The same ideas of parameters, loss and held-out data apply to language models. First, text has to become numbers.',
    'embeddings': 'A token ID is only an index. Embeddings turn it into a vector that can carry meaning.',
    'attention': 'One vector per token is not enough, because meaning depends on the surrounding words. Attention mixes in that context.',
    'generation': 'Attention layers produce a representation of the text so far. Next, see how that becomes the next token.',
    'context': 'Each generated token joins the input for the one after it. That input has a size limit.',
    'pretraining': 'You now have the whole path from text to output. Next, see where the weights along that path come from.',
    'lora': 'Fine-tuning every weight of a large model is expensive. LoRA trains far fewer.',
    'preferences': 'Example answers show a model what to write. Preferences and rewards tell it which answer is better.',
    'distillation': 'So far the training signal has come from data, people and automatic checks. It can also come from another model.',
    'quantization': 'Distillation makes a smaller model. Quantization keeps the model and stores each weight in fewer bits.',
    'kv-cache': 'Weights are only part of the memory bill. Generating text needs a cache that grows with every token.',
    'moe': 'Caching avoids repeated work. Mixture of experts avoids some of the work altogether.',
    'prompting': 'You know what a model can do and what it costs to run. Now build something with it, starting with its input.',
    'rag': 'Good instructions cannot supply facts the model does not have. Retrieval can.',
    'tools': 'Retrieval lets a system look things up. Tools let it act, so your code needs to control what is allowed.',
    'agents': 'One tool call is a single step. An agent decides which step comes next.',
    'hallucinations': 'An agent can finish every step and still be wrong. The last module is about finding out.',
    'security': 'Some wrong answers are accidents. Others are caused by someone who wants them.',
    'evaluation': 'You have seen what can go wrong. Now measure how often it does.',
    'fairness': 'One score can look good while the system fails a whole group of people. Next, look behind the average.',
    'research': 'A metric is one number from one test. A careful experiment tells you whether to believe it.',
}
AUTHOR_ROLES = [('Substitute Lecturer', 'Dept. of Mathematics & Computer Science', 'John Jay College of Criminal Justice, CUNY'),
                ('Data Analyst', 'CUNY International Students & Scholar Services', 'The City University of New York (CUNY)'),
                ('Adjunct Assistant Professor', 'Division of Computer Science, Mathematics and Science', "St. John's University")]

modules = []
for line in (root / 'lessons.txt').read_text(encoding='utf-8').splitlines():
    if not line:
        continue
    p = line.split('|')
    if line.startswith('@'):
        modules.append((p[0][1:], p[1], p[2], []))
    else:
        assert len(p) in (11, 12), (p[0], len(p))
        modules[-1][3].append(p)

# References are numbered in alphabetical order. The numbers appear in print and in the book.
ref_order = sorted(sources, key=lambda k: (sources[k].get('cite', sources[k]['authors']).lower(), str(sources[k].get('year', '')), sources[k]['title']))
ref_number = {k: i for i, k in enumerate(ref_order, 1)}
used = {}  # source key -> lesson ids that link to it


def ext(url, label):
    return f'<a class="ext" href="{e(url)}" rel="noopener">{label}</a>'


def bengali(html):
    """Tag Bengali text so screen readers switch voice."""
    return re.sub(r'(?<![\u0980-\u09ff"])([\u0980-\u09ff]+(?:\s[\u0980-\u09ff]+)*)', r'<span lang="bn">\1</span>', html)


def rich(text, lesson=None):
    """Escape text, then apply `code`, [label](source-key) and ' // ' paragraph breaks."""
    def cite(m):
        key = m.group(2)
        if lesson:
            used.setdefault(key, [])
            if lesson not in used[key]:
                used[key].append(lesson)
        return ext(sources[key]['url'], m.group(1)) + f'<a class="ref-num" href="#ref-{key}">[{ref_number[key]}]</a>'
    out = e(text)
    out = re.sub(r'`([^`]+)`', r'<code>\1</code>', out)
    out = re.sub(r'\{([\w-]+)\}', lambda m: f'<a href="LESSON:{m.group(1)}">lesson {number_of[m.group(1)]}</a>', out)
    return bengali(re.sub(r'\[([^\]]+)\]\(([\w-]+)\)', cite, out))


def link_lessons(html, site):
    """Point {lesson-id} links at a page, or at an anchor inside the book."""
    return re.sub(r'LESSON:([\w-]+)', lambda m: site.lesson(m.group(1)), html)


def paras(text, lesson=None):
    return ''.join(f'<p>{rich(t.strip(), lesson)}</p>' for t in text.split(' // '))


def range_input(label,key,a,b,step,val):
    return f'<label>{e(label)} <input type="range" data-key="{key}" min="{a}" max="{b}" step="{step}" value="{val}"><output data-value="{key}">{val}</output></label>'
def number(label,key,a,b,val):
    return f'<label>{e(label)} <input type="number" data-key="{key}" min="{a}" max="{b}" step="1" value="{val}"></label>'
def select(label,key,options):
    return f'<label>{e(label)} <select data-key="{key}">' + ''.join(f'<option value="{e(str(v))}">{e(t)}</option>' for v,t in options)+'</select></label>'
def textfield(label,key,val):
    return f'<label>{e(label)} <textarea data-key="{key}" rows="3" maxlength="500">{e(val)}</textarea></label>'
L={
'dot':('A weighted course grade','Your scores are homework 80, midterm 70 and final 90. Change how much each one counts and watch the dot product.',range_input('Homework weight','a',0,1,.1,.3)+range_input('Midterm weight','b',0,1,.1,.3)+range_input('Final weight','c',0,1,.1,.4)),
'slope':('Slope at one point','Pick a point on the curve L(w)=(w−3)², then make the step smaller. The estimate gets closer to the exact slope.',range_input('Weight w','w',-1,7,.5,5)+select('Step size h','h',[('1','1'),('0.1','0.1'),('0.01','0.01')])),
'dice':('Roll a fair die','Roll a few times, then many times. Watch the shares move toward 1/6, which is about 16.67%.',select('Number of rolls','n',[(10,'10'),(100,'100'),(1000,'1,000'),(10000,'10,000')])+'<div class="actions"><button data-action="roll">Roll again</button></div>'),
'neuron':('A single ReLU neuron','Change weights and observe the preactivation and output. Inputs are fixed at 2 and 3.',range_input('Weight 1','a',-2,2,.1,.5)+range_input('Weight 2','b',-2,2,.1,-.2)+range_input('Bias','c',-2,2,.1,.1)),
'descent':('A one-weight optimization experiment','Adjust the learning rate; step or reset to compare convergence on L(w)=(w−3)².',range_input('Learning rate','rate',.05,1.25,.05,.25)+'<div class="actions"><button data-action="step">One step</button><button data-action="run">Run 6 steps</button><button data-action="reset">Reset</button></div>'),
'tokens':('Text representation explorer','Compare word-like units, Unicode graphemes, code points, and UTF-8 bytes. None is a production-model token count.',textfield('Text (processed in your browser)','text','আমি ভালো আছি — hello world!')+'<div class="actions"><button data-text="Hello, how are you?">English</button><button data-text="আমি ভালো আছি।">Bengali</button><button data-text="total += 1;">Code</button></div>'),
'similarity':('Cosine similarity explorer','Move the query across two illustrative feature dimensions. Rank documents by cosine similarity.',range_input('Transport feature','x',-1,1,.1,1)+range_input('Food feature','y',-1,1,.1,.2)),
'attention':('One attention row','Toggle causal masking and adjust the key score for the laptop. Fixed toy scores, not recorded model weights.',range_input('Laptop key score','score',-2,5,.1,3)+select('Attention mask','mask',[('causal','Causal: only previous and current tokens'),('all','Bidirectional: all positions')])),
'sampling':('A next-token distribution','Change temperature and top-k over fixed illustrative logits. Bars show normalized probabilities.',range_input('Temperature','t',.1,3,.1,1)+range_input('Top-k','k',1,5,1,5)+'<button data-action="sample">Draw one sample</button>'),
'context':('Context budget calculator','Illustrative total-window accounting. Compare against your actual provider’s limits.',select('Window size','window',[(8192,'8,192'),(32768,'32,768'),(131072,'131,072'),(1000000,'1,000,000')])+number('System tokens','system',0,100000,512)+number('History tokens','history',0,100000,1800)+number('Documents + question','docs',0,100000,3000)+number('Reserved output','reply',0,100000,2048)),
'lora':('LoRA parameter calculator','Compare one full matrix against a low-rank update; excludes other model components.',select('Matrix input dimension','din',[(4096,'4096'),(2048,'2048'),(8192,'8192')])+select('Matrix output dimension','dout',[(4096,'4096'),(2048,'2048'),(8192,'8192')])+range_input('Rank','rank',1,128,1,8)),
'quant':('Weight storage and quantization','Estimate raw weights, and see one value reconstructed by a signed symmetric toy quantizer with scale 1/Q.',range_input('Parameters (billions)','n',1,70,1,7)+select('Weight bits','bits',[(4,'4-bit'),(8,'8-bit'),(16,'16-bit')])+range_input('Example value','x',-1,1,.01,.37)),
'cache':('KV cache estimator','Raw estimate for equally long sequences; excludes allocation and runtime overhead.',number('Layers','layers',1,128,32)+number('KV heads','heads',1,128,8)+number('Head dimension','dim',1,512,128)+number('Sequence tokens','seq',1,262144,4096)+number('Batch size','batch',1,128,1)+select('Bytes per element','bytes',[(2,'2 (FP16/BF16)'),(1,'1 (8-bit)'),(4,'4 (FP32)')])),
'router':('Sparse expert routing','Fixed router scores for eight equal-size experts; selected experts share normalized weights.',range_input('Selected experts (k)','k',1,8,1,2)),
'retrieval':('Mini document retrieval','Search fictional policies using keyword overlap. This is retrieval only, not an LLM or real syllabus.',textfield('Search question','query','late homework')+range_input('Maximum returned documents','k',1,4,1,2)),
'agent':('Bounded assistant workflow','Step through a deterministic simulation using a fictional course FAQ. Compare the budget with the required steps.',range_input('Step budget','budget',1,6,1,4)+'<div class="actions"><button data-action="step">Next step</button><button data-action="reset">Reset</button></div>'),
'coverage':('Evidence coverage checklist','Select required facts an answer contains. Coverage does not establish truthfulness.', '<fieldset><legend>Which facts does the answer preserve?</legend><label><input type="checkbox" data-key="deadline" checked> Assignments are due Friday</label><label><input type="checkbox" data-key="exception"> Documented accommodations may qualify for extension</label><label><input type="checkbox" data-key="approval"> Extension is not automatic</label></fieldset>'),
'metrics':('Confusion matrix explorer','Change counts. Undefined metrics are explicitly marked when their denominator is zero.', ''.join(number(l,k,0,10000,v) for l,k,v in [('True positive','tp',30),('False positive','fp',10),('False negative','fn',20),('True negative','tn',40)]))
}
def figure(lesson, wide):
    out = ''
    figs = FIGURES.get(lesson, [])
    for i, (markup, caption, is_wide) in enumerate(figs):
        if is_wide != wide:
            continue
        num = number_of[lesson] + ('abc'[i] if len(figs) > 1 else '')
        if lesson == 'training' and i == 0:
            out += '<span id="fig-1-3"></span>'  # Figure 1.3 of version 1.0, kept so that old links work
        out += f'<figure class="concept" id="fig-{num.replace(".", "-")}">{bengali(markup)}<figcaption><strong><a class="permalink" href="#fig-{num.replace(".", "-")}" aria-label="Link to Figure {num}">Figure {num}</a>.</strong> {rich(caption, lesson)}</figcaption></figure>'
    return out


code_examples={
 'python': ("Your first program", """scores = [80, 70, 90]
weights = [0.3, 0.3, 0.4]
total = 0
for s, w in zip(scores, weights):
    total += s * w       # add one product
    print("so far:", round(total, 2))
print("grade:", round(total, 2))""","Change the weights to 0.2, 0.3 and 0.5. Work out the new grade on paper before you run it."),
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
      divide_or_none(tp+tn, tp+tn+fp+fn))""","Set tp and fp to 0, so the system never predicts positive. Which score is undefined? Why does this count-based F1 return 0 when 2PR/(P+R) cannot be computed?")
}
EXERCISE_FILES = {'python': 'first_program.py', 'training': 'gradient_descent.py', 'embeddings': 'cosine_similarity.py', 'generation': 'softmax.py', 'rag': 'keyword_retrieval.py', 'evaluation': 'classification_metrics.py'}


def code_example(id):
    if id not in code_examples:return ''
    title,code,challenge=code_examples[id]
    return f'<details class="code-example"><summary>{e(title)} (optional Python exercise)</summary><pre tabindex="0"><code>{e(code)}</code></pre><p>{e(challenge)}</p><p class="get-code"><a href="{URL}exercises/{EXERCISE_FILES[id]}">Download {EXERCISE_FILES[id]}</a></p></details>'


# Lesson id: (address, search title, search description)
PAGES = {
    'formulas': ('how-to-read-a-formula', 'How to Read a Math Formula: A Beginner’s Guide for AI', 'Learn to read subscripts, powers, the sum symbol and f(x), then work out a formula with real numbers. Includes exercises with solutions.'),
    'vectors': ('vectors-and-dot-products', 'Vectors and Dot Products Explained for Beginners', 'What a vector is and how a dot product works, using a course grade as the example. Try the lab, then practice with solved exercises.'),
    'slope': ('slope-and-gradients', 'Slope, Derivatives and Gradients Without the Fear', 'Understand slope as a rate of change, estimate it with a small step, and see what a gradient is. No calculus course needed.'),
    'probability': ('probability-basics', 'Probability Basics for Machine Learning', 'Learn probability, averages and conditional probability with a spam filter example, and see why small samples mislead.'),
    'python': ('python-basics-for-ai', 'Just Enough Python to Start Learning AI', 'Variables, lists, loops and functions: the small part of Python that the exercises in this book use. Optional, with solved exercises.'),
    'ai-ml': ('ai-vs-machine-learning', 'AI vs Machine Learning vs Deep Learning, Explained', 'What is the difference between AI, machine learning, deep learning and LLMs? A plain explanation with a diagram, a worked example and a self-check.'),
    'neurons': ('neural-networks', 'Neural Networks Explained: Weights, Bias and ReLU', 'See how a neuron turns inputs, weights and a bias into an output. Work through the numbers, then change the weights in a browser lab.'),
    'training': ('gradient-descent', 'Gradient Descent and Backpropagation, Step by Step', 'Learn how loss, gradients and the learning rate train a model. Watch gradient descent converge or diverge in an interactive lab.'),
    'generalization': ('overfitting-and-data-splits', 'Overfitting and Train, Validation and Test Splits', 'Learn why models overfit, how to split data fairly and how data leakage ruins results, with a clear example and diagram.'),
    'tokenization': ('tokenization', 'Tokenization in LLMs: How Text Becomes Tokens', 'What is a token? See real token IDs, how BPE works and measured token counts showing why Bengali and Hindi can cost more than English.'),
    'embeddings': ('embeddings', 'Embeddings and Cosine Similarity, Explained', 'Learn what embeddings are and how cosine similarity ranks meaning. Follow a worked calculation and move vectors in a browser lab.'),
    'attention': ('attention-and-transformers', 'Attention and Transformers Explained Simply', 'How self-attention works in a Transformer: queries, keys, values, softmax and causal masking, with a diagram and an interactive lab.'),
    'generation': ('next-token-prediction', 'How LLMs Generate Text: Temperature, Top-k, Top-p', 'See how a language model picks the next token. Learn logits, softmax, temperature, top-k, top-p and reasoning models with a sampling lab.'),
    'context': ('context-window', 'What Is a Context Window? LLM Limits Explained', 'Learn what a context window holds, why long inputs still lose facts, and how to budget tokens with an interactive calculator.'),
    'pretraining': ('pretraining-and-fine-tuning', 'Pretraining vs Fine-Tuning: How LLMs Are Trained', 'What pretraining and supervised fine-tuning each do, how loss masking works, and when to use retrieval instead of fine-tuning.'),
    'lora': ('lora-and-qlora', 'LoRA and QLoRA Explained, with a Parameter Calculator', 'How LoRA fine-tunes a large model by training two small matrices. Work through the parameter count and try different ranks.'),
    'preferences': ('rlhf-dpo-and-grpo', 'RLHF, DPO and GRPO: How LLMs Learn Preferences', 'How human preferences and verifiable rewards shape language models. Compare RLHF, DPO, RLVR and GRPO, and learn what reward hacking is.'),
    'distillation': ('knowledge-distillation', 'Knowledge Distillation: Teacher and Student Models', 'How a smaller model learns from a larger one using soft labels or generated text, and what can be lost along the way.'),
    'quantization': ('quantization', 'LLM Quantization Explained: 16-bit, 8-bit and 4-bit', 'How quantization shrinks a model, what it costs in accuracy, and how much memory the weights need. Includes an interactive calculator.'),
    'kv-cache': ('kv-cache', 'KV Cache Explained, with a Memory Calculator', 'Why LLM inference uses a key-value cache, how prefill differs from decoding, and how to estimate cache memory with a calculator.'),
    'moe': ('mixture-of-experts', 'Mixture of Experts (MoE) Explained', 'How sparse MoE models route each token to a few experts, and why total parameters differ from active compute. Includes a routing lab.'),
    'prompting': ('prompt-and-context-engineering', 'Prompt Engineering and Context Engineering Basics', 'How to write prompts you can test, separate instructions from data, and validate structured JSON output from a language model.'),
    'rag': ('retrieval-augmented-generation', 'Retrieval-Augmented Generation (RAG) Explained', 'How RAG finds evidence and gives it to a language model, where it fails, and how to debug it. Try a small retrieval lab.'),
    'tools': ('tool-calling', 'LLM Tool Calling and Function Calling Explained', 'How a language model requests a tool, and why your application must validate, authorize and confirm every action.'),
    'agents': ('ai-agents-and-mcp', 'AI Agents, Workflows and MCP Explained', 'What an AI agent is, when a fixed workflow is better, and how the Model Context Protocol (MCP) and A2A connect systems.'),
    'hallucinations': ('ai-hallucinations', 'AI Hallucinations, Omissions and Grounding', 'What AI hallucinations are, how omissions differ, and how to check whether an answer is supported by its evidence.'),
    'security': ('prompt-injection-and-ai-security', 'Prompt Injection, Data Poisoning and AI Security', 'How prompt injection works, why RAG and agents widen the risk, and which defenses hold up. Covers OWASP, NIST and the EU AI Act.'),
    'evaluation': ('llm-evaluation-and-metrics', 'LLM Evaluation: Precision, Recall, F1 and Judges', 'Calculate precision, recall, F1 and accuracy from a confusion matrix, and learn when an LLM judge can be trusted.'),
    'fairness': ('bias-and-fairness', 'AI Bias and Fairness: Why Average Accuracy Misleads', 'How bias enters AI systems, how to compare error rates across groups, and why fairness goals can conflict. With a worked example and figure.'),
    'research': ('experimental-design', 'Experimental Design and Reproducibility in AI', 'How to plan a fair AI experiment with baselines, ablations and subgroup results, and how to report it so others can reproduce it.'),
}
# Release checklist: set VERSION, DATE, MONTH, CHECKED and DOI together. PUBLISHED is the date of version 1.0 and stays.
VERSION, DATE, CHECKED = '1.1 draft', '2026-12-30', 'December 28, 2026'
PUBLISHED, MONTH = '2026-12-28', 'December 2026'
URL = 'https://avijitroy.com/docs/understanding-ai/'
DOI = '10.5281/zenodo.25727455'  # version 1.0; replace with the DOI reserved for version 1.1
DOI_URL = 'https://doi.org/' + DOI
PDF = 'understanding-ai.pdf'
BOOK = 'Understanding AI: From Fundamentals to Intelligent Systems'
ORCID = 'https://orcid.org/0009-0007-8036-0952'
LICENSE = 'https://creativecommons.org/licenses/by/4.0/'
CC = f'<a rel="license" href="{LICENSE}">CC BY 4.0</a>'
# Google Analytics, on the live site only (not in local previews, the book file or the PDF)
ANALYTICS = '''<script>if(location.hostname==='avijitroy.com'){const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=G-Y4VM6347X4';document.head.append(s);window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-Y4VM6347X4');}</script>'''
IMG_ALT = 'Understanding AI: one sentence about how AI works, highlighted in six colors'

order = [(mi, li, p) for mi, _, _, rows in modules for li, p in enumerate(rows, 1)]
n = len(order)
number_of = {p[0]: f'{mi}.{li}' for mi, li, p in order}
title_of = {p[0]: p[1] for _, _, p in order}
module_of = {p[0]: mi for mi, _, p in order}
module_title = {i: t for i, t, _, _ in modules}
assert set(PAGES) == set(title_of)


def term_id(t):
    return 'term-' + re.sub('[^a-z]+', '-', t.lower()).strip('-')


terms = [t.split('|') for t in (root / 'glossary.txt').read_text(encoding='utf-8').splitlines() if t]


ANALOGIES = {p[0]: p[1:] for p in (l.split('|') for l in (root / 'analogies.txt').read_text(encoding='utf-8').splitlines() if l)}
assert set(ANALOGIES) == set(title_of)

# Lesson id: (minutes, date the sources were checked, recap points)
EXTRAS = {x[0]: (x[1], x[2] or CHECKED, x[3].split(' // ')) for x in table('extras.txt', 4)}
BOXES, EXERCISES = {}, {}
for id_, kind, title_, body in table('boxes.txt', 4):
    assert kind in ('note', 'deeper'), kind
    BOXES.setdefault(id_, []).append((kind, title_, body))
# Rows that start with @ belong to the module check; their second field is the lesson to review.
for id_, *rest in table('exercises.txt', 5):
    EXERCISES.setdefault(id_, []).append(rest)
assert set(EXTRAS) | set(BOXES) | {k for k in EXERCISES if k[0] != '@'} <= set(title_of)
LAST_IN = {rows[-1][0]: i for i, _, _, rows in modules}


class Site:
    """Where links point: separate pages, or anchors inside the one-file book."""

    def __init__(self, base='', book=False):
        self.base, self.book = base, book

    def lesson(self, id):
        return f'#{id}' if self.book else f'{self.base}{PAGES[id][0]}/'

    def page(self, name):
        return f'#{name}' if self.book else f'{self.base}{name}/'


def heads(html, top):
    """Lesson markup uses <hA> for its title and <hB> for sections."""
    return re.sub(r'<(/?)hB', rf'<\1h{top + 1}', re.sub(r'<(/?)hA', rf'<\1h{top}', html))


def lab(k, id):
    title, desc, controls = L[k]
    return (f'<section class="lab" data-lab="{k}" aria-labelledby="lab-{k}"><header><span class="kind">Lab</span>'
            f'<hB id="lab-{k}">{e(title)}</hB><p>{e(desc)}</p></header><div class="lab-body"><div class="lab-controls">{controls}</div>'
            f'<p class="lab-print">Shown with <span class="lab-values">the starting values</span>.</p>'
            f'<div class="lab-result"><p>Turn on JavaScript to use this lab. The worked example covers the same idea.</p></div></div><p class="lab-link">Try this lab: <a href="{URL}{PAGES[id][0]}/#lab-{k}">{URL.removeprefix("https://")}{PAGES[id][0]}/#lab-{k}</a></p><p class="lab-status sr" role="status"></p></section>')


def analogy(id):
    picture, limit = ANALOGIES[id]
    return f'<div class="analogy"><hB>In everyday life</hB><p>{rich(picture)}</p><p class="limit"><strong>Where this breaks down:</strong> {rich(limit)}</p></div>'


def copyable(id, label, body, tag='p'):
    return f'<div class="cite-box"><hB>{label}</hB><{tag} id="{id}"{" tabindex=0" if tag == "pre" else ""}>{body}</{tag}><button type="button" data-copy="{id}">Copy {label}</button></div>'


def questions(rows, id, site, check=False):
    """Numbered questions. Online, hints and solutions open on request. In the book, solutions are at the back."""
    out = ''
    for tag, q, hint, answer in rows:
        label = f'<a href="LESSON:{tag}">Lesson {number_of[tag]}</a>' if check else e(tag)
        if site.book:
            more = f'<p class="hint"><em>Hint: {rich(hint, id)}</em></p>' if hint else ''
        else:
            more = (f'<details class="hint"><summary>Hint</summary><p>{rich(hint, id)}</p></details>' if hint else '') + f'<details class="solution"><summary>Solution</summary><div>{paras(answer, id)}</div></details>'
        out += f'<li><p>{rich(q, id)} <span class="level">{"Review: " if check else ""}{label}</span></p>{more}</li>'
    return f'<ol>{out}</ol>'


def exercises(id, site):
    out = ''
    if id in EXERCISES:
        lead = 'Solutions are at the back of the book.' if site.book else 'Try each one on paper before you open the solution.'
        out += f'<section class="exercises"><hB>Exercises</hB><p>{lead}</p>{questions(EXERCISES[id], id, site)}</section>'
    mod = LAST_IN.get(id)
    if f'@{mod}' in EXERCISES:
        rows = EXERCISES[f'@{mod}']
        out += (f'<section class="exercises module-check"><hB>Module {mod} check</hB><p>{len(rows)} questions on the whole module. If you miss one, go back to the lesson named under it before you move on.</p>'
                f'{questions(rows, id, site, True)}</section>')
    return out


def boxes(id, kind, book=False):
    return ''.join(f'<aside class="note"><hB>{e(t)}</hB>{paras(b, id)}</aside>' if k == 'note' else
                   f'<details class="deeper"{" open" if book else ""}><summary><span class="kind">Going deeper</span> {e(t)} (optional)</summary>{paras(b, id)}</details>'
                   for k, t, b in BOXES.get(id, []) if k == kind)


def solutions(i, rows, site):
    """Answers to one module, for the back of the book."""
    out = ''
    for p in rows:
        answers = f'<p><strong>Check yourself.</strong> {rich(p[8], p[0])}</p>'
        if p[0] in EXERCISES:
            answers += '<ol>' + ''.join(f'<li>{paras(x[3], p[0])}</li>' for x in EXERCISES[p[0]]) + '</ol>'
        out += f'<section><h3>{number_of[p[0]]} {e(p[1])}</h3>{answers}</section>'
    if f'@{i}' in EXERCISES:
        out += f'<section><h3>Module {i} check</h3><ol>' + ''.join(f'<li>{paras(x[3], rows[-1][0])}</li>' for x in EXERCISES[f'@{i}']) + '</ol></section>'
    return out


def lesson_html(mi, p, site):
    id, title, objective, idea, depth, example, myth, q, a, diagram, source, *labs = p
    nodes = ''.join(f'<li>{e(s.strip())}</li>' for s in diagram.split(' / '))
    text = f'<hB>The concept</hB>{paras(idea, id)}{analogy(id)}{figure(id, False)}<hB>Under the hood</hB>{paras(depth, id)}'
    extra = EXTRAS.get(id)
    if extra:  # self-study layout: everyday picture first, then the idea, then the detail
        text = f'{analogy(id)}<hB>The idea</hB>{paras(idea, id)}{figure(id, False)}<hB>How it works</hB>{paras(depth, id)}{boxes(id, "note")}'
    deeper = boxes(id, 'deeper', site.book)
    practice = exercises(id, site)
    recap = f'<section class="recap"><hB>In short</hB><ul>{"".join(f"<li>{rich(t, id)}</li>" for t in extra[2])}</ul></section>' if extra else ''
    time = f'<p class="time">About {extra[0]} minutes, with the exercises</p>' if extra else ''
    worked = f'<section class="example"><hB><span class="kind">Worked example</span></hB>{paras(example, id)}</section>'
    wide = figure(id, True)
    answer = rich(a, id)
    myth_html = f'<aside class="myth"><hB>Common misconception</hB>{paras(myth, id)}</aside>'
    keys = [k.strip() for k in source.split(',') if k.strip()]
    for k in keys:
        used.setdefault(k, [])
        if id not in used[k]:
            used[k].append(id)
    cited = keys + [k for k in used if id in used[k] and k not in keys]
    src_html = '<aside class="sources"><hB>Sources for this lesson</hB><ul>' + ''.join(f'<li><span class="ref-num">[{ref_number[k]}]</span> {ext(sources[k]["url"], e(sources[k].get("short") or sources[k]["title"]))}</li>' for k in sorted(cited, key=ref_number.get)) + f'</ul><p class="checked">Links and claims checked {extra[1] if extra else CHECKED}</p></aside>'
    pos = [x[2][0] for x in order].index(id)
    if site.book:
        ending = ''
    else:
        address = URL + PAGES[id][0] + '/'
        apa = f'Roy, A. (2026). {e(title)}. In <em>Understanding AI: From fundamentals to intelligent systems</em> (Version {VERSION}, Lesson {number_of[id]}). Zenodo. {DOI_URL}'
        if pos + 1 < n:
            nx = order[pos + 1][2][0]
            onward = f'<a class="onward m{module_of[nx]}" href="{site.lesson(nx)}" rel="next"><span>{e(BRIDGES[nx])}</span><strong>{number_of[nx]} {e(title_of[nx])}</strong></a>'
        else:
            onward = f'<a class="onward" href="{site.page("capstone")}"><span>That is the last lesson. Put the pieces together in a small project of your own.</span><strong>Capstone project</strong></a>'
        back = ''
        if pos:
            pv = order[pos - 1][2][0]
            back = f'<p class="back"><a href="{site.lesson(pv)}" rel="prev">Previous: {number_of[pv]} {e(title_of[pv])}</a></p>'
        ending = (f'<div class="lesson-tools"><label class="complete"><input type="checkbox" data-complete="{id}"> I have finished this lesson</label>'
                  f'<button type="button" data-print>Print this lesson</button></div>'
                  f'<details class="cite-lesson"><summary>Cite this lesson</summary>{copyable("cite-this", "APA", apa)}<p>Link: <a href="{address}">{address}</a></p></details>{onward}{back}')
    link = '' if site.book else f' <a class="permalink" href="{URL}{PAGES[id][0]}/" aria-label="Permanent link to lesson {number_of[id]}">#</a>'
    if site.book:
        check = f'<div class="check"><p><span class="kind">Check yourself</span> <strong>{rich(q)}</strong></p></div>'
    else:
        check = f'<details class="check"><summary><span class="kind">Check yourself</span> {rich(q)}</summary><p>{answer}</p></details>'
    return link_lessons(f'''<article id="{id}" class="lesson" aria-labelledby="t-{id}">
<header class="lesson-head"><hA id="t-{id}"><span class="num">{number_of[id]}</span> {e(title)}{link}</hA><p class="objective">{rich(objective)}</p>{time}
<ol class="flow" aria-label="Stages, in order">{nodes}</ol></header>
<div class="text">{text}</div>
<div class="margin">{myth_html}{src_html}</div>
<div class="wide">{wide}{worked}{lab(labs[0], id) if labs else ''}{code_example(id)}
{check}
{deeper}{practice}{recap}{ending}</div>
</article>''', site)


def ref_item(k, site):
    s = sources[k]
    cites = ', '.join(f'<a href="{site.lesson(x)}">{number_of[x]}</a>' for x in sorted(used[k], key=lambda x: [int(d) for d in number_of[x].split('.')]))
    venue = f' <span>{e(s["venue"])}.</span>' if s.get('venue') else ''
    year = f' ({e(str(s["year"]))}).' if s.get('year') else ''
    names = s.get('cite') or s['authors'].rstrip('.')
    return (f'<li id="ref-{k}"><span class="n">[{ref_number[k]}]</span> {e(names)}{year} {ext(s["url"], e(s["title"].rstrip(".")))}.{venue}'
            f'{f" <span class=print-url>{e(s["url"])}</span>" if site.book else ""} <span class="cited">{"Lesson" if len(used[k]) == 1 else "Lessons"} {cites}</span></li>')


def references(site):
    return ('<p>Every outside source used in the lessons, with the lessons that use it. The numbers match the citations in the PDF and in printed lessons.</p><ul class="refs">'
            + ''.join(ref_item(k, site) for k in ref_order) + '</ul>')


def glossary(site):
    return ('<p>Short definitions of the main terms, each linked to the lesson that explains it.</p><dl class="glossary">'
            + ''.join(f'<div class="m{module_of[l]}"><dt id="{term_id(t)}">{e(t)}</dt><dd>{e(d)} <a href="{site.lesson(l)}">Lesson {number_of[l]}</a></dd></div>' for t, l, d in terms) + '</dl>')


CAPSTONE = '''<p>Design a campus FAQ assistant for a fictional college, using four public policy documents.</p><ol class="steps"><li>Build a simple retrieval baseline that finds the right policy for a question.</li><li>Write ten test questions and keep them separate from the ones you develop with. Include some with no answer in the documents and some where two documents conflict.</li><li>Record whether retrieval found the right evidence and whether each answer was complete.</li><li>Write a short analysis of the errors: what failed, at which stage, and what you would change.</li></ol><p>Do not use private student records.</p>'''
PLAN = '''<ol class="steps"><li>Before you start: formulas, vectors, slope and probability. Skip this week if the Module 0 check is easy for you.</li><li>Machine learning foundations and datasets. Use the neuron and gradient descent labs.</li><li>Tokens, embeddings, attention and sampling. Compare how text is represented with how it is predicted.</li><li>Adaptation and efficient inference. Compare adapter size, quantization and cache memory.</li><li>Retrieval, tools and agents. Design a fictional question-answering application.</li><li>Omissions, security, metrics and fairness. Submit a small, reproducible experiment.</li></ol>'''
APA = f'Roy, A. (2026). <em>Understanding AI: From fundamentals to intelligent systems</em> (Version {VERSION}). Zenodo. {DOI_URL}'
BIB = f'''@book{{roy2026understandingai,
  author    = {{Roy, Avijit}},
  title     = {{Understanding {{AI}}: From Fundamentals to Intelligent Systems}},
  year      = {{2026}},
  edition   = {{Version {VERSION}}},
  publisher = {{Zenodo}},
  doi       = {{{DOI}}},
  url       = {{{URL}}},
  note      = {{Open educational resource, CC BY 4.0}}
}}'''
ABOUT = '''<p>Avijit Roy teaches computer science in New York City. He is a Substitute Lecturer in the Department of Mathematics and Computer Science at John Jay College of Criminal Justice, CUNY, and an Adjunct Assistant Professor in the Division of Computer Science, Mathematics and Science at St. John’s University. He is also a Data Analyst at CUNY International Students &amp; Scholar Services.</p><p>He is a co-founder of <a href="https://avropi.com/">AvroPi Labs</a>, which builds education technology, including <a href="https://exams.avropi.com/">AvroPi Exams</a> for online college exams and <a href="https://attendance.avropi.com/">AvroPi Attendance</a> for class attendance.</p><p>More of his free teaching materials are at <a href="https://avijitroy.com/teaching/">avijitroy.com/teaching</a>.</p>'''
roles = ''.join(f'<li><strong>{e(r)}</strong> {e(u)}<br>{e(c)}</li>' for r, u, c in AUTHOR_ROLES)
sentence = ' '.join(f'<a class="tok m{i}" href="#module-{i}">{e(PHRASES[i])}</a>' for i, *_ in modules if i in PHRASES)
READERS = '''<p>This book is for people who are new to machine learning and AI, such as undergraduate students, and who are learning on their own. You need basic arithmetic and curiosity. You don’t need calculus, a statistics course or programming experience.</p><p>Module 0 teaches the math and notation that the rest of the book uses. Python is optional throughout.</p>'''
OUTCOMES = '''<p>By the end you should be able to:</p><ul><li>explain how a model learns from examples, and work through a small case by hand</li><li>describe how a language model turns text into tokens and predicts the next one</li><li>choose between prompting, retrieval and fine-tuning for a simple task</li><li>test an AI system and say what it gets wrong, and for whom</li></ul><p>The book focuses on language models. It mentions images and audio only briefly and does not explain how image and video generators work.</p>'''
HOW_TO = '''<ol class="steps"><li>Read the everyday example first, then the idea.</li><li>Work through the example with a pencil. Cover the next step and try it before you look.</li><li>Change the numbers in the lab and predict what will happen.</li><li>Do the exercises. Use the hint before the solution.</li><li>Finish each module with its check, and review any lesson you missed.</li></ol><p>Sections marked “Going deeper” are optional. You can skip them and still follow every later lesson.</p>'''
ISSUES = 'https://github.com/HeyAvijitRoy/heyavijitroy.github.io/issues'
PERSON = {'@type': 'Person', '@id': 'https://avijitroy.com/#person', 'name': 'Avijit Roy', 'url': 'https://avijitroy.com/', 'sameAs': ORCID}


def breadcrumb(url, *extra):
    items = [('Home', 'https://avijitroy.com/'), ('Teaching', 'https://avijitroy.com/teaching/'), ('Understanding AI', URL), *extra]
    return {'@type': 'BreadcrumbList', '@id': url + '#breadcrumb', 'itemListElement': [{'@type': 'ListItem', 'position': k, 'name': a, 'item': b} for k, (a, b) in enumerate(items, 1)]}


def toc(site, current):
    def item(p):
        here = ' aria-current="page"' if p[0] == current else ''
        return f'<li><a href="{site.lesson(p[0])}" data-lesson="{p[0]}"{here}><span>{number_of[p[0]]}</span>{e(p[1])}</a></li>'
    more = ''.join(f'<a href="{site.page(k)}"{" aria-current=page" if k == current else ""}>{t}</a>' for k, t in (('capstone', 'Capstone project'), ('glossary', 'Glossary'), ('references', 'References')))
    return ''.join(f'<details class="m{i}" open><summary>{e(t)}</summary><ol>{"".join(map(item, rows))}</ol></details>' for i, t, _, rows in modules) + f'<p class="toc-end">{more}<a href="{site.base or "./"}#cite">Cite this book</a><a href="{site.base}{PDF}">Download the PDF</a></p>'


def write(path, title, desc, main, graph, site, current='', head='', body_class='', cover='', footer_name=''):
    url = URL + path
    up = site.base + '../../'
    main = link_lessons(main, site).replace('href="#ref-', f'href="{site.page("references")}#ref-')
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}">
<meta name="author" content="Avijit Roy"><meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1"><meta name="theme-color" content="#141a33">
<link rel="canonical" href="{url}"><link rel="describedby" type="text/plain" href="https://avijitroy.com/llms.txt">
<meta property="og:type" content="article"><meta property="og:site_name" content="Avijit Roy"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{URL}og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="{IMG_ALT}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{e(title)}"><meta name="twitter:description" content="{e(desc)}"><meta name="twitter:image" content="{URL}og-image.png"><meta name="twitter:image:alt" content="{IMG_ALT}">
{head}<link rel="icon" href="{up}assets/favicons/favicon.ico?v=20260905" sizes="16x16 32x32 48x48"><link rel="apple-touch-icon" href="{up}assets/favicons/apple-touch-icon.png">
<link rel="preload" href="{site.base}fonts/next-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="{site.base}style.css"><style>@page{{@top-left{{content:"{url.removeprefix("https://")}"}}@bottom-left{{content:"Avijit Roy, Understanding AI{e(footer_name)}"}}@bottom-right{{content:counter(page)}}}}</style><script src="{site.base}labs.js" defer></script>
<script type="application/ld+json">{json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)}</script>
{ANALYTICS}</head>
<body class="{body_class}" data-base="{site.base}"><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="{site.base or "./"}">Understanding AI</a><nav aria-label="Site"><a href="{up}">Avijit Roy</a><a href="{up}teaching/">Teaching</a><a href="{site.page("glossary")}">Glossary</a><a href="{site.page("references")}">References</a><a href="{site.base}{PDF}">PDF</a></nav><button id="menu" type="button" aria-expanded="false" aria-controls="sidebar">Contents</button><button id="theme" type="button" aria-pressed="false">Dark mode</button></header>
{cover}<div class="layout"><aside class="sidebar" id="sidebar"><nav aria-label="Lessons"><label for="search">Search the guide</label><input id="search" type="search" placeholder="Try “attention”" autocomplete="off"><p id="search-status" role="status"></p><ol id="results" hidden></ol><div class="toc">{toc(site, current)}</div></nav>
<div class="progress"><label for="progress">Finished <span id="progress-count">0 of {n}</span></label><progress id="progress" value="0" max="{n}"></progress><button id="reset-progress" type="button">Clear progress</button></div></aside>
<main id="main">
{main}
<footer><a href="{site.base or "./"}">Understanding AI</a><span>Version {VERSION}, {MONTH}, {CC}, DOI <a href="{DOI_URL}">{DOI}</a></span><a href="{up}teaching/">More teaching resources</a></footer></main></div></body></html>'''
    out = root / path / 'index.html'
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, encoding='utf-8', newline='\n')


# Lesson pages (built first, so that `used` knows every citation)
sub = Site('../')
guide_ref = {'@type': 'Book', '@id': URL + '#guide', 'name': BOOK, 'url': URL}
for mi, li, p in order:
    id = p[0]
    slug, title, desc = PAGES[id]
    url = f'{URL}{slug}/'
    crumbs = f'<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="../">Understanding AI</a></li><li><a class="tok" href="../#module-{mi}">Module {mi}: {e(module_title[mi])}</a></li></ol></nav>'
    body = heads(lesson_html(mi, p, sub), 1)
    kinds = ['LearningResource', 'TechArticle']
    graph = [{'@type': kinds, '@id': url + '#lesson', 'url': url, 'name': p[1], 'headline': title, 'description': desc, 'teaches': p[2].rstrip('.'), 'position': number_of[id], 'image': URL + 'og-image.png',
              'author': PERSON, 'publisher': {'@id': PERSON['@id']}, 'datePublished': PUBLISHED, 'dateModified': DATE, 'version': VERSION, 'inLanguage': 'en', 'license': LICENSE, 'isAccessibleForFree': True,
              'learningResourceType': 'Lesson', 'educationalLevel': 'Undergraduate', 'isPartOf': guide_ref, 'citation': [sources[k]['url'] for k in used if id in used[k]]},
             breadcrumb(url, (p[1], url))]
    if id == 'tokenization':
        graph.append({'@type': 'Dataset', '@id': url + '#token-counts', 'name': 'Token counts for the Universal Declaration of Human Rights in English, Spanish, Hindi and Bengali',
                      'description': 'Number of tokens that four tokenizers (OpenAI cl100k_base and o200k_base, XLM-RoBERTa and Qwen3) need for Articles 1 to 30 of the Universal Declaration of Human Rights in English, Spanish, Hindi and Bengali, with the script that reproduces the counts.',
                      'url': url + '#fig-2-1b', 'creator': PERSON, 'license': LICENSE, 'datePublished': PUBLISHED, 'version': VERSION, 'isAccessibleForFree': True,
                      'keywords': ['tokenization', 'tokenizer', 'Bengali', 'Hindi', 'Spanish', 'multilingual NLP', 'large language models'],
                      'distribution': [{'@type': 'DataDownload', 'encodingFormat': 'application/json', 'contentUrl': URL + 'data/token-counts.json'}]})
    pos = [x[2][0] for x in order].index(id)
    rel = ''.join(f'<link rel="{r}" href="{URL}{PAGES[order[j][2][0]][0]}/">' for r, j in (('prev', pos - 1), ('next', pos + 1)) if 0 <= j < n)
    write(slug + '/', title, desc, crumbs + body, graph, sub, id, rel, f'lesson-page m{mi}', footer_name=f', lesson {number_of[id]}')

unused = [k for k in sources if k not in used]
assert not unused, f'Sources never cited: {unused}'
for name, heading, title, desc, content in (
        ('glossary', 'Glossary', 'AI Glossary: Machine Learning and LLM Terms Explained', f'Plain definitions of {len(terms)} AI terms, from attention and embeddings to RAG, LoRA and tokens, each linked to a full lesson.', glossary(sub)),
        ('references', 'References', 'References for Understanding AI', f'The {len(used)} papers, standards and official documents cited in Understanding AI, with links and the lessons that use them.', references(sub)),
        ('capstone', 'Capstone project', 'AI Capstone Project: Build and Test a RAG Assistant', 'A small project for AI courses: build a campus FAQ assistant with retrieval, test it on held-out questions and write an error analysis.', CAPSTONE)):
    url = f'{URL}{name}/'
    graph = [{'@type': 'WebPage', '@id': url + '#webpage', 'url': url, 'name': title, 'description': desc, 'author': PERSON, 'isPartOf': guide_ref}, breadcrumb(url, (heading, url))]
    if name == 'glossary':
        graph.append({'@type': 'DefinedTermSet', '@id': url + '#terms', 'name': 'Understanding AI glossary', 'url': url, 'hasDefinedTerm': [{'@type': 'DefinedTerm', 'name': t, 'description': d, 'url': f'{url}#{term_id(t)}'} for t, l, d in terms]})
    write(name + '/', title, desc, f'<section id="{name}" class="plain"><h1>{heading}</h1>{content}</section>', graph, sub, name, footer_name=f', {heading.lower()}')

# Front page
hub = Site('')
TITLE = 'Understanding AI: Free Interactive LLM and Machine Learning Guide'
SUBTITLE = 'A free interactive guide to machine learning, large language models and AI agents'
DESC = f'Learn how AI works with {n} free lessons and {len(L)} browser labs on neural networks, tokens, transformers, LoRA, RAG, AI agents and security. No account needed.'
contents = ''.join(
    f'<li class="m{i}" id="module-{i}"><h3><span class="tok">{e(title)}</span></h3><p>{e(desc)}</p><ol>' + ''.join(
        f'<li><a href="{hub.lesson(p[0])}" data-lesson="{p[0]}"><span>{number_of[p[0]]}</span>{e(p[1])}{"<b>Lab</b>" if len(p) == 12 else ""}</a></li>' for p in rows) + f'</ol><p class="print-module"><a href="book.html?module={i}">Print this module</a></p></li>'
    for i, title, desc, rows in modules)
cover = f'''<section class="cover" id="top" aria-labelledby="title"><h1 id="title">Understanding AI<span class="sr">: </span><span class="subtitle">From Fundamentals to Intelligent Systems</span></h1>
<p class="tagline">{SUBTITLE}</p>
<p class="sentence">{sentence}</p>
<div class="cover-foot"><div><p>Learn how modern AI works, how to build with it, and how to check what it tells you. The guide has {n} lessons and {len(L)} labs that run in your browser. You don't need an account or an API key.</p>
<p class="actions"><a class="primary" id="start" href="{hub.lesson('formulas')}">Start with lesson 0.1</a><a class="secondary" href="{PDF}">Download the PDF</a></p></div>
<div class="byline"><p>Written by <a href="../../">Avijit Roy</a></p><ul>{roles}</ul></div></div></section>
'''
main = f'''<section id="readers" class="plain"><h2>Who this book is for</h2>{READERS}{OUTCOMES}<h3>How to study on your own</h3>{HOW_TO}</section>
<section id="curriculum" class="plain"><h2>What you will learn</h2><p>Take the lessons in order, because each one builds on the last. If formulas make you nervous, begin with Module 0. If they don’t, try the Module 0 check in {link_lessons('<a href="LESSON:python">', hub)}lesson {number_of['python']}</a> and start with Module 1.</p><ol class="contents">{contents}</ol></section>
<section id="educators" class="plain"><h2>For students and educators</h2><p>Every lesson has its own page, so you can link to one in a syllabus or print it as a handout. You can also print one module or <a href="{PDF}">download the whole guide as a PDF</a>. The labs use made-up data and run entirely in the browser. Nothing you type is sent to an AI provider or saved on a server, and your progress is stored only in your own browser.</p>
<h3>A six-week plan</h3>{PLAN}<p>Finish with the <a href="{hub.page('capstone')}">capstone project</a>.</p>
<h3>Accessibility and reuse</h3><p>All lessons and answers can be read without JavaScript, diagrams have text descriptions, and lessons print cleanly. The text and diagrams are licensed under {CC}, and the code is licensed under <a href="LICENSE-CODE.txt">MIT</a>. Linked resources keep their own terms. The <a href="https://github.com/HeyAvijitRoy/heyavijitroy.github.io">source is on GitHub</a>.</p>
<h3>Report an error</h3><p>If you find a mistake or get stuck on an explanation, <a href="{ISSUES}">open an issue on GitHub</a> and name the lesson number.</p>
<h3>Related free guides</h3><ul><li><a href="../responsible-ai-prompting-guide.html">Responsible AI prompting guide for students</a></li><li><a href="../mitre-attack/">MITRE ATT&amp;CK interactive field guide</a></li><li><a href="../git-version-control/">Git and GitHub ebook for C++ students</a></li></ul></section>
<section id="about" class="plain"><h2>About the author</h2>{ABOUT}</section>
<section id="cite" class="plain"><h2>Cite this book</h2><p>DOI: <a href="{DOI_URL}">{DOI}</a></p><p>To cite one lesson, open it and choose “Cite this lesson”. Every figure has a number that links to it. The token counts in <a href="{hub.lesson('tokenization')}#fig-2-1b">Figure 2.1b</a> can be reproduced with the published <a href="measure_tokens.py">script</a> and <a href="data/token-counts.json">data</a>.</p>
{heads(copyable('cite-apa', 'APA', APA) + copyable('cite-bib', 'BibTeX', e(BIB), 'pre'), 2)}<p>For reference managers, there is also a <a href="CITATION.cff">CITATION.cff</a> file. When you reuse or adapt the text or figures, credit Avijit Roy, link to this page and the {CC} license, and say what you changed.</p></section>'''
graph = [{'@type': ['Book', 'LearningResource'], '@id': URL + '#guide', 'url': URL, 'name': BOOK, 'headline': TITLE, 'alternativeHeadline': SUBTITLE, 'description': DESC, 'image': URL + 'og-image.png',
          'author': PERSON, 'publisher': {'@id': PERSON['@id']}, 'version': VERSION, 'bookFormat': 'https://schema.org/EBook', 'identifier': {'@type': 'PropertyValue', 'propertyID': 'DOI', 'value': DOI, 'url': DOI_URL}, 'sameAs': DOI_URL,
          'datePublished': PUBLISHED, 'dateModified': DATE, 'inLanguage': 'en', 'license': LICENSE, 'isAccessibleForFree': True, 'learningResourceType': ['Textbook', 'Interactive learning resource'],
          'educationalLevel': ['Undergraduate', 'Graduate introductory'], 'audience': {'@type': 'EducationalAudience', 'educationalRole': ['student', 'teacher']}, 'interactivityType': 'mixed',
          'about': ['Artificial intelligence', 'Machine learning', 'Large language models', 'Tokenization', 'Retrieval-augmented generation', 'AI agents', 'AI security'],
          'encoding': {'@type': 'MediaObject', 'encodingFormat': 'application/pdf', 'contentUrl': URL + PDF},
          'hasPart': [{'@type': 'LearningResource', 'position': k, 'name': p[1], 'url': f'{URL}{PAGES[p[0]][0]}/', 'description': PAGES[p[0]][2]} for k, (_, _, p) in enumerate(order, 1)],
          'isPartOf': {'@id': 'https://avijitroy.com/#website'}}, breadcrumb(URL)]
scholar = f'<meta name="citation_title" content="{BOOK}"><meta name="citation_author" content="Roy, Avijit"><meta name="citation_author_orcid" content="{ORCID}"><meta name="citation_publication_date" content="{DATE.replace("-", "/")}"><meta name="citation_publisher" content="Zenodo"><meta name="citation_doi" content="{DOI}"><meta name="citation_abstract_html_url" content="{URL}"><meta name="citation_pdf_url" content="{URL}{PDF}"><meta name="citation_language" content="en">\n'
write('', TITLE, DESC, main, graph, hub, '', scholar, 'hub', cover)

# Search index, loaded only when someone searches
plain = lambda s: re.sub(r'\{([\w-]+)\}', lambda m: 'lesson ' + number_of[m.group(1)], s)
plain = lambda s, _links=plain: re.sub(r'`|\[([^\]]+)\]\([\w-]+\)', lambda m: m.group(1) or '', _links(s)).replace(' // ', ' ')
index = [{'t': p[1], 'n': number_of[p[0]], 'u': PAGES[p[0]][0] + '/', 'x': plain(' '.join(p[2:10])) + ' ' + PAGES[p[0]][1]} for _, _, p in order]
index += [{'t': t, 'n': 'Term', 'u': f'glossary/#{term_id(t)}', 'x': d} for t, l, d in terms] + [{'t': 'Capstone project', 'n': '', 'u': 'capstone/', 'x': 'campus FAQ assistant project retrieval evaluation'}]
(root / 'search-index.js').write_text('window.GUIDE_INDEX=' + json.dumps(index, ensure_ascii=False) + ';\n', encoding='utf-8', newline='\n')

# The book: one file, used for the PDF and for printing a module
bk = Site('', True)
chapters = ''
for i, title, desc, rows in modules:
    chapters += (f'<section class="module m{i}" id="module-{i}" aria-labelledby="mt-{i}"><header class="opener"><p class="opener-num">Module {i}</p><h1 id="mt-{i}">{e(title)}</h1><p>{e(desc)}</p>'
                 f'<ol>{"".join(f"<li><span>{number_of[p[0]]}</span> {e(p[1])}</li>" for p in rows)}</ol></header>' + ''.join(heads(lesson_html(i, p, bk), 2) for p in rows) + '</section>')
pg = lambda id: f'<span class="pg" data-for="{id}"></span>'
book_toc = ''.join(f'<li class="m{i}"><a href="#module-{i}"><b>{e(t)}</b>{pg(f"module-{i}")}</a><ol>' + ''.join(f'<li><a href="#{p[0]}"><span>{number_of[p[0]]}</span><i>{e(p[1])}</i>{pg(p[0])}</a></li>' for p in rows) + '</ol></li>' for i, t, _, rows in modules)
answers = ''.join(f'<section class="plain backmatter solutions m{i}" id="solutions-{i}">' + ('<h1 id="solutions">Solutions</h1>' if k == 0 else '') + f'<h2>Module {i}: {e(t)}</h2>{link_lessons(solutions(i, rows, bk), bk)}</section>' for k, (i, t, _, rows) in enumerate(modules))
back = answers + ''.join(f'<section class="plain backmatter" id="{k}"><h1>{t}</h1>{c}</section>' for k, t, c in (('capstone', 'Capstone project', CAPSTONE + f'<h2>A six-week plan</h2>{PLAN}'), ('glossary', 'Glossary', glossary(bk)), ('references', 'References', references(bk)), ('about', 'About the author', ABOUT)))
book = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{BOOK}</title><meta name="author" content="Avijit Roy"><meta name="robots" content="noindex,follow"><link rel="canonical" href="{URL}">
<link rel="icon" href="../../assets/favicons/favicon.ico?v=20260905"><link rel="stylesheet" href="style.css"><style>@page inner{{@bottom-left{{font:9pt "Atkinson Hyperlegible Next",sans-serif;color:#525a75;content:"Avijit Roy, Understanding AI"}}@bottom-right{{font:9pt "Atkinson Hyperlegible Next",sans-serif;color:#525a75;content:counter(page)}}}}</style><script src="labs.js" defer></script></head>
<body class="book" data-base=""><p class="book-bar"><a href="./">Back to the guide</a> <button type="button" data-print>Print</button> <a href="{PDF}">Download the PDF</a></p><main id="main">
<section class="book-cover front"><div><p class="book-title">Understanding AI</p><p class="book-sub">From Fundamentals to Intelligent Systems</p></div><p class="sentence">{sentence}</p><p class="book-author">Avijit Roy</p></section>
<section class="colophon front"><h1>{BOOK}</h1><p>Avijit Roy</p><ul>{roles}</ul><p>Version {VERSION}, {MONTH}<br>DOI: <a href="{DOI_URL}">{DOI}</a><br>Online edition: <a href="{URL}">{URL}</a></p>
<p>Copyright © 2026 Avijit Roy. The text and figures are licensed under the <a href="{LICENSE}">Creative Commons Attribution 4.0 International License</a>. You may share and adapt them, including commercially, if you give credit, link to the license and say what you changed. The code is licensed under the MIT License. Linked sources and trademarks belong to their owners and are not covered by these licenses.</p>
<p><strong>How to cite this book</strong><br>{APA}</p>
<p>The {len(L)} labs are interactive in the online edition. In this edition each lab is shown with its starting values and the address where you can try it. Unless a caption says otherwise, examples and data are illustrative.</p>
<p>Set in Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono, designed for readability by the Braille Institute.</p>
<p>Found a mistake? Report it at <a href="{ISSUES}">{ISSUES.removeprefix("https://")}</a>.</p></section>
<section class="plain front about-book"><h1>About this book</h1>{READERS}{OUTCOMES}<h2>How to study on your own</h2>{HOW_TO}</section>
<nav class="book-toc front" aria-label="Contents"><h1>Contents</h1><ol>{book_toc}{"".join(f'<li><a href="#{k}"><b>{t}</b>{pg(k)}</a></li>' for k, t in (("solutions", "Solutions"), ("capstone", "Capstone project"), ("glossary", "Glossary"), ("references", "References"), ("about", "About the author")))}</ol></nav>
{chapters}{back}</main></body></html>'''
(root / 'book.html').write_text(book, encoding='utf-8', newline='\n')

# Python exercises as files that students can download and run
(root / 'exercises').mkdir(exist_ok=True)
for id, (title, code, challenge) in code_examples.items():
    head = f'"""{title}\n\nUnderstanding AI, lesson {number_of[id]}: {title_of[id]}\n{URL}{PAGES[id][0]}/\n\nTry this: {challenge}\n\nCopyright 2026 Avijit Roy. MIT License.\n"""\n'
    (root / 'exercises' / EXERCISE_FILES[id]).write_text(head + code.strip() + '\n', encoding='utf-8', newline='\n')

# Site map entries for this guide
site_map = root.parent.parent / 'sitemap.xml'
if site_map.exists():
    xml = site_map.read_bytes().decode('utf-8').replace('\r\n', '\n')
    xml = re.sub(r'\t<url>\n\t\t<loc>' + re.escape(URL) + r'[^<]*</loc>.*?</url>\n', '', xml, flags=re.S)
    entry = lambda u, pr: f'\t<url>\n\t\t<loc>{u}</loc>\n\t\t<lastmod>{DATE}</lastmod>\n\t\t<changefreq>monthly</changefreq>\n\t\t<priority>{pr}</priority>\n\t</url>\n'
    urls = entry(URL, '0.90') + ''.join(entry(f'{URL}{PAGES[p[0]][0]}/', '0.70') for _, _, p in order) + ''.join(entry(f'{URL}{k}/', '0.50') for k in ('glossary', 'references', 'capstone'))
    xml = xml.replace('</urlset>', urls + '</urlset>')
    site_map.write_text(xml, encoding='utf-8', newline='\n')
print(n, 'lessons,', len(L), 'labs,', len(used), 'sources')
