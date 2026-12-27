// The hint above the orb shows once per project visit, until the first click; the desktop
// shows only the resume; the diagnostics readout is gone. Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import { initialConsoleState, ORB_HINT, orbHint } from '../../src/components/vectoria/consoleState.ts'
import {
  beginOrbVisit,
  dismissOrbHint,
  isOrbHintDismissed,
  ORB_HINT_GAP,
  ORB_HINT_HALF_HEIGHT,
  subscribeOrbVisit,
} from '../../src/lib/vectoriaInteraction.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the hint, once per visit', () => {
  test('Run Project shows it; the first click hides it for the rest of the visit; the next Run Project shows it again', () => {
    beginOrbVisit() // Run Project
    assert.equal(orbHint(initialConsoleState, false, 0, isOrbHintDismissed()), ORB_HINT)
    dismissOrbHint() // first click on the orb
    assert.equal(orbHint(initialConsoleState, false, 0, isOrbHintDismissed()), null)
    dismissOrbHint() // more clicks, back to the README and into the orb view: still hidden
    assert.equal(isOrbHintDismissed(), true)
    beginOrbVisit() // README, then Run Project again
    assert.equal(orbHint(initialConsoleState, false, 0, isOrbHintDismissed()), ORB_HINT)
  })

  test('listeners hear changes only, so React and the scene stay in step without extra renders', () => {
    beginOrbVisit()
    let heard = 0
    const unsubscribe = subscribeOrbVisit(() => heard++)
    dismissOrbHint()
    dismissOrbHint()
    beginOrbVisit()
    beginOrbVisit()
    unsubscribe()
    dismissOrbHint()
    assert.equal(heard, 2)
    beginOrbVisit()
  })

  test('the visit follows the project lifecycle: Run Project begins it, any orb or microphone click ends the hint', () => {
    const experience = read('../../src/components/scene/Experience.tsx')
    assert.match(experience, /useEffect\(\(\) => \{\s+if \(running\) beginOrbVisit\(\)\s+\}, \[running\]\)/)
    const consoleSource = read('../../src/components/vectoria/VectoriaConsole.tsx')
    assert.match(consoleSource, /function activate\(\) \{\s+dismissOrbHint\(\)/)
    assert.match(consoleSource, /useSyncExternalStore\(subscribeOrbVisit, isOrbHintDismissed\)/)
    for (const source of [experience, consoleSource, read('../../src/lib/vectoriaInteraction.ts')]) {
      assert.doesNotMatch(source, /localStorage|sessionStorage/)
    }
  })

  test('it hangs a fixed gap above the orb, on any screen, in at most two short lines', () => {
    const css = read('../../src/components/vectoria/vectoria.css')
    assert.match(css, new RegExp(`translate: -50% calc\\(-100% - ${ORB_HINT_GAP}px\\)`))
    assert.ok(ORB_HINT_GAP >= 12, 'a clearly visible gap')
    assert.match(css, /max-width: 17em/)
    // two lines of 13px at line-height 1.3, plus 5px padding and a 1px border, top and bottom
    assert.ok(2 * 13 * 1.3 + 2 * 5 + 2 <= 2 * ORB_HINT_HALF_HEIGHT)
    const orb = read('../../src/components/scene/VectoriaOrb.tsx')
    assert.match(orb, /<Html position=\{\[0, HINT_ANCHOR, 0\]\}/)
    assert.doesNotMatch(orb, /<Html[^>]*\bcenter\b/)
  })
})

describe('the desktop shows only the resume', () => {
  test('the education folders are not listed; the resume stays', () => {
    const desktop = read('../../src/config/desktop.ts')
    assert.match(desktop, /export const folders: \{ id: FolderId; name: string; files: DesktopFile\[\] \}\[\] = \[\]/)
    assert.doesNotMatch(desktop, /name: 'BTech'|name: 'Polytechnic'|name: 'School'/)
    assert.match(desktop, /export const resume: DesktopFile \| null = \{ name: 'Resume\.pdf', src: resumePdf \}/)
  })

  test('Finder shows no empty Education heading', () => {
    assert.match(read('../../src/components/portfolio/Desktop.tsx'), /\{folders\.length > 0 && \(/)
  })
})

describe('the orb diagnostics readout is gone', () => {
  test('no component, no rendering, no diagnostic state', () => {
    assert.throws(() => read('../../src/components/vectoria/OrbDiagnostics.tsx'))
    assert.doesNotMatch(read('../../src/components/vectoria/VectoriaConsole.tsx'), /OrbDiagnostics/)
    assert.doesNotMatch(read('../../src/lib/orbActivity.ts'), /Diagnostics|lastMotion/)
  })
})
