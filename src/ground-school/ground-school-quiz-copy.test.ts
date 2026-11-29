import assert from "node:assert/strict";
import test from "node:test";
import { correctAnswersToPass, remainingLabel, remainingShortLabel, waitLength } from "./ground-school-quiz-copy";

test("pass count matches the server's floored percentage", () => {
  assert.equal(correctAnswersToPass(12, 80), 10);
  assert.equal(correctAnswersToPass(10, 80), 8);
  assert.equal(correctAnswersToPass(11, 80), 9);
  assert.equal(correctAnswersToPass(0, 80), 0);
});

test("retry waits read as hours or days", () => {
  assert.equal(waitLength(86_400), "24 hours");
  assert.equal(waitLength(14 * 86_400), "14 days");
});

test("time left counts days past 48 hours, then hours and minutes", () => {
  assert.equal(remainingLabel(13 * 86_400 + 5), "14 days");
  assert.equal(remainingLabel(23 * 3_600 + 14 * 60), "23 h 14 min");
  assert.equal(remainingLabel(2 * 3_600), "2 h");
  assert.equal(remainingLabel(59 * 60 + 30), "1 h");
  assert.equal(remainingLabel(90), "2 min");
  assert.equal(remainingLabel(0), "1 min");
  assert.equal(remainingShortLabel(23 * 3_600 + 14 * 60), "24 h");
  assert.equal(remainingShortLabel(40 * 60), "40 min");
});
