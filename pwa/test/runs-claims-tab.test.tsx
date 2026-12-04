// The programme screen's Runs & claims tab (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3, §4 and §6): its
// clients, its Claims panel with Break, and its Runs panel. Every fetch is injected; no case reaches a server. Placeholders only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../src/lib/api';
import { clearAuthLost } from '../src/lib/auth';

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

afterEach(() => { clearAuthLost(); vi.restoreAllMocks(); });

describe('the two clients, one per door', () => {
  it('projectClaims asks GET /api/claims for one project, its name encoded', async () => {
    const spy = vi.fn(async () => jsonResponse(200, { ok: true, claims: [], recentlyLapsed: [] }));
    const answer = await createApi(spy as unknown as typeof fetch).projectClaims('project a');
    expect(answer).toEqual({ ok: true, claims: [], recentlyLapsed: [] });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit | undefined];
    expect(url).toBe('/api/claims?project=project%20a');
    expect(init?.method ?? 'GET').toBe('GET');
  });

  it('breakClaim posts to the break door with no body, and a refusal rejects with its body', async () => {
    const spy = vi.fn(async () => jsonResponse(200, { ok: true, state: 'broken' }));
    expect(await createApi(spy as unknown as typeof fetch).breakClaim(87)).toEqual({ ok: true, state: 'broken' });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/claims/87/break');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    const refused = vi.fn(async () => jsonResponse(409, { ok: false, error: 'claim-terminal', state: 'lapsed' }));
    await expect(createApi(refused as unknown as typeof fetch).breakClaim(87)).rejects.toMatchObject({ status: 409, body: { error: 'claim-terminal', state: 'lapsed' } });
  });
});
