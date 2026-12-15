import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { PostCard } from "@/components/blog/post-card";
import { Section } from "@/components/marketing/section";
import { HeroCarousel } from "@/components/marketing/hero-carousel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  about,
  blogSection,
  faq,
  finalCta,
  hero,
  heroSlides,
  howItWorks,
  prepTips,
  pricingSection,
  subjectsSection,
  testimonials,
} from "@/content/home";
import { getCurrentUser } from "@/lib/auth/require-user";
import { formatDuration, formatRupees } from "@/lib/format";
import { getLatestPosts } from "@/lib/blog/data";
import { getActivePlans, getActiveSubjects } from "@/lib/marketing/data";
import { cn } from "@/lib/utils";
import {
  BEST_VALUE_CARD,
  BEST_VALUE_LABEL,
  bestValuePlanId,
} from "@/lib/subscribe/rules";

export const metadata: Metadata = {
  title: {
    absolute: "PharmQuest | GPAT practice and mock tests",
  },
};

export default async function HomePage() {
  const user = await getCurrentUser();
  // Section 14: visitors are sent to register. Admins do not buy plans, so their
  // buttons lead to the admin console. For a signed-in student the plans' buttons lead
  // to the pricing page and "Start Preparing" to the dashboard (the owner, 2026-12-16,
  // DEC-86: it used to lead to the pricing page too).
  const ctaHref = !user
    ? "/register"
    : user.role === "admin"
      ? "/admin"
      : "/subscribe";
  const startHref = user?.role === "student" ? "/dashboard" : ctaHref;

  const [
    { subjects, failed: subjectsFailed },
    { plans, failed: plansFailed },
    { posts },
  ] = await Promise.all([
    getActiveSubjects(),
    getActivePlans(),
    getLatestPosts(3),
  ]);
  const bestValue = bestValuePlanId(plans);

  return (
    <>
      {/* The headline on the left and the slides on the right (below it on a phone). */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div>
          <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">
            {hero.title}
          </h1>
          <p className="text-muted-foreground mt-4 max-w-2xl text-base sm:text-lg">
            {hero.subtitle}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-11 px-6 text-base">
              <Link href={startHref}>{hero.primaryCta}</Link>
            </Button>
          </div>
        </div>
        <HeroCarousel slides={heroSlides} />
      </section>

      <Section title={about.title} description={about.description} tinted>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {about.features.map((feature) => (
            <li key={feature.title}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>{feature.title}</CardTitle>
                  <CardDescription>{feature.text}</CardDescription>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      {/* The latest posts come before the tips (the owner, 2026-12-15, DEC-86). */}
      {posts.length > 0 ? (
        <Section
          id="blog"
          title={blogSection.title}
          description={blogSection.description}
        >
          <ul className="grid gap-4 md:grid-cols-3">
            {posts.map((post) => (
              <li key={post.id} className="min-w-0">
                <PostCard post={post} headingLevel={3} />
              </li>
            ))}
          </ul>
          <Button asChild variant="outline" className="mt-6 h-11 md:h-8">
            <Link href="/blog">{blogSection.cta}</Link>
          </Button>
        </Section>
      ) : null}

      <Section title={prepTips.title}>
        <ul className="grid gap-4 sm:grid-cols-2">
          {prepTips.tips.map((tip, index) => (
            <li key={tip.title} className="flex gap-4">
              <span
                aria-hidden="true"
                className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-medium">{tip.title}</h3>
                <p className="text-muted-foreground mt-1 text-sm">{tip.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="subjects"
        title={subjectsSection.title}
        description={subjectsSection.description}
        tinted
      >
        {subjectsFailed ? (
          <Alert variant="destructive">
            <AlertDescription>{subjectsSection.error}</AlertDescription>
          </Alert>
        ) : subjects.length === 0 ? (
          <p className="text-muted-foreground">{subjectsSection.empty}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((subject) => (
              <li key={subject.id}>
                <Card className="h-full">
                  <CardHeader>
                    <CardTitle>{subject.name}</CardTitle>
                    {subject.description ? (
                      <CardDescription>{subject.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="how-it-works" title={howItWorks.title}>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {howItWorks.steps.map((step, index) => (
            <li key={step.title}>
              <span
                aria-hidden="true"
                className="text-primary text-3xl font-bold"
              >
                {index + 1}
              </span>
              <h3 className="mt-1 font-medium">{step.title}</h3>
              <p className="text-muted-foreground mt-1 text-sm">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="pricing"
        title={pricingSection.title}
        description={pricingSection.description}
        tinted
      >
        {plansFailed ? (
          <Alert variant="destructive">
            <AlertDescription>{pricingSection.error}</AlertDescription>
          </Alert>
        ) : plans.length === 0 ? (
          <p className="text-muted-foreground">{pricingSection.empty}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {plans.map((plan) => (
              <li key={plan.id}>
                <Card
                  className={cn(
                    "h-full",
                    plan.id === bestValue && BEST_VALUE_CARD,
                  )}
                >
                  <CardHeader>
                    {plan.id === bestValue ? (
                      <p className="text-xs font-semibold tracking-wide uppercase">
                        {BEST_VALUE_LABEL}
                      </p>
                    ) : null}
                    <CardTitle>{plan.name}</CardTitle>
                    <p className="text-3xl font-bold">
                      {formatRupees(plan.price_paise)}
                      <span
                        className={cn(
                          "text-sm font-normal",
                          plan.id !== bestValue && "text-muted-foreground",
                        )}
                      >
                        {" "}
                        for {formatDuration(plan.duration_days)}
                      </span>
                    </p>
                    {plan.description ? (
                      <CardDescription>{plan.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent className="mt-auto">
                    <Button asChild className="w-full">
                      <Link href={ctaHref}>{pricingSection.cta}</Link>
                    </Button>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={testimonials.title} description={testimonials.note}>
        <ul className="grid gap-4 md:grid-cols-3">
          {testimonials.items.map((item, index) => (
            <li key={index}>
              <Card className="h-full">
                <CardContent>
                  <blockquote className="text-sm">
                    &ldquo;{item.quote}&rdquo;
                  </blockquote>
                  <p className="mt-4 text-sm font-medium">{item.name}</p>
                  <p className="text-muted-foreground text-xs">{item.detail}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="faq" title={faq.title} tinted>
        <div className="max-w-3xl divide-y rounded-lg border">
          {faq.items.map((item) => (
            <details key={item.question} className="group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="text-muted-foreground mt-2 text-sm">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </Section>

      <section className="mx-auto max-w-6xl px-4 py-14 text-center sm:py-20">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {finalCta.title}
        </h2>
        <p className="text-muted-foreground mx-auto mt-2 max-w-xl">
          {finalCta.text}
        </p>
        <Button asChild size="lg" className="mt-6 h-11 px-6 text-base">
          <Link href={startHref}>{hero.primaryCta}</Link>
        </Button>
      </section>
    </>
  );
}
