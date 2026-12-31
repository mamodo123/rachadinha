// Publica dist/ no branch gh-pages do origin, sem trocar de branch nem mexer no working tree.
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

const index = resolve('.git/deploy-index')
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', env: { ...process.env, GIT_INDEX_FILE: index } }).trim()
rmSync(index, { force: true })
try {
  git('--work-tree=dist', 'add', '-A', '.')
  const commit = git('commit-tree', git('write-tree'), '-m', `Deploy ${git('rev-parse', '--short', 'HEAD')}`)
  // o branch só guarda o build atual, sempre regenerável a partir do main
  git('push', '--force', 'origin', `${commit}:refs/heads/gh-pages`)
  console.log('Publicado no branch gh-pages')
} finally { rmSync(index, { force: true }) }
