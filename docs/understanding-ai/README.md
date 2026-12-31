# Understanding AI: From Fundamentals to Intelligent Systems

An open textbook and interactive guide to modern AI by Avijit Roy: 30 lessons, 18 browser labs, 27 numbered figures, six optional Python exercises, a glossary and a capstone project.

- Read online: https://avijitroy.com/docs/understanding-ai/
- PDF: `understanding-ai.pdf`
- DOI: https://doi.org/10.5281/zenodo.25727455

## Edit

| File | What it holds |
| --- | --- |
| `lessons.txt` | Lesson text. Modules start with `@`; lesson fields are separated by the pipe character. |
| `sources.json` | Every outside source. The reference list is built from it. |
| `analogies.txt` | One everyday comparison per lesson and where it breaks down, separated by the pipe character. |
| `extras.txt` | For lessons in the self-study layout: minutes, date the sources were checked, and recap points. A lesson listed here uses that layout. |
| `exercises.txt` | Lesson id, level, question, hint and solution. Rows that start with `@` belong to the check at the end of a module, and their second field is the lesson to review. |
| `boxes.txt` | Lesson id, kind (`note` or `deeper`), title and text. `deeper` boxes are optional reading. |
| `glossary.txt` | Term, lesson id and definition, separated by the pipe character. |
| `figures.py` | Numbered figures and their captions. |
| `build.py` | Page templates, lesson addresses and search descriptions, lab controls and the source of the Python exercises. |
| `labs.js`, `style.css` | Lab calculations, page behavior and design, including print styles. |

In lesson text and captions, `[words](source-key)` links to an entry in `sources.json`, backticks mark formulas, `{lesson-id}` links to another lesson with its current number, and ` // ` starts a new paragraph.

## Build

1. `python build.py` writes the front page, one folder per lesson, the glossary, references and capstone pages, `book.html`, the files in `exercises/`, `search-index.js` and this guide's entries in the site's `sitemap.xml`. It stops with an error if a source is never cited.
2. `python build_pdf.py` makes the PDF from `book.html`. It needs `pip install playwright pypdf` and Google Chrome.

Do not edit the generated HTML by hand. Lesson addresses are cited, so do not change them after publication.

## Preview and test

From the repository root, run `python -m http.server 8000` and open http://localhost:8000/docs/understanding-ai/. Run `node test.cjs` in this folder for the calculation and search checks.

## Measured data

Figure 2.1b uses real token counts in `data/token-counts.json`. `measure_tokens.py` reproduces them and describes the method. All other figures and labs use illustrative or calculated values.

## Keep current

Sources were last checked on December 28, 2026. The parts most likely to change are the MCP specification, the OWASP lists, the NIST risk framework (a draft version 2.0 is open for comment until February 8, 2027), the EU AI Act dates, the federal "Super Intelligence" wording and published context limits.

## Cite and reuse

See `CITATION.cff` or "Cite this book" on the front page. Text and figures are CC BY 4.0 (`LICENSE-CONTENT.md`), code is MIT (`LICENSE-CODE.txt`), and the Atkinson Hyperlegible fonts use the SIL Open Font License (`fonts/OFL.txt`). Linked sources keep their own terms. Fonts are served from this folder. Nothing a learner types is sent anywhere.
