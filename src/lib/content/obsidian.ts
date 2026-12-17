import type { Blockquote, Paragraph, Parent, PhrasingContent, Root, RootContent } from 'mdast';
import type { MdxJsxAttribute, MdxJsxFlowElement, MdxJsxTextElement } from 'mdast-util-mdx-jsx';

/**
 * Sintaxis de escritura compatible con Obsidian.
 *
 * El contenido se escribe en Markdown plano (`.md`) y este plugin traduce las
 * construcciones de Obsidian a los mismos nodos `mdxJsx*` que antes producía el
 * parser de MDX. Así el resto del pipeline (conteo de `PorEscribir`, validación
 * de fechas, `rehype-anotaciones`) y los componentes React no cambian.
 *
 *   > [!aparte]                      -> <Aparte>
 *   > [!aparte] Título               -> <Aparte titulo="Título">
 *   > [!nota] 2026-11-10             -> <Nota fecha="2026-11-10">
 *   > [!cita] Autor | Obra | url     -> <Cita autor fuente url>
 *   > [!por-escribir] Texto opcional -> <PorEscribir>
 *   <del datetime="2026-11-10">…</del> -> <Tachado fecha>
 *   <ins datetime="2026-11-10">…</ins> -> <Agregado fecha>
 *   %% comentario %%                 -> se elimina (ver `stripComments`)
 */

/** Tipo de callout (en minúsculas, como lo normaliza Obsidian) -> componente. */
export const CALLOUTS = {
  aparte: 'Aparte',
  nota: 'Nota',
  cita: 'Cita',
  'por-escribir': 'PorEscribir',
} as const;

export type CalloutType = keyof typeof CALLOUTS;

/** Etiquetas HTML inline -> componente de anotación. */
const INLINE_TAGS = { del: 'Tachado', ins: 'Agregado' } as const;

const CALLOUT_HEADER = /^\[!([^\]\s]+)\]([+-]?)[ \t]*/;
const OPEN_TAG = /^<(del|ins)((?:\s+[a-z-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*>$/i;
const CLOSE_TAG = /^<\/(del|ins)\s*>$/i;
const ATTRIBUTE = /([a-z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/gi;

export interface ObsidianProblem {
  code: 'callout-desconocido';
  message: string;
  line?: number;
}

export interface ObsidianOptions {
  /** Si se pasa, registra los problemas de sintaxis (lo usa la extracción del pipeline). */
  collect?: ObsidianProblem[];
}

export function isCalloutType(value: string): value is CalloutType {
  return Object.hasOwn(CALLOUTS, value);
}

export function remarkObsidian(options: ObsidianOptions = {}) {
  return (tree: Root) => {
    transform(tree, options);
  };
}

function transform(parent: Parent, options: ObsidianOptions) {
  for (const child of parent.children) {
    if ('children' in child) transform(child as Parent, options);
  }

  // Callouts: se procesan después de los hijos para soportar callouts anidados.
  parent.children = parent.children.map((child) =>
    child.type === 'blockquote' ? (toCallout(child, options) ?? child) : child,
  ) as Parent['children'];

  // <del>/<ins>: pares de nodos `html` hermanos dentro de un párrafo, heading, etc.
  if (parent.children.some((child) => child.type === 'html')) {
    parent.children = pairInlineTags(parent.children as PhrasingContent[]) as Parent['children'];
  }
}

// ---------------------------------------------------------------------------
// Callouts
// ---------------------------------------------------------------------------

function toCallout(node: Blockquote, options: ObsidianOptions): MdxJsxFlowElement | null {
  const [first, ...rest] = node.children;
  if (first?.type !== 'paragraph') return null;
  const head = first.children[0];
  if (head?.type !== 'text') return null;
  const match = CALLOUT_HEADER.exec(head.value);
  if (!match) return null;

  const type = match[1]!.toLowerCase();
  if (!isCalloutType(type)) {
    options.collect?.push({
      code: 'callout-desconocido',
      message: `callout "[!${match[1]}]" desconocido; se esperaba ${Object.keys(CALLOUTS)
        .map((key) => `[!${key}]`)
        .join(', ')}`,
      line: node.position?.start.line,
    });
    return null;
  }

  // La primera línea del primer párrafo es el título; el resto, cuerpo.
  const inline: PhrasingContent[] = [{ ...head, value: head.value.slice(match[0].length) }, ...first.children.slice(1)];
  const { title, body } = splitFirstLine(inline);
  const titleText = plain(title).trim();

  const children: RootContent[] = [];
  if (body.length > 0) children.push({ type: 'paragraph', children: body } satisfies Paragraph);
  children.push(...rest);

  const name = CALLOUTS[type];
  const attributes: MdxJsxAttribute[] = [];
  const attr = (key: string, value: string | undefined) => {
    if (value) attributes.push({ type: 'mdxJsxAttribute', name: key, value });
  };

  switch (type) {
    case 'nota':
      attr('fecha', titleText);
      break;
    case 'cita': {
      const [autor, fuente, url] = titleText.split('|').map((part) => part.trim());
      attr('autor', autor);
      attr('fuente', fuente);
      attr('url', url);
      break;
    }
    case 'aparte':
      attr('titulo', titleText);
      break;
    case 'por-escribir':
      // El título es el recordatorio de qué falta: `> [!por-escribir] Falta el ejemplo`.
      if (title.length > 0 && titleText) children.unshift({ type: 'paragraph', children: title });
      break;
  }

  return {
    type: 'mdxJsxFlowElement',
    name,
    attributes,
    children: children as MdxJsxFlowElement['children'],
    position: node.position,
  };
}

/** Separa el contenido inline en lo que está antes y después del primer salto de línea. */
function splitFirstLine(nodes: PhrasingContent[]): { title: PhrasingContent[]; body: PhrasingContent[] } {
  const title: PhrasingContent[] = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!;
    if (node.type === 'break') return { title, body: nodes.slice(index + 1) };
    if (node.type === 'text' && node.value.includes('\n')) {
      const cut = node.value.indexOf('\n');
      const before = node.value.slice(0, cut);
      const after = node.value.slice(cut + 1);
      if (before) title.push({ ...node, value: before });
      const body = nodes.slice(index + 1);
      if (after) body.unshift({ ...node, value: after });
      return { title, body };
    }
    title.push(node);
  }
  return { title, body: [] };
}

function plain(nodes: PhrasingContent[]): string {
  return nodes
    .map((node) => {
      if ('value' in node && typeof node.value === 'string') return node.value;
      if ('children' in node) return plain(node.children as PhrasingContent[]);
      return '';
    })
    .join('');
}

// ---------------------------------------------------------------------------
// <del> / <ins>
// ---------------------------------------------------------------------------

function pairInlineTags(nodes: PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!;
    const open = node.type === 'html' ? OPEN_TAG.exec(node.value.trim()) : null;
    if (!open) {
      out.push(node);
      continue;
    }

    const tag = open[1]!.toLowerCase() as keyof typeof INLINE_TAGS;
    const closeAt = nodes.findIndex(
      (candidate, at) => at > index && candidate.type === 'html' && CLOSE_TAG.exec(candidate.value.trim())?.[1]?.toLowerCase() === tag,
    );
    if (closeAt === -1) {
      out.push(node);
      continue;
    }

    const attributes: MdxJsxAttribute[] = [];
    const datetime = readAttributes(open[2] ?? '').get('datetime');
    if (datetime !== undefined) attributes.push({ type: 'mdxJsxAttribute', name: 'fecha', value: datetime });

    const element: MdxJsxTextElement = {
      type: 'mdxJsxTextElement',
      name: INLINE_TAGS[tag],
      attributes,
      children: pairInlineTags(nodes.slice(index + 1, closeAt)),
      position: node.position && nodes[closeAt]!.position && { start: node.position.start, end: nodes[closeAt]!.position!.end },
    };
    out.push(element);
    index = closeAt;
  }
  return out;
}

function readAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of source.matchAll(ATTRIBUTE)) {
    attributes.set(match[1]!.toLowerCase(), (match[2] ?? match[3] ?? '').trim());
  }
  return attributes;
}

// ---------------------------------------------------------------------------
// Comentarios %% … %%
// ---------------------------------------------------------------------------

/**
 * Elimina los comentarios de Obsidian (`%% … %%`, de una o varias líneas) antes
 * de parsear. Conserva los saltos de línea para que los números de línea de los
 * avisos sigan apuntando al archivo real. No toca el código (bloques cercados
 * ni `inline` de una sola línea).
 */
export function stripComments(source: string): string {
  if (!source.includes('%%')) return source;
  let fence: string | null = null;
  let inComment = false;
  return source
    .split('\n')
    .map((line) => {
      const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
      if (!inComment && fenceMatch) {
        const marker = fenceMatch[1]!;
        if (fence === null) fence = marker[0]!.repeat(marker.length);
        else if (marker.startsWith(fence)) fence = null;
        return line;
      }
      if (fence !== null) return line;

      let out = '';
      let rest = line;
      while (rest.length > 0) {
        const at = rest.indexOf('%%');
        if (at === -1) {
          if (!inComment) out += rest;
          break;
        }
        // Fuera de un comentario, un `código inline` que empieza antes del %% se copia entero.
        const code = inComment ? null : /`+/.exec(rest);
        if (code && code.index < at) {
          const close = rest.indexOf(code[0], code.index + code[0].length);
          const end = close === -1 ? code.index + code[0].length : close + code[0].length;
          out += rest.slice(0, end);
          rest = rest.slice(end);
          continue;
        }
        if (!inComment) out += rest.slice(0, at);
        inComment = !inComment;
        rest = rest.slice(at + 2);
      }
      return out;
    })
    .join('\n');
}
