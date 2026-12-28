import assert from "node:assert/strict";
import { relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

function runtimeImports(source: ts.SourceFile) {
  const imports: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      const onlyNamedTypes = !clause?.name && bindings && ts.isNamedImports(bindings) &&
        bindings.elements.length > 0 && bindings.elements.every(element => element.isTypeOnly);
      if (!clause?.isTypeOnly && !onlyNamedTypes) imports.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.exportClause;
      if (!clause || !ts.isNamedExports(clause) || !clause.elements.length || clause.elements.some(element => !element.isTypeOnly)) {
        imports.push(node.moduleSpecifier.text);
      }
    } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)) {
      if (ts.isStringLiteral(node.moduleReference.expression)) imports.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteralLike(argument)) imports.push(argument.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return imports;
}

test("graf impor runtime komponen klien Landing tidak mencapai data internal Dev OS", () => {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const configPath = ts.findConfigFile(root, ts.sys.fileExists);
  assert.ok(configPath);
  const options = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic: error => assert.fail(ts.flattenDiagnosticMessageText(error.messageText, "\n")),
  })?.options;
  assert.ok(options);
  const sources = new Map<string, ts.SourceFile>();
  function readSource(file: string) {
    if (!sources.has(file)) sources.set(file, ts.createSourceFile(file, ts.sys.readFile(file) ?? "", ts.ScriptTarget.Latest));
    return sources.get(file)!;
  }
  const seen = new Set<string>();
  function check(file: string, chain: string[]) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const name of runtimeImports(readSource(file))) {
      const resolved = ts.resolveModuleName(name, file, options!, ts.sys).resolvedModule;
      const next = resolved?.resolvedFileName ?? name;
      const trace = [...chain, relative(root, file)];
      assert.doesNotMatch(next, /(?:^|\/)lib\/readiness\/commandCenter(?:\.[cm]?tsx?)?$|(?:^|\/)(?:src\/)?data\/[^/]+\.generated\.json$/, [...trace, name].join(" → "));
      if (resolved && !resolved.isExternalLibraryImport && /\.[cm]?[jt]sx?$/.test(next) && !next.endsWith(".d.ts")) check(next, trace);
    }
  }
  const clientFiles = ts.sys.readDirectory(`${root}/src`, [".ts", ".tsx", ".js", ".jsx"], ["**/*.test.*"])
    .filter(file => readSource(file).statements.some(statement => ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression) && statement.expression.text === "use client"));
  assert.ok(clientFiles.some(file => file.endsWith("/app/admin/readiness/page.tsx")));
  clientFiles.forEach(file => check(file, []));
});
