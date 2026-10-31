import EmptyState from '../components/ui/EmptyState'
import Card from '../components/ui/Card'

export default function PlaceholderPage({ title, icon, description }) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <Card className="p-6">
        <EmptyState
          icon={icon}
          title={title}
          description={
            description ||
            'This workspace is part of the ORBIT-X platform. Content is being built out with real data.'
          }
        />
      </Card>
    </div>
  )
}
