/**
 * Public `elsa-graph/1` domain types (docs/specs/tree-format.md, docs/specs/application.md 5.1–5.4).
 */

export type TreeId = string & { readonly __brand: 'TreeId' }
export type NodeId = string & { readonly __brand: 'NodeId' }
export type LanguageTag = string & { readonly __brand: 'LanguageTag' }

export type LocalisedText = Record<string, string>

export interface Metadata {
  readonly version: string
  readonly [key: string]: unknown
}

export interface Logo {
  readonly light: string
  readonly dark?: string
  readonly icon?: string
  readonly alt: LocalisedText
  readonly url?: string
}

export interface FontFile {
  readonly file: string
  readonly weight: string
  readonly style: 'normal' | 'italic'
}

export interface FontFamily {
  readonly family: string
  readonly role: 'body' | 'heading'
  readonly files: readonly FontFile[]
  readonly licence: string
}

export type ColourRole =
  | 'background'
  | 'surface'
  | 'text'
  | 'text-muted'
  | 'accent'
  | 'accent-secondary'
  | 'danger'

export type Colours = Record<ColourRole, string>

export interface BackgroundImage {
  readonly file: string
  readonly opacity: string
}

export type BubbleShapeStyle = 'organic' | 'puffy'

export interface BubbleShapeConfig {
  readonly seed: number
  readonly style: BubbleShapeStyle
}

export interface Theme {
  readonly logo?: Logo
  readonly fonts?: readonly FontFamily[]
  readonly colours?: Colours
  readonly 'background-image'?: BackgroundImage
  readonly bubbleShape?: BubbleShapeConfig
}

export interface StartPageImage {
  readonly file: string
  readonly description: LocalisedText
  readonly credit: string
}

export interface Explainer {
  readonly id: string
  readonly term: LocalisedText
  readonly text: LocalisedText
}

export interface StartPage {
  readonly title: LocalisedText
  readonly description: LocalisedText
  readonly buttonLabel?: LocalisedText
  readonly image?: StartPageImage
  readonly explainers: readonly Explainer[]
}

export interface Manifest {
  readonly format: 'elsa-graph/1'
  readonly languages: readonly LanguageTag[]
  readonly defaultLanguage: LanguageTag
  readonly root: NodeId
  readonly startPage?: StartPage
  readonly title: LocalisedText
  readonly description?: LocalisedText
  readonly tags?: readonly LocalisedText[]
  readonly metadata: Metadata
  readonly theme?: Theme
}

export interface CanvasPosition {
  readonly x: number
  readonly y: number
}

export interface Source {
  readonly id?: string
  readonly kind: 'legal' | 'case-law' | 'literature'
  readonly label: LocalisedText
  readonly url: string
}

export interface Image {
  readonly file: string
  readonly description: LocalisedText
  readonly credit: string
  readonly source?: string
}

export type RelationTarget =
  | { readonly kind: 'local'; readonly nodeId: NodeId }
  | { readonly kind: 'external'; readonly treeId: TreeId; readonly nodeId: NodeId; readonly ref: `${TreeId}:${NodeId}` }

export interface Relation {
  readonly label: LocalisedText
  readonly target: RelationTarget
}

export interface Option {
  readonly title: LocalisedText
  readonly target: NodeId
}

export interface TerminalMarker {
  readonly label: LocalisedText
}

export interface NodeBase {
  readonly id: NodeId
  readonly title: LocalisedText
  readonly description: LocalisedText
  readonly metadata: Metadata
  readonly position?: CanvasPosition
  readonly sources: readonly Source[]
  readonly images: readonly Image[]
  readonly options: readonly Option[]
  readonly explainers: readonly Explainer[]
}

export type StepNode = NodeBase & {
  readonly kind: 'step'
  readonly relations: readonly [Relation, ...Relation[]]
}

export type TerminalNode = Omit<NodeBase, 'options'> & {
  readonly kind: 'terminal'
  readonly options: readonly []
  readonly terminal: TerminalMarker
}

export type ExplanationNode = NodeBase & {
  readonly kind: 'explanation'
}

export type DraftEmptyNode = NodeBase & {
  readonly kind: 'draft-empty'
  readonly relations: readonly []
}

export type Node = StepNode | TerminalNode | ExplanationNode
export type DraftNode = StepNode | TerminalNode | ExplanationNode | DraftEmptyNode
export type NodeKind = DraftNode['kind']

export interface NodeContent {
  readonly id: NodeId
  readonly title: LocalisedText
  readonly description: LocalisedText
  readonly sources: readonly Source[]
  readonly images: readonly Image[]
  readonly explainers: readonly Explainer[]
}

export interface NodeLinks {
  readonly relations: readonly Relation[]
  readonly terminal?: LocalisedText
}

export function linksOf(node: Node | DraftNode): NodeLinks {
  switch (node.kind) {
    case 'step':
      return { relations: node.relations }
    case 'terminal':
      return { relations: [], terminal: node.terminal.label }
    case 'explanation':
    case 'draft-empty':
      return { relations: [] }
  }
}

export interface ExternalThemePreview {
  readonly background: string
  readonly surface: string
  readonly text: string
  readonly accent: string
  readonly 'accent-secondary': string
  readonly onAccent: string
  readonly onAccentSecondary: string
}

export type CrossTreeResolution =
  | {
      readonly status: 'available'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly treeTitle: LocalisedText
      readonly nodeTitle: LocalisedText
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
      readonly themeColours: ExternalThemePreview
    }
  | {
      readonly status: 'unavailable'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly reason: 'tree-not-found' | 'node-not-found'
    }

export interface GraphTopologyOption {
  readonly index: number
  readonly target: NodeId
  readonly title: LocalisedText
  readonly mainImageFile?: string
}

export interface GraphTopologyNode {
  readonly id: NodeId
  readonly kind: 'step' | 'terminal' | 'draft-empty'
  readonly title: LocalisedText
  readonly position?: CanvasPosition
  readonly terminalLabel?: LocalisedText
  readonly optionCount: number
  readonly options: readonly GraphTopologyOption[]
  readonly hasMainImage: boolean
  readonly mainImageFile?: string
  readonly mainImageDescription?: LocalisedText
}

export interface NodeDetailPayload {
  readonly format: 'elsa-graph-node/1'
  readonly treeId: TreeId
  readonly node: Node | DraftNode
  readonly asides: Readonly<Record<NodeId, ExplanationNode>>
  readonly externalTargets: Readonly<Record<string, CrossTreeResolution>>
}

export type GraphTopologyExternalTarget =
  | {
      readonly kind: 'external'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly ref: `${TreeId}:${NodeId}`
      readonly status: 'available'
      readonly treeTitle: LocalisedText
      readonly nodeTitle: LocalisedText
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
      readonly themeColours: ExternalThemePreview
    }
  | {
      readonly kind: 'external'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly ref: `${TreeId}:${NodeId}`
      readonly status: 'unavailable'
    }

export interface GraphTopologyEdge {
  readonly id: string
  readonly source: NodeId
  readonly index: number
  readonly label: LocalisedText
  readonly target: { readonly kind: 'local'; readonly nodeId: NodeId } | GraphTopologyExternalTarget
}

export interface GraphTopology {
  readonly format: 'elsa-graph-topology/1'
  readonly treeId: TreeId
  readonly languages: readonly LanguageTag[]
  readonly defaultLanguage: LanguageTag
  readonly root: NodeId
  readonly hasStartPage: boolean
  readonly title: LocalisedText
  readonly bubbleShape?: BubbleShapeConfig
  readonly nodes: readonly GraphTopologyNode[]
  readonly edges: readonly GraphTopologyEdge[]
}

export interface ExternalTargetTree {
  readonly treeId: TreeId
  readonly title: LocalisedText
  readonly languages: readonly LanguageTag[]
  readonly defaultLanguage: LanguageTag
  readonly authors: readonly string[]
  readonly labs: readonly { readonly id: string; readonly name: string }[]
  readonly nodeCount: number
}

export interface ExternalTargetNode {
  readonly nodeId: NodeId
  readonly kind: 'step' | 'terminal'
  readonly title: LocalisedText
}

export interface ExternalTargetNodesResponse {
  readonly treeId: TreeId
  readonly title: LocalisedText
  readonly languages: readonly LanguageTag[]
  readonly defaultLanguage: LanguageTag
  readonly nodes: readonly ExternalTargetNode[]
}

export interface Violation {
  readonly file: string
  readonly keyPath: string
  readonly rule: string
  readonly message: string
  readonly advisory?: boolean
}
