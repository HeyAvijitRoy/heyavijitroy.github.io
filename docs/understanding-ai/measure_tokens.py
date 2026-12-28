"""Reproduce the token counts in Figure 2.1b.

Setup:   pip install tiktoken==0.14.0 tokenizers==0.23.3
Text:    udhr_eng.xml, udhr_spa.xml, udhr_hin.xml, udhr_ben.xml from
         https://github.com/eric-muller/udhr (data/udhr, commit e6a1b6f8cb04)
Models:  tokenizer.json from huggingface.co/FacebookAI/xlm-roberta-base (save as xlmr.json)
         (revision e73636d4f797) and huggingface.co/Qwen/Qwen3-8B (save as qwen3.json, revision b968826d9c46)
Run:     python measure_tokens.py FOLDER_WITH_THOSE_FILES
Method:  paragraphs of Articles 1-30 (preamble and titles left out), whitespace collapsed,
         NFC normalized, joined with newlines, encoded without special tokens.
         Invisible joiner characters in the Bengali file are kept. Removing them lowers the
         Bengali counts by about 1 to 5 percent, depending on the tokenizer.
"""
import json
import sys
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

import tiktoken
from tokenizers import Tokenizer

folder = Path(sys.argv[1])
languages = {'eng': 'English', 'spa': 'Spanish', 'hin': 'Hindi', 'ben': 'Bengali'}
texts = {}
for code in languages:
    articles = [a for a in ET.parse(folder / f'udhr_{code}.xml').getroot().iter() if a.tag.endswith('article')]
    assert len(articles) == 30
    paragraphs = [' '.join(''.join(p.itertext()).split()) for a in articles for p in a.iter() if p.tag.endswith('para')]
    texts[code] = unicodedata.normalize('NFC', '\n'.join(paragraphs))


def openai(name):
    encoding = tiktoken.get_encoding(name)
    return lambda s: len(encoding.encode(s))


def hugging_face(name):
    tokenizer = Tokenizer.from_file(str(folder / f'{name}.json'))
    return lambda s: len(tokenizer.encode(s, add_special_tokens=False).ids)


counters = [('OpenAI cl100k_base (older)', openai('cl100k_base')), ('OpenAI o200k_base (newer)', openai('o200k_base')),
            ('XLM-RoBERTa', hugging_face('xlmr')), ('Qwen3', hugging_face('qwen3'))]
result = {'text': 'Universal Declaration of Human Rights, Articles 1-30', 'measured': '2026-12-28', 'languages': languages,
          'utf8_bytes': {c: len(t.encode('utf-8')) for c, t in texts.items()},
          'tokenizers': [{'label': label, 'counts': {c: count(t) for c, t in texts.items()}} for label, count in counters]}
out = Path(__file__).parent / 'data' / 'token-counts.json'
out.write_text(json.dumps(result, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
print(out.read_text(encoding='utf-8'))
