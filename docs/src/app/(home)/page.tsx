import { SoftwareApplicationJsonLd, WebSiteJsonLd } from "@/components/json-ld";
import { AdaptersSection } from "@/components/landing/adapters-section";
import { AuthorSection } from "@/components/landing/author-section";
import { CtaSection } from "@/components/landing/cta-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { Footer } from "@/components/landing/footer";
import { HeroSection } from "@/components/landing/hero-section";
import { MotivationSection } from "@/components/landing/motivation-section";
import { ProblemSolutionTabs } from "@/components/landing/problem-solution-tabs";
import { ProofSection } from "@/components/landing/proof-section";
import { RoadmapSection } from "@/components/landing/roadmap-section";
import { SkillsSection } from "@/components/landing/skills-section";
import { SponsorsSection } from "@/components/landing/sponsors-section";
import { TryItSection } from "@/components/landing/try-it-section";
import { VsSection } from "@/components/landing/vs-section";
import { homeMetadata } from "@/lib/metadata";

export const metadata = homeMetadata;

/**
 * Section order is the argument:
 *   problem -> proof -> differentiators -> comparison -> how it works -> adopt -> AI moat
 *   -> gaps (after the CTA decision point) -> sponsors.
 */
export default function HomePage() {
  return (
    <>
      <SoftwareApplicationJsonLd />
      <WebSiteJsonLd />
      <HeroSection />
      <ProofSection />
      <ProblemSolutionTabs />
      <VsSection />
      <MotivationSection />
      <FeaturesSection />
      <AdaptersSection />
      <TryItSection />
      <SkillsSection />
      <SponsorsSection />
      <CtaSection />
      <RoadmapSection />
      <AuthorSection />
      <Footer />
    </>
  );
}
