import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Card from '../components/ui/Card'
import { BrandLogo } from '../components/layout/AuthLayout'
import { REPO_URL } from '../lib/links'

// Public page that explains the project: what it is for, how to use it, what is
// built, what a real product would still need, and how it is put together.

const SECTIONS = [
  { id: 'about', label: 'About' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'implemented', label: 'Implemented' },
  { id: 'product', label: 'Product ready' },
  { id: 'tech', label: 'Technology' },
]

function Section({ id, title, intro, children }) {
  return (
    <Card elevated>
      <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 space-y-4">
        <div>
          <h2 id={`${id}-title`} className="text-lg font-bold text-ink">{title}</h2>
          {intro && <p className="text-sm text-ink-secondary mt-1 leading-relaxed">{intro}</p>}
        </div>
        {children}
      </section>
    </Card>
  )
}

function SubHeading({ children }) {
  return <h3 className="text-sm font-semibold text-ink">{children}</h3>
}

function Bullets({ items }) {
  return (
    <ul className="space-y-1.5 text-sm text-ink-secondary leading-relaxed">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

function Steps({ items }) {
  return (
    <ol className="space-y-3">
      {items.map(([title, text], i) => (
        <li key={title} className="flex gap-3">
          <span className="neu-icon h-7 w-7 shrink-0 text-xs font-bold text-primary flex items-center justify-center rounded-full">
            {i + 1}
          </span>
          <div className="text-sm leading-relaxed">
            <p className="font-semibold text-ink">{title}</p>
            <p className="text-ink-secondary">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            {head.map((h) => (
              <th key={h} scope="col" className="table-th">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-b border-border/60 last:border-0 align-top">
              {row.map((cell, i) => (
                <td key={i} className={`px-4 py-2.5 ${i === 0 ? 'font-medium text-ink min-w-[9rem] sm:w-2/5' : 'text-ink-secondary'}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Box({ title, lines, tone = 'primary' }) {
  const ring = tone === 'muted' ? 'border-border' : tone === 'secondary' ? 'border-secondary/40' : 'border-primary/40'
  return (
    <div className={`rounded-xl border ${ring} bg-white/[0.03] px-3 py-2.5 text-center`}>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {lines.map((l) => (
        <p key={l} className="text-[11px] text-muted leading-snug">{l}</p>
      ))}
    </div>
  )
}

function Arrow({ label }) {
  return (
    <div className="flex flex-col items-center justify-center text-muted py-1" aria-hidden="true">
      <span className="text-[11px]">{label}</span>
      <span className="text-lg leading-none">↓</span>
    </div>
  )
}

function ArchitectureDiagram() {
  return (
    <figure className="space-y-1" aria-label="Architecture diagram">
      <div className="grid grid-cols-1 gap-1">
        <Box title="Browser" lines={['React single-page app, MapLibre map']} />
        <Arrow label="loads the site from" />
        <Box title="Vercel (frontend hosting)" lines={['Static files on a CDN, security headers']} tone="muted" />
        <Arrow label="HTTPS JSON API, signed-in token" />
        <Box title="Render: FastAPI server in Docker" lines={['Routes → services → repositories → database', 'Background worker thread runs the analyses']} tone="secondary" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
          <Box title="Database" lines={['SQLite now; Postgres (Supabase) ready', 'Users, areas, analyses, job queue']} tone="muted" />
          <Box title="Image storage" lines={['Server disk now; private Supabase bucket ready']} tone="muted" />
          <Box title="Microsoft Planetary Computer" lines={['Satellite catalogue (STAC) and image files (COG)']} tone="muted" />
        </div>
      </div>
      <figcaption className="text-[11px] text-muted pt-2">
        The browser never talks to the satellite catalogue or storage directly; every request goes through the API,
        which checks who you are first.
      </figcaption>
    </figure>
  )
}

/** Public page: goal, workflow, what is built, what a product still needs, and the stack. */
export default function AboutPage({ embedded = false }) {
  const { user } = useAuth()
  return (
    <div className={embedded ? '' : 'min-h-screen px-4 py-8 sm:py-10'}>
      <div className="max-w-3xl mx-auto space-y-6">
        {!embedded && (
          <div className="flex items-center justify-between gap-4">
            <BrandLogo />
            <Link to={user ? '/' : '/login'} className="text-sm font-semibold text-secondary hover:text-secondary-hover">
              {user ? 'Open the app →' : 'Sign in or try the demo →'}
            </Link>
          </div>
        )}

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">About ORBIT-X</h1>
          <p className="text-sm text-muted mt-1">How the project works, what is built, and what a full product would need.</p>
          <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-2">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="btn btn-outline px-3 py-1.5 text-xs">
                {s.label}
              </a>
            ))}
          </nav>
        </div>

        <Section
          id="about"
          title="About the project"
          intro="ORBIT-X compares two satellite images of the same place, taken on different dates, and shows what changed on the ground: new buildings and roads, cleared or regrown vegetation, and water that appeared or disappeared."
        >
          <SubHeading>Goal</SubHeading>
          <Bullets
            items={[
              'Turn free, public satellite imagery into a clear answer to one question: what changed here between these two dates, where, and how much?',
              'Give the answer as a map, measured areas (m² and km²) and a short report in plain words, so no remote-sensing background is needed.',
            ]}
          />
          <SubHeading>Purpose</SubHeading>
          <Bullets
            items={[
              'Urban growth and construction: track new developments such as the Navi Mumbai airport site.',
              'Environment: spot vegetation loss or regrowth, and changes to lakes, rivers and coastlines.',
              'Planning, journalism and research: check a claim about a place with real imagery, at no cost.',
              'Learning: a complete, working example of a geospatial data pipeline, built as a student capstone project.',
            ]}
          />
        </Section>

        <Section id="workflow" title="Workflow" intro="How to use ORBIT-X, and what happens behind the scenes.">
          <SubHeading>Using it</SubHeading>
          <Steps
            items={[
              ['Sign in', 'Create a free account, or press “Try the live demo” to use a shared workspace without signing up.'],
              ['Choose an area', 'Draw a rectangle or polygon on the map (up to 100 km²), or pick one of the sample places.'],
              ['Pick dates and imagery', 'Choose a before date and an after date, the satellite (Sentinel-2 at 10 m or Landsat at 30 m) and the cloud limit. Choosing exact images is optional.'],
              ['Run the analysis', 'It runs in the background, usually within a minute or two; you can leave the page and come back.'],
              ['Read the result', 'Switch between the change map, the before and after images and the change mask; see the changed area, the list of changed regions and the plain-language summary.'],
              ['Keep or share it', 'Download the report, copy the summary, find it again in History, or delete it.'],
            ]}
          />
          <SubHeading>How an analysis works</SubHeading>
          <Steps
            items={[
              ['Queue', 'The request is saved as a job in the database. A background worker claims it, so it survives server restarts and is retried if it fails.'],
              ['Find images', 'The satellite catalogue is searched for the clearest image within 60 days of each date, from the same satellite tile when possible.'],
              ['Download only the area', 'Only the pixels inside your area are read from the cloud-hosted image files, in five bands: blue, green, red, near-infrared and short-wave infrared.'],
              ['Mask clouds', 'Cloud, shadow, snow and missing pixels are removed using each satellite’s quality layer; the analysis needs enough clear area in both images.'],
              ['Detect change', 'For each pixel the change across all five bands is measured. A threshold chosen automatically for each area (Otsu’s method, with a fixed minimum) separates change from normal variation; specks smaller than 2,000 m² are dropped.'],
              ['Label it', 'Vegetation (NDVI), water (NDWI) and built-up (NDBI) indices label each changed region, for example “vegetation loss” or “new built-up / bare surface”.'],
              ['Report', 'Images, region outlines, measured areas and a written summary with a confidence level are saved and shown.'],
            ]}
          />
        </Section>

        <Section
          id="implemented"
          title="Things implemented"
          intro="Everything below is built and tested. The second list is built but switched off or hidden in this free demo setup."
        >
          <SubHeading>In use now</SubHeading>
          <Bullets
            items={[
              'Satellite change detection on real Sentinel-2 and Landsat 8/9 imagery, with cloud masking and correct surface-reflectance conversion.',
              'Measured areas, up to hundreds of outlined change regions, a change map, before/after images, a change mask and a downloadable report.',
              'Map drawing tools (rectangle, polygon), sample places and a three-step guided form.',
              'Accounts: sign-up, sign-in, change password, sign out on every device, delete account; passwords hashed with bcrypt.',
              'A one-click public demo with a ready example result.',
              'A durable job queue: analyses survive restarts, are retried on failure and can’t be finished twice.',
              'History with search, filters, sorting and deleting.',
              'Live server status (online, waking up, sleeping, offline) and automatic recovery after an outage.',
              'Security: rate limits on sign-in, sign-up, search and analyses; a content security policy and other security headers; users can only see their own data.',
              'Phone, tablet and desktop layouts; keyboard and screen-reader support.',
              '112 automated tests and a pipeline that checks every change, including a real analysis inside the production server image.',
              'Automatic deployment after the tests pass, and a daily health check that emails the owner if the server stops answering.',
            ]}
          />
          <SubHeading>Built, but not active in the demo</SubHeading>
          <Table
            head={['Feature', 'Why it is off']}
            rows={[
              ['Permanent database (Postgres on Supabase)', 'Ready in the code; it needs the project’s database keys added to the server. Until then data is stored on the server’s own disk.'],
              ['Private cloud image storage (Supabase)', 'Same: switches on with the keys. Images are kept on the server disk for now.'],
              ['Keeping your data across restarts', 'The free server wipes its disk when it sleeps or restarts, so registered accounts and their analyses reset; the demo recreates itself.'],
              ['Account settings for the demo', 'Change password, sign out everywhere, delete account and deleting analyses are blocked for the shared demo account so visitors can’t break it for each other. Registered users have them.'],
              ['Running several analyses at once', 'The worker supports it, but the free server’s 512 MB of memory only allows one at a time.'],
              ['Multiple projects per user', 'The API supports projects; the app currently keeps everything in one default project to stay simple.'],
            ]}
          />
        </Section>

        <Section
          id="product"
          title="What it would take to be a product"
          intro="ORBIT-X is a working demo. These are the steps to run it as a real service, split into what is free and what costs money."
        >
          <SubHeading>Free, just not set up yet</SubHeading>
          <Table
            head={['Step', 'What it adds']}
            rows={[
              ['Connect Supabase', 'Accounts and results survive restarts. The code is ready; it needs three keys added on Render.'],
              ['Email service (for example Resend’s free plan)', 'Password reset and email verification.'],
              ['Error tracking (for example Sentry’s free plan)', 'Alerts with details when something fails for a user.'],
              ['Uptime monitor', 'Checks every few minutes instead of once a day.'],
              ['End-to-end browser tests', 'Clicks through the whole app in real browsers before each release.'],
              ['Terms of service', 'Needed before inviting the public to rely on it.'],
            ]}
          />
          <SubHeading>Built or possible, but held back by cost</SubHeading>
          <Table
            head={['Upgrade', 'Effect', 'Rough cost']}
            rows={[
              ['Always-on server (Render paid plan)', 'No one-minute wake-up after a quiet period, so a demo opens instantly at any time.', 'about $7 a month'],
              ['Bigger server (more memory and CPU)', 'Several analyses at once, faster results, and areas larger than 100 km² (the limit protects the 512 MB free server).', 'from about $25 a month'],
              ['Supabase Pro', 'Daily backups, and the database never pauses after a week without visitors.', 'about $25 a month'],
              ['Own domain name', 'A professional web address instead of a vercel.app one.', 'about $10–15 a year'],
              ['Commercial high-resolution imagery', 'Sub-metre detail (individual buildings and vehicles) instead of 10–30 m pixels.', 'paid per km² with a licence'],
              ['Machine-learning models on a GPU', 'Learned land-cover and building detection to complement the current index-based labels.', 'GPU hosting'],
            ]}
          />
        </Section>

        <Section id="tech" title="Technology and architecture" intro="A React website talks to a Python API; the API runs the analysis pipeline and stores the results.">
          <ArchitectureDiagram />
          <Table
            head={['Layer', 'Technology']}
            rows={[
              ['Frontend', 'React 18, Vite 6, Tailwind CSS 3, React Router 6, MapLibre GL 4'],
              ['Backend API', 'Python, FastAPI, Pydantic 2, Uvicorn'],
              ['Data and migrations', 'SQLAlchemy 2, Alembic; SQLite locally and in the demo, Postgres in production'],
              ['Satellite processing', 'Rasterio (GDAL), NumPy, SciPy, Shapely, Pillow'],
              ['Satellite data', 'Copernicus Sentinel-2 L2A and USGS Landsat 8/9 Level-2, via Microsoft Planetary Computer (STAC catalogue, cloud-optimised GeoTIFFs)'],
              ['Security', 'JWT sign-in tokens, bcrypt password hashing, rate limiting, content security policy and HSTS'],
              ['Testing', 'Pytest (backend), Vitest and Testing Library (frontend)'],
              ['Hosting and delivery', 'Vercel (website), Render with Docker (API), GitHub Actions (tests, image build, daily health check)'],
            ]}
          />
          <SubHeading>How the backend is organised</SubHeading>
          <Bullets
            items={[
              'API routes only check input and permissions, then call services.',
              'Services hold the logic: running an analysis, writing explanations, the demo account.',
              'Repositories are the only code that reads and writes the database.',
              'The geospatial module (reading imagery, masking, detection, regions, rendering) has no web code, so it is tested on its own.',
              'The satellite provider is behind one interface, so another catalogue can be added without touching the pipeline.',
            ]}
          />
          <p className="text-sm text-ink-secondary">
            Source code and full documentation:{' '}
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-semibold text-secondary hover:text-secondary-hover">
              ORBIT-X on GitHub
            </a>
            .
          </p>
        </Section>

        <p className="text-center text-[11px] text-muted pb-4">
          ORBIT-X is a student capstone project. Imagery: Copernicus Sentinel-2 and USGS Landsat, via Microsoft Planetary
          Computer. · <Link to="/privacy" className="underline hover:text-ink">Privacy and data</Link>
        </p>
      </div>
    </div>
  )
}
