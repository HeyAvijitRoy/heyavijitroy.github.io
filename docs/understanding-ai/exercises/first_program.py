"""Your first program

Understanding AI, lesson 0.5: Just enough Python (optional)
https://avijitroy.com/docs/understanding-ai/python-basics-for-ai/

Try this: Change the weights to 0.2, 0.3 and 0.5. Work out the new grade on paper before you run it.

Copyright 2026 Avijit Roy. MIT License.
"""
scores = [80, 70, 90]
weights = [0.3, 0.3, 0.4]
total = 0
for s, w in zip(scores, weights):
    total += s * w       # add one product
    print("so far:", round(total, 2))
print("grade:", round(total, 2))
