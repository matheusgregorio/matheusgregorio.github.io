const make = (id, overrides = {}) => ({id, title: 'Estudo ' + id, category: 'Aulas',
  speaker: 'Expositor Á', series: 'Série Um', themes: ['Graça'], books: ['Romanos'],
  passage: 'Romanos 8:1–4', references: ['João 3:16'], group: null,
  originalDate: null, durationSeconds: null, hasAudio: false, hasReviewed: false,
  hasEditorial: false, snippet: null, ...overrides});
const items = [
  make('synthetic-a', {title: 'Esperança e fé'}),
  make('synthetic-b', {category: 'Pregações', speaker: 'Expositor B', series: 'Série Dois',
    themes: ['Oração'], books: ['Salmos'], passage: 'Salmos 23', references: []}),
  make('synthetic-c', {series: 'Série Dois', themes: ['Oração'], books: ['João'], passage: 'João 1', references: []}),
  make('synthetic-d', {category: null, speaker: null, series: null, themes: [], books: [], passage: null, references: []})
];
const details = Object.fromEntries(items.map(item => [item.id, {...item, rawTranscript: 'Texto sintético sem dados pessoais.',
  reviewedTranscript: null, editorialAnalysis: null}]));
details['synthetic-a'].rawTranscript = 'Um girassol resplandecente.';
details['synthetic-b'].reviewedTranscript = 'Um zéfiro tranquilo.';
details['synthetic-c'].editorialAnalysis = 'Uma pérola preciosa.';
const facets = {categories: ['Aulas','Pregações'], speakers: ['Expositor Á','Expositor B'],
  themes: ['Graça','Oração'], books: ['Romanos','Salmos','João'], series: ['Série Um','Série Dois']};
module.exports = {items, details, facets};
