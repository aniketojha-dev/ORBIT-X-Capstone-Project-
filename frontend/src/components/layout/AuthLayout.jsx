import { Link } from 'react-router-dom'
import Icon from '../ui/Icon'

export function BrandLogo({ size = 'md' }) {
  const box = size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl'
  return (
    <Link to="/" className="flex items-center gap-3" aria-label="ORBIT-X home">
      <span className={`${box} bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-glow ring-4 ring-white/5 shrink-0`}>
        <Icon name="satellite" size={size === 'lg' ? 24 : 20} className="text-ink-inverse" strokeWidth={1.6} />
      </span>
      <span className="leading-tight">
        <span className="block text-2xl font-bold tracking-tight text-gradient">ORBIT-X</span>
        <span className="block text-xs text-muted uppercase tracking-[0.14em] font-medium">Satellite change detection</span>
      </span>
    </Link>
  )
}

const POINTS = [
  { icon: 'polygon', title: 'Pick any place', text: 'Draw an area up to 100 km² anywhere on Earth.' },
  { icon: 'satellite', title: 'Real satellite images', text: 'Free Sentinel-2 and Landsat data, with clouds masked out.' },
  { icon: 'analysis', title: 'Clear answers', text: 'A change map, the changed regions and a plain-language report.' },
]

/**
 * Shared frame for sign-in and sign-up: what ORBIT-X does on the left (wide
 * screens), the form on the right. One brand block for both pages.
 */
export default function AuthLayout({ children }) {
  return (
    <div className="relative min-h-screen grid lg:grid-cols-2 animate-[fadeInUp_.35s_ease]">
      <section className="hidden lg:flex flex-col justify-between p-12 xl:p-16">
        <BrandLogo size="lg" />
        <div className="max-w-lg">
          <p className="text-4xl font-bold tracking-tight text-ink leading-tight">
            See what changed on the ground, <span className="text-gradient">from space.</span>
          </p>
          <p className="text-base text-ink-secondary mt-4">
            ORBIT-X compares two satellite images of the same place and shows where land, water and buildings changed.
          </p>
          <ul className="mt-8 space-y-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="neu-icon w-10 h-10 shrink-0">
                  <Icon name={p.icon} size={18} className="text-primary" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink">{p.title}</span>
                  <span className="block text-sm text-muted">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted">
          Imagery: Copernicus Sentinel-2 and USGS Landsat, via Microsoft Planetary Computer.
        </p>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8">
            <BrandLogo size="lg" />
          </div>
          {children}
        </div>
      </section>
    </div>
  )
}
