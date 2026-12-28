"""Compute classification metrics

Understanding AI, lesson 6.3: Metrics, evaluation and LLM judges
https://avijitroy.com/docs/understanding-ai/llm-evaluation-and-metrics/

Try this: Set tp and fp to 0, so the system never predicts positive. Which score is undefined? Why does this count-based F1 return 0 when 2PR/(P+R) cannot be computed?

Copyright 2026 Avijit Roy. MIT License.
"""
tp, fp, fn, tn = 30, 10, 20, 40
def divide_or_none(a, b):
    return a/b if b else None
print("Precision:", divide_or_none(tp, tp+fp))
print("Recall:", divide_or_none(tp, tp+fn))
print("F1:", divide_or_none(2*tp, 2*tp+fp+fn))
print("Accuracy:",
      divide_or_none(tp+tn, tp+tn+fp+fn))
