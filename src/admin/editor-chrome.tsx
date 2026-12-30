import { chromeLang, chromeLanguage, type Chrome } from '../chrome.ts'
import { sheetWords } from '../components/Bubble.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { editorLinks, editorStartPageHref } from '../editor/links.ts'
import { Panel, PanelButton, type PanelRole, type PanelWords } from '../editor/Panel.tsx'
import type { PanelLogoWords } from '../editor/PanelLogoSection.tsx'
import { TagsField } from '../editor/TagsField.tsx'
import { ThemePanel, type ThemeWords } from '../editor/ThemePanel.tsx'
import { Todo, TodoButton, type TodoWords } from '../editor/Todo.tsx'
import { FONT_LIBRARY, FONT_LICENCES, libraryEntry } from '../fonts.ts'
import type { Account, ActiveAccountSummary } from '../store/accounts.ts'
import type { TreeEntry } from '../store/drafts.ts'
import type { Labs } from '../store/labs.ts'
import type { PanelLogoState } from '../store/panel-logo.ts'
import { DEFAULT_COLOURS } from '../theme.ts'
import type { Draft } from '../tree/loader.ts'
import { adminHref, adminThemeHref, rootHref, startPageHref } from '../url.ts'

export function TopPanel({
  entry,
  draft,
  lang,
  role,
  accounts,
  labs,
  ui,
  panelLogo,
  onStartPagePage = false,
}: {
  entry: TreeEntry
  draft: Draft
  lang: string
  role: PanelRole
  accounts: { get(id: string): Account | null; all(): Account[]; listActive(): ActiveAccountSummary[] }
  labs: Pick<Labs, 'get'>
  ui: Chrome
  panelLogo?: PanelLogoState
  onStartPagePage?: boolean
}) {
  const people = [entry.meta.creator, ...entry.meta.collaborators]
  const names = Object.fromEntries(people.map((id) => [id, accounts.get(id)?.name ?? id]))
  const labNames = Object.fromEntries(
    people.map((id) => {
      const labId = accounts.get(id)?.labId ?? null
      return [id, labId ? (labs.get(labId)?.name ?? null) : null]
    }),
  )
  const words = panelWords(ui)
  const uiLang = chromeLang(lang)
  const rootEditorHref = editorLinks().node({
    treeId: draft.id,
    trail: [],
    nodeId: draft.manifest.root,
    lang,
    defaultLang: draft.manifest.defaultLanguage,
  })

  return (
    <Sheet
      className="panel-sheet"
      summary={
        <span lang={uiLang}>
          <PanelButton words={words} />
        </span>
      }
      pages={[
        <div key="panel" lang={uiLang}>
          <Panel
            treeId={draft.id}
            words={words}
            role={role}
            administratorId={accounts.all().find((account) => account.administrator)?.id ?? ''}
            meta={{ creator: entry.meta.creator, collaborators: entry.meta.collaborators, publishedAt: entry.meta.publishedAt }}
            publishedAt={entry.meta.publishedAt ?? null}
            accounts={accounts.listActive()}
            names={names}
            labNames={labNames}
            publicHref={rootHref(draft, lang)}
            languages={draft.manifest.languages}
            lang={lang}
            written={entry.written}
            overviewHref={adminHref('/admin', chromeLanguage(lang))}
            panelLogo={panelLogo ? { initial: panelLogo, words: panelLogoWords(ui) } : undefined}
            startPage={{
              enabled: draft.manifest.startPage !== undefined,
              editHref: editorStartPageHref(draft, lang),
              publicStartHref: startPageHref(draft, lang),
              rootEditorHref,
              onStartPagePage,
              words: {
                startPage: ui.startPage,
                enableStartPage: ui.enableStartPage,
                disableStartPage: ui.disableStartPage,
                editStartPage: ui.editStartPage,
                startPageHint: ui.startPageHint,
              },
            }}
            tags={
              <TagsField
                treeId={draft.id}
                lang={lang}
                defaultLanguage={draft.manifest.defaultLanguage}
                tags={draft.manifest.tags ?? []}
                words={{
                  tags: ui.tags,
                  tagsHint: ui.tagsHint,
                  placeholderTag: ui.placeholderTag,
                  addTag: ui.addTag,
                  removeTag: ui.removeTag,
                  tagTaken: ui.tagTaken,
                  hint: ui.hint,
                  requestFailed: ui.requestFailed,
                }}
              />
            }
            theme={
              <ThemePanel
                treeId={draft.id}
                lang={lang}
                languages={draft.manifest.languages}
                words={themeWords(ui)}
                theme={draft.manifest.theme}
                defaults={DEFAULT_COLOURS}
                filesHref={adminThemeHref(draft.id, '')}
                library={FONT_LIBRARY.map((family) => ({ id: family.id, entry: libraryEntry(family, 'body') }))}
                licences={FONT_LICENCES}
              />
            }
          />
        </div>,
      ]}
      words={sheetWords(ui)}
      uiLang={uiLang}
      cross
    />
  )
}

export function TodoSheet({
  entry,
  draft,
  lang,
  role,
  ui,
}: {
  entry: TreeEntry
  draft: Draft
  lang: string
  role: PanelRole
  ui: Chrome
}) {
  const titles = Object.fromEntries(entry.advisory.map((violation) => [violation.file, draft.getTitle(violation.file)?.[lang] ?? '']))
  const [before, after] = editorLinks()
    .node({ treeId: draft.id, trail: [], nodeId: 'NODE', lang, defaultLang: draft.manifest.defaultLanguage })
    .split('NODE') as [string, string]
  const words: TodoWords = {
    todoCount: ui.todoCount,
    todoCountOne: ui.todoCountOne,
    todoNone: ui.todoNone,
    todoStill: ui.todoStill,
    notServableBecause: ui.notServableBecause,
    thisTree: ui.thisTree,
    removeStep: ui.removeStep,
    requestFailed: ui.requestFailed,
    placeholderTitle: ui.placeholderTitle,
    placeholderText: ui.placeholderText,
    placeholderSourceLabel: ui.placeholderSourceLabel,
    placeholderUrl: ui.placeholderUrl,
    placeholderOptionTitle: ui.placeholderOptionTitle,
    placeholderImageDescription: ui.placeholderImageDescription,
    placeholderCredit: ui.placeholderCredit,
    endingText: ui.endingText,
    nextStepWords: ui.nextStepWords,
    placeholderTerm: ui.placeholderTerm,
    placeholderExplanation: ui.placeholderExplanation,
    placeholderLogoAlt: ui.placeholderLogoAlt,
    startPageButtonLabel: ui.startPageButtonLabel,
  }
  const uiLang = chromeLang(lang)
  return (
    <Sheet
      className="todo-sheet"
      summary={
        <span lang={uiLang}>
          <TodoButton words={words} />
        </span>
      }
      pages={[
        <div key="todo" lang={uiLang}>
          <Todo
            treeId={draft.id}
            words={words}
            advisory={entry.advisory}
            titles={titles}
            nodeHref={{ before, after }}
            startPageHref={draft.manifest.startPage ? editorStartPageHref(draft, lang) : undefined}
            manages={role !== 'collaborator'}
          />
        </div>,
      ]}
      words={sheetWords(ui)}
      uiLang={uiLang}
      cross
    />
  )
}

export function panelWords(ui: Chrome): PanelWords {
  return {
    settings: ui.settings,
    publish: ui.publish,
    publishedAt: ui.publishedAt,
    publicLink: ui.publicLink,
    confirmUnpublish: ui.confirmUnpublish,
    confirm: ui.confirm,
    cancel: ui.cancel,
    collaborators: ui.collaborators,
    creator: ui.creator,
    invite: ui.invite,
    cannotInvite: ui.cannotInvite,
    removeCollaborator: ui.removeCollaborator,
    chooseAccount: ui.chooseAccount,
    thisTree: ui.thisTree,
    confirmRemoveLanguage: ui.confirmRemoveLanguage,
    addLanguage: ui.addLanguage,
    makeDefault: ui.makeDefault,
    default: ui.default,
    removeLanguage: ui.removeLanguage,
    languageHint: ui.languageHint,
    languageTag: ui.languageTag,
    handOver: ui.handOver,
    handOverTo: ui.handOverTo,
    deleteTree: ui.deleteTree,
    unpublishFirst: ui.unpublishFirst,
    confirmDeleteTree: ui.confirmDeleteTree,
    published: ui.published,
    hidden: ui.hidden,
    notServable: ui.notServable,
    languages: ui.languages,
    treeId: ui.treeId,
    administrator: ui.administrator,
    requestFailed: ui.requestFailed,
  }
}

export function panelLogoWords(ui: Chrome): PanelLogoWords {
  return {
    panelLogo: ui.panelLogo,
    participatingLabs: ui.participatingLabs,
    collaborationLogo: ui.collaborationLogo,
    chooseLabLogo: ui.chooseLabLogo,
    uploadCollaborationLogo: ui.uploadCollaborationLogo,
    replaceCollaborationLogo: ui.replaceCollaborationLogo,
    resetPanelLogo: ui.resetPanelLogo,
    collaborationLogoAlt: ui.collaborationLogoAlt,
    labHasNoLogo: ui.labHasNoLogo,
    singleLabAutoLogo: ui.singleLabAutoLogo,
    multiLabLogoNudge: ui.multiLabLogoNudge,
    noLab: ui.noLab,
    fileTooLarge: ui.fileTooLarge,
    labLogoTypeRefused: ui.labLogoTypeRefused,
    labLogoDimensionsRefused: ui.labLogoDimensionsRefused,
    requestFailed: ui.requestFailed,
    save: ui.save,
  }
}

export function themeWords(ui: Chrome): ThemeWords {
  return {
    theme: ui.theme,
    logo: ui.logo,
    logoAlt: ui.logoAlt,
    placeholderLogoAlt: ui.placeholderLogoAlt,
    uploadLogo: ui.uploadLogo,
    replaceLogo: ui.replaceLogo,
    removeLogo: ui.removeLogo,
    colours: ui.colours,
    chooseColours: ui.chooseColours,
    defaultColours: ui.defaultColours,
    colourBackground: ui.colourBackground,
    colourSurface: ui.colourSurface,
    colourText: ui.colourText,
    colourTextMuted: ui.colourTextMuted,
    colourAccent: ui.colourAccent,
    colourAccentSecondary: ui.colourAccentSecondary,
    colourDanger: ui.colourDanger,
    colourAnswerLabel: ui.colourAnswerLabel,
    lowContrast: ui.lowContrast,
    contrastOn: ui.contrastOn,
    contrastNeeds: ui.contrastNeeds,
    fonts: ui.fonts,
    fontBody: ui.fontBody,
    fontHeading: ui.fontHeading,
    fontFamily: ui.fontFamily,
    fontLicence: ui.fontLicence,
    fontFile: ui.fontFile,
    fontWeight: ui.fontWeight,
    fontItalic: ui.fontItalic,
    addFont: ui.addFont,
    addFontFile: ui.addFontFile,
    removeFont: ui.removeFont,
    removeFontFile: ui.removeFontFile,
    fileTooLarge: ui.fileTooLarge,
    themeFileRefused: ui.themeFileRefused,
    notSaved: ui.notSaved,
    requestFailed: ui.requestFailed,
    hint: ui.hint,
    fontDefault: ui.fontDefault,
    fontSameAsBody: ui.fontSameAsBody,
    fontLibraryGroup: ui.fontLibraryGroup,
    fontOwnGroup: ui.fontOwnGroup,
    fontUpload: ui.fontUpload,
    fontNameTaken: ui.fontNameTaken,
    licenceOther: ui.licenceOther,
    placeholderFontFamily: ui.placeholderFontFamily,
    colourBackgroundHint: ui.colourBackgroundHint,
    colourSurfaceHint: ui.colourSurfaceHint,
    colourTextHint: ui.colourTextHint,
    colourTextMutedHint: ui.colourTextMutedHint,
    colourAccentHint: ui.colourAccentHint,
    colourAccentSecondaryHint: ui.colourAccentSecondaryHint,
    colourDangerHint: ui.colourDangerHint,
    contrastHint: ui.contrastHint,
    logoAltHint: ui.logoAltHint,
    backgroundImage: ui.backgroundImage,
    uploadBackgroundImage: ui.uploadBackgroundImage,
    replaceBackgroundImage: ui.replaceBackgroundImage,
    removeBackgroundImage: ui.removeBackgroundImage,
    backgroundOpacity: ui.backgroundOpacity,
    backgroundImageHint: ui.backgroundImageHint,
    backgroundContrast: ui.backgroundContrast,
    bubbleShape: ui.bubbleShape,
    bubbleShapeCircle: ui.bubbleShapeCircle,
    bubbleShapeCustom: ui.bubbleShapeCustom,
    bubbleShapeSeed: ui.bubbleShapeSeed,
    bubbleShapeRandomize: ui.bubbleShapeRandomize,
    bubbleShapeStyle: ui.bubbleShapeStyle,
    bubbleShapeOrganic: ui.bubbleShapeOrganic,
    bubbleShapePuffy: ui.bubbleShapePuffy,
    fontBodyHint: ui.fontBodyHint,
    fontHeadingHint: ui.fontHeadingHint,
    fontLicenceHint: ui.fontLicenceHint,
    licenceOtherHint: ui.licenceOtherHint,
    fontFileHint: ui.fontFileHint,
  }
}
