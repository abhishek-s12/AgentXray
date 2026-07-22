import * as path from "path";
import Parser from "tree-sitter";
import JavaScript from "tree-sitter-javascript";
import Python from "tree-sitter-python";
// tree-sitter-typescript exports { typescript, tsx }
import TypeScriptGrammar from "tree-sitter-typescript";

const { typescript } = TypeScriptGrammar as any;

export function extractSymbols(filePath: string, fileContent: string): Set<string> {
  const parser = new Parser();
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".py") {
    parser.setLanguage(Python);
  } else if (ext === ".js" || ext === ".jsx" || ext === ".mjs" || ext === ".cjs") {
    parser.setLanguage(JavaScript);
  } else if (ext === ".ts" || ext === ".tsx") {
    parser.setLanguage(typescript);
  } else {
    // Unsupported language: return empty set
    return new Set<string>();
  }

  try {
    const tree = parser.parse(fileContent);
    const symbols = new Set<string>();

    function walk(node: any) {
      if (
        node.type === "identifier" ||
        node.type === "property_identifier" ||
        node.type === "type_identifier"
      ) {
        const text = node.text?.trim();
        if (text && text.length > 2) {
          symbols.add(text);
        }
      }
      for (let i = 0; i < node.childCount; i++) {
        walk(node.child(i));
      }
    }

    walk(tree.rootNode);
    return symbols;
  } catch (error) {
    console.error(`[AgentXray] Failed to parse AST for ${filePath}`, error);
    return new Set<string>();
  }
}

export function computeSymbolOverlap(symbols: Set<string>, responseText: string): number {
  if (symbols.size === 0) return 0.0;

  let matches = 0;
  for (const sym of symbols) {
    // Match word boundaries to prevent false positives on sub-words
    const escaped = sym.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`);
    if (regex.test(responseText)) {
      matches++;
    }
  }

  return matches / symbols.size;
}
