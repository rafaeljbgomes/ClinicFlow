const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = file => fs.readFileSync(file, 'utf8');
const alpineImages = ['patient-service', 'appointment-service', 'clinical-service', 'notification-service', 'frontend', 'deploy/gateway', 'docker/postgres'];

test('Compose and the platform chart pin the same RabbitMQ image', () => {
  const pin = /image: (rabbitmq:\S+@sha256:[0-9a-f]{64})/g;
  const compose = [...read('docker-compose.yml').matchAll(pin)].map(match => match[1]);
  const chart = [...read('deploy/helm/platform/values.yaml').matchAll(pin)].map(match => match[1]);

  const pins = new Set([...compose, ...chart]);

  assert.ok(compose.length && chart.length);
  assert.equal(pins.size, 1, [...pins].join(' differs from '));
});

test('Compose, the controller chart and the provenance record pin the same Traefik image', () => {
  const [, version, digest] = read('deploy/gateway/Dockerfile').match(/^FROM traefik:v(\S+)@(sha256:[0-9a-f]{64})/);
  const values = read('deploy/helm/gateway-controller/values.yaml');
  const provenance = JSON.parse(read('deploy/gateway/provenance.json'));

  const pins = {
    chartAppVersion: read('deploy/helm/gateway-controller/Chart.yaml').match(/^appVersion: "(.+)"/m)[1],
    chartVersionOverride: values.match(/versionOverride: v(\S+)/)[1],
    chartTag: values.match(/tag: v(\S+)/)[1],
    chartDigest: values.match(/digest: (\S+)/)[1],
    provenanceProxy: provenance.traefikProxy,
    provenanceImage: provenance.image
  };

  assert.deepEqual(pins, {
    chartAppVersion: version,
    chartVersionOverride: version,
    chartTag: version,
    chartDigest: digest,
    provenanceProxy: version,
    provenanceImage: `traefik:v${version}@${digest}`
  });
});

for (const directory of alpineImages) test('image upgrades every OS package: ' + directory, () => {
  const dockerfile = read(directory + '/Dockerfile').replace(/\\\r?\n\s*/g, ' ');

  const packages = [...dockerfile.matchAll(/apk upgrade --no-cache([^&\r\n]*)/g)].map(match => match[1].trim());

  assert.deepEqual(packages, [''], 'apk upgrade must not name packages (ADR-036)');
});

test('every workflow step that builds service images passes the Maven cache', () => {
  const steps = ['_backend-service.yml', 'system.yml'].flatMap(file => read('.github/workflows/' + file).split(/\r?\n/))
    .filter(line => /(Build-ComponentImage|Build-Images|Invoke-Dast)\.ps1/.test(line));

  const uncached = steps.filter(line => !line.includes('-MavenUserHome "$HOME/.m2"'));

  assert.equal(steps.length, 4);
  assert.deepEqual(uncached, []);
});

test('every workflow step that builds the frontend image passes the npm cache', () => {
  const steps = ['frontend.yml', 'system.yml'].flatMap(file => read('.github/workflows/' + file).split(/\r?\n/))
    .filter(line => /(Build-ComponentImage|Build-Images|Invoke-Dast)\.ps1/.test(line));

  const uncached = steps.filter(line => !line.includes('-NpmCache "$HOME/.npm"'));

  assert.equal(steps.length, 4);
  assert.deepEqual(uncached, []);
});

test('only jobs that run npm ci may save the npm cache', () => {
  const jobs = fs.readdirSync('.github/workflows').flatMap(file => read('.github/workflows/' + file).split(/\r?\n(?=  [a-z-]+:\r?\n)/));

  const saving = jobs.filter(job => /npm-cache: install/.test(job));
  const empty = saving.filter(job => !/Invoke-FrontendPhase\.ps1 -Phase Install/.test(job));

  assert.equal(saving.length, 3);
  assert.deepEqual(empty, []);
});
