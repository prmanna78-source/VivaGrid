import { ClosingSection } from '@/components/landing/ClosingSection';
import { HeroSection } from '@/components/landing/HeroSection';
import { ReasonsSection } from '@/components/landing/ReasonsSection';
import { RepairScrollSection } from '@/components/landing/RepairScrollSection';
import { RulesSection } from '@/components/landing/RulesSection';
import { SolverSection } from '@/components/landing/SolverSection';
import { StudentPreviewSection } from '@/components/landing/StudentPreviewSection';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteHeader } from '@/components/site/SiteHeader';

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroSection />
        <RepairScrollSection />
        <ReasonsSection />
        <RulesSection />
        <SolverSection />
        <StudentPreviewSection />
        <ClosingSection />
      </main>
      <SiteFooter />
    </>
  );
}
