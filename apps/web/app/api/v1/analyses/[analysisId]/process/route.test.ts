import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireWorkspace, processQueuedAnalysis, ProcessingError } = vi.hoisted(() => ({
  requireWorkspace: vi.fn(), processQueuedAnalysis: vi.fn(),
  ProcessingError: class extends Error { constructor(public code: string) { super(code); } },
}));
vi.mock('@/server/authorization', () => ({ requireWorkspace }));
vi.mock('@/features/analyses/analysis-processing.service', () => ({ processQueuedAnalysis, ProcessingError }));
import { POST } from './route';

const url = 'https://doctor.example/api/v1/analyses/run_1/process';
const params = Promise.resolve({ analysisId: 'run_1' });

describe('processing endpoint', () => {
  beforeEach(() => { vi.resetAllMocks(); requireWorkspace.mockResolvedValue({ organization: { id: 'org_current' } }); });

  it('uses the authenticated workspace, never IDs or SHAs from the request body', async () => {
    processQueuedAnalysis.mockResolvedValue({ id: 'run_1', status: 'COMPLETED' });
    const request = new NextRequest(url, { method: 'POST', headers: { origin: 'https://doctor.example' }, body: JSON.stringify({ organizationId: 'foreign', commitSha: 'client-selected' }) });
    const response = await POST(request, { params });
    expect(processQueuedAnalysis).toHaveBeenCalledWith('run_1', 'org_current');
    expect(await response.json()).toEqual({ id: 'run_1', status: 'COMPLETED' });
  });
  it('does not permit browser calls from another origin', async () => {
    const response = await POST(new NextRequest(url, { method: 'POST', headers: { origin: 'https://elsewhere.example' } }), { params });
    expect(response.status).toBe(403);
    expect(requireWorkspace).not.toHaveBeenCalled();
  });
  it('rejects unauthenticated requests before any analysis work', async () => {
    requireWorkspace.mockRejectedValue(new Error('UNAUTHENTICATED'));
    const response = await POST(new NextRequest(url, { method: 'POST' }), { params });
    expect(response.status).toBe(401);
    expect(processQueuedAnalysis).not.toHaveBeenCalled();
  });
  it.each([['BUSY', 429], ['RATE_LIMITED', 429], ['NOT_FOUND', 404], ['NOT_PROCESSABLE', 409]] as const)(
    'returns %s without exposing internal information', async (code, status) => {
      processQueuedAnalysis.mockRejectedValue(new ProcessingError(code));
      const response = await POST(new NextRequest(url, { method: 'POST' }), { params });
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ code, message: expect.any(String) });
    },
  );
});
