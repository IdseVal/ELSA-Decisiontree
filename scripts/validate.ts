/**
 * `npm run validate` validates every seed Tree under `trees/`.
 * `npm run validate -- [--draft] <tree-folder>` validates a single Tree folder.
 */
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { formatViolation, openTree, TreeInvalid } from '../src/tree/loader.ts'

const args = process.argv.slice(2)
const draft = args.includes('--draft')
const dirs = args.filter((arg) => arg !== '--draft')

async function targets(): Promise<string[]> {
  if (dirs.length > 0) return dirs
  const entries = await readdir('trees', { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join('trees', entry.name))
    .sort()
}

let failed = false
for (const dir of await targets()) {
  try {
    if (draft) {
      const opened = await openTree(dir, { draft: true })
      for (const violation of opened.advisory) console.log(formatViolation(opened.id, violation))
      console.log(`${opened.id}: draft editable (${opened.advisory.length} advisory)`)
    } else {
      const tree = await openTree(dir)
      console.log(`${tree.id}: valid (${tree.manifest.languages.join(', ')}; root "${tree.manifest.root}"; ${tree.nodeIds().length} nodes)`)
    }
  } catch (error) {
    if (!(error instanceof TreeInvalid)) throw error
    for (const violation of error.violations) console.error(formatViolation(error.treeId, violation))
    failed = true
  }
}

if (failed) process.exit(1)
