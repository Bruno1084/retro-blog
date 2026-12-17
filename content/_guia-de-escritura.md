# Guía rápida de escritura

Machete para escribir en el jardín. Este archivo empieza con `_`, así que el pipeline lo ignora y no se publica (lo mismo vale para cualquier carpeta o archivo que empiece con `_` o `.`).

Todo es Markdown plano: se puede escribir en Obsidian, VS Code o cualquier editor. Los elementos propios del sitio (apartes, notas, por escribir…) usan la sintaxis de *callouts* de Obsidian, así que en Obsidian se ven formateados mientras escribís.

## Obsidian

- Abrí la carpeta `content/` como bóveda ("Open folder as vault"). La configuración que crea Obsidian (`content/.obsidian/`) no se sube a git.
- Plantillas: activá el plugin **Templates** (viene con Obsidian, no hay que instalar nada) y apuntá *Template folder location* a `_plantillas`. Hay una por tipo (`log`, `nota`, `pizca`, `ahora`) con el frontmatter y la fecha de hoy.
- *Settings → Files and links*: dejá **Use [[Wikilinks]]** activado y *New link format* en **Shortest path when possible**.
- **Renombrar un archivo publicado cambia su URL.** Obsidian actualiza los wikilinks solo, pero los enlaces externos se rompen: agregá el nombre anterior a `aliases`.
- No pegues imágenes directamente: Obsidian guarda el archivo dentro de la bóveda y escribe `![[imagen.png]]`, que el sitio no publica (el build falla con un aviso). Ver *Markdown* más abajo.

## Archivo nuevo

- Va en `content/logs/` o `content/notes/` (las carpetas son solo orden; el tipo sale del frontmatter).
- Extensión `.md`. El nombre del archivo es el slug y la URL: `mi-texto.md` → `/n/mi-texto`.
- Nombre en minúsculas y con guiones. Las tildes se quitan solas en la URL.

## Frontmatter

```yaml
---
title: Título del texto
type: nota             # log | nota | pizca
status: semilla        # semilla | brote | arbol   (arbol sin tilde)
tags: [literatura]     # al menos uno, de la lista de abajo
created: 2026-11-10
updated: 2026-11-10    # actualizarlo a mano cada vez que lo tocás
summary: Una línea.    # obligatorio en logs
aliases: [slug-viejo]  # opcional: si renombrás el archivo, el slug anterior redirige
draft: true            # opcional: no se publica
---
```

| Tipo | Qué es |
|---|---|
| `log` | Recorrido largo sobre un tema. Tiene hilo, no necesariamente conclusión. |
| `nota` | Exploración de algo que todavía no entiendo del todo. |
| `pizca` | Enlace, cita o pensamiento diminuto. |

| Estado | Qué significa |
|---|---|
| `semilla` | Recién plantada. Puede estar incompleta. |
| `brote` | Tiene forma, pero todavía cambia. |
| `arbol` | Estable. No espero reescribirla. |

**Tags válidos.** Cualquier otro rompe el build. La lista está en `src/lib/content/tags.ts`.

`literatura` (ficción), `cine` (películas, series y animación), `manga`, `videojuegos`, `musica`, `arte`, `software`.

Los tags dicen de qué trata el texto, no en qué formato está la obra: un ensayo sobre IA va con su tema, no con `literatura`. Qué clase de texto es lo dice el tipo (log, nota, pizca).

Un tema nuevo (por ejemplo `automatizacion`) se agrega a `src/lib/content/tags.ts` cuando dos o más textos lo comparten.

## Links

| Qué | Cómo |
|---|---|
| Otro texto del jardín | `[[nombre-del-archivo]]` |
| Otro texto, con otro texto visible | `[[nombre-del-archivo\|lo que se lee]]` |
| Una sección de otro texto | `[[nombre-del-archivo#Nombre del subtítulo]]` |
| Una sección de este texto | `[[#Nombre del subtítulo]]` |
| Página externa | `[texto](https://...)` |

- Los wikilinks son la **única** forma de enlazar textos del jardín. Un link markdown a `/n/...` no entra al grafo.
- Se escribe el nombre del archivo sin `.md`. Con o sin tildes funciona igual. En Obsidian, `[[` autocompleta.
- Un wikilink a algo que no existe rompe el build de producción.

## Elementos del manuscrito

Son *callouts* de Obsidian: un bloque de cita (`>`) cuya primera línea es `[!tipo]`. El tipo no distingue mayúsculas. Lo que va después del tipo, en esa misma línea, es el título; las líneas siguientes con `>` son el cuerpo. Dejá una línea en blanco antes y después del bloque.

**Aparte**: digresión escrita junto con el texto. El título es opcional (si no hay, dice "Aparte").

```md
> [!aparte]
> Imagina que viajas al pasado...

> [!aparte] Un desvío
> Imagina que viajas al pasado...
```

**Cita** con autor, obra y url, separados por `|` (todos opcionales):

```md
> [!cita] Brandon Sanderson | Palabras radiantes | https://...
> Texto citado.
```

**Nota**: anotación posterior. La fecha va en el título. Va **después** del párrafo que anota.

```md
> [!nota] 2026-11-10
> Releyendo esto, no estoy de acuerdo con lo que dije.
```

**Por escribir**: sección planificada sin escribir. El mensaje es opcional.

```md
> [!por-escribir]

> [!por-escribir] Falta el resumen de la parábola.
```

**Tachado y Agregado**: cambio de idea dentro de un párrafo. Son etiquetas HTML estándar, así que Obsidian las muestra tachadas y subrayadas.

```md
<del datetime="2026-11-10">El libro demuestra</del> <ins datetime="2026-11-10">El libro argumenta</ins> que...
```

**Comentarios que no se publican**: `%% esto no se ve %%`, en una línea o en varias. Sirven para dejarte recordatorios en el texto (en lugar de `// pendiente`, que sí se publica).

Reglas:
- Las notas y los `<del>`/`<ins>` necesitan fecha `AAAA-MM-DD`. Sin fecha, el build de producción falla.
- Si la fecha es posterior a `updated`, el reporte avisa: actualizá `updated`.
- Se tacha solo cuando cambia una idea. La ortografía se corrige sin dejar rastro.
- `~~texto~~` tacha sin fecha, como garabato.
- Un `> [!tipo]` que no es ninguno de los cuatro (por ejemplo `[!note]` o `[!porescribir]`) rompe el build: es casi siempre un error de tipeo.
- Un `>` sin `[!tipo]` es una cita común.

## Markdown

| Qué | Cómo |
|---|---|
| Subtítulos | `## Sección` y `### Subsección` (el título principal sale de `title`) |
| Negrita, itálica | `**negrita**`, `*itálica*` |
| Listas | `- item` o `1. item` |
| Cita simple | `> texto` |
| Imagen | `![descripción obligatoria](/images/nombre-del-archivo/foto.png)` (archivo en `public/images/nombre-del-archivo/`). El `![[foto.png]]` de Obsidian no se publica. |
| Nota al pie | `texto[^1]` y abajo `[^1]: la nota` |
| Tabla | `\| a \| b \|` con `\|---\|---\|` debajo del encabezado |
| Código | tres acentos graves y el lenguaje: `` ```ts `` |

## Qué no se publica

- HTML que no sea `<del>`/`<ins>`: se descarta y el reporte avisa.
- `![[...]]` (embeds de Obsidian): el build de producción falla.
- `%% comentarios %%`.

Ya no hay trampas de MDX: `{llaves}`, `a <b` y similares se escriben tal cual.

## Ahora

Entradas tipo diario en `content/ahora/AAAA-MM-DD.md` (hay plantilla). Sin tipo, estado ni tags. No entran al grafo y no se pueden enlazar, pero pueden enlazar a otros textos.

```yaml
---
fecha: 2026-11-10
titulo: Noviembre    # opcional
---
```

## Comandos

| Comando | Para qué |
|---|---|
| `npm run dev` | Ver el sitio en `localhost:3000` mientras escribís |
| `npm run report` | Links rotos, notas aisladas, semillas abandonadas, secciones por escribir |
