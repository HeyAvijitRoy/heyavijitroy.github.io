"""Calculate a stable softmax

Understanding AI, lesson 2.4: Next-token prediction and decoding
https://avijitroy.com/docs/understanding-ai/next-token-prediction/

Try this: Why subtract the maximum? Try unusually large logits.

Copyright 2026 Avijit Roy. MIT License.
"""
from math import exp
logits = [3, 2, 1]
temperature = 0.5
scores = [z/temperature for z in logits]
offset = max(scores)
weights = [exp(z-offset) for z in scores]
print([w/sum(weights) for w in weights])
