# Understanding AI

A self-contained, browser-based learning guide with 24 lessons, 15 interactive labs, five optional Python exercises, original diagrams and a capstone. The published route is /docs/understanding-ai/. No build step is required for deployment.

## Edit and preview

- Edit lessons.txt (each module begins with @; lesson fields are pipe-delimited).
- Edit build.py for templates, topic-specific figures, references and optional code exercises.
- Run `python3 build.py` to regenerate index.html.
- Keep style.css and labs.js adjacent to index.html. No package installation or external API is needed.
- From the repository root, run `python3 -m http.server 8000` and open http://localhost:8000/docs/understanding-ai/.

## Test

Run `node test.cjs` from this folder for numerical checks. The labs use illustrative values, not recorded outputs from an actual production model. The text representation lab counts Unicode units and bytes, not real model tokens. Review learning materials and source links periodically; model implementations and APIs differ.

## Reuse

Content and original figures are CC BY 4.0 (LICENSE-CONTENT.md); software is MIT (LICENSE-CODE.txt). These are scoped to this guide, not the rest of the website. The initial author review should confirm both license choices before merging. All references link to their original sources; their own terms apply.

Lessons have anchor links, readable text without JavaScript, source references, answer explanations, and print styles. Browser-local progress can be reset. No learner inputs are transmitted by this guide. The examples use fictional records.
