// Tiny dependency-free mustache-like template engine used for the site theme.
// Supported syntax:
//   {{var}} / {{a.b}}      HTML-escaped interpolation
//   {{{var}}}              raw HTML interpolation
//   {{#each list}}…{{/each}}   iterate arrays (this = item, @index) or objects (value/key)
//   {{#if cond}}…{{else}}…{{/if}} / {{#unless cond}}…{{/unless}}
//   {{> partialName}}      include a partial
//   {{! comment }}
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Load `*.html` partials from a directory into a name→source map. */
export function loadPartials(dir) {
  const out = {};
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith('.html')) continue;
    out[f.replace(/\.html$/, '')] = readFileSync(join(dir, f), 'utf8');
  }
  return out;
}

const TOKEN_RE = /\{\{\{([\s\S]+?)\}\}\}|\{\{([\s\S]+?)\}\}/g;
function parse(src, name = 'template') {
  const root = { type: 'root', body: [], target: 'body' };
  const stack = [root];
  let last = 0, m;
  const push = (node) => { stack[stack.length - 1][stack[stack.length - 1].target].push(node); };
  while ((m = TOKEN_RE.exec(src))) {
    if (m.index > last) push({ type: 'text', value: src.slice(last, m.index) });
    last = TOKEN_RE.lastIndex;
    if (m[1] !== undefined) { push({ type: 'var', expr: m[1].trim(), raw: true }); continue; }
    const tag = m[2].trim();
    if (tag.startsWith('!')) continue;
    if (tag.startsWith('#')) {
      const sp = tag.search(/\s/);
      const kw = (sp < 0 ? tag.slice(1) : tag.slice(1, sp)).trim();
      const expr = sp < 0 ? '' : tag.slice(sp + 1).trim();
      if (!['each', 'if', 'unless'].includes(kw)) throw new Error(`${name}: unknown block #${kw}`);
      const node = { type: kw, expr, body: [], inverse: [], target: 'body' };
      push(node); stack.push(node);
    } else if (tag === 'else') {
      const cur = stack[stack.length - 1];
      if (!cur || cur.type === 'root') throw new Error(`${name}: else outside a block`);
      cur.target = 'inverse';
    } else if (tag.startsWith('/')) {
      const kw = tag.slice(1).trim();
      const cur = stack.pop();
      if (!cur || cur.type !== kw) throw new Error(`${name}: mismatched closing tag {{/${kw}}}`);
    } else if (tag.startsWith('>')) {
      push({ type: 'partial', name: tag.slice(1).trim() });
    } else {
      push({ type: 'var', expr: tag, raw: false });
    }
  }
  if (last < src.length) push({ type: 'text', value: src.slice(last) });
  if (stack.length !== 1) throw new Error(`${name}: unclosed block {{#${stack[stack.length - 1].type}}}`);
  return root;
}

function resolve(expr, scopes) {
  if (expr === 'this' || expr === '.') return scopes[scopes.length - 1]?.this;
  if (expr.startsWith('@')) {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i] && Object.prototype.hasOwnProperty.call(scopes[i], expr)) return scopes[i][expr];
    }
    return undefined;
  }
  const parts = expr.split('.');
  for (let i = scopes.length - 1; i >= 0; i--) {
    let cur = scopes[i];
    if (cur === null || cur === undefined) continue;
    let ok = true;
    for (const part of parts) {
      if (cur !== null && typeof cur === 'object' && Object.prototype.hasOwnProperty.call(cur, part)) cur = cur[part];
      else { ok = false; break; }
    }
    if (ok) return cur;
  }
  return undefined;
}
const truthy = (v) => Array.isArray(v) ? v.length > 0 : !!v;

function renderNodes(nodes, scopes, partials, cache, partialName) {
  let out = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text': out += node.value; break;
      case 'var': {
        const v = resolve(node.expr, scopes);
        out += node.raw ? String(v ?? '') : esc(v);
        break;
      }
      case 'partial': {
        const p = partials[node.name];
        if (p === undefined) throw new Error(`unknown partial "${node.name}"`);
        if (!cache[node.name]) cache[node.name] = parse(p, `partial:${node.name}`);
        out += renderNodes(cache[node.name].body, scopes, partials, cache, node.name);
        break;
      }
      case 'if': case 'unless': {
        let v = truthy(resolve(node.expr, scopes));
        if (node.type === 'unless') v = !v;
        out += renderNodes(v ? node.body : node.inverse, scopes, partials, cache, partialName);
        break;
      }
      case 'each': {
        const v = resolve(node.expr, scopes);
        if (Array.isArray(v)) {
          v.forEach((item, idx) => {
            const scope = (item !== null && typeof item === 'object') ? { ...item, this: item, '@index': idx } : { this: item, '@index': idx };
            out += renderNodes(node.body, [...scopes, scope], partials, cache, partialName);
          });
        } else if (v && typeof v === 'object') {
          Object.keys(v).forEach((key, idx) => {
            const val = v[key];
            const scope = (val !== null && typeof val === 'object') ? { ...val, this: val, '@key': key, '@index': idx, value: val, key } : { this: val, value: val, key, '@index': idx };
            out += renderNodes(node.body, [...scopes, scope], partials, cache, partialName);
          });
        }
        break;
      }
    }
  }
  return out;
}

/**
 * Render a template source with data and partials.
 * @param {string} src
 * @param {Record<string, any>} data
 * @param {Record<string, string>} partials
 */
export function renderTemplate(src, data, partials = {}) {
  const ast = parse(src, 'main');
  return renderNodes(ast.body, [data], partials, {}, 'main');
}

/** Render a file from the theme directory. */
export function renderFile(file, data, partials = {}) {
  return renderTemplate(readFileSync(file, 'utf8'), data, partials);
}
