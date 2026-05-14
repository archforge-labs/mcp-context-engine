import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as fs from "fs";
import * as path from "path";

const VAULT_PATH = process.env.VAULT_PATH ?? "/mnt/c/work/Obsidian";

const server = new McpServer({
  name: "mcp-context-engine",
  version: "0.1.0",
});

// ツール①: キーワードでObsidianのメモを検索する
server.tool(
  "search_notes",
  "Obsidianのメモをキーワードで検索し、関連する内容を返す",
  {
    query: z.string().describe("検索したいキーワードや質問"),
  },
  async ({ query }) => {
    const results = searchNotes(query);

    if (results.length === 0) {
      return {
        content: [{ type: "text", text: `「${query}」に関するメモは見つかりませんでした。` }],
      };
    }

    const output = results
      .map((r) => `## ${r.filename}\n\n${r.excerpt}`)
      .join("\n\n---\n\n");

    return {
      content: [{ type: "text", text: output }],
    };
  }
);

// ツール②: メモの一覧を返す
server.tool(
  "list_notes",
  "Obsidianのメモ一覧を返す",
  {},
  async () => {
    const files = getMdFiles();
    const list = files.map((f) => `- ${f}`).join("\n");

    return {
      content: [{ type: "text", text: `メモ一覧:\n${list}` }],
    };
  }
);

// ツール③: メモの内容を全文取得する
server.tool(
  "get_note",
  "指定したメモの全文を返す",
  {
    filename: z.string().describe("取得したいメモのファイル名（拡張子なしでもOK）"),
  },
  async ({ filename }) => {
    const name = filename.endsWith(".md") ? filename : `${filename}.md`;
    const filepath = path.join(VAULT_PATH, name);

    if (!fs.existsSync(filepath)) {
      return {
        content: [{ type: "text", text: `「${name}」が見つかりませんでした。` }],
      };
    }

    const content = fs.readFileSync(filepath, "utf-8");
    return {
      content: [{ type: "text", text: `## ${name}\n\n${content}` }],
    };
  }
);

function getMdFiles(dir: string = VAULT_PATH): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getMdFiles(fullPath));
    } else if (entry.name.endsWith(".md")) {
      results.push(path.relative(VAULT_PATH, fullPath));
    }
  }
  return results;
}

function searchNotes(query: string): { filename: string; excerpt: string }[] {
  const files = getMdFiles();
  const results: { filename: string; excerpt: string }[] = [];
  const keywords = query.toLowerCase().split(/\s+/);

  for (const file of files) {
    const filepath = path.join(VAULT_PATH, file);
    const content = fs.readFileSync(filepath, "utf-8");
    const lower = content.toLowerCase();

    const matched = keywords.some((kw) => lower.includes(kw));
    if (matched) {
      // マッチした周辺200文字を抜粋
      const idx = keywords.map((kw) => lower.indexOf(kw)).find((i) => i >= 0) ?? 0;
      const start = Math.max(0, idx - 100);
      const excerpt = content.slice(start, start + 300) + "...";
      results.push({ filename: file, excerpt });
    }
  }

  return results;
}

// ─────────────────────────────────────────
// Resources（Tools との違いを体感するために追加）
// ─────────────────────────────────────────

// Resource①: Vault 全体のインデックス（静的URI）
// → Claude が「どんなノートがあるか」を宣言的に把握できる
server.resource(
  "obsidian-vault-index",
  "obsidian://vault",
  { description: "Obsidian Vault 内の全ノート一覧（URI形式）" },
  async (uri) => {
    const files = getMdFiles();
    const text = files
      .map((f) => `obsidian://vault/${encodeURIComponent(f)}`)
      .join("\n");
    return {
      contents: [{ uri: uri.href, text, mimeType: "text/plain" }],
    };
  }
);

// Resource②: 個別ノートの内容（URI テンプレート）
// → obsidian://vault/MCP入門.md のように URI でノートを指定して読む
server.resource(
  "obsidian-note",
  new ResourceTemplate("obsidian://vault/{filename}", { list: undefined }),
  { description: "Obsidian の個別ノートを URI で参照する" },
  async (uri, { filename }) => {
    const name = decodeURIComponent(filename as string);
    const resolved = name.endsWith(".md") ? name : `${name}.md`;
    const filepath = path.join(VAULT_PATH, resolved);

    if (!fs.existsSync(filepath)) {
      return {
        contents: [{ uri: uri.href, text: `Not found: ${resolved}`, mimeType: "text/plain" }],
      };
    }

    const content = fs.readFileSync(filepath, "utf-8");
    return {
      contents: [{ uri: uri.href, text: content, mimeType: "text/markdown" }],
    };
  }
);

// ─────────────────────────────────────────
// Prompts（Claude への「仕事の依頼書」テンプレート）
// ─────────────────────────────────────────

// Prompt①: ノートを要約させる
// Tools との違い: データを取ってくるのではなく、Claude に「どう考えてほしいか」を渡す
server.prompt(
  "summarize-note",
  "指定したノートを要約する",
  { filename: z.string().describe("要約したいノートのファイル名") },
  async ({ filename }) => {
    const name = filename.endsWith(".md") ? filename : `${filename}.md`;
    const filepath = path.join(VAULT_PATH, name);
    const content = fs.existsSync(filepath)
      ? fs.readFileSync(filepath, "utf-8")
      : `ファイルが見つかりません: ${name}`;

    return {
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `以下のノートを300字以内で要約してください。\n\n## ${name}\n\n${content}`,
          },
        },
      ],
    };
  }
);

// Prompt②: ノートを参照してQ&Aさせる
// Resources との違い: Resources は「データの在処」を示すだけ、Prompts は「それをどう使うか」まで定義する
server.prompt(
  "note-qa",
  "ノートを参照して質問に答える",
  {
    filename: z.string().describe("参照するノートのファイル名"),
    question: z.string().describe("ノートについて聞きたいこと"),
  },
  async ({ filename, question }) => {
    const name = filename.endsWith(".md") ? filename : `${filename}.md`;
    const filepath = path.join(VAULT_PATH, name);
    const content = fs.existsSync(filepath)
      ? fs.readFileSync(filepath, "utf-8")
      : `ファイルが見つかりません: ${name}`;

    return {
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `以下のノートを参考に、質問に答えてください。\n\n## ノート: ${name}\n\n${content}\n\n## 質問\n${question}`,
          },
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("mcp-context-engine started (stdio)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
