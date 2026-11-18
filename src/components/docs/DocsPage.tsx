import { useEffect, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLayoutStore } from '../../store/layoutStore'
import { PageCard, PageShell, type PageNav } from '../page/PageShell'
import { useDocsStore, type DocsBundle, type MethodsPage, type Monument } from './docsStore'

/**
 * Docs as a full-window page: Credits (every dataset's monument), then one entry per data bundle
 * with its own pages (Overview, Dataset, Methods). Opening a bundle slides the navigation over to
 * that bundle's pages, with its name as the heading and a back arrow.
 *
 * Paths (layoutStore.docsPath): 'credits' | 'bundle/<name>/<page>' with page overview|dataset|methods.
 */

const BUNDLE_PAGES = [
  { id: 'overview', label: 'Overview' },
  { id: 'dataset', label: 'Dataset' },
  { id: 'methods', label: 'Methods' }
] as const

export function DocsPage() {
  const open = useLayoutStore(s => s.docsOpen)
  const path = useLayoutStore(s => s.docsPath)
  const openDocs = useLayoutStore(s => s.openDocs)
  const closeDocs = useLayoutStore(s => s.closeDocs)
  const status = useDocsStore(s => s.status)
  const bundles = useDocsStore(s => s.bundles)
  const loadIndex = useDocsStore(s => s.loadIndex)
  const methods = useDocsStore(s => s.methods)
  const loadMethods = useDocsStore(s => s.loadMethods)

  const match = /^bundle\/([^/]+)\/(\w+)$/.exec(path)
  const bundleName = match?.[1]
  const page = match?.[2]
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
        groups: [{ items: BUNDLE_PAGES.map(p => ({
          id: p.id, label: p.label, active: p.id === page,
          onClick: () => openDocs(`bundle/${bundleName}/${p.id}`)
        })) }]
      }
    : {
        levelKey, direction,
        title: 'Docs',
        backLabel: 'Back to the app (Esc)',
        onBack: closeDocs,
        groups: [
          { items: [{ id: 'credits', label: 'Credits', active: path === 'credits', onClick: () => openDocs('credits') }] },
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
    heading = `${bundle.title} · ${BUNDLE_PAGES.find(p => p.id === page)?.label ?? ''}`
    intro = undefined
    if (page === 'overview') body = <Overview bundle={bundle} />
    else if (loaded === 'error') body = <PageCard><p>Methods for this bundle could not be loaded.</p></PageCard>
    else if (!loaded || loaded === 'loading') body = <p className="page-muted">Loading…</p>
    else if (page === 'dataset') body = <Dataset page={loaded} />
    else body = <Methods page={loaded} />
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

function MonumentFields({ monument }: { monument: Monument }) {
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

/** DATASET.md without the parts shown elsewhere: the monument (Overview) and the STEP_ORDER line (for scripts). */
function datasetForReading(text: string): string {
  return text
    .replace(/^STEP_ORDER:.*\n?/m, '')
    .replace(/^## Monument\s*\n[\s\S]*?(?=^## )/m, '')
}

function Dataset({ page }: { page: MethodsPage }) {
  return page.dataset
    ? <PageCard><Markdown text={datasetForReading(page.dataset)} /></PageCard>
    : <PageCard><p className="page-muted">This bundle has no DATASET.md yet.</p></PageCard>
}

function Methods({ page }: { page: MethodsPage }) {
  const commitUrl = page.commit ? `${page.repo}/commit/${page.commit}` : null
  return (
    <>
      <p className="page-muted" style={{ marginBottom: 24 }}>
        Generated {page.generated} from the bundle's own code{commitUrl && <> at commit <a href={commitUrl} target="_blank" rel="noopener noreferrer">{page.commit!.slice(0, 8)}</a></>}.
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
      <PageCard title="Judgment calls">
        <p className="page-muted">Choices the code can't make by itself (hand-made maps and notes, frozen reviews), each with its reason.</p>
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
    </>
  )
}
