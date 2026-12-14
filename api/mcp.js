const {
  translateFrench,
  fetchArticleFromUrl
} = require('../lib/atelier-core.js');

const SERVER_INFO = {
  name: 'atelier-de-lecture',
  version: '2.0.0'
};

const SUPPORTED_PROTOCOL_VERSION = '2024-11-05';

const FIREBASE_PROJECT_ID = 'franceparagraf';
const FIRESTORE_DOC_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/atelier_library/default`;

// Lightweight Firestore REST Value <-> JS converters
function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function readArticlesFromFirestore() {
  const res = await fetch(FIRESTORE_DOC_URL, { method: 'GET' });
  if (res.status === 404) return [];
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`讀取 Firestore 失敗 (${res.status}): ${errText}`);
  }
  const doc = await res.json();
  const fields = doc.fields || {};
  const articles = fields.articles ? fromFirestoreValue(fields.articles) : [];
  return Array.isArray(articles) ? articles : [];
}

async function writeArticlesToFirestore(articles) {
  const payload = {
    fields: {
      articles: toFirestoreValue(articles),
      updatedAt: { stringValue: new Date().toISOString() }
    }
  };
  const res = await fetch(
    `${FIRESTORE_DOC_URL}?updateMask.fieldPaths=articles&updateMask.fieldPaths=updatedAt`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`寫入 Firestore 失敗 (${res.status}): ${errText}`);
  }
  return true;
}

const TOOLS = [
  {
    name: 'list_articles',
    description: '列出法文閱讀器雲端書庫（Firestore）中的所有法文文章摘要。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '可選：關鍵字搜尋標題或內文' }
      }
    }
  },
  {
    name: 'get_article',
    description: '取得指定法文文章的完整正文內容與中文翻譯。',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: { type: 'string', description: '文章 ID 或標題關鍵字' }
      },
      required: ['articleId']
    }
  },
  {
    name: 'add_article',
    description: '新增一篇法文文章到法文閱讀器雲端書庫（即時同步至網頁版）。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '文章標題' },
        content: { type: 'string', description: '法文內文（段落之間以空行分隔）' },
        translation: { type: 'string', description: '可選：繁體中文對照翻譯（若留空，網頁開啟時會自動翻譯）' }
      },
      required: ['title', 'content']
    }
  },
  {
    name: 'delete_article',
    description: '從法文閱讀器雲端書庫刪除指定文章。',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: { type: 'string', description: '要刪除的文章 ID 或標題關鍵字' }
      },
      required: ['articleId']
    }
  },
  {
    name: 'translate_french',
    description: '將法文單字、片語或整句翻譯為繁體中文，並執行動詞原形還原與法文語法結構拆解。',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要翻譯與解析的法文文字' },
        context: { type: 'string', description: '可選：該文字所在的完整法文句子' }
      },
      required: ['text']
    }
  },
  {
    name: 'import_article_from_url',
    description: '從法文新聞或法文維基百科網址 (URL) 自動擷取乾淨正文，可選擇直接存入雲端書庫。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要擷取的法文文章網址 (http:// 或 https://)' },
        save: { type: 'boolean', description: '可選：是否直接儲存到雲端書庫（預設 false）' }
      },
      required: ['url']
    }
  }
];

const RESOURCES = [
  {
    uri: 'atelier://articles',
    name: '法文文章書庫',
    description: 'Firestore 雲端書庫中所有法文文章的清單與內容',
    mimeType: 'application/json'
  }
];

function findArticleIndex(articles, articleId) {
  const exactIdx = articles.findIndex(a => a.id === articleId);
  if (exactIdx !== -1) return exactIdx;
  const lower = String(articleId || '').toLowerCase();
  return articles.findIndex(a => (a.title || '').toLowerCase().includes(lower));
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'list_articles': {
      let articles = await readArticlesFromFirestore();
      if (args.query) {
        const q = args.query.toLowerCase();
        articles = articles.filter(
          a =>
            (a.title || '').toLowerCase().includes(q) ||
            (a.content || '').toLowerCase().includes(q)
        );
      }
      return {
        count: articles.length,
        articles: articles.map(a => ({
          id: a.id,
          title: a.title,
          hasTranslation: Boolean(a.translation),
          length: (a.content || '').length
        }))
      };
    }

    case 'get_article': {
      const articles = await readArticlesFromFirestore();
      const idx = findArticleIndex(articles, args.articleId);
      if (idx === -1) throw new Error(`找不到文章：${args.articleId}`);
      return articles[idx];
    }

    case 'add_article': {
      const title = String(args.title || '').trim();
      const content = String(args.content || '').trim();
      if (!title || !content) throw new Error('缺少必要欄位：title 與 content');

      const articles = await readArticlesFromFirestore();
      const newArticle = {
        id: 'art-' + Date.now(),
        title,
        content,
        translation: String(args.translation || '').trim()
      };
      articles.unshift(newArticle);
      await writeArticlesToFirestore(articles);
      return { ok: true, article: newArticle, totalCount: articles.length };
    }

    case 'delete_article': {
      const articles = await readArticlesFromFirestore();
      const idx = findArticleIndex(articles, args.articleId);
      if (idx === -1) throw new Error(`找不到文章：${args.articleId}`);
      const [removed] = articles.splice(idx, 1);
      await writeArticlesToFirestore(articles);
      return { ok: true, deleted: { id: removed.id, title: removed.title }, totalCount: articles.length };
    }

    case 'translate_french': {
      if (!args.text || !args.text.trim()) throw new Error('缺少必要欄位：text');
      return await translateFrench(args.text.trim(), (args.context || '').trim());
    }

    case 'import_article_from_url': {
      const fetched = await fetchArticleFromUrl(args.url);
      if (args.save) {
        const articles = await readArticlesFromFirestore();
        const newArticle = {
          id: 'art-' + Date.now(),
          title: fetched.title || '未命名文章',
          content: fetched.content || '',
          translation: ''
        };
        articles.unshift(newArticle);
        await writeArticlesToFirestore(articles);
        return { ok: true, saved: true, article: newArticle, totalCount: articles.length };
      }
      return fetched;
    }

    default:
      throw new Error(`未知的工具名稱：${name}`);
  }
}

async function handleResourceRead(uri) {
  if (uri === 'atelier://articles') {
    const articles = await readArticlesFromFirestore();
    return JSON.stringify(articles, null, 2);
  }
  throw new Error(`找不到資源：${uri}`);
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      name: SERVER_INFO.name,
      version: SERVER_INFO.version,
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      firebaseProject: FIREBASE_PROJECT_ID,
      tools: TOOLS.map(t => t.name)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const { id, method, params } = body;

  if (id === undefined || id === null) {
    return res.status(202).end();
  }

  try {
    switch (method) {
      case 'initialize':
        return res.status(200).json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: (params && params.protocolVersion) || SUPPORTED_PROTOCOL_VERSION,
            capabilities: { tools: {}, resources: {} },
            serverInfo: SERVER_INFO
          }
        });

      case 'ping':
        return res.status(200).json({ jsonrpc: '2.0', id, result: {} });

      case 'tools/list':
        return res.status(200).json({ jsonrpc: '2.0', id, result: { tools: TOOLS } });

      case 'tools/call': {
        const toolName = params && params.name;
        const toolArgs = (params && params.arguments) || {};
        try {
          const data = await handleToolCall(toolName, toolArgs);
          return res.status(200).json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(data, null, 2) }]
            }
          });
        } catch (toolErr) {
          return res.status(200).json({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Error: ${toolErr.message}` }]
            }
          });
        }
      }

      case 'resources/list':
        return res.status(200).json({ jsonrpc: '2.0', id, result: { resources: RESOURCES } });

      case 'resources/read': {
        const uri = params && params.uri;
        const text = await handleResourceRead(uri);
        return res.status(200).json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text }]
          }
        });
      }

      default:
        return res.status(200).json({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${method}` }
        });
    }
  } catch (err) {
    return res.status(200).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err.message || 'Internal error' }
    });
  }
};
