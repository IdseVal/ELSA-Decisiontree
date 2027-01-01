/**
 * The interface text the frontend owns -- labels, headings, the disclaimer -- as opposed
 * to Tree content (docs/specs/application.md section 3, ADR-5-chrome-languages).
 *
 * Chrome ships in English and Dutch as typed strings: `Record<ChromeLanguage, Chrome>`
 * makes a key missing from either language a compile error, which is what the contract
 * asks for and what a message-file library would not give.
 */

import type { LocalisedText } from './tree/types.ts'

/** The languages the chrome is written in. Adding one is a code change, not an ADR. */
export const CHROME_LANGUAGES = ['en', 'nl'] as const

export type ChromeLanguage = (typeof CHROME_LANGUAGES)[number]

/** The keys of `Chrome` that are plain strings: what a label record may point at. */
export type ChromeString = { [K in keyof Chrome]: Chrome[K] extends string ? K : never }[keyof Chrome]

/** Every string the interface says. Tree content never comes from here. */
export interface Chrome {
  options: string
  sources: string
  sourceCaseLaw: string
  sourceLiterature: string
  images: string
  enlarge: string
  close: string
  credit: string
  share: string
  copied: string
  /** Shown instead of a confirmation when the browser refused the clipboard. */
  copyFailed: string
  language: string
  version: string
  /** Stands in for a text the Tree does not have in the language on screen (issue #9). */
  missingText: string
  disclaimer: string
  notFoundTitle: string
  notFoundText: string
  /** Read out after a link that leaves the app, so the new tab is not a surprise. */
  opensInNewTab: string
  /** The one button below a Terminal: the root Node with an empty Trail (10.3). */
  startAgain: string
  /**
   * The up arrow's accessible name, from the parent's title (10.2). A function of the title,
   * not a string with a placeholder, so a language that orders the sentence differently is
   * not forced into English word order (application.md 3.2).
   */
  up: (title: string) => string
  /** The two buttons of a paged Sheet, the enlarged view's included (12.3). */
  previous: string
  next: string
  /**
   * Which Image of how many: spoken in the enlarged view and on the control the strip
   * collapses to (10.5, step 1; 12.3).
   */
  imageCount: (index: number, total: number) => string
  /**
   * The notice shown at and below the floor of 10.4: the sentence that says the window is
   * too small, then the one for whichever dimension is short (both at the floor's corner).
   * The stylesheet shows the notice and picks the dimension; the markup carries all three.
   */
  minimumSize: string
  minimumWidth: string
  /** **[#221]** The height to grow past: the floor's 480, or 41.4's for a step of three or four next steps. */
  minimumHeight: (pixels: number) => string
  /** **[#134]** The deployment's name: the overview's chrome bar and title, the H1 of `llms.txt` (23.2, 23.5, 24.3). */
  siteTitle: string
  /** **[#134]** What this site is, in one sentence: the overview's description meta tag and the blockquote of `llms.txt`. */
  siteDescription: string
  /** **[#134]** The overview when no Tree is published (23.2). */
  noTrees: string
  /** **[#272]** The overview's search field: its accessible name and its placeholder (26.5). */
  searchTrees: string
  /** **[#272]** The overview when the search field matches no tile (26.5). */
  noMatch: string
  /** **[#134]** The + tile of the creators' overview (26.4), which #137 draws. */
  newTree: string
  /** **[#134]** The link on the 404 page: the overview, since a Tree-less page has no root to start again from. */
  toOverview: string
  /** **[#135]** The admin area's pages without the script: every action is a JSON request (24.2). */
  needsJavaScript: string
  /** **[#135]** The 403 page (24.2). */
  forbiddenTitle: string
  forbiddenText: string
  /**
   * **[#135]** The admin chrome bar (24.3): the logout button, the link to the account page and to the accounts page.
   * **[#176]** `account` is the link's own word now, "Account"; the account's name is its description.
   */
  logout: string
  account: string
  accounts: string
  /**
   * **[#204]** The two links between the public pages and the admin area (24.3): `editor` at the
   * right of the public bars, to `/admin`; `website` at the right of the bar at `/admin`, back to
   * the public overview. The same word in English and Dutch, as `account` is.
   */
  editor: string
  website: string
  /**
   * **[#205]** The preview of a hidden Tree (40.5): `preview` on the button at the top left of its
   * editor, `backToEditor` on the way back in the same place of the preview -- the words from 1000
   * pixels wide, and the name and the `title` at every width.
   */
  preview: string
  backToEditor: string
  /** **[#135]** The login page (25.1). */
  signIn: string
  /** **[#196]** The address field of the login page and of the new-account and `setEmail` Sheets, and the accounts page's column (38.5). */
  email: string
  password: string
  loginFailed: string
  loginLocked: string
  loginHelp: string
  requestFailed: string
  /** **[#162]** A 204 whose cookie the browser did not keep: cookies blocked, or a `Secure` cookie at a plain-HTTP address (20.4). */
  sessionNotKept: string
  /** **[#135]** The account page (25.2). */
  yourName: string
  changePassword: string
  currentPassword: string
  newPassword: string
  repeatPassword: string
  passwordsDiffer: string
  wrongPassword: string
  sessionsEnded: string
  /** **[#135]** The accounts page (25.3). */
  newAccount: string
  create: string
  deactivate: string
  reactivate: string
  active: string
  deactivated: string
  administrator: string
  setPassword: string
  save: string
  /** **[#135]** The new-account Sheet's label for the display name, beside **[#196]** `email` (25.3). */
  displayName: string
  /** **[#135]** A refused field of the account forms (422): the rule it broke (20.1, 20.2, **[#196]** 38.1, 38.6). */
  nameLength: string
  nameTaken: string
  emailInvalid: string
  emailTaken: string
  passwordLength: string
  /** **[#196]** The accounts page's row action and its Sheet (38.5), and a row whose account a converted store left without an address (38.4). */
  setEmail: string
  noEmail: string
  /** **[#196]** The account page's address line (38.5), and the sentence under it on every page but the administrator's. */
  signedInWith: (email: string) => string
  emailHelp: string
  /** **[#138]** The editor's Source controls (28.1): the add Sheet's control, title and button; the `...` Sheet's title, its fields and its remove button. */
  addSource: string
  editSource: string
  removeSource: string
  sourceKind: string
  sourceUrl: string
  /** **[#242]** The line under the add Sheet's Link field while what it holds is not a link (28.1, amended). */
  sourceUrlHint: string
  /** **[#138]** The `legal` kind in the kind select; the public page labels no `legal` Source (ADR-78-sources-heading, decision 2). */
  sourceLegal: string
  /** **[#138]** The counter pill on the rim (28.3): the accessible names of its two numbers. */
  characters: string
  lines: string
  /**
   * **[#172]** What belongs in each field, its placeholder while it is empty (28.2, amended
   * 2026-10-02): the Node's title and text, a Source's name and link, an Option's title, an
   * Image's description and credit, an explainer's term and explanation, the logo's
   * alternative text.
   */
  placeholderTitle: string
  placeholderText: string
  placeholderSourceLabel: string
  placeholderUrl: string
  placeholderOptionTitle: string
  placeholderImageDescription: string
  placeholderCredit: string
  placeholderTerm: string
  placeholderExplanation: string
  placeholderLogoAlt: string
  /** **[#138]** The autosave indicator (29.3 to 29.7) and the session Sheet (29.6). */
  saving: string
  saved: string
  notSaved: string
  retrying: string
  retry: string
  notEditable: string
  changedElsewhere: string
  sessionExpired: string
  /** **[#137]** The state mark on a tile of the creators' overview (26.4). */
  published: string
  hidden: string
  notServable: string
  /** **[#137]** The new-Tree form (27.1); **[#168]** the address is no longer asked, so `treeId` names it in the top panel only. */
  treeId: string
  languages: string
  addLanguage: string
  makeDefault: string
  default: string
  title: string
  /** **[#137] added in the build**: the cross on a language tag, and the tag grammar a refused tag is told (27.1). */
  removeLanguage: string
  languageHint: string
  /** **[#141]** Marking a term and the explainer Sheet (32): the rim's button and why it is disabled, the Sheet's field labels, whether a language marks the explainer, and the Sheet's remove. */
  mark: string
  unmark: string
  cannotMarkHere: string
  explainerLimit: string
  term: string
  explanation: string
  markedIn: string
  notMarkedIn: string
  /** **[#142]** The top panel (33): its sections and the confirmations; **[#176]** its button and heading say `settings`. */
  publish: string
  todoCount: string
  /** **[#279]** The to-do bubble's heading: what is left, which nothing waits for (33.3). */
  todoStill: string
  publishedAt: string
  publicLink: string
  notServableBecause: string
  confirmUnpublish: string
  confirm: string
  cancel: string
  removeStep: string
  collaborators: string
  creator: string
  invite: string
  cannotInvite: string
  removeCollaborator: string
  chooseAccount: string
  thisTree: string
  /** **[#147]** Removing a language asks once and names what goes (33.5): `{language}` and `{count}` are filled in. */
  confirmRemoveLanguage: string
  handOver: string
  handOverTo: string
  deleteTree: string
  unpublishFirst: string
  confirmDeleteTree: string
  /** **[#139]** The structure buttons (30.1, 30.3, 30.4): **[#233]** the `+` Sheet's switch that ends a step (42.7 item 2) and the side-bubble `+`. */
  treeEndsHere: string
  newSideBubble: string
  /**
   * **[#222]** The `+` for another next step and its Sheet's title (41.7 items 1 and 2), and the
   * words on the button: the Sheet's one field and an empty label's placeholder, at most 19
   * characters in each language, so the placeholder fits the label's field as the words do.
   */
  addNextStep: string
  nextStepWords: string
  /**
   * **[#178]** The step's two buttons beside the up arrow (30.8, amended 2026-10-02): the red
   * cross's name and hover text, the words of the button that removes the ending, and the
   * confirmation of a delete.
   */
  deleteStep: string
  removeEnd: string
  /** The confirmation named with the step's title: a function, so a language may order the sentence its own way (3.2). */
  confirmDelete: (title: string) => string
  /** **[#178]** The confirmation of a step without a title yet in the page's language. */
  confirmDeleteUntitled: string
  /** **[#140]** The editor's pictures (31): the pickers, the attach Sheet, the enlarged view's four controls, the picker's two refusals. */
  addPicture: string
  attach: string
  makeMain: string
  moveEarlier: string
  moveLater: string
  removeImage: string
  fileTooLarge: string
  fileTypeRefused: string
  /** **[#140] added in the build**: the attach Sheet's description field's label (31.2); its second button is #139's `cancel`. */
  imageDescription: string
  /** **[#144]** The Theme panel in the top panel's "This Tree" section (33.8): its three parts and their controls. */
  theme: string
  logo: string
  logoAlt: string
  uploadLogo: string
  replaceLogo: string
  removeLogo: string
  colours: string
  chooseColours: string
  defaultColours: string
  /** The seven colour roles (tree-format.md 4.3.3), by what each paints, and the Answer label the contrast rule also measures. */
  colourBackground: string
  colourSurface: string
  colourText: string
  colourTextMuted: string
  colourAccent: string
  colourAccentSecondary: string
  colourDanger: string
  colourAnswerLabel: string
  /**
   * The warning's heading, and the two words of one line of it -- "<text> on <page>: 2.49 : 1,
   * needs 4.5 : 1" (issue #64). Strings, not a function: the panel says the line in the browser,
   * where a function from the server cannot go.
   */
  lowContrast: string
  contrastOn: string
  contrastNeeds: string
  fonts: string
  fontBody: string
  fontHeading: string
  fontFamily: string
  fontLicence: string
  fontFile: string
  fontWeight: string
  fontItalic: string
  addFont: string
  addFontFile: string
  removeFont: string
  removeFontFile: string
  themeFileRefused: string
  /**
   * **[#176]** The floating controls (33.1, 33.3, amended): the settings button and the panel's
   * title; the to-do control's words for one thing (`todoCount` says them for more) and at zero,
   * which its bubble's empty list says too; a refused publish's sentence in the panel and the
   * button that opens the to-do bubble from it. Strings, not a function of the count: the
   * control counts in the browser, where a function from the server cannot go.
   */
  settings: string
  todoCountOne: string
  todoNone: string
  /** **[#174]** What the strip's `+` says beside it and is named by (31.1), and the information hint behind an Image's two fields: its name and its two explanations (31.2, 31.3). */
  addExtraPicture: string
  hint: string
  creditHint: string
  imageDescriptionHint: string
  /**
   * **[#177]** The delete at the bottom of an opened side bubble (30.7, amended): the button, its
   * confirmation named with the side bubble's title -- a function, so a language may order the
   * sentence its own way (3.2) -- and without a title, and what it adds where another step leads
   * to the side bubble too.
   */
  deleteSideBubble: string
  confirmDeleteSideBubble: (title: string) => string
  confirmDeleteUntitledSideBubble: string
  sideBubbleStays: string
  /**
   * **[#180]** The font dropdown per role and the licence dropdown (37.2, 37.4, 37.5): the role's
   * empty choice, the two groups, the upload entry, the refusal of a name the other role uses
   * for other files, and the licence entry with a free line; and the family-name field's
   * placeholder while it is empty (28.2, 37.4).
   */
  fontDefault: string
  fontSameAsBody: string
  fontLibraryGroup: string
  fontOwnGroup: string
  fontUpload: string
  fontNameTaken: string
  licenceOther: string
  placeholderFontFamily: string
  /**
   * **[#180]** The Theme panel's information hints (#169): what each colour role paints, what
   * the contrast warning measures, what the logo's alternative text is for, what each font role
   * sets, why a font needs a licence, what the free licence line asks for, and what an uploaded
   * file's weight and style say.
   */
  colourBackgroundHint: string
  colourSurfaceHint: string
  colourTextHint: string
  colourTextMutedHint: string
  colourAccentHint: string
  colourAccentSecondaryHint: string
  colourDangerHint: string
  contrastHint: string
  logoAltHint: string
  /**
   * **[#274]** The Theme panel's background picture (33.8): its heading, its three actions, the
   * opacity slider's label, the hint, and the line that says text over the picture is not measured.
   */
  backgroundImage: string
  uploadBackgroundImage: string
  replaceBackgroundImage: string
  removeBackgroundImage: string
  backgroundOpacity: string
  backgroundImageHint: string
  backgroundContrast: string
  bubbleShape: string
  bubbleShapeCircle: string
  bubbleShapeCustom: string
  bubbleShapeSeed: string
  bubbleShapeRandomize: string
  bubbleShapeStyle: string
  bubbleShapeOrganic: string
  bubbleShapePuffy: string
  fontBodyHint: string
  fontHeadingHint: string
  fontLicenceHint: string
  licenceOtherHint: string
  fontFileHint: string
  /**
   * **[#179]** What the ending's words are called (36.3): the label of **[#233]** the `+` Sheet's
   * one field with its switch `treeEndsHere` on (42.7 item 2), and the placeholder of an ending without words in the page's language. At most
   * 19 characters in each language, so the placeholder fits the badge as the words do.
   */
  endingText: string
  /**
   * **[#181]** What the language control's field takes (27.1, 33.5): its name, and its placeholder
   * while it is empty. Its button's word, `addLanguage`, named it before.
   */
  languageTag: string
  /**
   * **[#273]** A Tree's tags (application.md 26.6, 33.5): the name of the overview's filter pill
   * and of the field in the top panel's "This Tree".
   */
  tags: string
  /** **[#273]** The filter's list, named for a screen reader and over its check boxes. */
  filterByTag: string
  /** **[#273]** The filter's button without script, which sends the ticks as a plain form. */
  applyTags: string
  /** **[#273]** The filter's way back to every tile. */
  showAllTrees: string
  /** **[#273]** The top panel's tags field: what it is for, under its hint mark. */
  tagsHint: string
  /** **[#273]** The new tag's field, its placeholder while empty, and its button. */
  placeholderTag: string
  addTag: string
  /** **[#273]** A tag's cross, followed by the tag. */
  removeTag: string
  /** **[#273]** A tag refused because the Tree has it already (V-TAGS). */
  tagTaken: string
  /**
   * **[#197]** The mention of a Tree's Authors (39.4, 39.5): "By" and the names in the order they
   * joined it, a comma between all but the last two, which the language's own "and" joins. A
   * function of the names, as `up` is of a title (3.2).
   */
  byAuthors: (names: string[]) => string
  /** **[#197]** The account page's notice under the name field, on every page but the administrator's (39.8). */
  nameShownPublicly: string
  labs: string
  newLab: string
  labName: string
  labNameLength: string
  labNameTaken: string
  labLogo: string
  uploadLabLogo: string
  replaceLabLogo: string
  removeLabLogo: string
  labLogoTypeRefused: string
  labLogoDimensionsRefused: string
  renameLab: string
  archiveLab: string
  reactivateLab: string
  archived: string
  deleteLab: string
  confirmDeleteLab: (name: string) => string
  labInUse: string
  noLabs: string
  lab: string
  noLab: string
  setLab: string
  yourLab: (name: string) => string
  yourLabNone: string
  labHelp: string
  labNotFound: string
  labInactive: string
  filterByCreator: string
  filterByLab: string
  filterByLanguage: string
  applyFilters: string
  clearFilters: string
  removeFilter: (label: string) => string
  showingTrees: (shown: number, total: number) => string
  startTree: string
  startPage: string
  enableStartPage: string
  disableStartPage: string
  startPageButtonLabel: string
  startPageCoverImage: string
  editStartPage: string
  editSteps: string
  uploadCoverImage: string
  replaceCoverImage: string
  removeCoverImage: string
  startPageHint: string
  crossTreeConfirmTitle: string
  crossTreeConfirmBody: (targetTreeTitle: string) => string
  crossTreeContinue: string
  crossTreeUnavailable: string
  crossTreeRelationHint: (targetTreeTitle: string) => string
  bubbleView: string
  graphView: string
  fitGraph: string
  centerCurrentNode: string
  toggleMinimap: string
  searchInGraph: string
  sideBubblesCount: (n: number) => string
  zoomIn: string
  zoomOut: string
  graphViewSwitch: string
  graphLoading: string
  graphLoadError: string
  graphNoResults: string
  graphPortalLabel: string
  relationTargetNew: string
  relationTargetExisting: string
  relationTargetExternal: string
  chooseExternalTree: string
  chooseExternalNode: string
  noExternalTrees: string
  chooseExistingNode: string
  noExistingNodes: string
  searchNodes: string
  changeExternalTree: string
  removeRelation: string
  manageRelations: string
  loadingTargets: string
  panelLogo: string
  participatingLabs: string
  collaborationLogo: string
  chooseLabLogo: string
  uploadCollaborationLogo: string
  replaceCollaborationLogo: string
  resetPanelLogo: string
  collaborationLogoAlt: string
  labHasNoLogo: string
  singleLabAutoLogo: string
  multiLabLogoNudge: string
  coeditingLive: string
  coeditingReconnecting: string
  coeditingOffline: string
  collaboratorTyping: string
  collaboratorEditing: string
  collaboratorsActive: string
  collaboratorNodeDeleted: string
}

/** **[#197]** `names` as one list, a comma between all but the last two, which `and` joins (39.4). */
function listed(names: string[], and: string): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`
}

const CHROME: Record<ChromeLanguage, Chrome> = {
  en: {
    options: 'What this covers',
    sources: 'Sources',
    sourceCaseLaw: 'Case law',
    sourceLiterature: 'Literature',
    images: 'Images',
    enlarge: 'Enlarge',
    close: 'Close',
    credit: 'Credit',
    share: 'Copy link',
    copied: 'Link copied',
    copyFailed: 'Copy this link yourself:',
    language: 'Language',
    version: 'Version',
    missingText: 'Text missing in this language',
    disclaimer:
      'This is not legal advice. Read the sources and consult a lawyer before you rely on an outcome.',
    notFoundTitle: 'This step does not exist',
    notFoundText: 'The address does not name a page of this site.',
    opensInNewTab: 'opens in a new tab',
    startAgain: 'Start again',
    up: (title) => `Back to: ${title}`,
    previous: 'Previous',
    next: 'Next',
    imageCount: (index, total) => `Image ${index} of ${total}`,
    minimumSize: 'This tool needs a larger window.',
    minimumWidth: 'Make it wider than 320 pixels.',
    minimumHeight: (pixels) => `Make it taller than ${pixels} pixels.`,
    siteTitle: 'ELSA decision trees',
    siteDescription:
      'Interactive legal decision trees: answer one question at a time and arrive at an outcome, with the legal sources of every step.',
    noTrees: 'No decision tree is published here yet.',
    searchTrees: 'Search decision trees',
    noMatch: 'No decision tree matches your search and filters.',
    newTree: 'New tree',
    toOverview: 'All decision trees',
    needsJavaScript: 'The editor needs JavaScript. Switch it on to sign in and edit.',
    forbiddenTitle: 'Not yours to open',
    forbiddenText: 'Your account has no access to this page.',
    logout: 'Log out',
    account: 'Account',
    accounts: 'Accounts',
    editor: 'Editor',
    website: 'Website',
    preview: 'Preview',
    backToEditor: 'Back to the editor',
    signIn: 'Sign in',
    email: 'E-mail address',
    password: 'Password',
    loginFailed: 'Wrong e-mail address or password.',
    loginLocked: 'Too many attempts. Try again in a few minutes.',
    loginHelp: 'Ask your administrator for an account or a new password.',
    requestFailed: 'The server could not be reached. Try again.',
    sessionNotKept: 'Your e-mail address and password are right, but this browser did not keep the session. Allow cookies for this site, or open it at the address it is published at.',
    yourName: 'Your name',
    changePassword: 'Change password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    repeatPassword: 'New password again',
    passwordsDiffer: 'The two new passwords differ.',
    wrongPassword: 'The current password is wrong.',
    sessionsEnded: 'Your other sessions end when you change it.',
    newAccount: 'New account',
    create: 'Create',
    deactivate: 'Deactivate',
    reactivate: 'Reactivate',
    active: 'Active',
    deactivated: 'Deactivated',
    administrator: 'Administrator',
    setPassword: 'Set password',
    save: 'Save',
    displayName: 'Display name',
    nameLength: 'A name is 1 to 80 characters.',
    nameTaken: 'Another account has this name.',
    emailInvalid: 'Enter an e-mail address, such as name@example.org.',
    emailTaken: 'Another account has this e-mail address.',
    passwordLength: 'A password is 12 to 256 characters.',
    setEmail: 'Set e-mail address',
    noEmail: 'No e-mail address yet',
    signedInWith: (email) => `You sign in with ${email}.`,
    emailHelp: 'Ask your administrator to change it.',
    addSource: 'Add a source',
    editSource: 'Edit this source',
    removeSource: 'Remove this source',
    sourceKind: 'Kind',
    sourceUrl: 'Link',
    sourceUrlHint: 'Type a web address, such as https://eur-lex.europa.eu',
    sourceLegal: 'Legal',
    characters: 'characters',
    lines: 'lines',
    placeholderTitle: 'Title',
    placeholderText: 'Text',
    placeholderSourceLabel: 'Name of the source',
    placeholderUrl: 'https://…',
    placeholderOptionTitle: 'Side bubble title',
    placeholderImageDescription: 'What the picture shows',
    placeholderCredit: 'Maker and licence',
    placeholderTerm: 'Word or phrase',
    placeholderExplanation: 'What it means',
    placeholderLogoAlt: 'What the logo says',
    saving: 'Saving',
    saved: 'Saved',
    notSaved: 'Not saved',
    retrying: 'retrying',
    retry: 'Retry now',
    notEditable: 'This tree can no longer be edited here',
    changedElsewhere: 'changed by a collaborator',
    sessionExpired: 'Your session has expired. Sign in to keep editing; nothing typed is lost.',
    published: 'Published',
    hidden: 'Hidden',
    notServable: 'Not served',
    treeId: 'Address name',
    languages: 'Languages',
    addLanguage: 'Add',
    makeDefault: 'Make default',
    default: 'default',
    title: 'Title',
    removeLanguage: 'Remove',
    languageHint: 'A language tag such as en, nl or pt-br.',
    mark: 'Mark',
    unmark: 'Unmark',
    cannotMarkHere: 'Select words on one line, outside emphasis, bold text, links and other marks.',
    explainerLimit: 'This step has fifty explainers, the most it can hold.',
    term: 'Term',
    explanation: 'Explanation',
    markedIn: 'Marked in the text',
    notMarkedIn: 'Not marked in the text',
    publish: 'Publish',
    todoCount: 'things to do',
    todoStill: 'Still to do:',
    publishedAt: 'Published',
    publicLink: 'Public link',
    notServableBecause: 'The public page is not served because of:',
    confirmUnpublish: 'Hide this tree? Links to it will stop working until it is published again.',
    confirm: 'Confirm',
    cancel: 'Cancel',
    removeStep: 'remove',
    collaborators: 'Collaborators',
    creator: 'creator',
    invite: 'Invite',
    cannotInvite: 'This account cannot be invited.',
    removeCollaborator: 'Remove',
    chooseAccount: 'Choose an account',
    thisTree: 'This tree',
    confirmRemoveLanguage: 'Remove {language}? The {count} texts written in it will be deleted.',
    handOver: 'Hand over',
    handOverTo: 'Hand over to',
    deleteTree: 'Delete this tree',
    unpublishFirst: 'Hide it first to delete it.',
    confirmDeleteTree: 'Delete this tree and its pictures for good? This cannot be undone.',
    treeEndsHere: 'Tree ends here',
    newSideBubble: 'New side bubble',
    addNextStep: 'Add a next step',
    nextStepWords: 'Words on the button',
    deleteStep: 'Delete this step',
    removeEnd: 'Tree does not end here after all',
    confirmDelete: (title) => `Delete "${title}"? What it led to stays.`,
    confirmDeleteUntitled: 'Delete this step? It has no title yet. What it led to stays.',
    addPicture: 'Add a picture',
    attach: 'Attach',
    makeMain: 'Make main picture',
    moveEarlier: 'Move earlier',
    moveLater: 'Move later',
    removeImage: 'Remove this picture',
    fileTooLarge: 'This file is too large: at most 5 MiB.',
    fileTypeRefused: 'This file type is refused: PNG, JPEG, GIF or WebP.',
    imageDescription: 'Description',
    theme: 'Theme',
    logo: 'Logo',
    logoAlt: 'Alternative text',
    uploadLogo: 'Upload a logo',
    replaceLogo: 'Replace the logo',
    removeLogo: 'Remove the logo',
    colours: 'Colours',
    chooseColours: 'Choose colours',
    defaultColours: 'Back to the default colours',
    colourBackground: 'Page',
    colourSurface: 'Bubble',
    colourText: 'Text',
    colourTextMuted: 'Secondary text',
    colourAccent: 'Accent',
    colourAccentSecondary: 'Buttons and links',
    colourDanger: 'Errors',
    colourAnswerLabel: 'Button text',
    lowContrast: 'Hard to read on the public page:',
    contrastOn: 'on',
    contrastNeeds: 'needs',
    fonts: 'Fonts',
    fontBody: 'Running text',
    fontHeading: 'Headings',
    fontFamily: 'Family name',
    fontLicence: 'Licence',
    fontFile: 'WOFF2 file',
    fontWeight: 'Weight',
    fontItalic: 'Italic',
    addFont: 'Add the font',
    addFontFile: 'Add a file',
    removeFont: 'Remove this font',
    removeFontFile: 'Remove',
    themeFileRefused: 'This file type is refused: PNG or WebP for a logo, PNG, JPEG or WebP for a background picture, WOFF2 for a font.',
    settings: 'Decision-tree settings',
    todoCountOne: 'thing to do',
    todoNone: 'Nothing to do',
    addExtraPicture: 'Add an extra image',
    hint: 'Why this is asked',
    creditHint: 'The maker and the licence of a picture must be named, for copyright reasons. The credit is shown with the enlarged picture.',
    imageDescriptionHint: 'A screen reader says this in place of the picture, for people who cannot see it.',
    deleteSideBubble: 'Delete side bubble',
    confirmDeleteSideBubble: (title) => `Delete the side bubble "${title}"?`,
    confirmDeleteUntitledSideBubble: 'Delete this side bubble? It has no title yet.',
    sideBubbleStays: 'Another step leads to it too: it stays there.',
    fontDefault: "Default: the reader's own font",
    fontSameAsBody: 'Same as running text',
    fontLibraryGroup: 'Fonts that come with the app',
    fontOwnGroup: "This tree's own",
    fontUpload: 'Upload a font file…',
    fontNameTaken: 'The other role uses this name for other files.',
    licenceOther: 'Another licence…',
    placeholderFontFamily: 'Name of the font',
    colourBackgroundHint: 'The page behind the bubble, the bar at its top and the side-bubble buttons.',
    colourSurfaceHint: 'The bubble that holds each step, and the panels that open over the page, such as an enlarged picture.',
    colourTextHint: 'The titles and texts in the bubble, the Sources under their heading included. It must read well on Page and on Bubble.',
    colourTextMutedHint: "Quieter text: the Sources heading, a picture's credit, the disclaimer and the language buttons. It must read well on Page and on Bubble too.",
    colourAccentHint: 'The outline around the bubble, and the badge on an ending.',
    colourAccentSecondaryHint: 'The Yes and No buttons, the arrow back and Start again; a link shows it when you point at it. The words on the buttons are in Text or Page, whichever reads better.',
    colourDangerHint: 'Errors: a text over its limit or refused while you edit it. Also the buttons that delete a step or a side bubble.',
    contrastHint: 'Text needs enough difference from what is behind it to be read, also by people who see less well. These pairs fall below the WCAG minimum; your colours are saved all the same.',
    logoAltHint: 'A screen reader says this in place of the logo, for people who cannot see it: usually the name of the lab.',
    backgroundImage: 'Background picture',
    uploadBackgroundImage: 'Upload a background picture',
    replaceBackgroundImage: 'Replace the picture',
    removeBackgroundImage: 'Remove the picture',
    backgroundOpacity: 'Opacity',
    backgroundImageHint: 'A picture behind the whole page, over the Page colour, covering the window. The lower its opacity, the more of the Page colour shows through.',
    backgroundContrast: 'Text on the page over the picture is not measured for contrast: a low opacity keeps it readable.',
    bubbleShape: 'Bubble shape',
    bubbleShapeCircle: 'Classic circle (default)',
    bubbleShapeCustom: 'Custom seed shape',
    bubbleShapeSeed: 'Shape seed',
    bubbleShapeRandomize: 'Randomize seed',
    bubbleShapeStyle: 'Contour style',
    bubbleShapeOrganic: 'Organic',
    bubbleShapePuffy: 'Puffy cloud',
    fontBodyHint: 'The font of the running text: descriptions, Sources, the side-bubble buttons and captions.',
    fontHeadingHint: "The font of the titles: the tree's name, each step's title, the Sources heading and the words on the Yes and No buttons.",
    fontLicenceHint: 'A font is shared with this tree, so its licence must allow that, and the tree says which it is. A font whose licence you cannot name does not belong in it.',
    licenceOtherHint: 'The licence under which this font is redistributed with the tree, and where its text is.',
    fontFileHint: 'The weight is how bold this file draws: 400 regular, 700 bold, or a range such as 400 700 for a variable font. Tick Italic when the file is the slanted face.',
    endingText: 'Text of the ending',
    languageTag: 'Language tag',
    tags: 'Tags',
    filterByTag: 'Show the trees tagged',
    applyTags: 'Show',
    showAllTrees: 'Show all trees',
    tagsHint: 'Words a visitor can choose on the overview to find this tree among the others, such as a topic or a law: at most 8, each in every language of the tree.',
    placeholderTag: 'New tag',
    addTag: 'Add',
    removeTag: 'Remove tag',
    tagTaken: 'This tree has that tag already.',
    byAuthors: (names) => `By ${listed(names, 'and')}`,
    nameShownPublicly: 'Your name and associated lab are shown on the public pages of the trees you create or collaborate on.',
    labs: 'Labs',
    newLab: 'New lab',
    labName: 'Lab name',
    labNameLength: 'A lab name is 1 to 80 characters.',
    labNameTaken: 'Another lab has this name.',
    labLogo: 'Lab logo',
    uploadLabLogo: 'Upload logo',
    replaceLabLogo: 'Replace logo',
    removeLabLogo: 'Remove logo',
    labLogoTypeRefused: 'This file type is refused: PNG, JPEG or WebP.',
    labLogoDimensionsRefused: 'This image is too large in pixels: at most 4096 × 4096.',
    renameLab: 'Rename',
    archiveLab: 'Archive',
    reactivateLab: 'Reactivate',
    archived: 'Archived',
    deleteLab: 'Delete lab',
    confirmDeleteLab: (name) => `Delete "${name}" and its logo? This cannot be undone.`,
    labInUse: 'This lab is still linked to accounts or trees. Archive it or unlink them first.',
    noLabs: 'No labs created yet.',
    lab: 'Lab',
    noLab: 'No lab',
    setLab: 'Set lab',
    yourLab: (name) => `Associated lab: ${name}.`,
    yourLabNone: 'Not associated with a lab.',
    labHelp: 'Ask your administrator to change your lab.',
    labNotFound: 'This lab does not exist.',
    labInactive: 'This lab is archived and cannot be assigned.',
    filterByCreator: 'Creator',
    filterByLab: 'Lab',
    filterByLanguage: 'Language',
    applyFilters: 'Apply filters',
    clearFilters: 'Clear all filters',
    removeFilter: (label) => `Remove filter ${label}`,
    showingTrees: (shown, total) => `Showing ${shown} of ${total} decision trees`,
    startTree: 'Start tree',
    startPage: 'Starting page',
    enableStartPage: 'Enable starting page',
    disableStartPage: 'Disable starting page',
    startPageButtonLabel: 'Start button label',
    startPageCoverImage: 'Cover image',
    editStartPage: 'Edit starting page',
    editSteps: 'Edit steps',
    uploadCoverImage: 'Upload cover image',
    replaceCoverImage: 'Replace cover image',
    removeCoverImage: 'Remove cover image',
    startPageHint: 'An editorial cover page shown at the tree’s link before the first step. Direct links to steps still open each step directly.',
    crossTreeConfirmTitle: 'Leave this decision tree?',
    crossTreeConfirmBody: (targetTreeTitle) =>
      `You will move to a different decision tree (${targetTreeTitle}), but you can always go back.`,
    crossTreeContinue: 'Continue',
    crossTreeUnavailable: 'External tree unavailable',
    crossTreeRelationHint: (targetTreeTitle) => `Opens another decision tree: ${targetTreeTitle}`,
    bubbleView: 'Bubble view',
    graphView: 'Graph view',
    fitGraph: 'Fit whole graph',
    centerCurrentNode: 'Center current step',
    toggleMinimap: 'Toggle minimap',
    searchInGraph: 'Jump to step…',
    sideBubblesCount: (n) => (n === 1 ? '1 side bubble' : `${n} side bubbles`),
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    graphViewSwitch: 'Reading view',
    graphLoading: 'Loading graph…',
    graphLoadError: 'Could not load graph view.',
    graphNoResults: 'No matching steps',
    graphPortalLabel: 'External tree',
    relationTargetNew: 'New node',
    relationTargetExisting: 'Existing node',
    relationTargetExternal: 'External tree',
    chooseExternalTree: 'Choose a published tree',
    chooseExternalNode: 'Choose a step in that tree',
    noExternalTrees: 'No other published trees available.',
    chooseExistingNode: 'Choose a step in this tree',
    noExistingNodes: 'No other steps in this tree yet.',
    searchNodes: 'Search steps…',
    changeExternalTree: 'Change tree',
    removeRelation: 'Remove link',
    manageRelations: 'Existing links',
    loadingTargets: 'Loading…',
    panelLogo: 'Overview panel logo',
    participatingLabs: 'Participating labs',
    collaborationLogo: 'Collaboration logo',
    chooseLabLogo: 'Use a participating lab logo',
    uploadCollaborationLogo: 'Upload custom collaboration logo',
    replaceCollaborationLogo: 'Replace collaboration logo',
    resetPanelLogo: 'Reset to automatic',
    collaborationLogoAlt: 'Logo description (alt text)',
    labHasNoLogo: 'No logo uploaded for this lab',
    singleLabAutoLogo: 'Shown automatically from the associated lab.',
    multiLabLogoNudge:
      "This tree involves multiple labs. Pick one lab's logo or upload a custom collaboration logo (such as a collage) for the overview panel.",
    coeditingLive: 'Live',
    coeditingReconnecting: 'Reconnecting…',
    coeditingOffline: 'Offline',
    collaboratorTyping: '{name} is typing…',
    collaboratorEditing: '{name} is editing',
    collaboratorsActive: '{count} editing',
    collaboratorNodeDeleted: 'This step was deleted by a collaborator',
  },
  nl: {
    options: 'Wat hieronder valt',
    sources: 'Bronnen',
    sourceCaseLaw: 'Rechtspraak',
    sourceLiterature: 'Literatuur',
    images: 'Afbeeldingen',
    enlarge: 'Vergroten',
    close: 'Sluiten',
    credit: 'Bronvermelding',
    share: 'Kopieer link',
    copied: 'Link gekopieerd',
    copyFailed: 'Kopieer deze link zelf:',
    language: 'Taal',
    version: 'Versie',
    missingText: 'Tekst ontbreekt in deze taal',
    disclaimer:
      'Dit is geen juridisch advies. Lees de bronnen en raadpleeg een jurist voordat u op een uitkomst vertrouwt.',
    notFoundTitle: 'Deze stap bestaat niet',
    notFoundText: 'Het adres verwijst niet naar een pagina van deze site.',
    opensInNewTab: 'opent in een nieuw tabblad',
    startAgain: 'Opnieuw beginnen',
    up: (title) => `Terug naar: ${title}`,
    previous: 'Vorige',
    next: 'Volgende',
    imageCount: (index, total) => `Afbeelding ${index} van ${total}`,
    minimumSize: 'Dit hulpmiddel heeft een groter venster nodig.',
    minimumWidth: 'Maak het breder dan 320 pixels.',
    minimumHeight: (pixels) => `Maak het hoger dan ${pixels} pixels.`,
    siteTitle: 'ELSA-beslisbomen',
    siteDescription:
      'Interactieve juridische beslisbomen: beantwoord één vraag tegelijk en kom tot een uitkomst, met de juridische bronnen van elke stap.',
    noTrees: 'Hier is nog geen beslisboom gepubliceerd.',
    searchTrees: 'Zoek in de beslisbomen',
    noMatch: 'Geen beslisboom past bij je zoekopdracht en filters.',
    newTree: 'Nieuwe boom',
    toOverview: 'Alle beslisbomen',
    needsJavaScript: 'De editor heeft JavaScript nodig. Zet het aan om in te loggen en te bewerken.',
    forbiddenTitle: 'Geen toegang',
    forbiddenText: 'Uw account heeft geen toegang tot deze pagina.',
    logout: 'Uitloggen',
    account: 'Account',
    accounts: 'Accounts',
    editor: 'Editor',
    website: 'Website',
    preview: 'Voorbeeld',
    backToEditor: 'Terug naar de editor',
    signIn: 'Inloggen',
    email: 'E-mailadres',
    password: 'Wachtwoord',
    loginFailed: 'Verkeerd e-mailadres of wachtwoord.',
    loginLocked: 'Te veel pogingen. Probeer het over een paar minuten opnieuw.',
    loginHelp: 'Vraag uw beheerder om een account of een nieuw wachtwoord.',
    requestFailed: 'De server is niet bereikbaar. Probeer het opnieuw.',
    sessionNotKept: 'Uw e-mailadres en wachtwoord kloppen, maar deze browser heeft de sessie niet bewaard. Sta cookies toe voor deze site, of open hem op het adres waarop hij gepubliceerd is.',
    yourName: 'Uw naam',
    changePassword: 'Wachtwoord wijzigen',
    currentPassword: 'Huidig wachtwoord',
    newPassword: 'Nieuw wachtwoord',
    repeatPassword: 'Nieuw wachtwoord nogmaals',
    passwordsDiffer: 'De twee nieuwe wachtwoorden verschillen.',
    wrongPassword: 'Het huidige wachtwoord klopt niet.',
    sessionsEnded: 'Uw andere sessies eindigen als u het wijzigt.',
    newAccount: 'Nieuw account',
    create: 'Aanmaken',
    deactivate: 'Deactiveren',
    reactivate: 'Heractiveren',
    active: 'Actief',
    deactivated: 'Gedeactiveerd',
    administrator: 'Beheerder',
    setPassword: 'Wachtwoord instellen',
    save: 'Opslaan',
    displayName: 'Weergavenaam',
    nameLength: 'Een naam is 1 tot 80 tekens.',
    nameTaken: 'Een ander account heeft deze naam.',
    emailInvalid: 'Vul een e-mailadres in, zoals naam@example.org.',
    emailTaken: 'Een ander account heeft dit e-mailadres.',
    passwordLength: 'Een wachtwoord is 12 tot 256 tekens.',
    setEmail: 'E-mailadres instellen',
    noEmail: 'Nog geen e-mailadres',
    signedInWith: (email) => `U logt in met ${email}.`,
    emailHelp: 'Vraag uw beheerder om het te wijzigen.',
    addSource: 'Bron toevoegen',
    editSource: 'Deze bron bewerken',
    removeSource: 'Deze bron verwijderen',
    sourceKind: 'Soort',
    sourceUrl: 'Link',
    sourceUrlHint: 'Typ een webadres, zoals https://eur-lex.europa.eu',
    sourceLegal: 'Juridisch',
    characters: 'tekens',
    lines: 'regels',
    placeholderTitle: 'Titel',
    placeholderText: 'Tekst',
    placeholderSourceLabel: 'Naam van de bron',
    placeholderUrl: 'https://…',
    placeholderOptionTitle: 'Titel van de zijbubbel',
    placeholderImageDescription: 'Wat de afbeelding laat zien',
    placeholderCredit: 'Maker en licentie',
    placeholderTerm: 'Woord of begrip',
    placeholderExplanation: 'Wat het betekent',
    placeholderLogoAlt: 'Wat er in het logo staat',
    saving: 'Opslaan',
    saved: 'Opgeslagen',
    notSaved: 'Niet opgeslagen',
    retrying: 'opnieuw proberen',
    retry: 'Nu opnieuw',
    notEditable: 'Deze boom kan hier niet meer worden bewerkt',
    changedElsewhere: 'gewijzigd door een medewerker',
    sessionExpired: 'Uw sessie is verlopen. Log in om verder te werken; niets van wat u typte gaat verloren.',
    published: 'Gepubliceerd',
    hidden: 'Verborgen',
    notServable: 'Niet getoond',
    treeId: 'Adresnaam',
    languages: 'Talen',
    addLanguage: 'Toevoegen',
    makeDefault: 'Maak standaard',
    default: 'standaard',
    title: 'Titel',
    removeLanguage: 'Verwijderen',
    languageHint: 'Een taalcode zoals en, nl of pt-br.',
    mark: 'Markeren',
    unmark: 'Markering weghalen',
    cannotMarkHere: 'Kies woorden op één regel, buiten nadruk, vette tekst, links en andere markeringen.',
    explainerLimit: 'Deze stap heeft vijftig uitleggen, het meeste dat hij kan bevatten.',
    term: 'Term',
    explanation: 'Uitleg',
    markedIn: 'Gemarkeerd in de tekst',
    notMarkedIn: 'Niet gemarkeerd in de tekst',
    publish: 'Publiceren',
    todoCount: 'punten te doen',
    todoStill: 'Nog te doen:',
    publishedAt: 'Gepubliceerd',
    publicLink: 'Openbare link',
    notServableBecause: 'De openbare pagina wordt niet getoond vanwege:',
    confirmUnpublish: 'Deze boom verbergen? Links ernaar werken niet meer tot hij weer gepubliceerd is.',
    confirm: 'Bevestigen',
    cancel: 'Annuleren',
    removeStep: 'verwijderen',
    collaborators: 'Medewerkers',
    creator: 'maker',
    invite: 'Uitnodigen',
    cannotInvite: 'Dit account kan niet worden uitgenodigd.',
    removeCollaborator: 'Verwijderen',
    chooseAccount: 'Kies een account',
    thisTree: 'Deze boom',
    confirmRemoveLanguage: '{language} verwijderen? De {count} teksten die erin geschreven zijn worden gewist.',
    handOver: 'Overdragen',
    handOverTo: 'Overdragen aan',
    deleteTree: 'Deze boom verwijderen',
    unpublishFirst: 'Verberg hem eerst om hem te verwijderen.',
    confirmDeleteTree: 'Deze boom en zijn afbeeldingen voorgoed verwijderen? Dit kan niet ongedaan worden.',
    treeEndsHere: 'Boom eindigt hier',
    newSideBubble: 'Nieuwe zijbubbel',
    addNextStep: 'Volgende stap toevoegen',
    nextStepWords: 'Woorden op de knop',
    deleteStep: 'Deze stap verwijderen',
    removeEnd: 'Boom eindigt hier toch niet',
    confirmDelete: (title) => `"${title}" verwijderen? Waar die heen leidde blijft.`,
    confirmDeleteUntitled: 'Deze stap verwijderen? Hij heeft nog geen titel. Waar hij heen leidde blijft.',
    addPicture: 'Afbeelding toevoegen',
    attach: 'Toevoegen',
    makeMain: 'Hoofdafbeelding maken',
    moveEarlier: 'Naar voren',
    moveLater: 'Naar achteren',
    removeImage: 'Deze afbeelding verwijderen',
    fileTooLarge: 'Dit bestand is te groot: hoogstens 5 MiB.',
    fileTypeRefused: 'Dit bestandstype wordt geweigerd: PNG, JPEG, GIF of WebP.',
    imageDescription: 'Beschrijving',
    theme: 'Thema',
    logo: 'Logo',
    logoAlt: 'Alternatieve tekst',
    uploadLogo: 'Een logo uploaden',
    replaceLogo: 'Logo vervangen',
    removeLogo: 'Logo verwijderen',
    colours: 'Kleuren',
    chooseColours: 'Kleuren kiezen',
    defaultColours: 'Terug naar de standaardkleuren',
    colourBackground: 'Pagina',
    colourSurface: 'Bubbel',
    colourText: 'Tekst',
    colourTextMuted: 'Bijtekst',
    colourAccent: 'Accent',
    colourAccentSecondary: 'Knoppen en links',
    colourDanger: 'Fouten',
    colourAnswerLabel: 'Knoptekst',
    lowContrast: 'Slecht leesbaar op de publieke pagina:',
    contrastOn: 'op',
    contrastNeeds: 'nodig is',
    fonts: 'Lettertypen',
    fontBody: 'Lopende tekst',
    fontHeading: 'Koppen',
    fontFamily: 'Familienaam',
    fontLicence: 'Licentie',
    fontFile: 'WOFF2-bestand',
    fontWeight: 'Gewicht',
    fontItalic: 'Cursief',
    addFont: 'Lettertype toevoegen',
    addFontFile: 'Bestand toevoegen',
    removeFont: 'Dit lettertype verwijderen',
    removeFontFile: 'Verwijderen',
    themeFileRefused: 'Dit bestandstype wordt geweigerd: PNG of WebP voor een logo, PNG, JPEG of WebP voor een achtergrondafbeelding, WOFF2 voor een lettertype.',
    settings: 'Beslisboominstellingen',
    todoCountOne: 'punt te doen',
    todoNone: 'Niets te doen',
    addExtraPicture: 'Extra afbeelding toevoegen',
    hint: 'Waarom dit gevraagd wordt',
    creditHint: 'De maker en de licentie van een afbeelding moeten genoemd worden, vanwege het auteursrecht. De bronvermelding staat bij de vergrote afbeelding.',
    imageDescriptionHint: 'Een schermlezer leest dit voor in plaats van de afbeelding, voor wie die niet kan zien.',
    deleteSideBubble: 'Zijbubbel verwijderen',
    confirmDeleteSideBubble: (title) => `De zijbubbel "${title}" verwijderen?`,
    confirmDeleteUntitledSideBubble: 'Deze zijbubbel verwijderen? Hij heeft nog geen titel.',
    sideBubbleStays: 'Een andere stap leidt er ook heen: daar blijft hij staan.',
    fontDefault: 'Standaard: het lettertype van de lezer',
    fontSameAsBody: 'Zelfde als lopende tekst',
    fontLibraryGroup: 'Lettertypen van de app',
    fontOwnGroup: 'Eigen aan deze boom',
    fontUpload: 'Een lettertypebestand uploaden…',
    fontNameTaken: 'De andere rol gebruikt deze naam voor andere bestanden.',
    licenceOther: 'Een andere licentie…',
    placeholderFontFamily: 'Naam van het lettertype',
    colourBackgroundHint: 'De pagina achter de bubbel, de balk erboven en de knoppen van de zijbubbels.',
    colourSurfaceHint: 'De bubbel waarin elke stap staat, en de panelen die over de pagina opengaan, zoals een vergrote afbeelding.',
    colourTextHint: 'De titels en teksten in de bubbel, de bronnen onder hun kop inbegrepen. Ze moeten goed leesbaar zijn op Pagina en op Bubbel.',
    colourTextMutedHint: 'Rustiger tekst: de kop Bronnen, de bronvermelding van een afbeelding, de disclaimer en de taalknoppen. Ook die moet goed leesbaar zijn op Pagina en op Bubbel.',
    colourAccentHint: 'De rand om de bubbel, en het label op een einde.',
    colourAccentSecondaryHint: 'De knoppen Ja en Nee, de pijl terug en Opnieuw beginnen; een link krijgt deze kleur als je ernaar wijst. De woorden op de knoppen staan in Tekst of Pagina, wat het best leesbaar is.',
    colourDangerHint: 'Fouten: een tekst boven zijn limiet of geweigerd terwijl je hem bewerkt. Ook de knoppen die een stap of een zijbubbel verwijderen.',
    contrastHint: 'Tekst moet genoeg verschillen van wat erachter staat om leesbaar te zijn, ook voor wie minder goed ziet. Deze paren blijven onder het WCAG-minimum; je kleuren worden toch bewaard.',
    logoAltHint: 'Een schermlezer leest dit voor in plaats van het logo, voor wie het niet kan zien: meestal de naam van het lab.',
    backgroundImage: 'Achtergrondafbeelding',
    uploadBackgroundImage: 'Een achtergrondafbeelding uploaden',
    replaceBackgroundImage: 'Afbeelding vervangen',
    removeBackgroundImage: 'Afbeelding verwijderen',
    backgroundOpacity: 'Dekking',
    backgroundImageHint: 'Een afbeelding achter de hele pagina, over de kleur Pagina, die het venster vult. Hoe lager de dekking, hoe meer van de kleur Pagina erdoor schijnt.',
    backgroundContrast: 'Tekst op de pagina boven de afbeelding wordt niet op contrast gemeten: een lage dekking houdt hem leesbaar.',
    bubbleShape: 'Bubbelvorm',
    bubbleShapeCircle: 'Klassieke cirkel (standaard)',
    bubbleShapeCustom: 'Aangepaste vorm op basis van seed',
    bubbleShapeSeed: 'Vorm-seed',
    bubbleShapeRandomize: 'Willekeurige seed',
    bubbleShapeStyle: 'Vormstijl',
    bubbleShapeOrganic: 'Organisch',
    bubbleShapePuffy: 'Wolkachtig',
    fontBodyHint: 'Het lettertype van de lopende tekst: beschrijvingen, bronnen, de knoppen van de zijbubbels en bijschriften.',
    fontHeadingHint: 'Het lettertype van de titels: de naam van de boom, de titel van elke stap, de kop Bronnen en de woorden op de knoppen Ja en Nee.',
    fontLicenceHint: 'Een lettertype wordt met deze boom gedeeld, dus de licentie moet dat toestaan, en de boom zegt welke het is. Een lettertype waarvan je de licentie niet kunt noemen, hoort er niet in.',
    licenceOtherHint: 'De licentie waaronder dit lettertype met de boom verder wordt verspreid, en waar de tekst ervan staat.',
    fontFileHint: 'Het gewicht is hoe vet dit bestand tekent: 400 normaal, 700 vet, of een bereik zoals 400 700 voor een variabel lettertype. Vink Cursief aan als het bestand de schuine letter is.',
    endingText: 'Tekst van het einde',
    languageTag: 'Taalcode',
    tags: 'Labels',
    filterByTag: 'Toon de bomen met het label',
    applyTags: 'Toon',
    showAllTrees: 'Toon alle bomen',
    tagsHint: 'Woorden die een bezoeker op het overzicht kan kiezen om deze boom tussen de andere te vinden, zoals een onderwerp of een wet: hoogstens 8, elk in elke taal van de boom.',
    placeholderTag: 'Nieuw label',
    addTag: 'Toevoegen',
    removeTag: 'Label verwijderen',
    tagTaken: 'Deze boom heeft dat label al.',
    byAuthors: (names) => `Door ${listed(names, 'en')}`,
    nameShownPublicly: "Uw naam en gekoppelde lab worden getoond op de openbare pagina's van de bomen die u maakt of waaraan u meewerkt.",
    labs: 'Labs',
    newLab: 'Nieuw lab',
    labName: 'Naam van het lab',
    labNameLength: 'Een labnaam is 1 tot 80 tekens.',
    labNameTaken: 'Een ander lab heeft deze naam.',
    labLogo: 'Lablogo',
    uploadLabLogo: 'Logo uploaden',
    replaceLabLogo: 'Logo vervangen',
    removeLabLogo: 'Logo verwijderen',
    labLogoTypeRefused: 'Dit bestandstype wordt geweigerd: PNG, JPEG of WebP.',
    labLogoDimensionsRefused: 'Deze afbeelding heeft te veel pixels: maximaal 4096 × 4096.',
    renameLab: 'Hernoemen',
    archiveLab: 'Archiveren',
    reactivateLab: 'Heractiveren',
    archived: 'Gearchiveerd',
    deleteLab: 'Lab verwijderen',
    confirmDeleteLab: (name) => `"${name}" en het bijbehorende logo verwijderen? Dit kan niet ongedaan worden gemaakt.`,
    labInUse: 'Dit lab is nog gekoppeld aan accounts of bomen. Archiveer het of ontkoppel ze eerst.',
    noLabs: 'Nog geen labs aangemaakt.',
    lab: 'Lab',
    noLab: 'Geen lab',
    setLab: 'Lab instellen',
    yourLab: (name) => `Gekoppeld lab: ${name}.`,
    yourLabNone: 'Niet gekoppeld aan een lab.',
    labHelp: 'Vraag uw beheerder om uw lab te wijzigen.',
    labNotFound: 'Dit lab bestaat niet.',
    labInactive: 'Dit lab is gearchiveerd en kan niet worden toegewezen.',
    filterByCreator: 'Maker',
    filterByLab: 'Lab',
    filterByLanguage: 'Taal',
    applyFilters: 'Filters toepassen',
    clearFilters: 'Alle filters wissen',
    removeFilter: (label) => `Verwijder filter ${label}`,
    showingTrees: (shown, total) => `${shown} van ${total} beslisbomen getoond`,
    startTree: 'Start boom',
    startPage: 'Startpagina',
    enableStartPage: 'Startpagina inschakelen',
    disableStartPage: 'Startpagina uitschakelen',
    startPageButtonLabel: 'Tekst op startknop',
    startPageCoverImage: 'Omslagafbeelding',
    editStartPage: 'Startpagina bewerken',
    editSteps: 'Stappen bewerken',
    uploadCoverImage: 'Omslagafbeelding uploaden',
    replaceCoverImage: 'Omslagafbeelding vervangen',
    removeCoverImage: 'Omslagafbeelding verwijderen',
    startPageHint: 'Een redactionele omslagpagina op het hoofdadres van de boom vóór de eerste stap. Directe links naar stappen openen die stap nog steeds rechtstreeks.',
    crossTreeConfirmTitle: 'Deze beslisboom verlaten?',
    crossTreeConfirmBody: (targetTreeTitle) =>
      `U gaat naar een andere beslisboom (${targetTreeTitle}), maar u kunt altijd terug.`,
    crossTreeContinue: 'Doorgaan',
    crossTreeUnavailable: 'Externe boom niet beschikbaar',
    crossTreeRelationHint: (targetTreeTitle) => `Opent een andere beslisboom: ${targetTreeTitle}`,
    bubbleView: 'Bubbelweergave',
    graphView: 'Grafiekweergave',
    fitGraph: 'Hele grafiek tonen',
    centerCurrentNode: 'Huidige stap centreren',
    toggleMinimap: 'Minikaart tonen/verbergen',
    searchInGraph: 'Ga naar stap…',
    sideBubblesCount: (n) => (n === 1 ? '1 zijbubbel' : `${n} zijbubbels`),
    zoomIn: 'Inzoomen',
    zoomOut: 'Uitzoomen',
    graphViewSwitch: 'Weergave',
    graphLoading: 'Grafiek laden…',
    graphLoadError: 'Kon de grafiekweergave niet laden.',
    graphNoResults: 'Geen overeenkomende stappen',
    graphPortalLabel: 'Externe boom',
    relationTargetNew: 'Nieuwe stap',
    relationTargetExisting: 'Bestaande stap',
    relationTargetExternal: 'Externe boom',
    chooseExternalTree: 'Kies een gepubliceerde boom',
    chooseExternalNode: 'Kies een stap in die boom',
    noExternalTrees: 'Geen andere gepubliceerde bomen beschikbaar.',
    chooseExistingNode: 'Kies een stap in deze boom',
    noExistingNodes: 'Nog geen andere stappen in deze boom.',
    searchNodes: 'Zoek stappen…',
    changeExternalTree: 'Andere boom kiezen',
    removeRelation: 'Koppeling verwijderen',
    manageRelations: 'Bestaande koppelingen',
    loadingTargets: 'Laden…',
    panelLogo: 'Logo op het overzichtspaneel',
    participatingLabs: 'Deelnemende labs',
    collaborationLogo: 'Samenwerkingslogo',
    chooseLabLogo: 'Kies het logo van een deelnemend lab',
    uploadCollaborationLogo: 'Eigen samenwerkingslogo uploaden',
    replaceCollaborationLogo: 'Samenwerkingslogo vervangen',
    resetPanelLogo: 'Terug naar automatisch',
    collaborationLogoAlt: 'Beschrijving van het logo (alt-tekst)',
    labHasNoLogo: 'Geen logo geüpload voor dit lab',
    singleLabAutoLogo: 'Wordt automatisch getoond vanuit het gekoppelde lab.',
    multiLabLogoNudge:
      'Bij deze boom zijn meerdere labs betrokken. Kies het logo van één lab of upload een eigen samenwerkingslogo (bijvoorbeeld een collage) voor het overzichtspaneel.',
    coeditingLive: 'Live',
    coeditingReconnecting: 'Opnieuw verbinden…',
    coeditingOffline: 'Offline',
    collaboratorTyping: '{name} typt…',
    collaboratorEditing: '{name} bewerkt',
    collaboratorsActive: '{count} actief',
    collaboratorNodeDeleted: 'Deze stap is verwijderd door een medewerker',
  },
}

/**
 * The chrome language for content in `contentLanguage`: its primary subtag when that is a
 * chrome language (`nl-be` gives `nl`), English otherwise. The content language itself is
 * never changed by this rule.
 */
export function chromeLanguage(contentLanguage: string): ChromeLanguage {
  const primary = contentLanguage.split('-')[0] ?? ''
  return (CHROME_LANGUAGES as readonly string[]).includes(primary) ? (primary as ChromeLanguage) : 'en'
}

/** The chrome strings to show beside content in `contentLanguage`. */
export function chrome(contentLanguage: string): Chrome {
  return CHROME[chromeLanguage(contentLanguage)]
}

/**
 * `lang` for a chrome element: set only where the chrome speaks another language than the
 * content around it, so a screen reader pronounces both (docs/specs/application.md 3.1).
 */
export function chromeLang(contentLanguage: string): string | undefined {
  const language = chromeLanguage(contentLanguage)
  return language === contentLanguage ? undefined : language
}

/**
 * The text of a localised field, or a visible placeholder when the Tree does not have it in
 * `lang`. Rule V-L10N guarantees every declared language is there, so a miss means the Tree
 * changed under the running server (`getNode` re-reads the file and does not re-validate) --
 * an authoring error. The reader is told, honestly, rather than shown an empty element, and
 * the server says which Node and which field, so the author can find it.
 *
 * `where` names the field: `start.title`, `start.options[1].title`.
 */
export function text(localised: LocalisedText, lang: string, where: string): string {
  const value = localised[lang]
  if (value !== undefined) return value
  console.warn(`Tree text missing: ${where} has no text for the language "${lang}"`)
  return `[${chrome(lang).missingText}]`
}

/** What `shown` answers: the text, and its language where that is not the page's. */
export interface Shown {
  value: string
  /** The `lang` of the element that draws `value`; undefined where it is in the page's language, or empty. */
  lang: string | undefined
}

/**
 * **[#279]** A localised text as a reader of a public page is shown it (docs/specs/application.md
 * 19.4): in `lang`; where the Tree has none there yet -- a to-do of its creator -- in the first
 * language it declares that has one, with that language for the element's `lang`, so a screen
 * reader pronounces it; and `""` where no language has it, which the caller does not draw. The
 * loader hands a served Tree's texts out in the order the languages are declared (5.1).
 *
 * `draft` is the editor's and the preview's reading, unchanged: `text()`, whose placeholder says
 * what is missing to the one who can write it (40.7).
 */
export function shown(localised: LocalisedText, lang: string, where: string, draft = false): Shown {
  if (draft) return { value: text(localised, lang, where), lang: undefined }
  if (localised[lang]) return { value: localised[lang], lang: undefined }
  for (const [other, value] of Object.entries(localised)) if (value) return { value, lang: other }
  return { value: '', lang: undefined }
}
