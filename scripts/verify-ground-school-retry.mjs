import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { attemptIdForStart } from "../src/lib/attempt-start-contract.ts";

// Opt-in fixture. Every client uses a dedicated localhost port and synthetic credentials.
const origin = "http://localhost:43856";
const fixtures = ["123456789012345678", "123456789012345679", "123456789012345680"];
const sessionToken = (index) => `ground-school-local-fixture-token-only-${index}`;
const learnerCookie = (index) => `atcmh_session=${sessionToken(index)}`;
const groundCourse = "a1000000-0000-4000-8000-000000000001";
const towerCourse = "917ff654-eb6c-42a7-99cd-ec8791e9286f";
const finalCourse = "c390bcce-88d0-42cb-945d-5f40338d1072";
const ground = "d0e2e1a9-8b55-43a7-b476-c8091d3497d1";
const tower = "b7e8d5ca-9675-43a7-b944-9089936af63b";
const mock1 = "269db9b0-da1c-4f84-a84e-3de132757d64";
const mock2 = "06a11765-8860-4f28-904b-9a62b2bcd7c8";
const unrelated = "a1000000-0000-4000-8000-000000000099";
const names = new Map([[ground, "1. Ground"], [tower, "Mock Set A"], [mock1, "Mock Quiz 1"],
  [mock2, "Mock Quiz 2"], [unrelated, "1. Ground"]]);
const courseQuizzes = new Map([[groundCourse, [ground]], [towerCourse, [tower]], [finalCourse, [mock1, mock2]]]);
const prerequisites = new Map([[groundCourse, []], [towerCourse, [ground]], [finalCourse, [ground, tower]]]);
const day = 86_400;
const label = (quizId) => ({id: quizId, title: names.get(quizId), description: "Fixture assessment.",
  categoryId: "fixture", category: "Ground School", timeLimitSeconds: 600,
  feedbackMode: "after_submission", randomizeQuestions: false, isPrivate: quizId !== unrelated});

const database = mysql.createPool({
  host: "127.0.0.1", port: 43857, user: "root", password: "ground-retry-local-fixture-only",
  database: "atcmh_lms", multipleStatements: true,
});

async function setup() {
  const migration = await readFile(new URL("../../Backend/sql/2026-11-28-ground-school-quiz-retry.sql", import.meta.url), "utf8");
  await database.query(`
    CREATE TABLE categories (id VARCHAR(64) PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE quizzes (id CHAR(36) PRIMARY KEY, title VARCHAR(255), description TEXT, category_id VARCHAR(64),
      feedback_mode VARCHAR(40), time_limit_seconds INT, randomize_questions BOOLEAN, is_private BOOLEAN);
    CREATE TABLE quiz_unlocks (quiz_id CHAR(36), user_id VARCHAR(32));
    CREATE TABLE tags (id VARCHAR(64), name TEXT);
    CREATE TABLE quiz_tags (quiz_id CHAR(36), tag_id VARCHAR(64));
    CREATE TABLE quiz_questions (id VARCHAR(64), quiz_id CHAR(36), prompt TEXT, correct_option_id VARCHAR(64),
      sort_order INT, randomize_options BOOLEAN);
    CREATE TABLE quiz_options (id VARCHAR(64), question_id VARCHAR(64), text TEXT, sort_order INT);
    CREATE TABLE quiz_bank_draws (quiz_id CHAR(36), question_bank_id VARCHAR(64), question_count INT, sort_order INT);
    CREATE TABLE attempts (id CHAR(36) PRIMARY KEY, code CHAR(32) UNIQUE, quiz_id CHAR(36), student_name VARCHAR(32),
      score INT, total INT, percentage INT, submitted_at VARCHAR(32), timed_out BOOLEAN, submission_reason VARCHAR(8),
      question_snapshot JSON);
    CREATE TABLE attempt_answers (attempt_id CHAR(36), question_id VARCHAR(64), selected_option_id VARCHAR(64),
      correct BOOLEAN, PRIMARY KEY (attempt_id, question_id));
    CREATE TABLE dashboard_audit_outbox (event_id CHAR(36) PRIMARY KEY, payload_json JSON NOT NULL,
      next_attempt_at DATETIME(3) NOT NULL, lease_token CHAR(36), attempts INT NOT NULL DEFAULT 0);
    INSERT INTO categories VALUES ('fixture', 'Fixture');
    ${migration}
  `);
  for (const [id, title] of names) {
    await database.execute("INSERT INTO quizzes VALUES (?, ?, 'Fixture assessment.', 'fixture', 'end', 600, false, ?)",
      [id, title, id !== unrelated]);
    for (let i = 1; i <= 5; i++) {
      const q = `${id}-q${i}`;
      await database.execute("INSERT INTO quiz_questions VALUES (?, ?, ?, ?, ?, false)", [q, id, `Fixture question ${i}?`, q + "-yes", i]);
      await database.execute("INSERT INTO quiz_options VALUES (?, ?, 'Correct option', 1), (?, ?, 'Wrong option', 2)",
        [q + "-yes", q, q + "-no", q]);
    }
  }
  for (const [index, percentage] of [[0, 20], [1, 80]]) {
    const id = `a1000000-0000-4000-8000-00000000000${index + 2}`;
    await database.execute("INSERT INTO attempts VALUES (?, ?, ?, ?, ?, 5, ?, '2026-01-01T00:00:00Z', false, 'manual', '{}')",
      [id, id.replaceAll("-", ""), ground, `<@${fixtures[index]}>`, percentage / 20, percentage]);
  }
}

const authorizations = (request, body) => fixtures.findIndex((_, index) =>
  body.token === sessionToken(index) || (request.headers.cookie ?? "").includes(learnerCookie(index)));

async function serve() {
  await setup();
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://localhost").pathname;
      const data = [];
      for await (const chunk of request) data.push(chunk);
      const body = data.length ? JSON.parse(Buffer.concat(data).toString()) : {};
      const index = authorizations(request, body);
      const send = (value, status = 200) => {
        response.writeHead(status, {"Content-Type": "application/json"});
        response.end(JSON.stringify(value));
      };
      if (path === "/__qa/browser") {
        response.writeHead(302, {"Set-Cookie": learnerCookie(2) + "; Path=/; HttpOnly; SameSite=Lax",
          Location: origin + "/ground-school/" + groundCourse});
        return response.end();
      }
      if (path === "/internal/auth/sessions/introspect" || path === "/auth/me") {
        if (index < 0) return send({active: false}, 401);
        return send({active: true, accountId: String(index + 900), discordId: fixtures[index],
          displayName: "Fixture Learner", discordDisplayName: "Fixture Learner", expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          impersonating: false, status: "ACTIVE", application: "web", csrfToken: "fixture-portal-csrf",
          identities: [{provider: "DISCORD", providerSubject: fixtures[index], active: true}]});
      }
      if (path === "/internal/auth/discord/exams-access") return send({canAccessPrivateQuizzes: false});
      if (path === "/internal/audit-logs/exams") return send({ok: true}, 201);
      if (path === "/admin/me") return send({role: "user"});
      if (path === "/account/avatar") return send({avatarUrl: null});
      if (path === "/ground-school/chat" || path === "/ground-school/status" || path.endsWith("/view-events")) {
        return send({ok: true, enrolled: true, inDiscord: true, hasIfc: true, messages: [], unreadCount: 0});
      }

      const [, area, courseId, quizzes, quizId] = path.split("/");
      if (area !== "courses" || !courseQuizzes.has(courseId) || index < 0) return send({error: "Fixture route not found"}, 404);
      const [progress] = await database.execute(
        "SELECT quiz_id, COUNT(*) AS attemptCount, MAX(percentage) AS bestPercentage FROM attempts WHERE student_name = ? GROUP BY quiz_id",
        [`<@${fixtures[index]}>`]);
      const hasCredit = (id) => progress.some(row => row.quiz_id === id && row.bestPercentage >= 80);
      if (!prerequisites.get(courseId).every(hasCredit)) {
        return send({error: "Prerequisites remain", locked: true, prerequisites: [], hasUnavailablePrerequisites: false}, 403);
      }
      const ids = courseQuizzes.get(courseId);
      if (quizzes === "quizzes") return ids.includes(quizId) ? send({allowed: true}) : send({}, 404);
      const groupId = "a1000000-0000-4000-8000-000000000040";
      return send({course: {id: courseId, slug: "fixture", title: "Fixture Ground School", description: "Fixture course",
        navigationMode: "free", sectionCount: 1,
        sectionGroups: [{id: groupId, courseId, title: "Training material", sortOrder: 0}],
        sections: [{id: "a1000000-0000-4000-8000-000000000041", courseId, title: "Fixture lesson",
          markdown: "Read this fixture lesson.\n\n" + ids.map(id => `{{quiz:${id} required pass:80}}`).join("\n\n"), groupId, sortOrder: 0}],
        quizzes: ids.map(label), activities: [], completedSectionIds: [], takenQuizIds: [], activityProgress: [],
        enrollment: null, quizProgress: progress.map(row => ({quizId: row.quiz_id,
          attemptCount: row.attemptCount, bestPercentage: row.bestPercentage})),
      }});
    } catch (error) {
      console.error(error);
      response.writeHead(500).end();
    }
  });
  server.listen(43858, "localhost");
  await once(server, "listening");
  console.log("Ground School fixture ready on http://localhost:43858");
}

async function verify() {
  const sessions = await Promise.all([0, 1].map(async index => {
    const response = await fetch(origin + "/exams/api/auth/session", {headers: {Cookie: learnerCookie(index)}});
    const {session} = await response.json();
    assert.ok(session?.csrfToken);
    return {Cookie: learnerCookie(index), Origin: origin, "X-CSRF-Token": session.csrfToken};
  }));
  const start = (id, index = 0, courseId) =>
    fetch(origin + `/exams/api/quizzes/${id}/start${courseId ? "?courseId=" + courseId : ""}`,
      {method: "POST", headers: sessions[index]});
  function cookie(response) {
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  function renderedId(startCookie) {
    return attemptIdForStart(JSON.parse(Buffer.from(startCookie.split("=")[1].split(".")[0], "base64url")));
  }
  async function submit(id, startCookie, count, index = 0, view = renderedId(startCookie)) {
    const answers = Object.fromEntries(Array.from({length: count}, (_, i) => [`${id}-q${i + 1}`, `${id}-q${i + 1}-yes`]));
    return fetch(origin + `/exams/api/quizzes/${id}/attempt/submit`, {
      method: "POST", headers: {...sessions[index], Cookie: sessions[index].Cookie + "; " + startCookie},
      body: JSON.stringify({answers, renderedAttemptId: view}),
    });
  }
  async function attempt(response) {
    const content = await response.json();
    assert.equal(response.status, 200, JSON.stringify(content));
    assert.ok(content.attemptId);
    return content.attemptId;
  }
  async function expire(id, index = 0) {
    await database.execute("UPDATE ground_school_quiz_retry SET retry_at = UNIX_TIMESTAMP() WHERE quiz_id = ? AND learner_discord_id = ?",
      [id, fixtures[index]]);
  }
  async function failure(id, index = 0) {
    const [[row]] = await database.execute("SELECT percentage, retry_at, recorded_at FROM ground_school_quiz_failures WHERE attempt_id = ? AND learner_discord_id = ?",
      [id, fixtures[index]]);
    return row;
  }
  const material = () => fetch(origin + "/ground-school/" + groundCourse, {headers: sessions[0]}).then(r => r.text());

  assert.equal((await start(tower, 0, groundCourse)).status, 404);
  assert.equal((await start(mock1)).status, 404);
  assert.equal((await start(tower, 1)).status, 200, "Prior pass retains credit");
  assert.match(await material(), /Read this fixture lesson/);
  const starts = (await Promise.all([...Array(4)].map(() => start(ground)))).map(cookie);
  assert.equal(new Set(starts).size, 1);
  const firstCookie = starts[0];
  const submissions = await Promise.all([...Array(4)].map(() => submit(ground, firstCookie, 3).then(attempt)));
  assert.deepEqual([...new Set(submissions)], [renderedId(firstCookie)]);
  const first = await failure(submissions[0]);
  assert.equal(first.retry_at - first.recorded_at, day, "Historical failure did not count");
  const locked = await start(ground);
  assert.equal(locked.status, 409);
  assert.equal((await locked.json()).retry.retryAt, first.retry_at);
  assert.equal((await start(ground, 1)).status, 200, "Other learner stays independent");
  assert.match(await material(), /Read this fixture lesson/);
  assert.equal((await start(tower)).status, 404, "Failure does not grant progression");

  const otherCookie = cookie(await start(unrelated));
  const other = await attempt(await submit(unrelated, otherCookie, 0));
  assert.equal(await failure(other), undefined);
  assert.equal((await start(unrelated)).status, 200, "Same-name unrelated quiz is unaffected");

  for (const days of [1, 14, 1, 1, 14]) {
    await expire(ground);
    const current = cookie(await start(ground));
    assert.notEqual(current, firstCookie);
    assert.equal(await attempt(await submit(ground, current, 5, 0, renderedId(firstCookie))), submissions[0],
      "An old form returns its prior result and does not grade the newly issued start");
    const id = await attempt(await submit(ground, current, 3));
    const row = await failure(id);
    assert.equal(row.retry_at - row.recorded_at, days * day);
  }

  await expire(ground);
  const pass = await attempt(await submit(ground, cookie(await start(ground)), 4));
  assert.equal(await failure(pass), undefined);
  assert.equal((await start(ground)).status, 200, "Exactly 80% starts no cooldown");
  await attempt(await submit(tower, cookie(await start(tower)), 4));
  const final1 = await attempt(await submit(mock1, cookie(await start(mock1)), 3));
  assert.ok(await failure(final1));
  assert.equal((await start(mock1)).status, 409);
  assert.equal((await start(mock2)).status, 200, "The other final mock is independent");
  const [[count]] = await database.execute("SELECT COUNT(*) AS n FROM ground_school_quiz_failures WHERE learner_discord_id = ?", [fixtures[0]]);
  assert.equal(count.n, 7, "Each graded failure creates exactly one outbox row");
  console.log("PASS: cycle, exact expiry, repeat, 80%, historical credit, course material, prerequisites, isolation and concurrent start/submit");
}

if (process.argv[2] === "serve") await serve();
else {
  try { await verify(); }
  finally { await database.end(); }
}
