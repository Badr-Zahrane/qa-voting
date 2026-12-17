// Unit tests for the keyword heuristic of the AI service (used when no LLM key is set).
// Run: npm test   (inside ai-service/)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const heuristic = require('../heuristic');

const questions = [
  { id: 1, text: 'When is the exam?' },
  { id: 2, text: 'What is the exam date?' },
  { id: 3, text: 'How do I install Docker?' },
];

test('#21 every question gets a category', () => {
  const results = heuristic.categorize(questions);
  assert.equal(results.length, questions.length);
  for (const r of results) {
    assert.ok(questions.some((q) => q.id === r.id));
    assert.equal(typeof r.category, 'string');
    assert.ok(r.category.length > 0);
  }
  const byId = Object.fromEntries(results.map((r) => [r.id, r.category]));
  assert.equal(byId[1], byId[2]); // both questions are about the exam
});

test('#20 similar questions end up in the same group', () => {
  const groups = heuristic.group(questions); // list of groups, each a list of question ids
  const examGroup = groups.find((ids) => ids.includes(1));
  assert.ok(examGroup, 'question 1 is in a group');
  assert.ok(examGroup.includes(2));
  assert.ok(!examGroup.includes(3));
});
