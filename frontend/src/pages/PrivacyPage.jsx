import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Card from '../components/ui/Card'
import { REPO_URL } from '../lib/links'

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <div className="text-sm text-ink-secondary space-y-2 leading-relaxed">{children}</div>
    </section>
  )
}

/** Public page: what ORBIT-X stores, who sees it and how to remove it. */
export default function PrivacyPage() {
  const { user } = useAuth()
  return (
    <div className="min-h-screen px-4 py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <Link to={user ? '/account' : '/login'} className="text-sm font-semibold text-secondary hover:text-secondary-hover">
          ← Back
        </Link>
        <Card elevated>
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-ink">Privacy and data</h1>
              <p className="text-sm text-muted mt-1">
                ORBIT-X is a student capstone project, offered free and without any guarantee.
              </p>
            </div>
            <Section title="What is stored">
              <p>
                Your name, your email address, a securely hashed version of your password (never the password
                itself), and the analyses you run: the areas you draw, the dates you pick, and the result images.
              </p>
            </Section>
            <Section title="Who can see it">
              <p>
                Only you can see your analyses. The shared demo account is the exception: everything in it is
                visible to every demo visitor, so don't draw anything private there.
              </p>
            </Section>
            <Section title="What is not collected">
              <p>
                There are no ads, no analytics and no tracking cookies. Your browser keeps your sign-in token in
                local storage so you stay signed in, and removes it when you sign out.
              </p>
            </Section>
            <Section title="Other services involved">
              <p>
                Satellite images come from Microsoft Planetary Computer, which the server contacts, not your
                browser. Map backgrounds load from CARTO, Esri and OpenStreetMap, which see your IP address like
                any website you visit. The app is hosted on Vercel and Render.
              </p>
            </Section>
            <Section title="Removing your data">
              <p>
                You can delete any analysis from History, or delete your whole account under Account → Delete
                account. Both remove the data and images for good. On the free hosting, data can also be reset
                when the server restarts.
              </p>
            </Section>
            <Section title="Questions">
              <p>
                Open an issue on the{' '}
                <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer" className="font-semibold text-secondary hover:text-secondary-hover">
                  project's GitHub page
                </a>
                .
              </p>
            </Section>
          </div>
        </Card>
      </div>
    </div>
  )
}
