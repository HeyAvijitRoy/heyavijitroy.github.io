"""Make understanding-ai.pdf from book.html.

Setup:  pip install playwright pypdf   (uses the installed Google Chrome)
Run:    python build.py && python build_pdf.py
The book is printed twice: once to find page numbers, once with the contents page filled in.
"""
import io
import re
from pathlib import Path

from playwright.sync_api import sync_playwright
from pypdf import PdfReader, PdfWriter

root = Path(__file__).parent
code = (root / 'build.py').read_text(encoding='utf-8')
DOI = re.search(r"^DOI = '([^']+)'", code, re.M)[1]
VERSION = re.search(r"^VERSION, DATE, CHECKED = '([^']+)'", code, re.M)[1]
TITLE = 'Understanding AI: From Fundamentals to Intelligent Systems'


def printed(page):
    return page.pdf(prefer_css_page_size=True, print_background=True, outline=True, tagged=True)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_page()
    page.goto((root / 'book.html').as_uri())
    page.evaluate('document.fonts.ready')
    assert page.evaluate("document.fonts.check('16px \"Atkinson Hyperlegible Next\"')"), 'fonts missing'
    first = PdfReader(io.BytesIO(printed(page)))
    where = {name.lstrip('/'): first.get_destination_page_number(d) + 1 for name, d in first.named_destinations.items()}
    wanted = page.evaluate("[...document.querySelectorAll('.pg')].map(x => x.dataset.for)")
    missing = [w for w in wanted if w not in where]
    assert not missing, f'No page found for {missing}'
    page.evaluate("m => document.querySelectorAll('.pg').forEach(x => { x.textContent = m[x.dataset.for]; })", where)
    second = PdfReader(io.BytesIO(printed(page)))
    assert len(second.pages) == len(first.pages), 'Page numbers moved between passes'
    browser.close()

writer = PdfWriter(clone_from=second)
writer.add_metadata({'/Title': TITLE, '/Author': 'Avijit Roy', '/Subject': f'Open educational resource, version {VERSION}. https://doi.org/{DOI}. CC BY 4.0',
                     '/Keywords': 'artificial intelligence, machine learning, large language models, tokenization, AI agents, AI security, open educational resource'})
out = root / 'understanding-ai.pdf'
try:
    writer.write(out)
except PermissionError:
    out = root / 'understanding-ai-new.pdf'
    writer.write(out)
    print('understanding-ai.pdf is open in another program. Saved as', out.name, 'instead. Close the PDF and run this again.')
print(len(second.pages), 'pages,', out.stat().st_size // 1024, 'KB,', len(second.outline), 'top-level bookmarks')
