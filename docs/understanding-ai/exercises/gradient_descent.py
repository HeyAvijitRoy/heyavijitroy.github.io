"""Implement the update in Python

Understanding AI, lesson 1.3: Loss, gradient descent and backpropagation
https://avijitroy.com/docs/understanding-ai/gradient-descent/

Try this: Change eta to 1.1 and explain the larger loss.

Copyright 2026 Avijit Roy. MIT License.
"""
w = 0.0
eta = 0.25
for step in range(6):
    grad = 2 * (w - 3)
    w -= eta * grad
    print(step + 1, w, (w - 3)**2)
