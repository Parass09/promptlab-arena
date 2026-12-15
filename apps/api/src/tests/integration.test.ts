import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { createApp } from '../index.js';

let server: http.Server;
let baseUrl = '';
let authCookie = '';
let supportProjectId = '';

describe('PROMPTLAB ARENA Integration Tests (Run Pipeline & CI Gate)', () => {
  before(async () => {
    await connectDatabase();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}/api/v1`;

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@promptlab.dev', password: 'PromptLab123!' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie?.includes('HttpOnly'));
    authCookie = setCookie!.split(';')[0]!;

    const projRes = await fetch(`${baseUrl}/projects`, { headers: { Cookie: authCookie } });
    const projData = (await projRes.json()) as { projects: Array<{ id: string; slug: string }> };
    const support = projData.projects.find((p) => p.slug === 'support-copilot-prod');
    assert.ok(support, 'Seeded support-copilot-prod project must exist');
    supportProjectId = support.id;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
  });

  it('seeds 30 test cases and 3 pre-computed multi-model runs with full matrix & analytics', async () => {
    const dsRes = await fetch(`${baseUrl}/projects/${supportProjectId}/datasets`, {
      headers: { Cookie: authCookie },
    });
    const { datasets } = (await dsRes.json()) as { datasets: Array<{ testCaseCount: number }> };
    assert.equal(datasets[0]!.testCaseCount, 30);

    const matrixRes = await fetch(`${baseUrl}/projects/${supportProjectId}/runs/matrix`, {
      headers: { Cookie: authCookie },
    });
    const { matrix } = (await matrixRes.json()) as {
      matrix: { rows: unknown[]; columns: unknown[]; cells: Record<string, unknown> };
    };
    assert.equal(matrix.rows.length, 30);
    assert.equal(matrix.columns.length, 9);
    assert.equal(Object.keys(matrix.cells).length, 270);

    const analyticsRes = await fetch(`${baseUrl}/projects/${supportProjectId}/analytics`, {
      headers: { Cookie: authCookie },
    });
    const { analytics } = (await analyticsRes.json()) as {
      analytics: { scoreTrend: unknown[]; galaxy: unknown[]; frontier: unknown[] };
    };
    assert.ok(analytics.scoreTrend.length >= 3);
    assert.ok(analytics.galaxy.length >= 9);
    assert.ok(analytics.frontier.length >= 1);
  });

  it('executes CI/CD regression gate (PASS on v3, FAIL on v1) and records human feedback', async () => {
    // 1. Mint project API key
    const keyRes = await fetch(`${baseUrl}/projects/${supportProjectId}/api-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: authCookie },
      body: JSON.stringify({ name: 'Integration Test CI Key' }),
    });
    assert.equal(keyRes.status, 201);
    const { rawKey } = (await keyRes.json()) as { rawKey: string };
    assert.ok(rawKey.startsWith('pl_live_'));

    // 2. CI Gate PASS on v3
    const ciPass = await fetch(`${baseUrl}/ci/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': rawKey },
      body: JSON.stringify({
        project: 'support-copilot-prod',
        prompt: 'refund-policy-copilot',
        version: 3,
        models: [{ provider: 'anthropic', model: 'claude-3-5-sonnet' }],
        minScore: 0.8,
      }),
    });
    assert.equal(ciPass.status, 200);
    const passData = (await ciPass.json()) as { passed: boolean; runId: string; summary: { avgScore: number } };
    assert.equal(passData.passed, true);
    assert.ok(passData.summary.avgScore >= 0.8);

    // 3. CI Gate FAIL on v1 (plain-text prompt fails JSON schema + minScore 0.85)
    const ciFail = await fetch(`${baseUrl}/ci/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': rawKey },
      body: JSON.stringify({
        project: 'support-copilot-prod',
        prompt: 'refund-policy-copilot',
        version: 1,
        models: [{ provider: 'openai', model: 'gpt-4o' }],
        minScore: 0.85,
      }),
    });
    assert.equal(ciFail.status, 200);
    const failData = (await ciFail.json()) as { passed: boolean; gateReasons: string[] };
    assert.equal(failData.passed, false);
    assert.ok(failData.gateReasons.length > 0);

    // 4. Submit human feedback on a result and verify agreement stats update
    const resList = await fetch(`${baseUrl}/projects/${supportProjectId}/runs/${passData.runId}/results`, {
      headers: { Cookie: authCookie },
    });
    const { results } = (await resList.json()) as { results: Array<{ id: string }> };
    assert.equal(results.length, 30);

    const fbRes = await fetch(
      `${baseUrl}/projects/${supportProjectId}/runs/${passData.runId}/results/${results[0]!.id}/feedback`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: authCookie },
        body: JSON.stringify({ feedback: 'up' }),
      },
    );
    assert.equal(fbRes.status, 200);
    const fbData = (await fbRes.json()) as { humanAgreement: { totalVotes: number; agreementPct: number } };
    assert.ok(fbData.humanAgreement.totalVotes >= 1);
    assert.ok(fbData.humanAgreement.agreementPct > 0);
  });
});
