import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { evaluate, type EvaluateOptions } from '@mdx-js/mdx';
import { createElement, type ReactNode } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import remarkGfm from 'remark-gfm';
import { remarkObsidian, stripComments } from '../src/lib/content/obsidian';
import { remarkWikiLinks } from '../src/lib/content/wikilinks';

/** Componentes de prueba: muestran nombre y props para comprobar la traducción. */
function show(name: string) {
  function Shown({ children, ...props }: Record<string, unknown> & { children?: ReactNode }) {
    return createElement(name.toLowerCase(), { 'data-props': JSON.stringify(props) }, children);
  }
  Shown.displayName = name;
  return Shown;
}

const components = Object.fromEntries(['Aparte', 'Nota', 'Cita', 'PorEscribir', 'Tachado', 'Agregado'].map((name) => [name, show(name)]));

/** Mismo camino que `src/lib/mdx/render.tsx` (que no se puede importar fuera de Next por `server-only`). */
async function render(source: string): Promise<string> {
  const { default: Content } = await evaluate(stripComments(source), {
    ...(runtime as unknown as Pick<EvaluateOptions, 'Fragment' | 'jsx' | 'jsxs'>),
    format: 'md',
    development: false,
    remarkPlugins: [
      remarkGfm,
      remarkObsidian,
      [remarkWikiLinks, { mode: 'render', resolve: (target: string) => (target === 'b' ? { slug: 'b', title: 'Be' } : null) }],
    ],
  });
  return renderToStaticMarkup(createElement(Content, { components }));
}

describe('render de la sintaxis de Obsidian', () => {
  test('callouts a componentes, con título y cuerpo', async () => {
    const html = await render(
      [
        '> [!aparte]\n> Digresión con **negrita**.',
        '> [!Aparte]- Un título\n> Cuerpo.',
        '> [!nota] 2026-11-10\n> Lo pensé mejor.',
        '> [!cita] Brandon Sanderson | Palabras radiantes | https://example.com\n> La belleza…',
        '> [!por-escribir] Falta el ejemplo',
        '> [!por-escribir]',
        '> Una cita común.',
      ].join('\n\n'),
    );
    assert.equal(
      html,
      [
        '<aparte data-props="{}"><p>Digresión con <strong>negrita</strong>.</p></aparte>',
        '<aparte data-props="{&quot;titulo&quot;:&quot;Un título&quot;}"><p>Cuerpo.</p></aparte>',
        '<nota data-props="{&quot;fecha&quot;:&quot;2026-11-10&quot;}"><p>Lo pensé mejor.</p></nota>',
        '<cita data-props="{&quot;autor&quot;:&quot;Brandon Sanderson&quot;,&quot;fuente&quot;:&quot;Palabras radiantes&quot;,&quot;url&quot;:&quot;https://example.com&quot;}"><p>La belleza…</p></cita>',
        '<porescribir data-props="{}"><p>Falta el ejemplo</p></porescribir>',
        '<porescribir data-props="{}"></porescribir>',
        '<blockquote>\n<p>Una cita común.</p>\n</blockquote>',
      ].join('\n'),
    );
  });

  test('<del>/<ins> con datetime a Tachado/Agregado; el resto del HTML no se publica', async () => {
    const html = await render('Era <del datetime="2026-11-10">azul</del> <ins datetime="2026-11-12">*verde*</ins>. <span>x</span>');
    assert.equal(
      html,
      '<p>Era <tachado data-props="{&quot;fecha&quot;:&quot;2026-11-10&quot;}">azul</tachado> <agregado data-props="{&quot;fecha&quot;:&quot;2026-11-12&quot;}"><em>verde</em></agregado>. x</p>',
    );
  });

  test('sin las trampas de MDX: llaves, < y comentarios %%', async () => {
    const html = await render('Un {objeto} y 3 <5. %% nota privada %%Fin.\n\n%%\nbloque\n%%\n\n`%% en código %%`\n\n```\n%%\n```');
    assert.equal(html, '<p>Un {objeto} y 3 &lt;5. Fin.</p>\n<p><code>%% en código %%</code></p>\n<pre><code>%%\n</code></pre>');
  });

  test('wikilinks con heading', async () => {
    const html = await render('[[b#Una sección]] [[#Arriba|subir]]');
    assert.equal(html, '<p><a href="/n/b#una-seccion" class="wikilink">Be</a> <a href="#arriba" class="wikilink">subir</a></p>');
  });
});
