/* GitHub Pages serves /api/items as a file, so query parameters need a client.
 * Load before the async Next.js bundles. Only same-origin catalogue GETs are
 * adapted; detail requests and every other endpoint retain native fetch.
 */
(function (root) {
  'use strict';
  const fields = ['q', 'category', 'speaker', 'theme', 'book', 'passage', 'series'];
  const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
  const passageKey = value => fold(value).replace(/[–—]/g, '-').replace(/\s*([:-])\s*/g, '$1');
  const words = value => fold(value).match(/[\p{L}\p{N}_]+/gu) ?? [];
  const metadata = item => [item.title, item.category, item.group, item.speaker,
    item.passage, item.series, ...(item.references ?? []), ...(item.themes ?? []), ...(item.books ?? [])].join(' ');

  function matchesMetadata(item, params) {
    for (const field of ['category', 'speaker', 'series']) {
      const value = fold(params.get(field));
      if (value && fold(item[field]) !== value) return false;
    }
    for (const [field, key] of [['theme', 'themes'], ['book', 'books']]) {
      const value = fold(params.get(field));
      if (value && !(item[key] ?? []).some(entry => fold(entry) === value)) return false;
    }
    const passage = passageKey(params.get('passage'));
    return !passage || [item.passage, ...(item.references ?? [])]
      .some(value => passageKey(value).includes(passage));
  }

  function createFetch(nativeFetch, baseURL) {
    // Only normalized search text is retained, in this page's memory.
    const textCache = new Map();
    return async function staticFetch(input, init) {
      const url = new URL(input instanceof Request ? input.url : input, baseURL);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (url.origin !== new URL(baseURL).origin || !/^\/api\/items\/?$/.test(url.pathname)
          || method.toUpperCase() !== 'GET' || !fields.some(key => fold(url.searchParams.get(key)))) {
        return nativeFetch(input, init);
      }
      const request = new Request(input instanceof Request ? input : url, init);
      const signal = request.signal;
      signal.throwIfAborted();
      const response = await nativeFetch(new Request(new URL('/api/items/', baseURL), request));
      if (!response.ok) return response;
      const items = await response.json();
      const candidates = items.filter(item => matchesMetadata(item, url.searchParams));
      const query = fold(url.searchParams.get('q'));
      const terms = [...new Set(words(query))].slice(0, 20);
      const matches = new Array(candidates.length).fill(false);
      let next = 0;
      const contains = text => terms.every(term => text.some(word => word.startsWith(term)));
      async function worker() {
        while (next < candidates.length) {
          signal.throwIfAborted();
          const index = next++;
          const item = candidates[index];
          const metaWords = words(metadata(item));
          if (contains(metaWords)) { matches[index] = true; continue; }
          let text = textCache.get(item.id);
          if (!text) {
            const detail = await nativeFetch(new URL('/api/items/' + encodeURIComponent(item.id), baseURL), {signal});
            if (!detail.ok) throw new Error('Não foi possível consultar todos os textos. Tente novamente.');
            const data = await detail.json();
            text = words([data.rawTranscript, data.reviewedTranscript, data.editorialAnalysis].join(' '));
            signal.throwIfAborted();
            textCache.set(item.id, text);
          }
          matches[index] = contains([...metaWords, ...text]);
        }
      }
      // Match the local app's AND/prefix search, including texts absent from the
      // summary file. Load on demand, with at most four detail requests at once.
      if (query && terms.length) await Promise.all(Array.from({length: Math.min(4, candidates.length)}, worker));
      signal.throwIfAborted();
      const result = query ? candidates.filter((_, index) => matches[index]) : candidates;
      return new Response(JSON.stringify(result), {headers: {'Content-Type': 'application/json; charset=utf-8'}});
    };
  }

  if (typeof module === 'object' && module.exports) module.exports = {createFetch, matchesMetadata};
  else root.fetch = createFetch(root.fetch.bind(root), root.location.href);
})(typeof window === 'undefined' ? globalThis : window);
