import { useEffect, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLayoutStore } from '../../store/layoutStore'
import { PageCard, PageShell, type PageNav } from '../page/PageShell'
import { useDocsStore, type DocsBundle, type MethodsPage, type Monument } from './docsStore'

/**
 * Docs as a full-window page: Credits (every dataset's monument), then one entry per data bundle.
 * Opening a bundle slides the navigation over to that bundle's pages, with its name as the heading
 * and a back arrow.
 *
 * Every bundle has the same pages: Overview, then a 2 × 3 grid.
 * - Rows: **Dataset** (what the source is: DATASET.md) and **Methods** (what we did with it:
 *   METHODS.md plus what pipeline/methods.py generates from the scripts).
 * - Lenses: **Technical**, **Scientific**, **UI/UX**. Each is a `## ` section of the row's file.
 *
 * Paths (layoutStore.docsPath): 'credits' | 'bundle/<name>/overview' | 'bundle/<name>/<row>/<lens>'.
 * Any other bundle path (e.g. an old saved one) falls back to Overview.
 */

type Row = 'dataset' | 'methods'
type Lens = 'technical' | 'scientific' | 'ux'

const ROWS: { id: Row; label: string; file: string }[] = [
  { id: 'dataset', label: 'Dataset', file: 'DATASET.md' },
  { id: 'methods', label: 'Methods', file: 'METHODS.md' }
]
const LENSES: { id: Lens; label: string }[] = [
  { id: 'technical', label: 'Technical' },
  { id: 'scientific', label: 'Scientific' },
  { id: 'ux', label: 'UI/UX' }
]

export function DocsPage() {
  const open = useLayoutStore(s => s.docsOpen)
  const path = useLayoutStore(s => s.docsPath)
  const openDocs = useLayoutStore(s => s.openDocs)
  const closeDocs = useLayoutStore(s => s.closeDocs)
  const openPrototypeNotice = useLayoutStore(s => s.openPrototypeNotice)
  const status = useDocsStore(s => s.status)
  const bundles = useDocsStore(s => s.bundles)
  const loadIndex = useDocsStore(s => s.loadIndex)
  const methods = useDocsStore(s => s.methods)
  const loadMethods = useDocsStore(s => s.loadMethods)

  const match = /^bundle\/([^/]+)\/(.+)$/.exec(path)
  const bundleName = match?.[1]
  const cell = /^(dataset|methods)\/(technical|scientific|ux)$/.exec(match?.[2] ?? '')
  const row = ROWS.find(r => r.id === cell?.[1])
  const lens = LENSES.find(l => l.id === cell?.[2])
  const bundle = bundles.find(b => b.bundle === bundleName)
  const levelKey = bundleName ? `bundle:${bundleName}` : 'root'
  // A bundle's pages slide in from the right (deeper); the top level from the left (back)
  const direction = bundleName ? 'forward' : 'back'

  useEffect(() => { if (open) loadIndex() }, [open, loadIndex])
  useEffect(() => { if (open && bundleName) loadMethods(bundleName) }, [open, bundleName, loadMethods])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeDocs() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, closeDocs])

  if (!open) return null

  const nav: PageNav = bundleName
    ? {
        levelKey, direction,
        title: bundle?.title ?? bundleName,
        backLabel: 'All docs',
        onBack: () => openDocs('credits'),
        groups: [
          { items: [{
            id: 'overview', label: 'Overview', active: !row || !lens,
            onClick: () => openDocs(`bundle/${bundleName}/overview`)
          }] },
          ...ROWS.map(r => ({
            heading: r.label,
            items: LENSES.map(l => ({
              id: `${r.id}/${l.id}`, label: l.label, active: row?.id === r.id && lens?.id === l.id,
              onClick: () => openDocs(`bundle/${bundleName}/${r.id}/${l.id}`)
            }))
          }))
        ]
      }
    : {
        levelKey, direction,
        title: 'Docs',
        backLabel: 'Back to the app (Esc)',
        onBack: closeDocs,
        groups: [
          { items: [
            { id: 'credits', label: 'Credits', active: path === 'credits', onClick: () => openDocs('credits') },
            { id: 'about-prototype', label: 'About this prototype', active: false, onClick: openPrototypeNotice }
          ] },
          { heading: 'Datasets', items: bundles.map(b => ({
            id: b.bundle, label: b.title,
            onClick: () => openDocs(`bundle/${b.bundle}/overview`)
          })) }
        ]
      }

  const loaded = bundleName ? methods[bundleName] : undefined
  let heading = 'Credits'
  let intro: ReactNode = 'The people and the work behind every dataset in 3DNS: what each was built from, by how many, over how long.'
  let body: ReactNode

  if (status === 'error') body = <PageCard><p>The docs index could not be loaded. Run <code>python pipeline/methods.py --all</code>.</p></PageCard>
  else if (status !== 'ready') body = <p className="page-muted">Loading…</p>
  else if (!bundleName) body = <Credits bundles={bundles} />
  else if (!bundle) body = <PageCard><p>No bundle called “{bundleName}”.</p></PageCard>
  else {
    heading = row && lens ? `${bundle.title} · ${row.label} · ${lens.label}` : `${bundle.title} · Overview`
    intro = undefined
    if (!row || !lens) body = <Overview bundle={bundle} />
    else if (loaded === 'error') body = <PageCard><p>The docs for this bundle could not be loaded.</p></PageCard>
    else if (!loaded || loaded === 'loading') body = <p className="page-muted">Loading…</p>
    else if (row.id === 'dataset') body = <DatasetLens page={loaded} lens={lens.id} />
    else body = <MethodsLens page={loaded} lens={lens.id} />
  }

  return <PageShell ariaLabel="Docs" heading={heading} intro={intro} nav={nav}>{body}</PageShell>
}

/** Text with Markdown links ([label](url)) turned into real links; everything else plain. */
function InlineLinks({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    parts.push(text.slice(last, m.index))
    parts.push(<a key={m.index} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a>)
    last = m.index + m[0].length
  }
  parts.push(text.slice(last))
  return <>{parts}</>
}

export function MonumentFields({ monument }: { monument: Monument }) {
  const { Story, ...fields } = monument
  return (
    <>
      {Story && <p>{Story}</p>}
      <dl className="page-fields">
        {Object.entries(fields).map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd><InlineLinks text={v} /></dd></div>
        ))}
      </dl>
    </>
  )
}

function Credits({ bundles }: { bundles: DocsBundle[] }) {
  const written = bundles.filter(b => b.monument)
  const missing = bundles.filter(b => !b.monument)
  return (
    <>
      {written.map(b => <PageCard key={b.bundle} title={b.title}><MonumentFields monument={b.monument!} /></PageCard>)}
      {missing.length > 0 && (
        <PageCard title="Monuments not written yet">
          <p className="page-muted">{missing.map(b => b.title).join(' · ')}</p>
        </PageCard>
      )}
    </>
  )
}

function Overview({ bundle }: { bundle: DocsBundle }) {
  const checks: [string, boolean | number][] = [
    ['DATASET.md (passport, monument, licences)', bundle.has.dataset],
    ['METHODS.md (what we did, and why)', bundle.has.methods_doc ?? false],
    ['Sources fetched at a pinned version', bundle.has.fetch_script],
    ['Scripts that rebuild the data', bundle.has.scripts],
    ['Reports with counts', bundle.has.reports],
    ['Judgment calls, each with a reason', bundle.has.decisions]
  ]
  return (
    <>
      <PageCard title="Monument">
        {bundle.monument ? <MonumentFields monument={bundle.monument} /> : <p className="page-muted">Not written yet.</p>}
      </PageCard>
      <PageCard title="What's documented">
        <dl className="page-fields">
          {checks.map(([label, value]) => (
            <div key={label} style={{ display: 'contents' }}>
              <dt>{label}</dt>
              <dd>{typeof value === 'number' ? (value ? `${value}` : 'none') : value ? 'yes' : <span className="page-muted">not yet</span>}</dd>
            </div>
          ))}
        </dl>
        <p className="page-muted" style={{ marginTop: 16 }}>What every bundle should have: docs/BUNDLES.md in the repository.</p>
      </PageCard>
    </>
  )
}

/** Markdown (GitHub flavour: tables, links), links open in a new tab. */
function Markdown({ text }: { text: string }) {
  return (
    <div className="page-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}

/** `## ` headings that name a lens directly (the current format of DATASET.md and METHODS.md) */
const LENS_BY_HEADING: Record<string, Lens> = { technical: 'technical', scientific: 'scientific', 'ui/ux': 'ux' }

/** Headings of DATASET.md files written before the lens split, and the lens each belongs to */
const LEGACY_LENS: Record<string, Lens> = {
  'what the source contains': 'technical',
  outputs: 'technical',
  version: 'technical',
  licences: 'technical',
  requires: 'technical',
  rebuild: 'technical',
  'what we took, and why': 'scientific',
  'known gaps': 'scientific'
}

/**
 * Split a bundle doc into its three lenses by `## ` headings. A `## Technical` / `## Scientific` /
 * `## UI/UX` section goes to that lens as is; any other heading (older files) goes where
 * LEGACY_LENS says (Technical if unknown), kept as a `### ` subheading. The Monument is skipped
 * (Overview shows it), and so is everything before the first `## ` (title, STEP_ORDER).
 */
function splitByLens(text: string | null | undefined): Record<Lens, string> {
  const parts: Record<Lens, string[]> = { technical: [], scientific: [], ux: [] }
  for (const section of (text ?? '').split(/^## /m).slice(1)) {
    const end = section.indexOf('\n')
    const title = (end === -1 ? section : section.slice(0, end)).trim()
    const content = end === -1 ? '' : section.slice(end + 1).trim()
    const key = title.toLowerCase()
    if (key === 'monument') continue
    const lens = LENS_BY_HEADING[key]
    if (lens) parts[lens].push(content)
    else parts[LEGACY_LENS[key] ?? 'technical'].push(`### ${title}\n\n${content}`)
  }
  return {
    technical: parts.technical.join('\n\n').trim(),
    scientific: parts.scientific.join('\n\n').trim(),
    ux: parts.ux.join('\n\n').trim()
  }
}

/** Placeholder for an empty cell; doubles as a to-do: says which file and section to write. */
function NotWritten({ bundle, row, lens }: { bundle: string; row: Row; lens: Lens }) {
  const file = ROWS.find(r => r.id === row)!.file
  const section = LENSES.find(l => l.id === lens)!.label
  return (
    <PageCard>
      <p className="page-muted">Not written yet: add a <code>## {section}</code> section to <code>bundles/{bundle}/{file}</code>.</p>
    </PageCard>
  )
}

function DatasetLens({ page, lens }: { page: MethodsPage; lens: Lens }) {
  const text = splitByLens(page.dataset)[lens]
  return text ? <PageCard><Markdown text={text} /></PageCard> : <NotWritten bundle={page.bundle} row="dataset" lens={lens} />
}

/** Methods: the hand-written lens from METHODS.md, then what the code generates for that lens. */
function MethodsLens({ page, lens }: { page: MethodsPage; lens: Lens }) {
  const text = splitByLens(page.methods_doc)[lens]
  const written = text ? <PageCard><Markdown text={text} /></PageCard> : <NotWritten bundle={page.bundle} row="methods" lens={lens} />
  if (lens === 'technical') return <>{written}<Steps page={page} /><Numbers page={page} /></>
  if (lens === 'scientific') return <>{written}<JudgmentCalls page={page} /></>
  return written
}

/** One card per script, generated from its docstrings, with links to the exact lines on GitHub. */
function Steps({ page }: { page: MethodsPage }) {
  const commitUrl = page.commit ? `${page.repo}/commit/${page.commit}` : null
  return (
    <>
      <p className="page-muted" style={{ margin: '24px 0' }}>
        Scripts below: generated {page.generated} from the bundle's own code{commitUrl && <> at commit <a href={commitUrl} target="_blank" rel="noopener noreferrer">{page.commit!.slice(0, 8)}</a></>}.
        Links open the exact lines on GitHub.
      </p>
      {page.steps.length === 0 && <PageCard><p className="page-muted">No scripts in this bundle yet.</p></PageCard>}
      {page.steps.map(step => (
        <PageCard key={step.script} title={step.step.name ?? step.script}>
          {step.doc.summary && <p>{step.doc.summary}</p>}
          <dl className="page-fields">
            {Object.entries(step.doc).filter(([k]) => k !== 'summary').map(([k, v]) => (
              <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd className="page-prose">{v}</dd></div>
            ))}
            {step.step.requires && step.step.requires.length > 0 && (
              <div style={{ display: 'contents' }}><dt>Requires</dt><dd>{step.step.requires.join(', ')}</dd></div>
            )}
            <div style={{ display: 'contents' }}>
              <dt>Code</dt>
              <dd>
                {step.url ? <a href={step.url} target="_blank" rel="noopener noreferrer">{step.script}</a> : step.script}
                <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {step.functions.map(f => (
                    <li key={f.name}>
                      {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a> : f.name}
                      <span className="page-muted"> · lines {f.lines[0]}–{f.lines[1]}</span>
                      {f.does ? ` · ${f.does}` : <span className="page-muted"> · (no description)</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
        </PageCard>
      ))}
    </>
  )
}

function JudgmentCalls({ page }: { page: MethodsPage }) {
  return (
    <PageCard title="Judgment calls (generated)">
      <p className="page-muted">Choices the code can't make by itself (hand-made maps and notes, frozen reviews), each with its reason, read from the bundle's inputs.</p>
      {page.decisions.length === 0
        ? <p className="page-muted">None in this bundle (it may use another bundle's, see Requires).</p>
        : <ul style={{ margin: 0, paddingLeft: 18 }}>
            {page.decisions.map((d, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                <span className="page-muted">{d.kind} · {d.file}{d.what ? ` · ${d.what}` : ''}:</span> {d.note}
              </li>
            ))}
          </ul>}
    </PageCard>
  )
}

function Numbers({ page }: { page: MethodsPage }) {
  return (
    <PageCard title="Numbers">
      {Object.keys(page.numbers).length === 0
        ? <p className="page-muted">No reports yet.</p>
        : Object.entries(page.numbers).map(([file, values]) => (
            <div key={file} style={{ marginBottom: 12 }}>
              <div className="page-muted" style={{ marginBottom: 6 }}>{file}</div>
              <dl className="page-fields">
                {Object.entries(values).map(([k, v]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt>{k.replace(/_/g, ' ')}</dt>
                    <dd>{typeof v === 'object' && v !== null
                      ? Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a}: ${b}`).join(' · ')
                      : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
    </PageCard>
  )
}
