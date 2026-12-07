import ts from 'typescript';

type Category = 'CODE_QUALITY' | 'SECURITY' | 'ERROR_HANDLING' | 'MAINTAINABILITY';
type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
type Rule = { title: string; description: string; category: Category; severity: Severity };
const rules = {
  'javascript/no-debugger': { title: 'Debugger statement', description: 'A debugger statement can pause execution when a debugger is attached.', category: 'CODE_QUALITY', severity: 'MEDIUM' },
  'javascript/no-console': { title: 'Console call', description: 'Review this console call for production logging policy. Its presence does not prove sensitive data was logged.', category: 'CODE_QUALITY', severity: 'LOW' },
  'javascript/no-dynamic-eval': { title: 'Direct eval call', description: 'This call evaluates a string as code. Review the origin of the argument; this check does not establish exploitability.', category: 'SECURITY', severity: 'HIGH' },
  'javascript/no-dynamic-function': { title: 'Dynamic function construction', description: 'The Function constructor can compile strings at runtime. Prefer an explicit function where possible.', category: 'SECURITY', severity: 'HIGH' },
  'javascript/no-empty-catch': { title: 'Catch with no statements', description: 'This catch has no executable statements. Confirm that suppressing the error is intentional.', category: 'ERROR_HANDLING', severity: 'MEDIUM' },
  'javascript/no-warning-comment': { title: 'Maintenance marker', description: 'A TODO or FIXME comment marks work to review; consider linking it to a tracked task.', category: 'MAINTAINABILITY', severity: 'LOW' },
  'javascript/no-throw-literal': { title: 'Literal thrown as an error', description: 'This throw uses a primitive literal. An Error instance provides a conventional stack and message.', category: 'ERROR_HANDLING', severity: 'MEDIUM' },
  'typescript/no-non-null-assertion': { title: 'Unchecked non-null assertion', description: 'The postfix assertion removes nullability from the static type without performing a runtime check.', category: 'MAINTAINABILITY', severity: 'LOW' },
  'javascript/no-string-timer': { title: 'String passed to a timer', description: 'Browser timers can evaluate a string callback as code; other runtimes may reject it. Pass a function. No untrusted data flow was verified.', category: 'SECURITY', severity: 'MEDIUM' },
  'javascript/no-duplicate-case': { title: 'Repeated literal switch case', description: 'An earlier case compares equal to this literal. Direct matching enters the first case; check for a copy/paste error or intentional fallthrough.', category: 'ERROR_HANDLING', severity: 'MEDIUM' },
  'javascript/no-nested-ternary': { title: 'Nested conditional expression', description: 'One result arm selects between two more values. A named intermediate value or explicit branch can make the decision easier to review.', category: 'MAINTAINABILITY', severity: 'LOW' },
  'javascript/no-boolean-ternary': { title: 'Redundant Boolean conditional', description: 'Both arms return opposite Boolean literals. Consider Boolean(condition) or !condition while preserving coercion.', category: 'CODE_QUALITY', severity: 'LOW' },
} as const satisfies Record<string, Rule>;

export type DeterministicFinding = Rule & { ruleId: string; filePath: string; line: number; column: number; excerpt: string };
export const MAX_FINDINGS = 500;
const ruleCount = Object.keys(rules).length;
const jsRuleCount = Object.keys(rules).filter(id => id.startsWith('javascript/')).length;
function unparenthesized(expr: ts.Expression) {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return expr;
}

function literalCaseKey(input: ts.Expression) {
  const expr = unparenthesized(input);
  if (ts.isStringLiteralLike(expr)) return 'str:' + expr.text;
  if (ts.isNumericLiteral(expr)) return 'num:' + Number(expr.text);
  if (expr.kind === ts.SyntaxKind.TrueKeyword || expr.kind === ts.SyntaxKind.FalseKeyword || expr.kind === ts.SyntaxKind.NullKeyword) return 'keyword:' + expr.kind;
  return null;
}

function serverDirective(statements: ts.NodeArray<ts.Statement>) {
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === 'use server') return true;
  }
  return false;
}

// The parser consumes only the supplied string. No language service, config, imports,
// compiler plugins, filesystem reads, evaluation or project-installed packages.
function scan(filePath: string, source: string, append: (item: DeterministicFinding) => void, deadline: number) {
  const ast = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, false);
  // The compiler records syntactic diagnostics on SourceFile at parse time.
  if ((ast as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length) return false;
  const serverContext = /(?:^|\/)(?:server|api)\//i.test(filePath) || /\.server\.[^.]+$/i.test(filePath) || serverDirective(ast.statements);
  const bindings = new Set<string>();
  const recordBinding = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) bindings.add(name.text);
    else for (const item of name.elements) if (ts.isBindingElement(item)) recordBinding(item.name);
  };
  // Conservative file-wide suppression of possibly shadowed globals avoids presenting
  // calls to project-defined functions as calls to the JavaScript built-ins.
  const nodes: ts.Node[] = [ast];
  for (let i = 0; i < nodes.length; i++) {
    if ((i & 255) === 0 && Date.now() >= deadline) throw new Error('ANALYSIS_TIMEOUT');
    const node = nodes[i]!;
    if (ts.isVariableDeclaration(node) || ts.isParameter(node)) recordBinding(node.name);
    if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node) || ts.isImportSpecifier(node) || ts.isImportClause(node) || ts.isNamespaceImport(node) || ts.isImportEqualsDeclaration(node) || ts.isEnumDeclaration(node)) {
      if (node.name) bindings.add(node.name.text);
    }
    ts.forEachChild(node, (child) => { nodes.push(child); });
  }
  function report(id: keyof typeof rules, at: number, length: number) {
    const location = ast.getLineAndCharacterOfPosition(at);
    // Only a known syntactic token (never arguments, strings, comment bodies or
    // surrounding lines) can leave the parser as evidence.
    append({ ruleId: id, ...rules[id], filePath, line: location.line + 1, column: location.character + 1, excerpt: source.slice(at, at + length) });
  }
  const comments = new Set<number>();
  const leading = new Set<number>();
  const trailing = new Set<number>();
  const visitComments = (pos: number, isLeading: boolean) => {
    const seen = isLeading ? leading : trailing;
    if (seen.has(pos)) return;
    seen.add(pos);
    const ranges = isLeading ? ts.getLeadingCommentRanges(source, pos) : ts.getTrailingCommentRanges(source, pos);
    for (const range of ranges ?? []) {
      if (comments.has(range.pos)) continue;
      comments.add(range.pos);
      const match = /\b(?:TODO|FIXME)\b/.exec(source.slice(range.pos, range.end));
      if (match) report('javascript/no-warning-comment', range.pos + match.index, match[0].length);
    }
  };
  for (let i = 0; i < nodes.length; i++) {
    if ((i & 255) === 0 && Date.now() >= deadline) throw new Error('ANALYSIS_TIMEOUT');
    const n = nodes[i]!;
    visitComments(n.pos, true);
    visitComments(n.end, false);
    if (ts.isDebuggerStatement(n)) report('javascript/no-debugger', n.getStart(ast), 8);
    if (ts.isCatchClause(n) && !n.block.statements.length) report('javascript/no-empty-catch', n.getStart(ast), 5);
    if (ts.isThrowStatement(n) && (ts.isStringLiteral(n.expression) || ts.isNumericLiteral(n.expression) || [ts.SyntaxKind.NullKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(n.expression.kind))) report('javascript/no-throw-literal', n.getStart(ast), 5);
    if (ts.isNonNullExpression(n) && /\.(?:[cm]?ts|tsx)$/i.test(filePath)) report('typescript/no-non-null-assertion', n.end - 1, 1);
    if (ts.isConditionalExpression(n)) {
      const yes = unparenthesized(n.whenTrue), no = unparenthesized(n.whenFalse);
      if (ts.isConditionalExpression(yes) || ts.isConditionalExpression(no)) report('javascript/no-nested-ternary', n.questionToken.getStart(ast), 1);
      if ((yes.kind === ts.SyntaxKind.TrueKeyword && no.kind === ts.SyntaxKind.FalseKeyword) ||
          (yes.kind === ts.SyntaxKind.FalseKeyword && no.kind === ts.SyntaxKind.TrueKeyword)) report('javascript/no-boolean-ternary', n.questionToken.getStart(ast), 1);
    }
    if (ts.isCaseBlock(n)) {
      const seen = new Set<string>();
      for (const clause of n.clauses) {
        if (!ts.isCaseClause(clause)) continue;
        const key = literalCaseKey(clause.expression);
        if (key === null) continue;
        if (seen.has(key)) report('javascript/no-duplicate-case', clause.getStart(ast), 4);
        seen.add(key);
      }
    }
    if (!(ts.isCallExpression(n) || ts.isNewExpression(n))) continue;
    const expr = n.expression;
    if (ts.isIdentifier(expr) && !bindings.has(expr.text)) {
      // getText may include Unicode escapes: retain evidence only for literal built-in tokens.
      if (expr.text === 'Function' && expr.getText(ast) === 'Function') report('javascript/no-dynamic-function', expr.getStart(ast), 8);
      if (ts.isCallExpression(n) && expr.text === 'eval' && expr.getText(ast) === 'eval') report('javascript/no-dynamic-eval', expr.getStart(ast), 4);
      if (ts.isCallExpression(n) && (expr.text === 'setTimeout' || expr.text === 'setInterval') && expr.getText(ast) === expr.text &&
          n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) report('javascript/no-string-timer', expr.getStart(ast), expr.text.length);
    }
    if (!serverContext && ts.isCallExpression(n) && ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression) && expr.expression.text === 'console' && expr.expression.getText(ast) === 'console' && !bindings.has('console') && ['log', 'debug'].includes(expr.name.text)) report('javascript/no-console', expr.expression.getStart(ast), 7);
  }
  return true;
}

export function analyzeSourceBatch(files: readonly { path: string; content: string }[], options: { deadline?: number } = {}) {
  const deadline = options.deadline ?? Date.now() + 5000;
  const findings: DeterministicFinding[] = [];
  let filesAnalyzed = 0, malformedFiles = 0, findingsTruncated = false, hasTypeScript = false;
  for (const file of files) {
    if (Date.now() >= deadline) throw new Error('ANALYSIS_TIMEOUT');
    const start = findings.length;
    const previouslyTruncated: boolean = findingsTruncated;
    try {
      const valid = scan(file.path, file.content, (finding) => {
        if (findings.length < MAX_FINDINGS) findings.push(finding);
        else findingsTruncated = true;
      }, deadline);
      if (valid) { filesAnalyzed++; if (/\.(?:[cm]?ts|tsx)$/i.test(file.path)) hasTypeScript = true; }
      else malformedFiles++;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // Extremely deep syntax can exceed the compiler's call stack. Treat it as
      // unsupported and discard any partial evidence for that file.
      findings.length = start;
      findingsTruncated = previouslyTruncated;
      malformedFiles++;
    }
  }
  if (Date.now() >= deadline) throw new Error('ANALYSIS_TIMEOUT');
  return { findings, filesAnalyzed, malformedFiles, findingsTruncated, rulesEvaluated: filesAnalyzed === 0 ? 0 : hasTypeScript ? ruleCount : jsRuleCount };
}

export function analyzeJavaScriptSource(path: string, content: string) {
  return analyzeSourceBatch([{ path, content }]).findings;
}
