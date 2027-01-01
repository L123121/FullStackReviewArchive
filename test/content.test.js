const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const sourceFiles = ['fundamentals', 'backend', 'handwritten', 'algorithm', 'output'];

function loadData(file) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const context = vm.createContext({ window: {} });
  vm.runInContext(source, context, { filename: file, timeout: 1000 });
  return context.window;
}

const index = loadData('content-index.js').__REVIEW_INDEX__;
const bodies = Object.fromEntries(sourceFiles.map((key) => [
  key,
  loadData(`content-${key}.js`).__REVIEW_BODIES__[key]
]));
const legacy = loadData('content-legacy.js').__REVIEW_LEGACY_IDS__;
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'content-sources.json'), 'utf8'));

function stableId(key, title) {
  const crypto = require('node:crypto');
  const normalized = title
    .replace(/^\s*\d+(?:\.\d+)?[.、\s]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/`/g, '')
    .trim();
  return `${key}-${crypto.createHash('sha1').update(`${key}:${normalized}`).digest('hex').slice(0, 10)}`;
}

test('五个题库都存在，标题与来源清单一致', () => {
  assert.deepEqual(Object.keys(index).sort(), [...sourceFiles].sort());
  const sources = new Map(manifest.sources.map((item) => [item.key, item]));
  assert.equal(manifest.schemaVersion, 1);
  for (const key of sourceFiles) {
    assert.ok(index[key].questions.length > 0, `${key} 不能为空`);
    assert.equal(sources.get(key).title, index[key].title);
    assert.equal(sources.get(key).questions, index[key].questions.length);
    assert.match(sources.get(key).sha256, /^[a-f0-9]{64}$/);
  }
});

test('当前题库共 342 题，179 题包含代码', () => {
  const questions = Object.values(bodies).flatMap((item) => item.questions);
  assert.equal(questions.length, 342);
  assert.equal(questions.filter((item) => item.body.includes('```')).length, 179);
});

test('索引与正文 ID 一一对应，正文字段完整', () => {
  for (const key of sourceFiles) {
    const indexed = index[key].questions;
    const full = bodies[key].questions;
    assert.equal(indexed.length, full.length, `${key} 数量不一致`);
    assert.equal(new Set(indexed.map((item) => item.id)).size, indexed.length, `${key} 索引 ID 重复`);
    assert.equal(new Set(full.map((item) => item.id)).size, full.length, `${key} 正文 ID 重复`);
    const byId = new Map(full.map((item) => [item.id, item]));
    indexed.forEach((item, position) => {
      assert.equal(item.source, key);
      assert.equal(item.index, position + 1);
      assert.ok(item.title.trim(), `${key} 存在空标题`);
      assert.ok(item.category.trim(), `${key} 存在空分类`);
      const question = byId.get(item.id);
      assert.ok(question, `${key}:${item.id} 缺少正文`);
      assert.equal(question.title, item.title);
      assert.equal(question.category, item.category);
      assert.equal(question.index, item.index);
      assert.equal(question.body.trim().length > 0, true, `${key}:${item.id} 正文为空`);
      assert.equal(/<script\b/i.test(question.body.replace(/```[^`]*```/g, '').replace(/`[^`\n]+`/g, '')), false, `${key}:${item.id} 含代码块和行内代码外的原始脚本`);
    });
  }
});

test('题目 ID 仍可由标题稳定重建，重复标题使用序号后缀', () => {
  for (const key of sourceFiles) {
    const seen = new Set();
    for (const question of index[key].questions) {
      const base = stableId(key, question.title);
      let candidate = base;
      let suffix = 2;
      while (seen.has(candidate)) candidate = `${base}-${suffix++}`;
      assert.equal(question.id, candidate, `${key}: ${question.title}`);
      seen.add(candidate);
    }
  }
});

test('旧 ID 全部映射到当前有效题目', () => {
  const valid = new Set(Object.values(index).flatMap((item) => item.questions.map((question) => question.id)));
  for (const [oldId, newId] of Object.entries(legacy)) {
    assert.ok(valid.has(newId), `${oldId} 映射到无效 ID ${newId}`);
  }
});

test('入口页引用完整，应用脚本可解析', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
    const file = match[1].replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(root, file)), `缺少 ${file}`);
  }
  for (const file of ['app.js', ...sourceFiles.map((key) => `content-${key}.js`), 'content-index.js', 'content-legacy.js']) {
    new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
  }
});

test('README 与内容来源文档说明原创边界和 MIT 适用范围', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const sources = fs.readFileSync(path.join(root, 'CONTENT_SOURCES.md'), 'utf8');
  assert.ok(readme.includes('CONTENT_SOURCES.md'));
  assert.ok(readme.includes('不自动覆盖题目文本'));
  assert.ok(sources.includes('CodeTop'));
  assert.ok(sources.includes('再分发'));
});
