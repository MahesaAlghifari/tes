import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (full.endsWith(".tsx") || full.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

function getHookName(node: ts.CallExpression): string | null {
  const exprText = node.expression.getText();
  const base = exprText.includes(".") ? exprText.split(".").pop()! : exprText;
  return /^use[A-Z]/.test(base) ? base : null;
}

test("React Rules of Hooks Consistency Across App Shell & All Frontend Components", async (t) => {
  await t.test("1. No component or hook in src/app invokes React Hooks after early returns or inside conditionals/loops", () => {
    const violations: string[] = [];
    const files = walkTsFiles(path.join(rootDir, "src/app"));
    assert.ok(files.length > 50, "Expected frontend source files in src/app");

    for (const file of files) {
      const code = fs.readFileSync(file, "utf8");
      const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);

      const visitFn = (fn: ts.FunctionLikeDeclaration) => {
        if (!fn.body || !ts.isBlock(fn.body)) return;
        let seenReturn = false;

        const scanStmt = (node: ts.Node, inCondOrLoop: boolean) => {
          if (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
            return;
          }
          if (ts.isReturnStatement(node)) {
            seenReturn = true;
          }
          if (ts.isCallExpression(node)) {
            const hook = getHookName(node);
            if (hook && (seenReturn || inCondOrLoop)) {
              const pos = sf.getLineAndCharacterOfPosition(node.getStart());
              violations.push(
                `${path.relative(rootDir, file)}:${pos.line + 1} ${hook} (afterReturn=${seenReturn}, cond=${inCondOrLoop})`
              );
            }
          }
          const nextCond =
            inCondOrLoop ||
            ts.isIfStatement(node) ||
            ts.isConditionalExpression(node) ||
            ts.isForStatement(node) ||
            ts.isForOfStatement(node) ||
            ts.isForInStatement(node) ||
            ts.isWhileStatement(node) ||
            ts.isSwitchStatement(node);

          ts.forEachChild(node, (child) => scanStmt(child, nextCond));
        };

        for (const stmt of fn.body.statements) {
          scanStmt(stmt, false);
        }
      };

      const walkAst = (n: ts.Node) => {
        if (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
          visitFn(n);
        }
        ts.forEachChild(n, walkAst);
      };
      walkAst(sf);
    }

    assert.deepStrictEqual(violations, [], `Hook ordering violations found:\n${violations.join("\n")}`);
  });

  await t.test("2. App.tsx calls biayaServiceCatalog useMemo unconditionally before !isAuthenticated early return", () => {
    const appSrc = fs.readFileSync(path.join(rootDir, "src/app/App.tsx"), "utf8");
    const posUseService = appSrc.indexOf("useServiceStore()");
    const posBiayaMemo = appSrc.indexOf("const biayaServiceCatalog = useMemo(");
    const posUnauthReturn = appSrc.indexOf("if (!isAuthenticated)");

    assert.ok(posUseService > 0, "useServiceStore hook must exist in AppContent");
    assert.ok(posBiayaMemo > posUseService, "biayaServiceCatalog useMemo must exist after useServiceStore");
    assert.ok(
      posUnauthReturn > posBiayaMemo,
      "biayaServiceCatalog useMemo must execute unconditionally before !isAuthenticated early return"
    );
  });
});
