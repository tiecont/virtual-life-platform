// Regenerate the browser runtime distributed with the standalone Pokiwar app.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../../', import.meta.url))
const crate = fileURLToPath(new URL('./', import.meta.url))
const target = join(root, 'artifacts', 'rust', 'target')
const out = join(crate, 'browser', 'dist')
const bindgen = process.env.POKIWAR_WASM_BINDGEN ?? 'wasm-bindgen'
const version = '0.2.130'
try {
  const installed = execFileSync(bindgen, ['--version'], { encoding: 'utf8' }).trim()
  if (installed !== `wasm-bindgen ${version}`) throw new Error(`Found ${installed}`)
} catch (error) {
  throw new Error(`Install the matching CLI with: cargo install wasm-bindgen-cli --version ${version} --locked`, { cause: error })
}

const canonicalPaths = [
  [root, '/pokiwar/'],
  [process.env.CARGO_HOME ?? join(homedir(), '.cargo'), '/cargo'],
  [process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'), '/rustup'],
]
const rustFlags = canonicalPaths.flatMap(([local, canonical]) => ['--remap-path-prefix', `${local}=${canonical}`])
execFileSync('cargo', ['build', '--locked', '--profile', 'wasm-release', '--target', 'wasm32-unknown-unknown',
  '--target-dir', target, '-p', 'pokiwar-combat-wasm'], { cwd: root, stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: rustFlags.join('\x1f') } })
mkdirSync(out, { recursive: true })
execFileSync(bindgen, ['--target', 'web', '--out-dir', out, '--out-name', 'pokiwar',
  join(target, 'wasm32-unknown-unknown', 'wasm-release', 'pokiwar_combat_wasm.wasm')], { stdio: 'inherit' })
