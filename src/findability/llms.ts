/**
 * `llms.txt` signpost generator (docs/specs/application.md 16.5):
 * lists every servable published Tree (entry URL, dataset JSON, graph topology JSON),
 * the `elsa-graph/1` JSON Schema, V2 URL grammar, languages, and licences.
 */
import { CODE_LICENCE_URL, CONTENT_LICENCE_URL } from '../assets.ts'
import { chrome, shown } from '../chrome.ts'
import { plainDescription } from '../markdown.ts'
import type { Tree } from '../tree/loader.ts'
import { absolute, datasetHref, entryHref, graphHref, overviewHref, SCHEMA_HREF } from '../url.ts'

export const CONTENT_HOLDER = 'Wageningen University & Research'

export interface LlmsTree {
  tree: Tree
  rootDescription: string
}

export function llmsTxt(trees: LlmsTree[], base: URL): string {
  const url = (href: string): string => absolute(href, base)
  const ui = chrome('en')

  return [
    `# ${ui.siteTitle}`,
    '',
    `> ${ui.siteDescription}`,
    '',
    ...preamble(),
    '',
    '## The Trees',
    '',
    ...trees.map(({ tree, rootDescription }) => {
      const { title, description, defaultLanguage: lang } = tree.manifest
      const summary = shown(description ?? {}, lang, 'tree.description').value || rootDescription
      return `- [${oneLine(shown(title, lang, 'tree.title').value || tree.id)}](${url(entryHref(tree, lang))}): ${plainDescription(summary).reduced}`
    }),
    '',
    '## The datasets',
    '',
    ...trees.flatMap(({ tree }) => {
      const name = oneLine(shown(tree.manifest.title, tree.manifest.defaultLanguage, 'tree.title').value || tree.id)
      return [
        entry(
          `${name}: the Tree file`,
          url(datasetHref(tree.id)),
          'every step of the knowledge graph, its text, its legal sources and its pictures, as one elsa-graph/1 JSON file -- byte for byte the file this site serves its pages from',
        ),
        entry(
          `${name}: the graph topology`,
          url(graphHref(tree.id)),
          'lightweight nodes, named relations, canvas positions, and live cross-tree portal status as JSON',
        ),
      ]
    }),
    entry(
      'The JSON Schema',
      url(SCHEMA_HREF),
      'the elsa-graph/1 schema every Tree file is checked against before any page of it is served',
    ),
    '',
    '## Walking a Tree',
    '',
    entry('The overview', url(overviewHref('en')), 'every tree this site serves, each a link to where its walk begins'),
    entry('Sitemap', url('/sitemap.xml'), 'every starting page and step of every tree, in every language'),
    '- The address of a tree starting page (when enabled) is `/<tree-id>`. The direct address of one step is `/<tree-id>/<node-id>`. Append `?view=graph` to inspect the interactive graph canvas, and `?lang=<tag>` to choose a declared language listed below.',
    '',
    '## Languages',
    '',
    ...trees.map(({ tree }) => {
      const { languages, defaultLanguage } = tree.manifest
      return `- \`${tree.id}\`: ${languages.map((tag) => `\`${tag}\`${tag === defaultLanguage ? ' (default)' : ''}`).join(', ')}`
    }),
    '',
    '## Licence',
    '',
    `- The content of the Tree -- its text, its structure and the images the authors made themselves -- is [CC BY 4.0](${CONTENT_LICENCE_URL}), (c) ${CONTENT_HOLDER}. Images copied from elsewhere keep their own licence, recorded in each picture's credit in the Tree file.`,
    `- The code of this application is [MIT](${CODE_LICENCE_URL}). Tree content and code are licensed separately.`,
    '',
  ].join('\n')
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function entry(name: string, url: string, note: string): string {
  return `- [${name}](${url}): ${note}.`
}

function preamble(): string[] {
  return [
    'This site serves interactive legal decision trees and knowledge graphs: a reader navigates',
    'step by step in Bubble View or explores the full structure in Graph View. Every step is a',
    'page of its own with a real URL, and each tree is one validated elsa-graph/1 JSON file.',
    chrome('en').disclaimer,
  ]
}
