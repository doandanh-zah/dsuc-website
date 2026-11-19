import fs from "node:fs";
import ts from "typescript";

const input = new URL("../lib/mock-server/academy-content.ts", import.meta.url);
const source = ts.createSourceFile(input.pathname, fs.readFileSync(input, "utf8"), ts.ScriptTarget.Latest, true);
const privateFields = new Set(["answer", "explanation"]);
const result = ts.transform(source, [(context) => {
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === "server-only") return undefined;
    if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) || ts.isPropertySignature(node)) && privateFields.has(node.name?.getText(source))) return undefined;
    if (ts.isParameter(node) && privateFields.has(node.name?.getText(source))) return undefined;
    if (ts.isCallExpression(node) && ["C", "T"].includes(node.expression.getText(source))) {
      const count = node.expression.getText(source) === "C" ? 4 : 3;
      return context.factory.updateCallExpression(node, node.expression, node.typeArguments, node.arguments.slice(0, count).map((arg) => ts.visitNode(arg, visit)));
    }
    return ts.visitEachChild(node, visit, context);
  };
  return (node) => ts.visitNode(node, visit);
}]);
const output = "// Public mock lesson content. Answer keys live only in lib/mock-server.\n" + ts.createPrinter({ removeComments: true }).printFile(result.transformed[0]);
const target = new URL("../lib/api/mock-academy-content.ts", import.meta.url);
if (process.argv.includes("--check")) {
  if (fs.readFileSync(target, "utf8") !== output) throw new Error("Public lesson snapshot is stale");
} else fs.writeFileSync(target, output);
result.dispose();
