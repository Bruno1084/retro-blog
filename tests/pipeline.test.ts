import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { runPipeline, type PipelineOptions } from '../src/lib/content/pipeline';
import { splitWikiLinks } from '../src/lib/content/wikilinks';

const tmpDirs: string[] = [];
after(() => tmpDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

/** Crea un repo de contenido temporal: `{ 'notes/a.md': '...' }`. */
function fixture(files: Record<string, string>, overrides: Partial<PipelineOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'garden-'));
  tmpDirs.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, 'content', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  return runPipeline({
    rootDir: root,
    contentDir: path.join(root, 'content'),
    publicDir: path.join(root, 'public'),
    production: false,
    today: '2026-10-06',
    ...overrides,
  });
}

function doc(body: string, fm: Record<string, string> = {}) {
  const frontmatter = {
    title: 'Título',
    type: 'nota',
    status: 'semilla',
    tags: '[software]',
    created: '2026-10-01',
    updated: '2026-10-01',
    ...fm,
  };
  const yaml = Object.entries(frontmatter)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  return `---\n${yaml}\n---\n\n${body}\n`;
}

const codes = (artifacts: ReturnType<typeof fixture>) => artifacts.report.issues.map((issue) => issue.code);

describe('splitWikiLinks', () => {
  test('separa texto, target y texto visible', () => {
    assert.deepEqual(splitWikiLinks('ver [[a]] y [[b|la B]].'), [
      { kind: 'text', value: 'ver ' },
      { kind: 'wikilink', raw: 'a', label: undefined, offset: 4 },
      { kind: 'text', value: ' y ' },
      { kind: 'wikilink', raw: 'b', label: 'la B', offset: 12 },
      { kind: 'text', value: '.' },
    ]);
  });

  test('ignora corchetes que no forman un wikilink', () => {
    assert.deepEqual(splitWikiLinks('[[]] [a] [[sin cerrar'), [{ kind: 'text', value: '[[]] [a] [[sin cerrar' }]);
  });
});

describe('runPipeline', () => {
  test('resuelve wikilinks por slug y alias, deduplica aristas y calcula backlinks', () => {
    const result = fixture({
      'notes/a.md': doc('Uno [[b]], dos [[viejo-b|otra vez]] y [[c]].'),
      'notes/b.md': doc('Vuelta a [[a]].', { aliases: '[viejo-b]' }),
      'notes/c.md': doc('Sin salida.'),
    });

    assert.deepEqual(result.report.issues.filter((issue) => issue.severity === 'error'), []);
    assert.deepEqual(result.graph.edges, [
      { source: 'a', target: 'b', weight: 2 },
      { source: 'a', target: 'c', weight: 1 },
      { source: 'b', target: 'a', weight: 1 },
    ]);
    assert.deepEqual(result.backlinks, { a: ['b'], b: ['a'], c: ['a'] });
    assert.equal(result.graph.nodes.find((node) => node.id === 'a')?.degree, 3);
  });

  test('un link roto es error y reporta archivo y línea reales', () => {
    const result = fixture({ 'notes/a.md': doc('Primera línea.\n\nAcá [[no-existe]].') });
    assert.deepEqual(result.report.brokenLinks, [{ from: 'a', target: 'no-existe', line: 12, file: 'content/notes/a.md' }]);
    assert.equal(result.report.summary.errors, 1);
  });

  test('el orden de lectura no produce falsos links rotos', () => {
    const result = fixture({ 'a.md': doc('[[z]]'), 'z.md': doc('[[a]]') });
    assert.equal(result.report.brokenLinks.length, 0);
  });

  test('descarta autorreferencias con warning', () => {
    const result = fixture({ 'a.md': doc('Yo: [[a]].') });
    assert.deepEqual(result.graph.edges, []);
    assert.ok(codes(result).includes('self-link'));
  });

  test('frontmatter inválido y tag fuera de lista son errores acumulados', () => {
    const result = fixture({
      'a.md': doc('x', { type: 'ensayo' }),
      'b.md': doc('x', { tags: '[programming]' }),
      'c.md': '---\ntitle: [sin cerrar\n---\n',
    });
    assert.deepEqual(
      result.report.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.code),
      ['invalid-frontmatter', 'invalid-tag', 'invalid-frontmatter'],
    );
  });

  test('los valores en inglés de type y status ya no son válidos', () => {
    const result = fixture({
      'a.md': doc('x', { type: 'note' }),
      'b.md': doc('x', { type: 'idea' }),
      'c.md': doc('x', { status: 'evergreen' }),
      'd.md': doc('x', { type: 'pizca', status: 'brote', updated: '2026-10-02' }),
    });
    assert.deepEqual(codes(result), ['invalid-frontmatter', 'invalid-frontmatter', 'invalid-frontmatter', 'isolated']);
  });

  test('reflexion y resena no son tags; el campo medium ya no existe', () => {
    const result = fixture({
      'a.md': doc('x', { tags: '[reflexion]' }),
      'b.md': doc('x', { tags: '[resena]' }),
      'c.md': doc('x', { tags: '[literatura, software]' }),
      'd.md': doc('x', { medium: 'libro' }),
    });
    const errors = result.report.issues.filter((issue) => issue.severity === 'error');
    assert.deepEqual(
      errors.map((issue) => `${issue.file} ${issue.code}`),
      ['content/a.md invalid-tag', 'content/b.md invalid-tag', 'content/d.md invalid-frontmatter'],
    );
    const c = result.contentIndex.find((entry) => entry.slug === 'c');
    assert.deepEqual(c?.tags, ['literatura', 'software']);
    assert.ok(c && !('medium' in c));
  });

  test('slugs duplicados y aliases que colisionan son errores', () => {
    const result = fixture({
      'logs/a.md': doc('x'),
      'notes/a.md': doc('x'),
      'notes/b.md': doc('x', { aliases: '[a]' }),
    });
    assert.ok(codes(result).includes('duplicate-slug'));
    assert.ok(codes(result).includes('alias-collision'));
  });

  test('los drafts se excluyen en producción y quedan como links rotos', () => {
    const files = { 'a.md': doc('[[b]]'), 'b.md': doc('x', { draft: 'true' }) };
    assert.equal(fixture(files).report.summary.errors, 0);
    const production = fixture(files, { production: true });
    assert.deepEqual(production.contentIndex.map((d) => d.slug), ['a']);
    assert.equal(production.report.brokenLinks.length, 1);
  });

  test('distingue notas aisladas de notas sin entrantes', () => {
    const result = fixture({ 'a.md': doc('[[b]]'), 'b.md': doc('x'), 'c.md': doc('x') });
    assert.deepEqual(result.report.orphans, { isolated: ['c'], noIncoming: ['a'] });
  });

  test('avisa imágenes sin alt, links internos en markdown y logs sin summary', () => {
    const result = fixture({ 'a.md': doc('![](/x.png)\n\n[otra](/n/b)', { type: 'log' }) });
    const found = codes(result);
    for (const code of ['missing-alt', 'missing-image', 'markdown-internal-link', 'missing-summary'] as const) {
      assert.ok(found.includes(code), `falta ${code}`);
    }
  });

  test('reporte de madurez', () => {
    const result = fixture({
      'viejo.md': doc('x', { created: '2026-01-01', updated: '2026-01-01' }),
      'raro.md': doc('x', { status: 'arbol' }),
    });
    assert.deepEqual(result.report.maturity.staleSemillas, [{ slug: 'viejo', updated: '2026-01-01', days: 278 }]);
    assert.deepEqual(result.report.maturity.incoherent, [{ slug: 'raro', status: 'arbol' }]);
  });

  test('cuenta [!por-escribir] y avisa si un árbol tiene secciones pendientes', () => {
    const result = fixture({
      'a.md': doc('## Uno\n\n> [!por-escribir]\n\n## Dos\n\n> [!Por-Escribir] Falta el ejemplo.', { updated: '2026-10-03' }),
      'b.md': doc('> [!por-escribir]', { status: 'arbol', updated: '2026-10-02' }),
      'c.md': doc('Completo.'),
    });
    assert.deepEqual(
      result.contentIndex.map((entry) => [entry.slug, entry.pendientes]),
      [['a', 2], ['b', 1], ['c', 0]],
    );
    assert.deepEqual(result.report.pendientes, [
      { slug: 'a', count: 2, updated: '2026-10-03', days: 3 },
      { slug: 'b', count: 1, updated: '2026-10-02', days: 4 },
    ]);
    const arbol = result.report.issues.filter((issue) => issue.code === 'arbol-con-pendientes');
    assert.deepEqual(arbol.map((issue) => [issue.severity, issue.file]), [['warning', 'content/b.md']]);
  });

  test('valida las fechas de [!nota], <del> y <ins>', () => {
    const range = { created: '2026-10-01', updated: '2026-10-10' };
    const result = fixture({
      'a.md': doc(
        [
          'Párrafo.',
          '> [!nota]\n> Sin fecha.',
          '> [!nota] 20-10-2026\n> Formato al revés.',
          '> [!nota] 2026-02-30\n> No existe.',
          '> [!nota] 2026-10-20\n> Posterior a updated.',
          '> [!nota] 2026-09-01\n> Anterior a created.',
          '> [!nota] 2026-10-05\n> Bien.',
          'Texto <del>viejo</del> <ins datetime="x">nuevo</ins> y <del datetime="2026-10-08">ok</del>.',
        ].join('\n\n'),
        range,
      ),
    });
    assert.deepEqual(
      result.report.issues.filter((issue) => issue.code !== 'isolated').map((issue) => [issue.severity, issue.code, issue.line]),
      [
        ['error', 'nota-sin-fecha', 12],
        ['error', 'nota-fecha-invalida', 15],
        ['error', 'nota-fecha-invalida', 18],
        ['error', 'agregado-fecha-invalida', 30],
        ['error', 'tachado-sin-fecha', 30],
        ['warning', 'nota-posterior-a-updated', 21],
        ['warning', 'nota-anterior-a-created', 24],
      ],
    );
    // Cuentan todas las notas; la última es la más reciente con fecha válida.
    assert.deepEqual(result.contentIndex[0]?.anotaciones, { total: 6, ultima: '2026-10-20' });
  });

  test('una anotación sin fecha corta el build de producción', () => {
    const result = fixture({ 'a.md': doc('Hola <del>chau</del>.') }, { production: true });
    assert.equal(result.report.summary.errors, 1);
    assert.equal(result.report.issues[0]?.code, 'tachado-sin-fecha');
  });

  test('un documento sin notas tiene anotaciones vacías', () => {
    const result = fixture({ 'a.md': doc('Texto ~~garabato~~ sin fecha.') });
    assert.deepEqual(result.contentIndex[0]?.anotaciones, { total: 0, ultima: null });
    assert.equal(result.report.summary.errors, 0);
  });

  test('genera ids de headings estables y sin acentos', () => {
    const result = fixture({ 'a.md': doc('## Qué es\n\n### Qué es\n\n## Ver [[b|la otra]]'), 'b.md': doc('x') });
    assert.deepEqual(result.contentIndex[0]?.headings, [
      { depth: 2, text: 'Qué es', id: 'que-es' },
      { depth: 3, text: 'Qué es', id: 'que-es-1' },
      { depth: 2, text: 'Ver la otra', id: 'ver-la-otra' },
    ]);
  });
});

describe('Ahora', () => {
  const entrada = (fecha: string, body: string, extra = '') => `---\nfecha: ${fecha}\n${extra}---\n\n${body}\n`;

  test('no entra al grafo ni al índice, pero sus wikilinks generan backlinks con origen', () => {
    const result = fixture({
      'notes/a.md': doc('Sola.'),
      'ahora/2026-10-12.md': entrada('2026-10-12', 'Leyendo [[a]] y otra vez [[a]].', 'titulo: Octubre\n'),
      'ahora/2026-09-01.md': entrada('2026-09-01', 'También [[a]].'),
    });
    assert.deepEqual(result.graph.nodes.map((node) => node.id), ['a']);
    assert.deepEqual(result.graph.edges, []);
    assert.deepEqual(result.backlinks, {});
    assert.deepEqual(result.contentIndex.map((entry) => entry.slug), ['a']);
    assert.deepEqual(result.ahoraBacklinks, {
      a: [
        { origen: 'ahora', fecha: '2026-10-12', titulo: 'Octubre' },
        { origen: 'ahora', fecha: '2026-09-01' },
      ],
    });
    assert.deepEqual(
      result.ahora.map((entry) => [entry.fecha, entry.menciones]),
      [['2026-10-12', ['a']], ['2026-09-01', ['a']]],
    );
    assert.equal(result.report.summary.errors, 0);
  });

  test('un wikilink roto desde "Ahora" falla en producción', () => {
    const result = fixture({ 'ahora/2026-10-01.md': entrada('2026-10-01', 'Ver [[no-existe]].') }, { production: true });
    assert.deepEqual(result.report.brokenLinks, [
      { from: 'ahora/2026-10-01', target: 'no-existe', line: 5, file: 'content/ahora/2026-10-01.md' },
    ]);
    assert.equal(result.report.summary.errors, 1);
  });

  test('las entradas no se pueden enlazar con [[...]]', () => {
    const result = fixture({ 'a.md': doc('Ver [[2026-10-01]].'), 'ahora/2026-10-01.md': entrada('2026-10-01', 'Hola.') });
    assert.deepEqual(result.report.brokenLinks.map((link) => link.target), ['2026-10-01']);
  });

  test('schema propio, fechas duplicadas y drafts', () => {
    const files = {
      'ahora/2026-10-01.md': entrada('2026-10-01', 'x', 'type: nota\n'),
      'ahora/a.md': entrada('2026-10-02', 'x'),
      'ahora/b.md': entrada('2026-10-02', 'x'),
      'ahora/2026-10-03.md': entrada('2026-10-03', 'x', 'draft: true\n'),
    };
    const dev = fixture(files);
    assert.deepEqual(
      dev.report.issues.map((issue) => [issue.code, issue.file]),
      [
        ['invalid-frontmatter', 'content/ahora/2026-10-01.md'],
        ['duplicate-ahora', 'content/ahora/b.md'],
      ],
    );
    assert.deepEqual(dev.ahora.map((entry) => entry.fecha), ['2026-10-03', '2026-10-02']);
    assert.deepEqual(fixture(files, { production: true }).ahora.map((entry) => entry.fecha), ['2026-10-02']);
  });

  test('avisa si la última entrada tiene más de 60 días', () => {
    const files = { 'ahora/2026-08-01.md': entrada('2026-08-01', 'x') };
    const stale = fixture(files, { today: '2026-10-06' });
    assert.deepEqual(stale.report.ahora, { entradas: 1, ultima: '2026-08-01', days: 66 });
    assert.deepEqual(
      stale.report.issues.map((issue) => [issue.severity, issue.code]),
      [['warning', 'ahora-desactualizado']],
    );
    assert.equal(fixture(files, { today: '2026-09-15' }).report.issues.length, 0);
    assert.deepEqual(fixture({}).report.ahora, { entradas: 0, ultima: null, days: null });
  });
});

describe('rehypeAnotaciones', () => {
  const p = (text: string) => ({ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: text }] });
  const nota = (fecha: string) => ({ type: 'mdxJsxFlowElement', name: 'Nota', attributes: [{ type: 'mdxJsxAttribute', name: 'fecha', value: fecha }], children: [] });
  const nl = { type: 'text', value: '\n' };

  test('agrupa cada nota con el bloque anterior, y las notas seguidas en el mismo grupo', async () => {
    const { rehypeAnotaciones } = await import('../src/lib/mdx/rehype-anotaciones');
    const tree = { type: 'root', children: [nota('2026-01-01'), nl, p('uno'), nl, nota('a'), nl, nota('b'), nl, p('dos')] };
    rehypeAnotaciones()(tree as never);

    const shape = (node: { type: string; tagName?: string; name?: string; properties?: { className?: string[] }; children?: unknown[] }): unknown =>
      node.type === 'text'
        ? 'nl'
        : node.type === 'mdxJsxFlowElement'
          ? node.name
          : node.properties?.className
            ? { [node.properties.className[0]!]: (node.children as never[]).map(shape) }
            : node.tagName;

    assert.deepEqual(tree.children.map(shape as never), [
      'Nota', // sin bloque anterior: queda en línea
      'nl',
      { anotado: ['p', { 'anotado-notas': ['Nota', 'Nota'] }] },
      'nl',
      'p',
    ]);
  });
});

describe('localSubgraph', () => {
  test('incluye vecinos entrantes y salientes a la profundidad pedida', async () => {
    const { localSubgraph } = await import('../src/lib/content/graph');
    const result = fixture({
      'a.md': doc('[[b]]'),
      'b.md': doc('[[c]]'),
      'c.md': doc('x'),
      'd.md': doc('[[a]]'),
      'e.md': doc('x'),
    });
    const ids = (depth: number) => localSubgraph(result.graph, 'a', depth).nodes.map((node) => node.id);
    assert.deepEqual(ids(1), ['a', 'b', 'd']);
    assert.deepEqual(ids(2), ['a', 'b', 'c', 'd']);
    assert.deepEqual(localSubgraph(result.graph, 'a', 1).edges.length, 2);
  });
});

describe('readingMinutes', () => {
  test('redondea hacia arriba con un mínimo de 1 minuto', async () => {
    const { readingMinutes } = await import('../src/lib/content/pipeline');
    assert.equal(readingMinutes(0), 1);
    assert.equal(readingMinutes(200), 1);
    assert.equal(readingMinutes(201), 2);
  });

  test('se emite en el índice de contenido', () => {
    const result = fixture({ 'a.md': doc(Array.from({ length: 450 }, () => 'palabra').join(' ')) });
    assert.equal(result.contentIndex[0]?.readingMinutes, 3);
  });
});

describe('sintaxis de Obsidian en el pipeline', () => {
  test('ignora carpetas y archivos con _ o . y extensiones que no son .md', () => {
    const result = fixture({
      'notes/a.md': doc('x'),
      '_plantillas/nota.md': doc('{{title}}'),
      '.obsidian/raro.md': 'basura',
      '.trash/b.md': doc('x'),
      'notes/viejo.mdx': doc('x'),
    });
    assert.deepEqual(result.contentIndex.map((entry) => entry.filePath), ['content/notes/a.md']);
  });

  test('un callout desconocido es un error con su línea; un blockquote común no', () => {
    const result = fixture({ 'a.md': doc('> Cita sin callout.\n\n> [!porescribir]\n> typo') });
    assert.deepEqual(
      result.report.issues.filter((issue) => issue.code !== 'isolated').map((issue) => [issue.severity, issue.code, issue.line]),
      [['error', 'callout-desconocido', 12]],
    );
  });

  test('los comentarios %% no cuentan palabras ni enlaces y conservan las líneas', () => {
    const result = fixture({
      'a.md': doc('Uno dos. %% [[b]] oculto %% tres.\n\n%%\nvarias\n[[c]]\nlíneas\n%%\n\nAcá [[no-existe]].'),
      'b.md': doc('x'),
      'c.md': doc('x'),
    });
    assert.deepEqual(result.graph.edges, []);
    assert.deepEqual(result.report.brokenLinks, [{ from: 'a', target: 'no-existe', line: 18, file: 'content/a.md' }]);
    const a = result.contentIndex.find((entry) => entry.slug === 'a');
    assert.equal(a?.readingMinutes, 1);
  });

  test('los wikilinks a headings enlazan al documento; [[#heading]] no es arista', () => {
    const result = fixture({
      'a.md': doc('Ver [[b#Una sección]], [[b#Otra|esto]], [[#Arriba]] y [[no-existe#x]].'),
      'b.md': doc('## Una sección'),
    });
    assert.deepEqual(result.graph.edges, [{ source: 'a', target: 'b', weight: 2 }]);
    assert.deepEqual(result.report.brokenLinks.map((link) => link.target), ['no-existe']);
  });

  test('embeds y HTML no soportado avisan', () => {
    const result = fixture({ 'a.md': doc('![[foto.png]]\n\nTexto <span>raro</span>.') });
    assert.deepEqual(
      result.report.issues.filter((issue) => issue.code !== 'isolated').map((issue) => [issue.severity, issue.code]),
      [
        ['error', 'embed-no-soportado'],
        ['warning', 'html-ignorado'],
        ['warning', 'html-ignorado'],
      ],
    );
  });
});
