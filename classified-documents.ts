export interface RedactionResult {
    /** Document with the censored words/phrases replaced by XXXX. */
    document: string;
    /** Key needed to unredact the document. */
    key: string;
  }
  
  export interface RedactOptions {
    /** Match whole words only ("cat" does not redact "category"). Default: true. */
    wholeWords?: boolean;
    /** Case-sensitive matching. Default: false. */
    caseSensitive?: boolean;
  }
  
  /** A redacted fragment: where the XXXX sits in the REDACTED document and the text it hid. */
  interface KeyEntry {
    at: number;
    original: string;
  }
  
  /** Contents (serialized) of the key. */
  interface KeyPayload {
    v: number; // format version
    e: KeyEntry[];
  }
  
  const MASK = 'XXXX';
  const KEY_VERSION = 1;
  
  /**
   * A token is either a quoted phrase (straight or typographic quotes) or a bare word
   * (anything that is not whitespace or a comma). Each quote style has its own capture
   * group to get the content without the quotes.
   */
  const TOKEN_REGEX = /“([^”]*)”|‘([^’]*)’|"([^"]*)"|'([^']*)'|[^\s,]+/g;
  
  export class ClassifiedDocuments {
    // ───────────────────────── Part 1: redact ─────────────────────────
  
    redact(
      keywordsAndPhrases: string,
      documentText: string,
      options: RedactOptions = {},
    ): RedactionResult {
      const { wholeWords = true, caseSensitive = false } = options;
  
      const terms = this.parseTerms(keywordsAndPhrases, caseSensitive);
      const regex = this.buildRegex(terms, wholeWords, caseSensitive);
  
      const entries: KeyEntry[] = [];
      let redacted = '';
      let cursor = 0;
  
      const matches = regex ? documentText.matchAll(regex) : [];
      for (const match of matches) {
        const start = match.index as number;
        const original = match[0];
  
        redacted += documentText.slice(cursor, start);
        // The position is recorded in the REDACTED document (before appending the XXXX).
        entries.push({ at: redacted.length, original });
        redacted += MASK;
  
        cursor = start + original.length;
      }
      redacted += documentText.slice(cursor);
  
      return { document: redacted, key: this.encodeKey(entries) };
    }
  
    // ───────────────────────── Part 2: unredact ─────────────────────────
  
    unredact(key: string, redactedDocumentText: string): string {
      const payload = this.decodeKey(key);
  
      let result = '';
      let cursor = 0;
  
      for (const { at, original } of payload.e) {
        if (!redactedDocumentText.startsWith(MASK, at)) {
          throw new Error(`Invalid key: no ${MASK} at position ${at}.`);
        }
        result += redactedDocumentText.slice(cursor, at) + original;
        cursor = at + MASK.length;
      }
  
      return result + redactedDocumentText.slice(cursor);
    }
  
    // ───────────────────────── Private helpers ─────────────────────────
  
    /** Turns the input string into a clean, duplicate-free list sorted from longest to shortest. */
    private parseTerms(input: string, caseSensitive: boolean): string[] {
      const seen = new Set<string>();
      const terms: string[] = [];
  
      for (const match of input.matchAll(TOKEN_REGEX)) {
        // match[1..4] = content of a quoted phrase; match[0] = bare word.
        const raw = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[0];
        const term = raw.trim().replace(/\s+/g, ' ');
        if (!term) continue;
  
        const id = caseSensitive ? term : term.toLowerCase();
        if (seen.has(id)) continue;
  
        seen.add(id);
        terms.push(term);
      }
  
      // Longest first: "Pepperoni Pizza" must win over "Pizza".
      return terms.sort((a, b) => b.length - a.length);
    }
  
    private buildRegex(
      terms: string[],
      wholeWords: boolean,
      caseSensitive: boolean,
    ): RegExp | null {
      if (terms.length === 0) return null;
  
      const body = terms
        // Between the words of a phrase, accept any whitespace (multiple spaces, line breaks).
        .map((term) => term.split(' ').map((w) => this.escapeRegExp(w)).join('\\s+'))
        .join('|');
  
      const pattern = wholeWords
        ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`
        : body;
  
      // 'u' enables \p{L} (accents, ñ, etc.); 'i' ignores case.
      return new RegExp(pattern, caseSensitive ? 'gu' : 'giu');
    }
  
    private escapeRegExp(value: string): string {
      return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  
    private encodeKey(entries: KeyEntry[]): string {
      const payload: KeyPayload = { v: KEY_VERSION, e: entries };
      return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    }
  
    private decodeKey(key: string): KeyPayload {
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.from(key, 'base64url').toString('utf8'));
      } catch {
        throw new Error('Invalid key: unrecognized format.');
      }
  
      const p = parsed as Partial<KeyPayload> | null;
      if (
        !p ||
        p.v !== KEY_VERSION ||
        !Array.isArray(p.e)
      ) {
        throw new Error('Invalid key: malformed structure.');
      }
  
      // Positions must be integers, increasing and non-overlapping.
      let minNext = 0;
      for (const entry of p.e) {
        if (
          !entry ||
          !Number.isInteger(entry.at) ||
          entry.at < minNext ||
          typeof entry.original !== 'string'
        ) {
          throw new Error('Invalid key: corrupt entries.');
        }
        minNext = entry.at + MASK.length;
      }
  
      return p as KeyPayload;
    }
  }
  