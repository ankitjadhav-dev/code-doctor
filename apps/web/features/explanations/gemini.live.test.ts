// @vitest-environment node
// Explicit opt-in smoke only. One user request (up to three provider attempts), using invented counts;
// no real account, workspace, repository identifiers or evidence are accessed.
import { expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/analyses/[analysisId]/explanations/route';
vi.mock('@/server/authorization', () => ({requireWorkspace: async () => ({organization:{id:'smoke-workspace'}})}));
vi.mock('@code-doctor/database', () => ({db:{
  analysisRun:{findFirst:async()=>({status:'COMPLETED',findings:[{ruleId:'javascript/no-empty-catch',severity:'MEDIUM'}]})},
  organization:{updateMany:async()=>({count:1})},
}}));
vi.mock('@/lib/env', () => ({env:{
  GEMINI_API_KEY:process.env.GEMINI_API_KEY, GEMINI_MODEL:process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
  NEXT_PUBLIC_APP_URL:'http://localhost:3000',
}}));
it.skipIf(process.env.CODE_DOCTOR_LIVE_GEMINI !== '1')('validates a Gemini plan for synthetic counts through the consent-gated route',async()=>{
  const origin='http://localhost:3000';
  const init:RequestInit & {duplex:'half'}={method:'POST',duplex:'half',headers:{origin,'content-length':'0','x-code-doctor-consent':'share-rule-counts'},body:new ReadableStream({start(c){c.close();}})};
  const res=await POST(new Request(origin+'/api/v1/analyses/smoke/explanations',init),{params:Promise.resolve({analysisId:'smoke'})});
  if (!res.ok) throw new Error('Guided review HTTP '+res.status+': '+(await res.json()).message);
  const review=await res.json();
  expect(review.source).toBe('gemini'); // An outage fallback isn't proof of a live provider success.
  expect(review.recommendations).toHaveLength(1);
  expect(review.recommendations[0]).toMatchObject({ruleId:'javascript/no-empty-catch',severity:'MEDIUM',count:1});
},55000);
