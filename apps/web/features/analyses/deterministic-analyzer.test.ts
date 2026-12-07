import { describe, expect, it } from 'vitest';
import { analyzeJavaScriptSource, analyzeSourceBatch, MAX_FINDINGS } from './deterministic-analyzer';

describe('analyzeJavaScriptSource', () => {
  it.each([
    ['javascript/no-debugger', 'debugger;', 'const message = "debugger";'],
    ['javascript/no-console', 'console.log("debug");', 'const consoleName = "console.log";'],
    ['javascript/no-empty-catch', 'try { work(); } catch {}', 'try { work(); } catch (error) { report(error); }'],
    ['javascript/no-warning-comment', '// TODO: replace this', 'const note = "// TODO: replace this";'],
    ['javascript/no-dynamic-eval', 'eval(input);', 'const label = "eval(input)";'],
    ['javascript/no-dynamic-function', 'new Function("return 1");', 'const label = "new Function";'],
    ['javascript/no-throw-literal', 'throw "failure";', 'throw new Error("failure");'],
    ['typescript/no-non-null-assertion', 'read(input!);', 'read(!input);'],
    ['javascript/no-string-timer', 'setTimeout("run()", 10);', 'setTimeout(run, 10);'],
    ['javascript/no-duplicate-case', 'switch (x) { case "a": break; case "a": break; }', 'switch (x) { case "1": break; case 1: break; }'],
    ['javascript/no-boolean-ternary', 'const yes = input ? true : false;', 'const yes = input ? "true" : false;'],
    ['javascript/no-nested-ternary', 'const n = x ? a : (y ? b : c);', 'const n = x ? a : format(y ? b : c);'],
  ])('detects %s only in executable syntax or real comments', (ruleId, positive, negative) => {
    expect(analyzeJavaScriptSource('src/example.ts', positive).some((item) => item.ruleId === ruleId)).toBe(true);
    expect(analyzeJavaScriptSource('src/example.ts', negative).some((item) => item.ruleId === ruleId)).toBe(false);
  });

  it('reports each implemented deterministic rule with source evidence', () => {
    const findings = analyzeJavaScriptSource('src/example.ts', `// TODO: replace this\ndebugger;\nconsole.log('visible');\ntry { work(); } catch (error) {}\neval(input);\nnew Function('return 1');`);
    expect(findings.map((item) => item.ruleId)).toEqual(expect.arrayContaining(['javascript/no-warning-comment', 'javascript/no-debugger', 'javascript/no-console', 'javascript/no-empty-catch', 'javascript/no-dynamic-eval', 'javascript/no-dynamic-function']));
    expect(findings.every((item) => item.filePath === 'src/example.ts' && item.line > 0 && item.column > 0 && item.excerpt)).toBe(true);
  });

  it('does not treat strings or comments as executable syntax', () => {
    const findings = analyzeJavaScriptSource('src/safe.ts', `const message = 'debugger; eval(input); console.log(); // TODO';\n// console.log('comment only')\n/* FIXME in a comment is intentionally reported */`);
    expect(findings.map((item) => item.ruleId)).toEqual(['javascript/no-warning-comment']);
  });

  it('recognizes a catch block containing only comments as empty', () => {
    const findings = analyzeJavaScriptSource('src/empty.ts', 'try { work(); } catch { /* ignored */ }');
    expect(findings.some((item) => item.ruleId === 'javascript/no-empty-catch')).toBe(true);
  });

  it('does not flag references, lookalike object methods, regexes, or shadowed globals', () => {
    const src = 'const pattern = /eval.TODO/; object.eval(input); const log = console.log; function f(Function: any) { return new Function(); }';
    expect(analyzeSourceBatch([{ path: 'app.ts', content: src }])).toMatchObject({ findings: [], filesAnalyzed: 1 });
  });

  it.each([
    ['src/a.server.ts', 'console.log("request")'],
    ['app/api/example/route.ts', 'console.debug("timing")'],
    ['src/server/io.ts', 'console.log("ready")'],
    ['actions.ts', '"use strict"; "use server"; console.log("done")'],
    ['client.ts', 'console.warn("issue"); console.error("retry"); console.info("notice")'],
  ])('suppresses operational/server logging in %s', (file, source) => {
    expect(analyzeJavaScriptSource(file, source)).toEqual([]);
  });

  it('only reports the safe syntax token for duplicate literals and string timers', () => {
    const src = 'switch (key) { case "private": break;\n case "private": break; }\nsetInterval("private", 100);';
    expect(analyzeJavaScriptSource('ui.ts', src)).toEqual(expect.arrayContaining([
      expect.objectContaining({ ruleId: 'javascript/no-duplicate-case', line: 2, column: 2, excerpt: 'case' }),
      expect.objectContaining({ ruleId: 'javascript/no-string-timer', line: 3, column: 1, excerpt: 'setInterval' }),
    ]));
    expect(analyzeJavaScriptSource('ui.ts', 'function f(setTimeout: any) { setTimeout("private", 1); }')).toEqual([]);
    expect(analyzeJavaScriptSource('ui.ts', 'switch(x) {case value: break; case value: break;}')).toEqual([]);
  });
  it('reports only the rules applicable to successfully parsed files', () => {
    expect(analyzeSourceBatch([{ path: 'a.js', content: 'const v = 1;' }, { path: 'bad.ts', content: 'function )' }]).rulesEvaluated).toBe(11);
    expect(analyzeSourceBatch([{ path: 'a.mts', content: 'const v = 1;' }]).rulesEvaluated).toBe(12);
    expect(analyzeSourceBatch([]).rulesEvaluated).toBe(0);
  });

  it('retains only safe syntax tokens, not source lines, values or comment bodies', () => {
    const src = 'console.log("sensitive"); // TODO: sensitive\nthrow "sensitive";';
    const findings = analyzeJavaScriptSource('app.ts', src);
    expect(findings.map(f => f.excerpt).sort()).toEqual(['TODO', 'console', 'throw']);
    expect(JSON.stringify(findings)).not.toContain('sensitive"');
  });

  it('reports truncated findings and malformed input without inventing clean coverage', () => {
    const batch = analyzeSourceBatch([{ path: 'ok.ts', content: 'debugger;'.repeat(MAX_FINDINGS + 1) }, { path: 'bad.ts', content: 'function )' }]);
    expect(batch).toMatchObject({ filesAnalyzed: 1, malformedFiles: 1, findingsTruncated: true });
    expect(batch.findings).toHaveLength(MAX_FINDINGS);
    expect(() => analyzeSourceBatch([{ path: 'ok.ts', content: 'debugger;' }], { deadline: Date.now() - 1 })).toThrow('ANALYSIS_TIMEOUT');
  });
});
