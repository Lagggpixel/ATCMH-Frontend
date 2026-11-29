import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {initialExercise} from "./engine";
import {createScenarioExercise, scenarioFromExercise} from "./scenarios";
import {MemoryStore} from "./session-test-store";
import {SessionService} from "./server/session-service";
import {createPocketProxy} from "./server/pocket-proxy";
import {POST as receiveNotification} from "../app/api/internal/sweatbox/notification/route";

test("authorized speech preparation uses the same cache scope as playback", async t => {
  const key = randomUUID() + randomUUID(), token = randomUUID() + randomUUID();
  const namespace = "https://simulator.test";
  const config = {SWEATBOX_NOTIFICATION_KEY: key, SPEECH_SERVICE_URL: "http://127.0.0.1:3001/", SPEECH_SERVICE_TOKEN: token, FRONTEND_PUBLIC_ORIGIN: namespace};
  const prior = Object.fromEntries(Object.keys(config).map(name => [name, process.env[name]]));
  Object.assign(process.env, config);
  const upstream = t.mock.method(globalThis, "fetch", async (_url: URL, _init: RequestInit) =>
    new Response(new Uint8Array(), {headers: {"content-type": "application/vnd.atcmh.pcm-stream"}}));
  const sessionId = randomUUID(), text = "Speedbird one zero four, request taxi";
  function callback(credential: string, scope = sessionId) {
    return new Request("http://localhost/api/internal/sweatbox/notification", {method: "POST",
      headers: {authorization: `Bearer ${credential}`}, body: JSON.stringify({kind: "prepare-speech", notice: {scope, texts: [text]}})});
  }
  try {
    assert.equal((await receiveNotification(callback("wrong-key"))).status, 401);
    assert.equal((await receiveNotification(callback(key, "invalid-scope"))).status, 400);
    assert.equal(upstream.mock.callCount(), 0);
    assert.equal((await receiveNotification(callback(key))).status, 204);
    const proxy = createPocketProxy(async () => ({accountId: "listener"}), error => {throw error;}, () => namespace, fetch, async () => text);
    const played = await proxy(new Request("http://localhost/api/simulator/pocket-speech", {method: "POST", headers: {"content-type": "application/json"},
      body: JSON.stringify({text: "client text", voice: "george", reference: {sessionId, messageId: randomUUID()}})}));
    await played.arrayBuffer();
    assert.equal(upstream.mock.callCount(), 2);
    const [prepared, playback] = upstream.mock.calls.map(call => JSON.parse(String(call.arguments[1].body)));
    assert.equal(prepared.priority, "prepare");
    assert.equal(playback.priority, "play");
    assert.equal(prepared.scopeId, playback.scopeId);
    assert.equal(prepared.voice, playback.voice);
    assert.equal(prepared.text, playback.text);
  } finally {
    for (const [name, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test("ATCMH joining never triggers speculative speech generation", async () => {
  const store = new MemoryStore(), service = new SessionService(store, () => 1000);
  const definition = scenarioFromExercise(initialExercise(), "Radio preparation"), aircraftKey = definition.aircraft[0].key;
  definition.events = [{id: "call", title: "Call", trigger: {type: "time", at: 30}, actions: [{type: "transmission", aircraftKey, text: "Request ILS approach"}]}];
  const source = createScenarioExercise(definition, randomUUID(), randomUUID());
  const actor = {accountId: "mentor", staff: true}, session = await service.create(actor, "Radio", source.exercise, source.runtime);
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {requests++; return new Response();}) as typeof fetch;
  try {
    await service.join(actor, session.id, "staff", randomUUID());
    await assert.rejects(service.join({accountId: "other", staff: true}, session.id, "staff", randomUUID()));
    assert.equal(requests, 0);
  } finally {globalThis.fetch = original;}
});
