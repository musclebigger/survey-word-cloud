import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

const base = __ENV.BASE_URL || 'http://127.0.0.1:8080';
const json = { headers: { 'Content-Type': 'application/json' } };

export const options = {
  scenarios: { burst: { executor: 'per-vu-iterations', vus: 200, iterations: 1, maxDuration: '30s' } },
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate==0'], 'http_req_duration{operation:submit}': ['p(95)<2000'] },
};

function expect(response, status) {
  if (!check(response, { [`status ${status}`]: (result) => result.status === status })) {
    throw new Error(`Expected ${status}, received ${response.status}`);
  }
  return response;
}

function login() {
  if (!__ENV.SURVEY_HOST_PASSWORD) throw new Error('Set SURVEY_HOST_PASSWORD');
  expect(http.post(`${base}/api/host/login`, JSON.stringify({ password: __ENV.SURVEY_HOST_PASSWORD }), json), 204);
}

export function setup() {
  login();
  const event = expect(http.post(`${base}/api/host/events`, '{"name":"k6 concurrency test"}', json), 201).json('id');
  const question = expect(http.post(`${base}/api/host/events/${event}/questions`, '{"prompt":"What matters most?"}', json), 201).json('id');
  return { event, question, startAt: Date.now() + 3000 };
}

export default function ({ event, question, startAt }) {
  const url = `${base}/api/events/${event}`;
  expect(http.post(`${url}/join`), 200);
  sleep(Math.max(0, (startAt - Date.now()) / 1000));
  const group = exec.vu.idInTest % 2 ? '协作' : '效率';
  const body = JSON.stringify({ question_id: question, keywords: ['沟通', group] });
  expect(http.post(`${url}/submissions`, body, { ...json, tags: { operation: "submit" } }), 201);
  expect(http.post(`${url}/submissions`, body, json), 200);
}

export function teardown({ event }) {
  login();
  const stats = expect(http.get(`${base}/api/host/events/${event}/results`), 200).json();
  if (!check(stats, {
    '200 stored submissions': (result) => result.submission_count === 200,
    'exact keyword totals': (result) => result.keywords.map((keyword) => keyword.count).join(',') === '200,100,100',
  })) {
    throw new Error('Stored results differ from submitted answers');
  }
}
