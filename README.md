# mcp-context-engine

ObsidianのノートをClaudeから検索・参照できるようにするMCPサーバー。

## できること

[Model Context Protocol (MCP)](https://modelcontextprotocol.io/) を通じて、Obsidian Vault内のノートをClaudeに公開する。キーワード検索・全文取得・要約・Q&Aが可能。

### Tools

| ツール | 説明 |
|---|---|
| `search_notes` | キーワードでノートを横断検索し、マッチした前後の文章を返す |
| `list_notes` | Vault内のノート一覧を返す |
| `get_note` | 指定したノートの全文を返す |

### Resources

| リソース | URI | 説明 |
|---|---|---|
| Vault インデックス | `obsidian://vault` | 全ノートのパス一覧 |
| 個別ノート | `obsidian://vault/{filename}` | 指定ノートの内容 |

### Prompts

| プロンプト | 説明 |
|---|---|
| `summarize-note` | ノートを300字以内で要約する |
| `note-qa` | ノートを参照して質問に答える |

## セットアップ

```bash
git clone https://github.com/archforge-labs/mcp-context-engine.git
cd mcp-context-engine
npm install

cp .env.example .env
# .env を編集して VAULT_PATH に Obsidian Vault のパスを設定する
```

## Claude Desktop への組み込み

`claude_desktop_config.json` に追加:

```json
{
  "mcpServers": {
    "mcp-context-engine": {
      "command": "node",
      "args": ["/path/to/mcp-context-engine/dist/index.js"],
      "env": {
        "VAULT_PATH": "/path/to/your/obsidian/vault"
      }
    }
  }
}
```

## ビルド

```bash
npm run build   # TypeScript → dist/ にコンパイル
npm run dev     # tsx でビルドなしに起動
```

## 技術スタック

- TypeScript
- [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk)
- Zod
