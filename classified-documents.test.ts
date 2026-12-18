import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClassifiedDocuments } from './classified-documents.ts';

const cd = new ClassifiedDocuments();

test('assignment example (typographic quotes, commas and bare words)', () => {
  const keywords = `Hello world “Boston Red Sox”, ‘Pepperoni Pizza’, ‘Cheese Pizza’, beer`;
  const doc =
    'Hello there world! I love the Boston Red Sox, Pepperoni Pizza and a cold beer. Cheese Pizza is fine too.';
  const { document } = cd.redact(keywords, doc);
  assert.equal(
    document,
    'XXXX there XXXX! I love the XXXX, XXXX and a cold XXXX. XXXX is fine too.',
  );
});

test('straight double and single quotes', () => {
  const { document } = cd.redact(`"Boston Red Sox", 'Cheese Pizza'`, 'Boston Red Sox and Cheese Pizza');
  assert.equal(document, 'XXXX and XXXX');
});

test('ignores case and preserves the original text when unredacting', () => {
  const doc = 'The BEER and the Beer and the beer';
  const { document, key } = cd.redact('beer', doc);
  assert.equal(document, 'The XXXX and the XXXX and the XXXX');
  assert.equal(cd.unredact(key, document), doc);
});

test('the longest phrase wins over the shorter word', () => {
  const { document } = cd.redact(`Pizza 'Pepperoni Pizza'`, 'Pepperoni Pizza and Pizza');
  assert.equal(document, 'XXXX and XXXX');
});

test('whole words only by default; configurable', () => {
  assert.equal(cd.redact('cat', 'cat category concat').document, 'XXXX category concat');
  assert.equal(
    cd.redact('cat', 'cat category', { wholeWords: false }).document,
    'XXXX XXXXegory',
  );
});

test('case-sensitive mode', () => {
  const { document } = cd.redact('Beer', 'beer Beer', { caseSensitive: true });
  assert.equal(document, 'beer XXXX');
});

test('phrases tolerate multiple spaces and line breaks', () => {
  const doc = 'Boston   Red\nSox won';
  const { document, key } = cd.redact('"Boston Red Sox"', doc);
  assert.equal(document, 'XXXX won');
  assert.equal(cd.unredact(key, document), doc);
});

test('regex special characters are treated as plain text', () => {
  const { document } = cd.redact('"a.b" C++', 'a.b axb C++ ok');
  assert.equal(document, 'XXXX axb XXXX ok');
});

test('accented letters and ñ count as letters', () => {
  assert.equal(cd.redact('peña', 'The Peña and Peñas').document, 'The XXXX and Peñas');
});

test('no keywords: document untouched and round trip works', () => {
  const { document, key } = cd.redact('   ,  ', 'nothing to redact');
  assert.equal(document, 'nothing to redact');
  assert.equal(cd.unredact(key, document), 'nothing to redact');
});

test('consecutive redactions with no separator', () => {
  const doc = 'foobar';
  // Without quotes, "foo bar" is two separate words; with quotes it is a single phrase.
  const a = cd.redact('foo bar', 'foo bar', { wholeWords: false });
  assert.equal(a.document, 'XXXX XXXX');
  const b = cd.redact('"foo bar"', 'foo bar', { wholeWords: false });
  assert.equal(b.document, 'XXXX');
  assert.equal(cd.unredact(b.key, b.document), 'foo bar');
  const r = cd.redact('foo bar', doc, { wholeWords: false });
  assert.equal(r.document, 'XXXXXXXX');
  assert.equal(cd.unredact(r.key, r.document), doc);
});

test('a literal "XXXX" in the original is NOT confused with a redaction', () => {
  const doc = 'XXXX is secret but XXXX was already here';
  const { document, key } = cd.redact('secret', doc);
  assert.equal(document, 'XXXX is XXXX but XXXX was already here');
  assert.equal(cd.unredact(key, document), doc);
});

test('a key that does not fit the document is rejected', () => {
  const a = cd.redact('beer', 'one beer');
  assert.throws(() => cd.unredact(a.key, 'no mask here'), /no XXXX at position/);
});

test('garbage keys are rejected with a clear error', () => {
  assert.throws(() => cd.unredact('', 'x'), /Invalid key/);
  assert.throws(() => cd.unredact('%%%not-base64%%%', 'x'), /Invalid key/);
  const bad = Buffer.from('{"v":1,"e":"nope"}').toString('base64url');
  assert.throws(() => cd.unredact(bad, 'x'), /Invalid key/);
});

test('long document with many matches round-trips', () => {
  const doc = Array.from({ length: 5000 }, (_, i) => (i % 3 ? 'Secret' : 'word')).join(' ');
  const { document, key } = cd.redact('secret', doc);
  assert.equal(cd.unredact(key, document), doc);
});