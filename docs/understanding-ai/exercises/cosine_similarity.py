"""Compute cosine similarity

Understanding AI, lesson 2.2: Embeddings and semantic search
https://avijitroy.com/docs/understanding-ai/embeddings/

Try this: Multiply b by 10 and predict the result before running.

Copyright 2026 Avijit Roy. MIT License.
"""
from math import sqrt
a = [1.0, 0.2]
b = [0.85, 0.1]
dot = sum(x*y for x, y in zip(a, b))
norm = lambda v: sqrt(sum(x*x for x in v))
if norm(a) and norm(b):
    print(dot / (norm(a)*norm(b)))
