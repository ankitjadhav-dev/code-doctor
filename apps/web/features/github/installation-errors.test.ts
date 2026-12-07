import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { installationFailure } from './installation-errors';
import { appSigningKey } from './app-key.server';

describe('operator-safe installation diagnostics', () => {
  it.each([
    [{code:'P2025'},409,'BOUND'], [{status:404},404,'UNAVAILABLE'],
    [{status:403,response:{headers:{'x-ratelimit-remaining':'0'}}},429,'LIMITED'],
    [{status:429},429,'LIMITED'], [{status:403},403,'PERMISSION'],
    [new Error('ADMIN_REQUIRED'),403,'PERMISSION'], [new Error('INVALID_LOGIN'),400,'INPUT'],
    [new Error('INVALID_APP_KEY'),503,'APP_CONFIG'], [{status:401},503,'APP_CONFIG'],
    [new Error('IDENTITY_REQUIRED'),401,'ACCOUNT'], [null,503,'SERVICE'],
  ])('maps a failure to a fixed safe response', (input, status, code) => {
    expect(installationFailure(input)).toMatchObject({status,body:{code}});
  });
  it('never returns provider messages, response bodies, stack or request headers', () => {
    const confidential = 'should-never-leave-the-server';
    const result = installationFailure({message:confidential,request:{headers:{authorization:confidential}},response:{body:confidential}});
    expect(JSON.stringify(result)).not.toContain(confidential);
  });
  it('accepts actual multiline and escaped PEM without changing key material', () => {
    const pem = generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs1'}).toString().trim();
    expect(appSigningKey(pem.replaceAll('\n','\\n'))).toBe(pem);
    expect(appSigningKey(pem.replaceAll('\n','\r\n'))).toBe(pem);
    expect(()=>appSigningKey('unparseable-value')).toThrow(/^INVALID_APP_KEY$/);
  });
});
