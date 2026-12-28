"""Build a tiny lexical baseline

Understanding AI, lesson 5.2: Retrieval-augmented generation
https://avijitroy.com/docs/understanding-ai/retrieval-augmented-generation/

Try this: Try synonyms that share no words. Which retrieval failure do you observe?

Copyright 2026 Avijit Roy. MIT License.
"""
documents = ["late homework requires approval",
             "lab access requires student ID",
             "homework is due Friday"]
query = set("late homework".lower().split())
scores = [len(query & set(d.lower().split()))
          for d in documents]
ranked = sorted(zip(scores, documents),
                key=lambda pair: pair[0], reverse=True)
print([d for s, d in ranked if s > 0])
