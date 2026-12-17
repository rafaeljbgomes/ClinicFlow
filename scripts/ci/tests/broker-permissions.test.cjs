"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const identities = read("deploy/helm/platform/files/bootstrap/service-identities.conf")
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split(/\s+/))
  .map(([service, , , write, , topicWrite]) => ({ service, write, topicWrite }));

const consumers = identities
  .map((identity) => ({
    ...identity,
    deadLetterKey: read(`${identity.service}/src/main/resources/application.yml`)
      .match(/^\s*dead-letter-routing-key:\s*(\S+)/m)?.[1],
  }))
  .filter(({ deadLetterKey }) => deadLetterKey);

test("finds the services that declare a dead-letter routing key", () => {
  assert.deepEqual(consumers.map(({ service }) => service), ["clinical-service", "notification-service"]);
});

for (const { service, write, topicWrite, deadLetterKey } of consumers) {
  test(`${service} may write the dead-letter routing key of its queue`, () => {
    assert.match(deadLetterKey, new RegExp(topicWrite));
  });

  test(`${service} may not publish to the shared event exchange`, () => {
    assert.doesNotMatch("therapy.events.exchange", new RegExp(write));
  });

  test(`${service} may not write another consumer's dead-letter routing key`, () => {
    const others = consumers.filter((other) => other.service !== service);

    assert.deepEqual(others.filter((other) => new RegExp(topicWrite).test(other.deadLetterKey)), []);
  });
}
