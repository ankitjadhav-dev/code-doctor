import { describe, expect, it } from 'vitest';
import { requireIsolatedPostgres } from './isolated-postgres';

describe('integration database safety boundary', () => {
  it.each(['postgresql://localhost/code_doctor_test', 'postgres://127.0.0.1:5432/code_doctor_test_' + 'a'.repeat(32) + '?schema=public'])('accepts explicitly named loopback test databases', (url) => {
    expect(() => requireIsolatedPostgres(url)).not.toThrow();
  });
  it.each(['postgresql://localhost/code_doctor', 'postgresql://host.example/code_doctor_test', 'postgresql://localhost/code_doctor_test?host=elsewhere', 'postgresql://localhost/code_doctor_test?schema=some_other_schema', 'invalid'])('rejects development and redirected targets before fixture writes', (url) => {
    expect(() => requireIsolatedPostgres(url)).toThrow('dedicated loopback');
  });
});
