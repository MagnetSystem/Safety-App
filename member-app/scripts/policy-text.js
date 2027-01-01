// Copies the text of the website's privacy policy and terms into the app, so people can read them on first open without
// a connection. Run after changing either page: npm run policy
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'src', 'constants', 'policy.json');
const page = (name) => path.join(__dirname, '..', '..', 'admin-portal', 'public', `${name}.html`);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const decode = (text) => text.replace(/&(#\d+|\w+);/g, (all, name) => {
  if (name[0] === '#') return String.fromCodePoint(Number(name.slice(1)));
  if (!(name in ENTITIES)) throw new Error(`Unknown HTML entity ${all}`);
  return ENTITIES[name];
});

/** Turns a page into blocks: { type, depth?, runs: [{ text, bold?, href? }] }. Stops on any tag it does not know, so nothing is lost silently. */
function parse(html) {
  const main = html.match(/<main>([\s\S]*)<\/main>/)[1];
  const blocks = [];
  let runs = [], type = 'p', depth = 0, bold = false, href, inCard = false;

  const flush = () => {
    if (runs.length) {
      runs[0].text = runs[0].text.trimStart();
      runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
    }
    const kept = runs.filter((run) => run.text);
    if (kept.length) blocks.push({ type: inCard ? 'card' : type, ...(depth && { depth }), runs: kept });
    runs = [];
  };
  const add = (text) => {
    const last = runs[runs.length - 1];
    if (last && !!last.bold === bold && last.href === href) last.text += text;
    else runs.push({ text, ...(bold && { bold }), ...(href && { href }) });
  };

  for (const [token] of main.matchAll(/<[^>]+>|[^<]+/g)) {
    if (token[0] !== '<') { add(decode(token.replace(/\s+/g, ' '))); continue; }
    const [, close, tag] = token.match(/^<(\/?)(\w+)/);
    if (tag === 'b') bold = !close;
    else if (tag === 'a') href = close ? undefined : token.match(/href="([^"]+)"/)[1];
    else if (tag === 'br') add('\n');
    else if (['h1', 'h2', 'p', 'li', 'ul', 'div'].includes(tag)) {
      flush();
      if (tag === 'ul') depth += close ? -1 : 1;
      if (tag === 'div') inCard = !close;
      // After a closing tag, text still inside a list item carries on without a new bullet.
      type = close || tag === 'ul' || tag === 'div' ? 'p' : /class="meta"/.test(token) ? 'meta' : tag;
    } else throw new Error(`The app cannot show <${tag}> yet. Add it to scripts/policy-text.js and PolicyText.tsx.`);
  }
  flush();
  return blocks;
}

const build = () => `${JSON.stringify({ privacy: parse(fs.readFileSync(page('privacy'), 'utf8')), terms: parse(fs.readFileSync(page('terms'), 'utf8')) }, null, 1)}\n`;
const isCurrent = () => { try { return fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === build(); } catch { return false; } };

module.exports = { isCurrent };
if (require.main === module) { fs.writeFileSync(OUT, build()); console.log('Updated src/constants/policy.json'); }
