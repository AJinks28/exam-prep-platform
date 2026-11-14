import { reviewNotice, type LegalPageContent } from "@/content/legal";

// One static page (section 14, DEC-67): the heading, the visible template-text notice
// and the blocks of text. role="note", not "alert": Next adds its own route announcer
// with role="alert" and that must stay the only one.
export function LegalPage({ page }: { page: LegalPageContent }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
      <p
        role="note"
        className="bg-muted/60 mt-6 rounded-lg border px-4 py-3 text-sm"
      >
        {reviewNotice}
      </p>
      <p className="text-muted-foreground mt-6">{page.intro}</p>
      {page.blocks.map((block) => (
        <section key={block.heading} className="mt-10">
          <h2 className="text-xl font-semibold">{block.heading}</h2>
          {block.paragraphs?.map((text) => (
            <p key={text} className="mt-3 break-words">
              {text}
            </p>
          ))}
          {block.items ? (
            <ul className="mt-3 list-disc space-y-2 pl-6">
              {block.items.map((item) => (
                <li key={item} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          ) : null}
          {block.details ? (
            <dl className="mt-3 space-y-2">
              {block.details.map((detail) => (
                <div key={detail.label} className="flex flex-wrap gap-x-3">
                  <dt className="w-20 font-medium">{detail.label}</dt>
                  <dd className="min-w-0 break-words">{detail.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      ))}
    </article>
  );
}
