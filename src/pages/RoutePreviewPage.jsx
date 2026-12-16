import RouteTitle from '../components/route/RouteTitle'

const BRAZIL = { country: 'brazil', label: 'Brazil' }
const PORTUGAL = { country: 'portugal', label: 'Portugal' }
const SPAIN = { country: 'spain', label: 'Spain' }
const USA = { country: 'usa', label: 'USA' }

export default function RoutePreviewPage() {
  return (
    <main className="min-h-screen bg-[#1E2530] px-4 pt-24 pb-8">
      <h1 className="sr-only">Route title preview</h1>
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-6 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
        <RouteTitle from={BRAZIL} to={PORTUGAL} />
        <RouteTitle from={SPAIN} to={USA} />
        <RouteTitle from={USA} to={BRAZIL} />
      </div>
    </main>
  )
}
