/**
 * Two-pass `elsa-graph/1` validation (docs/specs/tree-format.md 3.9, 5.9, 7):
 * JSON Schema pass first, then content, cross-field, cycle-safe graph, and asset rules.
 */
import Ajv2020, { type ErrorObject } from 'ajv/dist/2020.js'
import { explainerMarks } from '../markdown.ts'
import { countedLength, isId, isImageFile, isThemeFile, parseRelationTarget, refusedInFamily, tagKey } from './grammar.ts'
import type { LocalisedText, NodeKind, RelationTarget, Violation } from './types.ts'
import schemaDocument from '../../schemas/elsa-graph-1.json' with { type: 'json' }

export { countedLength, countedText, isId, isImageFile, isThemeFile } from './grammar.ts'

export type Mode = 'published' | 'draft'
export type Mapping = Record<string, unknown>

export interface RawTree {
  id: string
  tree: Mapping
  images: Set<string>
  themeFiles: Set<string>
}

const validateShape = new Ajv2020({ allErrors: true }).compile(schemaDocument)

/**
 * Derives the draft JSON Schema programmatically from the published schema
 * with the four relaxations specified in docs/specs/tree-format.md Section 3.9.
 */
export function draftSchema(published: Mapping): Mapping {
  const schema = structuredClone(published) as { $defs: Record<string, Mapping & { required?: string[] }> }
  const defs = schema.$defs
  delete (defs.localisedText!.additionalProperties as Mapping).minLength
  delete ((defs.image!.properties as Mapping).credit as Mapping).minLength
  delete ((defs.startPageImage!.properties as Mapping).credit as Mapping).minLength
  defs.node!.required = defs.node!.required!.filter((key) => key !== 'title' && key !== 'description')
  defs.startPage!.required = defs.startPage!.required!.filter((key) => key !== 'title' && key !== 'description')
  return schema
}

const validateDraftShape = new Ajv2020({ allErrors: true }).compile(draftSchema(schemaDocument as Mapping))

const ADVISORY = new Set(['V-L10N', 'V-LENGTH', 'V-COUNT', 'V-REACH', 'V-ORPHAN'])
const RAW_HTML = /<[a-zA-Z/!]/
const LINE_BREAK = /[\r\n]/

/** Sanity ceilings from docs/specs/tree-format.md Section 5.9 (`relations` is unbounded). */
export const MAX = {
  title: 160,
  treeDescription: 10_000,
  startPageTitle: 160,
  startPageDescription: 20_000,
  startPageButtonLabel: 60,
  startPageExplainers: 50,
  nodeDescription: 10_000,
  relationLabel: 80,
  optionTitle: 120,
  options: 32,
  terminalLabel: 40,
  sourceLabel: 160,
  sources: 25,
  imageDescription: 300,
  credit: 300,
  nodeImages: 25,
  explainerTerm: 80,
  explainerText: 1_000,
  explainers: 50,
  tag: 40,
  tags: 16,
  logoAlt: 120,
  fontFamily: 64,
  fontLicence: 200,
  fontFamilies: 2,
  fontFiles: 8,
} as const

export function isMapping(value: unknown): value is Mapping {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function nodeKind(node: Mapping, targetedByOption = false): NodeKind {
  if ('relations' in node) return 'step'
  if ('terminal' in node) return 'terminal'
  return targetedByOption ? 'explanation' : 'draft-empty'
}

export function validateTree(tree: RawTree, mode: Mode = 'published'): Violation[] {
  const shape = shapeViolations(tree.tree, mode)
  const found = shape.length > 0 ? shape : contentViolations(tree, mode)
  return mode === 'draft' ? found : found.map(({ advisory: _advisory, ...violation }) => violation)
}

function shapeViolations(tree: Mapping, mode: Mode): Violation[] {
  const validate = mode === 'draft' ? validateDraftShape : validateShape
  if (validate(tree)) return []
  return (validate.errors ?? []).map((error) => ({ ...toViolation(error), advisory: false }))
}

function toViolation(error: ErrorObject): Violation {
  const key = error.params.additionalProperty ?? error.params.propertyName
  const message = error.message ?? 'does not match the schema'
  return {
    file: 'tree.json',
    keyPath: error.instancePath || '/',
    rule: 'schema',
    message: typeof key === 'string' ? `${message}: "${key}"` : message,
  }
}

function contentViolations(tree: RawTree, mode: Mode): Violation[] {
  const out: Violation[] = []
  const top = tree.tree
  const context: Context = {
    treeId: tree.id,
    languages: top.languages as string[],
    images: tree.images,
    themeFiles: tree.themeFiles,
    draft: mode === 'draft',
  }

  const c = new DocumentChecker('manifest', context, out)
  c.localised(top.title, 'title', false, MAX.title)
  if ('description' in top) {
    c.localised(top.description, 'description', true, MAX.treeDescription)
    checkMarks(c, top.description, null, 'description')
  }
  if ('startPage' in top) checkStartPage(c, top.startPage as Mapping)
  if ('tags' in top) checkTags(c, top.tags as Mapping[], context.languages)
  if ('theme' in top) checkTheme(c, top.theme as Mapping)

  const shapes = new Map<string, NodeShape>()
  for (const node of top.nodes as Mapping[]) {
    const id = node.id as string
    const nodeChecker = new DocumentChecker(id, context, out)
    const shape = checkNode(nodeChecker, node)
    if (shapes.has(id)) nodeChecker.fail('id', 'V-NODE', `"${id}" is the id of two Nodes`, false)
    else shapes.set(id, shape)
  }
  checkGraph(out, tree.id, top.root as string, shapes)
  return out
}

interface Context {
  treeId: string
  languages: string[]
  images: Set<string>
  themeFiles: Set<string>
  draft: boolean
}

interface RelationLink {
  keyPath: string
  target: RelationTarget
}

interface OptionLink {
  keyPath: string
  target: string
}

interface NodeShape {
  hasRelations: boolean
  hasTerminal: boolean
  relations: RelationLink[]
  options: OptionLink[]
}

class DocumentChecker {
  readonly where: string
  private readonly context: Context
  private readonly out: Violation[]

  constructor(where: string, context: Context, out: Violation[]) {
    this.where = where
    this.context = context
    this.out = out
  }

  fail(keyPath: string, rule: string, message: string, advisory = ADVISORY.has(rule)): void {
    this.out.push({ file: this.where, keyPath, rule, message, advisory })
  }

  localised(value: unknown, keyPath: string, rich: boolean, max: number): void {
    const localised = value as LocalisedText
    for (const lang of this.context.languages) {
      const text = localised[lang]
      const at = `${keyPath}.${lang}`
      if (typeof text !== 'string' || text.trim() === '') {
        this.fail(at, 'V-L10N', `missing or empty text for the declared language "${lang}"`, true)
        continue
      }
      if (rich) {
        if (RAW_HTML.test(text)) this.fail(at, 'V-HTML', 'raw HTML is not allowed in rich text', false)
      } else if (LINE_BREAK.test(text)) {
        this.fail(at, 'V-PLAIN', 'plain text must be a single line', false)
      }
      const length = countedLength(text)
      if (length > max) this.fail(at, 'V-LENGTH', `${length} characters; at most ${max}`, true)
    }
    for (const lang of Object.keys(localised)) {
      if (!this.context.languages.includes(lang)) {
        this.fail(`${keyPath}.${lang}`, 'V-L10N', `"${lang}" is not a language the manifest declares`, false)
      }
    }
  }

  length(text: string, keyPath: string, max: number, advisory = true): void {
    const length = countedLength(text)
    if (length > max) this.fail(keyPath, 'V-LENGTH', `${length} characters; at most ${max}`, advisory)
  }

  count(value: unknown[], keyPath: string, max: number, advisory = true): void {
    if (value.length > max) this.fail(keyPath, 'V-COUNT', `${value.length} entries; at most ${max}`, advisory)
  }

  hasImage(file: string): boolean {
    return this.context.images.has(file)
  }

  hasThemeFile(file: string): boolean {
    return this.context.themeFiles.has(file)
  }
}

function checkStartPage(c: DocumentChecker, startPage: Mapping): void {
  if ('title' in startPage) c.localised(startPage.title, 'startPage.title', false, MAX.startPageTitle)
  else c.fail('startPage.title', 'V-START-PAGE', 'no title yet', true)

  if ('description' in startPage) c.localised(startPage.description, 'startPage.description', true, MAX.startPageDescription)
  else c.fail('startPage.description', 'V-START-PAGE', 'no description yet', true)

  if ('buttonLabel' in startPage) {
    c.localised(startPage.buttonLabel, 'startPage.buttonLabel', false, MAX.startPageButtonLabel)
  }

  if ('image' in startPage) {
    const image = startPage.image as Mapping
    const file = image.file as string
    if (!c.hasImage(file)) c.fail('startPage.image.file', 'V-START-PAGE', `"${file}" is not in the Tree's images/ folder`, false)
    c.localised(image.description, 'startPage.image.description', false, MAX.imageDescription)
    const credit = image.credit as string
    if (credit.trim() === '') c.fail('startPage.image.credit', 'V-START-PAGE', 'no credit yet', true)
    else {
      if (LINE_BREAK.test(credit)) c.fail('startPage.image.credit', 'V-PLAIN', 'plain text must be a single line', false)
      c.length(credit, 'startPage.image.credit', MAX.credit)
    }
  }

  const explainers = 'explainers' in startPage
    ? checkExplainers(c, startPage.explainers as Mapping[], 'startPage.explainers', MAX.startPageExplainers, 'V-START-PAGE')
    : []
  checkMarks(c, startPage.description ?? {}, explainers, 'startPage.description')
}

function checkTheme(c: DocumentChecker, theme: Mapping): void {
  if ('logo' in theme) checkLogo(c, theme.logo as Mapping)
  if ('fonts' in theme) checkFonts(c, theme.fonts as Mapping[])
  const background = theme['background-image'] as Mapping | undefined
  if (background && typeof background.file === 'string' && !c.hasThemeFile(background.file)) {
    c.fail('theme.background-image.file', 'V-THEME', `"${background.file}" is not in the Tree's theme/ folder`, false)
  }
}

function checkLogo(c: DocumentChecker, logo: Mapping): void {
  for (const key of ['light', 'dark', 'icon'] as const) {
    const file = logo[key]
    if (typeof file === 'string' && !c.hasThemeFile(file)) {
      c.fail(`theme.logo.${key}`, 'V-THEME', `"${file}" is not in the Tree's theme/ folder`, false)
    }
  }
  c.localised(logo.alt, 'theme.logo.alt', false, MAX.logoAlt)
}

function checkFonts(c: DocumentChecker, fonts: Mapping[]): void {
  c.count(fonts, 'theme.fonts', MAX.fontFamilies, false)
  const roles = new Set<string>()
  fonts.forEach((family, i) => {
    const at = `theme.fonts[${i}]`
    const role = family.role as string
    if (roles.has(role)) c.fail(`${at}.role`, 'V-THEME', `a Theme has at most one family per role; "${role}" is used twice`, false)
    else roles.add(role)
    const familyName = family.family as string
    if (refusedInFamily(familyName)) {
      c.fail(`${at}.family`, 'V-THEME', `font family "${familyName}" holds a character CSS refuses`, false)
    }
    c.length(familyName, `${at}.family`, MAX.fontFamily, false)
    const licence = family.licence as string
    if (LINE_BREAK.test(licence)) c.fail(`${at}.licence`, 'V-PLAIN', 'plain text must be a single line', false)
    c.length(licence, `${at}.licence`, MAX.fontLicence, true)
    const files = family.files as Mapping[]
    c.count(files, `${at}.files`, MAX.fontFiles, false)
    files.forEach((face, j) => {
      const file = face.file as string
      if (!c.hasThemeFile(file)) c.fail(`${at}.files[${j}].file`, 'V-THEME', `"${file}" is not in the Tree's theme/ folder`, false)
    })
  })
}

function checkNode(c: DocumentChecker, node: Mapping): NodeShape {
  if ('title' in node) c.localised(node.title, 'title', false, MAX.title)
  else c.fail('title', 'V-NODE', 'no title yet', true)
  if ('description' in node) c.localised(node.description, 'description', true, MAX.nodeDescription)
  else c.fail('description', 'V-NODE', 'no description yet', true)

  const sourceIds = checkSources(c, node.sources as Mapping[] | undefined)
  checkImages(c, node.images as Mapping[] | undefined, sourceIds)
  const explainers = 'explainers' in node
    ? checkExplainers(c, node.explainers as Mapping[], 'explainers', MAX.explainers, 'V-EXPLAINER')
    : []
  checkMarks(c, node.description ?? {}, explainers, 'description')

  const relations = 'relations' in node ? relationLinks(c, node.relations as Mapping[]) : []
  const options = 'options' in node ? checkOptions(c, node.options as Mapping[]) : []
  if ('terminal' in node) c.localised((node.terminal as Mapping).label, 'terminal.label', false, MAX.terminalLabel)

  return {
    hasRelations: 'relations' in node,
    hasTerminal: 'terminal' in node,
    relations,
    options,
  }
}

function checkSources(c: DocumentChecker, sources: Mapping[] | undefined): Set<string> {
  const ids = new Set<string>()
  if (sources === undefined) return ids
  c.count(sources, 'sources', MAX.sources, true)
  sources.forEach((source, i) => {
    const at = `sources[${i}]`
    c.localised(source.label, `${at}.label`, false, MAX.sourceLabel)
    const id = source.id
    if (typeof id !== 'string') return
    if (ids.has(id)) c.fail(`${at}.id`, 'V-SOURCE', `Source id "${id}" is used twice on this Node`, false)
    else ids.add(id)
  })
  return ids
}

function checkImages(c: DocumentChecker, images: Mapping[] | undefined, sourceIds: Set<string>): void {
  if (images === undefined) return
  c.count(images, 'images', MAX.nodeImages, true)
  images.forEach((image, i) => {
    const at = `images[${i}]`
    const file = image.file as string
    if (!c.hasImage(file)) c.fail(`${at}.file`, 'V-IMAGE', `"${file}" is not in the Tree's images/ folder`, false)
    c.localised(image.description, `${at}.description`, false, MAX.imageDescription)
    const credit = image.credit as string
    if (credit.trim() === '') c.fail(`${at}.credit`, 'V-IMAGE', 'no credit yet', true)
    else {
      if (LINE_BREAK.test(credit)) c.fail(`${at}.credit`, 'V-PLAIN', 'plain text must be a single line', false)
      c.length(credit, `${at}.credit`, MAX.credit, true)
    }
    if ('source' in image && !sourceIds.has(image.source as string)) {
      c.fail(`${at}.source`, 'V-IMAGE', 'source must name the id of a Source on this Node', false)
    }
  })
}

function relationLinks(c: DocumentChecker, relations: Mapping[]): RelationLink[] {
  const links: RelationLink[] = []
  relations.forEach((relation, index) => {
    const at = `relations[${index}]`
    c.localised(relation.label, `${at}.label`, false, MAX.relationLabel)
    const parsed = parseRelationTarget(relation.target)
    if (!parsed) {
      c.fail(`${at}.target`, 'V-RELATIONS', `"${String(relation.target)}" is not a valid local or external relation target`, false)
      return
    }
    links.push({ keyPath: `${at}.target`, target: parsed })
  })
  return links
}

function checkOptions(c: DocumentChecker, options: Mapping[]): OptionLink[] {
  c.count(options, 'options', MAX.options, true)
  const links: OptionLink[] = []
  options.forEach((option, i) => {
    const at = `options[${i}]`
    c.localised(option.title, `${at}.title`, false, MAX.optionTitle)
    const target = option.target as string
    if (links.some((link) => link.target === target)) {
      c.fail(`${at}.target`, 'V-OPTIONS', `"${target}" is the target of two Options in this list`, false)
    } else {
      links.push({ keyPath: `${at}.target`, target })
    }
  })
  return links
}

function checkTags(c: DocumentChecker, tags: Mapping[], languages: string[]): void {
  c.count(tags, 'tags', MAX.tags, false)
  tags.forEach((tag, i) => c.localised(tag, `tags[${i}]`, false, MAX.tag))
  for (const lang of languages) {
    const seen = new Map<string, number>()
    tags.forEach((tag, i) => {
      const text = tag[lang]
      if (typeof text !== 'string' || text.trim() === '') return
      const key = tagKey(text)
      const first = seen.get(key)
      if (first === undefined) seen.set(key, i)
      else c.fail(`tags[${i}].${lang}`, 'V-TAGS', `"${text.trim()}" is tags[${first}] already`, false)
    })
  }
}

function checkExplainers(
  c: DocumentChecker,
  explainers: Mapping[],
  prefix: string,
  max: number,
  duplicateRule: 'V-EXPLAINER' | 'V-START-PAGE',
): Array<{ id: string; keyPath: string }> {
  c.count(explainers, prefix, max, true)
  const known: Array<{ id: string; keyPath: string }> = []
  explainers.forEach((explainer, i) => {
    const at = `${prefix}[${i}]`
    const id = explainer.id as string
    if (known.some((seen) => seen.id === id)) {
      c.fail(`${at}.id`, duplicateRule, `explainer id "${id}" is used twice here`, false)
    } else {
      known.push({ id, keyPath: at })
    }
    c.localised(explainer.term, `${at}.term`, false, MAX.explainerTerm)
    c.localised(explainer.text, `${at}.text`, false, MAX.explainerText)
  })
  return known
}

function checkMarks(
  c: DocumentChecker,
  description: unknown,
  explainers: Array<{ id: string; keyPath: string }> | null,
  fieldPrefix: string,
): void {
  for (const [lang, text] of Object.entries(description as LocalisedText)) {
    const at = `${fieldPrefix}.${lang}`
    const marks = explainerMarks(text)
    for (const mark of marks) {
      const written = `"[${mark.text}](#${mark.id})"`
      if (explainers === null) c.fail(at, 'V-MARK', `${written} names no explainer; the manifest has none`, true)
      else if (!explainers.some((explainer) => explainer.id === mark.id)) {
        c.fail(at, 'V-MARK', `${written} names no explainer declared here`, true)
      }
      if (mark.text.trim() === '') c.fail(at, 'V-MARK', `${written} has no text for the reader to see`, false)
      if (mark.emphasised) {
        c.fail(at, 'V-MARK', `${written} is inside emphasis or strong text, or holds some; the frontend styles a mark itself`, false)
      }
    }
    for (const { id, keyPath } of explainers ?? []) {
      if (!marks.some((mark) => mark.id === id)) {
        c.fail(keyPath, 'V-EXPLAINER', `"${id}" is not marked in ${at}; write [words](#${id}) where the term occurs`, true)
      }
    }
  }
}

function checkGraph(out: Violation[], treeId: string, root: string, shapes: Map<string, NodeShape>): void {
  const fail = (where: string, keyPath: string, rule: string, message: string, advisory = ADVISORY.has(rule)): void => {
    out.push({ file: where, keyPath, rule, message, advisory })
  }

  const optionTargets = new Set<string>()
  for (const shape of shapes.values()) {
    for (const option of shape.options) optionTargets.add(option.target)
  }

  const kindOf = (id: string): NodeKind | undefined => {
    const shape = shapes.get(id)
    if (!shape) return undefined
    if (shape.hasRelations) return 'step'
    if (shape.hasTerminal) return 'terminal'
    return optionTargets.has(id) ? 'explanation' : 'draft-empty'
  }

  if (!shapes.has(root)) {
    fail('manifest', 'root', 'V-ROOT', `"${root}" is not a Node of this Tree`, false)
  } else if (optionTargets.has(root)) {
    fail('manifest', 'root', 'V-ROOT', `"${root}" is targeted by an Option; root must be a step or terminal Node`, false)
  } else if (kindOf(root) === 'draft-empty') {
    fail('manifest', 'root', 'V-ROOT', `"${root}" has neither relations nor a terminal marker`, true)
  }

  for (const [id, shape] of shapes) {
    for (const { keyPath, target } of shape.relations) {
      if (target.kind === 'external') {
        if (target.treeId === treeId) {
          fail(id, keyPath, 'V-RELATIONS', `"${target.ref}" targets this Tree; use local target "${target.nodeId}"`, false)
        }
        continue
      }
      if (target.nodeId === id) {
        fail(id, keyPath, 'V-RELATIONS', `"${id}" cannot target itself directly`, false)
        continue
      }
      const targetKind = kindOf(target.nodeId)
      if (targetKind === undefined) {
        fail(id, keyPath, 'V-RELATIONS', `"${target.nodeId}" is not a Node of this Tree`, false)
      } else if (targetKind === 'explanation') {
        fail(id, keyPath, 'V-RELATIONS', `"${target.nodeId}" is an explanation Node; a relation must lead to a step or terminal Node`, true)
      } else if (targetKind === 'draft-empty') {
        fail(id, keyPath, 'V-RELATIONS', `"${target.nodeId}" is an unfinished step with neither relations nor a terminal marker`, true)
      }
    }

    for (const { keyPath, target } of shape.options) {
      const targetKind = kindOf(target)
      if (targetKind === undefined) {
        fail(id, keyPath, 'V-OPTIONS', `"${target}" is not a Node of this Tree`, false)
      } else if (targetKind !== 'explanation') {
        fail(id, keyPath, 'V-OPTIONS', `"${target}" is a ${targetKind} Node; an Option must lead to an explanation Node`, true)
      }
    }
  }

  const reachable = new Set<string>()
  const walk = shapes.has(root)
  if (walk) {
    const queue = [root]
    for (let head = 0; head < queue.length; head += 1) {
      const id = queue[head]!
      if (reachable.has(id)) continue
      reachable.add(id)
      const shape = shapes.get(id)
      if (!shape) continue
      for (const relation of shape.relations) {
        if (relation.target.kind === 'local' && shapes.has(relation.target.nodeId) && !reachable.has(relation.target.nodeId)) {
          queue.push(relation.target.nodeId)
        }
      }
      for (const option of shape.options) {
        if (shapes.has(option.target) && !reachable.has(option.target)) queue.push(option.target)
      }
    }
  }

  for (const [id, shape] of shapes) {
    if (!shape.hasRelations && !shape.hasTerminal && !optionTargets.has(id)) {
      fail(id, '', 'V-ORPHAN', 'a Node without relations or terminal must be the target of at least one Option', true)
    } else if (walk && !reachable.has(id)) {
      fail(id, '', 'V-REACH', `not reachable from root "${root}" by following local relations and options`, true)
    }
  }
}
