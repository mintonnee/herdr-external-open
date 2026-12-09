// Installs the clones into the Herdr app and points a layout's right panel at them.
//   node scripts/sync.mjs                     clones, and patch the layout Herdr shows now
//   node scripts/sync.mjs --layout <name>     patch that layout instead
//   node scripts/sync.mjs --remove            put Herdr's Files and Changes back, delete the clones
// Herdr's own layouts (main, terminals, win98) are restored on every start, so
// they are refused: clone one first, or use a layout another mod made.
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { CHANGES, FILES, MENU, patchChanges, patchFiles, patchLayout } from './patch.mjs'

const appHome = process.env.HERDR_APP_HOME ?? join(homedir(), '.config', 'herdr-app')
const mods = join(appHome, 'mods')
// Marks a folder as this script's, so it never overwrites someone else's.
const MARKER = '.herdr-external-open'
const APP_WRITTEN = new Set(['gpui-kit.d.ts', 'jsconfig.json'])

// This repo's own mods, copied as they are.
const ownMods = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'mods')

const exists = path => stat(path).then(() => true, () => false)
const flag = name => {
  const at = process.argv.indexOf(name)
  return at < 0 ? undefined : process.argv[at + 1]
}

async function currentLayout() {
  try {
    const { stdout } = await promisify(execFile)('herdr-app', ['status'])
    return JSON.parse(stdout).layout ?? undefined
  } catch {
    return undefined
  }
}

async function shippedLayouts() {
  const installed = JSON.parse(await readFile(join(appHome, 'installed.json'), 'utf8').catch(() => '{}'))
  return new Set(Object.keys(installed).filter(key => key.startsWith('layout:')).map(key => key.slice(7)))
}

async function derive(herdrName, cloneName, patch) {
  const from = join(mods, herdrName)
  const to = join(mods, cloneName)
  if ((await exists(to)) && !(await exists(join(to, MARKER)))) {
    throw new Error(`${to} exists and this script did not make it`)
  }
  const main = patch(await readFile(join(from, 'main.js'), 'utf8'))
  await mkdir(to, { recursive: true })
  await writeFile(join(to, MARKER), `derived from ${from}\n`)
  const files = (await readdir(from, { withFileTypes: true })).filter(
    entry => entry.isFile() && !entry.name.startsWith('.') && !APP_WRITTEN.has(entry.name) && entry.name !== 'main.js',
  )
  for (const file of files) await copyFile(join(from, file.name), join(to, file.name))
  await writeFile(join(to, 'main.js'), main)
  console.log(`${cloneName}: derived from Herdr's ${herdrName} -> ${to}`)
}

async function copyOwn(name) {
  const from = join(ownMods, name)
  const to = join(mods, name)
  if ((await exists(to)) && !(await exists(join(to, MARKER)))) {
    throw new Error(`${to} exists and this script did not make it`)
  }
  await mkdir(to, { recursive: true })
  await writeFile(join(to, MARKER), `copied from ${from}\n`)
  const files = (await readdir(from, { withFileTypes: true })).filter(entry => entry.isFile() && !entry.name.startsWith('.') && !APP_WRITTEN.has(entry.name))
  for (const file of files) await copyFile(join(from, file.name), join(to, file.name))
  console.log(`${name}: copied -> ${to}`)
}

async function layoutPath() {
  const name = flag('--layout') ?? (await currentLayout())
  if (!name || !/^[\w.-]+$/.test(name)) {
    throw new Error('no layout to patch: open Herdr, or pass --layout <name>')
  }
  if ((await shippedLayouts()).has(name)) {
    throw new Error(`${name} is one of Herdr's own layouts, which it restores on every start; clone it first (herdr-app do layout.clone '{"name":"${name}","as":"my-layout"}') and pass --layout my-layout`)
  }
  const path = join(appHome, 'layouts', `${name}.json`)
  if (!(await exists(path))) throw new Error(`no layout ${path}`)
  return { name, path }
}

async function patchLayoutFile(isUndo) {
  const { name, path } = await layoutPath()
  const layout = patchLayout(JSON.parse(await readFile(path, 'utf8')), isUndo)
  await writeFile(path, `${JSON.stringify(layout, null, 2)}\n`)
  console.log(`${name}: right panel ${isUndo ? "back on Herdr's Files and Changes" : `on ${FILES} and ${CHANGES}`} (${path})`)
}

async function removeClone(name) {
  const to = join(mods, name)
  if (!(await exists(join(to, MARKER)))) return
  await rm(to, { recursive: true })
  console.log(`${name}: removed ${to}`)
}

try {
  if (process.argv.includes('--remove')) {
    await patchLayoutFile(true)
    await removeClone(FILES)
    await removeClone(CHANGES)
    await removeClone(MENU)
  } else {
    await copyOwn(MENU)
    await derive('files', FILES, patchFiles)
    await derive('changes', CHANGES, patchChanges)
    await patchLayoutFile(false)
  }
} catch (error) {
  console.error(`herdr-external-open: ${error.message}`)
  process.exitCode = 1
}
