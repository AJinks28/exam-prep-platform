import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Section } from "@/components/marketing/section";
import { HeroCarousel } from "@/components/marketing/hero-carousel";
import { TryQuestion } from "@/components/marketing/try-question";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  about,
  faq,
  finalCta,
  guidesSection,
  hero,
  heroSlides,
  howItWorks,
  pricingSection,
  stats,
  subjectsSection,
  testimonials,
  tryQuestion,
} from "@/content/home";
import { clientContact } from "@/content/contact-client";
import { getCurrentUser } from "@/lib/auth/require-user";
import { formatDuration, formatRupees } from "@/lib/format";
import { getPublishedSlugs } from "@/lib/blog/data";
import { getActivePlans, getActiveSubjects } from "@/lib/marketing/data";
import {
  lowestPricePaise,
  monthlyRupees,
  planMonths,
  savingAgainstShortest,
  timesWord,
} from "@/lib/marketing/pricing";
import { bestValuePlanId, BEST_VALUE_LABEL } from "@/lib/subscribe/rules";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: {
    absolute: "PharmQuest | GPAT practice and mock tests",
  },
};

// The homepage in the client's design of 2026-12-17 (docs/RELEASE_2_PLAN.md R2-03): the
// headline with a sample question, the carousel below it (the owner kept it, D7), the
// figures, the features, how it works, the subjects, the plans with the free tier, what
// students say, the questions, three guides and a closing band.
export default async function HomePage() {
  const user = await getCurrentUser();
  // Section 14: visitors are sent to register. Admins do not buy plans, so their
  // buttons lead to the admin console. A signed-in student's "Start free" leads to the
  // dashboard and the plans' buttons to the pricing page (DEC-86).
  const planHref = !user
    ? "/register"
    : user.role === "admin"
      ? "/admin"
      : "/subscribe";
  const startHref = user?.role === "student" ? "/dashboard" : planHref;

  const [
    { subjects, failed: subjectsFailed },
    { plans, failed: plansFailed },
    publishedGuides,
  ] = await Promise.all([
    getActiveSubjects(),
    getActivePlans(),
    getPublishedSlugs(guidesSection.items.map((item) => item.slug)),
  ]);
  const bestValue = bestValuePlanId(plans);
  const lowest = lowestPricePaise(plans);
  const guides = guidesSection.items.filter((item) =>
    publishedGuides.has(item.slug),
  );

  return (
    <>
      {/* The headline on the left and the sample question on the right (below it on a
          phone). */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div>
          <h1 className="max-w-3xl text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
            {hero.title}
          </h1>
          <p className="text-muted-foreground mt-5 max-w-xl text-base sm:text-lg">
            {hero.subtitle}
          </p>
          <Button asChild size="lg" className="mt-8 h-12 px-7 text-base">
            <Link href={startHref}>{hero.primaryCta}</Link>
          </Button>
          <p className="text-muted-foreground mt-4 text-sm">
            {hero.freeNote(lowest === null ? null : formatRupees(lowest))}
          </p>
        </div>
        <TryQuestion {...tryQuestion} />
      </section>

      {/* The carousel stays, right below the headline (the owner, D7). */}
      <div className="mx-auto max-w-3xl px-4 pb-12 sm:pb-16">
        <HeroCarousel slides={heroSlides} />
      </div>

      <section aria-label="PharmQuest in numbers" className="bg-brand-amber">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 sm:py-10 lg:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.value}>
              <dt className="font-heading text-foreground text-2xl font-bold sm:text-3xl">
                {stat.value}
              </dt>
              <dd className="text-foreground mt-1 text-sm sm:text-base">
                {stat.label}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="py-12 sm:py-16">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {about.title}
            </h2>
            <p className="text-muted-foreground mt-4 max-w-md">
              {about.description}
            </p>
          </div>
          <ul className="grid gap-8 sm:grid-cols-2">
            {about.features.map((feature) => (
              <li key={feature.title}>
                <h3 className="text-lg font-semibold">{feature.title}</h3>
                <p className="text-muted-foreground mt-2 text-sm">
                  {feature.text}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Section id="how-it-works" title={howItWorks.title} tinted>
        <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {howItWorks.steps.map((step, index) => (
            <li key={step.title} className="border-brand-green border-t-4 pt-4">
              <h3 className="text-lg font-semibold">
                {index + 1}. {step.title}
              </h3>
              <p className="text-muted-foreground mt-2 text-sm">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="subjects"
        title={subjectsSection.title}
        description={subjectsSection.description}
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
        ) : (
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <li className="border-border bg-muted/60 flex flex-col rounded-2xl border p-6">
                <h3 className="text-lg font-semibold">
                  {pricingSection.free.name}
                </h3>
                <p className="font-heading mt-3 text-4xl font-bold">
                  {pricingSection.free.price}
                </p>
                <p className="text-muted-foreground mt-3 text-sm">
                  {pricingSection.free.text}
                </p>
                {/* The button sits at the card's foot, level with the plans' buttons. */}
                <div className="mt-auto pt-6">
                  <Button
                    asChild
                    variant="outline"
                    className="border-brand-green text-brand-green h-11 w-full"
                  >
                    <Link href={startHref}>{pricingSection.free.cta}</Link>
                  </Button>
                </div>
              </li>
              {plans.map((plan) => {
                const best = plan.id === bestValue;
                const months = planMonths(plan.duration_days);
                const perMonth = monthlyRupees(plan);
                const saving = best ? savingAgainstShortest(plan, plans) : null;
                return (
                  <li
                    key={plan.id}
                    data-plan-card
                    className={cn(
                      "flex flex-col rounded-2xl p-6",
                      best
                        ? "bg-brand-green text-white"
                        : "bg-card border-border border",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={cn(
                          "text-lg font-semibold",
                          best && "text-white",
                        )}
                      >
                        {plan.name}
                      </h3>
                      {best ? (
                        <p className="text-brand-amber text-sm font-semibold">
                          {BEST_VALUE_LABEL}
                        </p>
                      ) : null}
                    </div>
                    <p className="mt-3">
                      <span className="font-heading text-4xl font-bold">
                        {formatRupees(plan.price_paise)}
                      </span>{" "}
                      <span
                        className={cn(
                          "text-sm",
                          best ? "text-white/90" : "text-muted-foreground",
                        )}
                      >
                        for {formatDuration(plan.duration_days)}
                      </span>
                    </p>
                    {plan.description ? (
                      <p
                        className={cn(
                          "mt-2 text-sm",
                          best ? "text-white/90" : "text-muted-foreground",
                        )}
                      >
                        {plan.description}
                      </p>
                    ) : null}
                    <p
                      className={cn(
                        "mt-3 text-sm",
                        best ? "text-white/90" : "text-muted-foreground",
                      )}
                    >
                      {[
                        perMonth !== null
                          ? pricingSection.perMonth(
                              formatRupees(perMonth * 100),
                            )
                          : null,
                        saving
                          ? pricingSection.saving(
                              saving.percent,
                              timesWord(saving.times),
                              saving.shortestMonths,
                            )
                          : null,
                      ]
                        .filter(Boolean)
                        .join(". ")}
                    </p>
                    <div className="mt-auto pt-6">
                      <Button
                        asChild
                        className={cn(
                          "h-11 w-full",
                          best &&
                            "bg-brand-amber text-foreground hover:bg-brand-amber/90",
                        )}
                      >
                        <Link href={planHref}>
                          {pricingSection.cta(months, plan.name)}
                        </Link>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {plans.length === 0 ? (
              <p className="text-muted-foreground mt-4">
                {pricingSection.empty}
              </p>
            ) : null}
            <p className="mt-6 text-sm">
              <strong>{pricingSection.includesLabel}</strong>{" "}
              {pricingSection.includes}
            </p>
          </>
        )}
      </Section>

      <Section id="testimonials" title={testimonials.title}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {testimonials.items.map((item) => (
            <li key={item.name}>
              <figure className="bg-card border-border flex h-full flex-col rounded-2xl border p-6">
                <blockquote className="text-sm leading-relaxed">
                  &ldquo;{item.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-auto pt-4">
                  <p className="font-semibold">{item.name}</p>
                  <p className="text-muted-foreground text-xs">{item.detail}</p>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </Section>

      <section
        id="faq"
        aria-labelledby="faq-title"
        className="scroll-mt-16 py-12 sm:py-16"
      >
        <div className="mx-auto grid max-w-6xl gap-10 px-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <h2
              id="faq-title"
              className="text-3xl font-bold tracking-tight sm:text-4xl"
            >
              {faq.title}
            </h2>
            <p className="text-muted-foreground mt-4">
              {faq.contactLead}{" "}
              <a
                href={`mailto:${clientContact.email}`}
                className="text-brand-green underline underline-offset-4"
              >
                {clientContact.email}
              </a>
            </p>
          </div>
          <div className="divide-border border-border divide-y border-y">
            {faq.items.map((item) => (
              <details key={item.question} className="group py-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <ChevronDown
                    aria-hidden="true"
                    className="text-brand-green size-5 shrink-0 transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="text-muted-foreground mt-2 text-sm">
                  <FaqAnswer answer={item.answer} link={item.link} />
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {guides.length > 0 ? (
        <section
          aria-labelledby="guides-title"
          className="border-border border-t py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2
                id="guides-title"
                className="text-3xl font-bold tracking-tight sm:text-4xl"
              >
                {guidesSection.title}
              </h2>
              <Link
                href="/blog"
                className="text-brand-green font-semibold underline underline-offset-4"
              >
                {guidesSection.cta}
              </Link>
            </div>
            <ul className="mt-8 grid gap-8 md:grid-cols-3">
              {guides.map((guide) => (
                <li key={guide.slug}>
                  <Link
                    href={`/blog/${guide.slug}`}
                    className="font-heading text-brand-green text-lg font-semibold underline underline-offset-4"
                  >
                    {guide.title}
                  </Link>
                  <p className="text-muted-foreground mt-2 text-sm">
                    {guide.text}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="bg-brand-green">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-12 sm:py-16 md:flex-row md:items-center">
          <h2 className="max-w-md text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {finalCta.title}
          </h2>
          <Button
            asChild
            size="lg"
            className="bg-brand-amber text-foreground hover:bg-brand-amber/90 h-12 px-7 text-base"
          >
            <Link href={startHref}>{finalCta.cta}</Link>
          </Button>
        </div>
      </section>
    </>
  );
}

// An answer whose words include a link (the refund question names the refund policy).
function FaqAnswer({
  answer,
  link,
}: {
  answer: string;
  link?: { label: string; href: string };
}) {
  if (!link) return answer;
  const at = answer.indexOf(link.label);
  if (at < 0) return answer;
  return (
    <>
      {answer.slice(0, at)}
      <Link
        href={link.href}
        className="text-brand-green underline underline-offset-4"
      >
        {link.label}
      </Link>
      {answer.slice(at + link.label.length)}
    </>
  );
}
