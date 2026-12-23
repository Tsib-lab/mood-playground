import SiteFooter from '../components/layout/SiteFooter'
import SiteHeader from '../components/layout/SiteHeader'
import FeatureCards from '../components/sections/FeatureCards'
import HeroSection from '../components/sections/HeroSection'
import TodayMoments from '../components/sections/TodayMoments'

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <SiteHeader />
      <main className="flex-1">
        <HeroSection />
        <FeatureCards />
        <TodayMoments />
      </main>
      <SiteFooter />
    </div>
  )
}
