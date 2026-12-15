import {
  reviewNotice,
  type LegalNode,
  type LegalPageContent,
} from "@/content/legal";

// One piece of a client's document (DEC-85), as plain text: a paragraph, a sub-heading,
// a list or a table whose first row is its header.
function Node({ node }: { node: LegalNode }) {
  if ("p" in node) return <p className="mt-3 break-words">{node.p}</p>;
  if ("sub" in node) {
    return <h3 className="mt-5 font-semibold break-words">{node.sub}</h3>;
  }
  if ("items" in node) {
    return (
      <ul className="mt-3 list-disc space-y-2 pl-6">
        {node.items.map((item, index) => (
          <li key={index} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    );
  }
  const [header, ...rows] = node.rows;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full max-w-md border-collapse text-left text-sm">
        <thead>
          <tr>
            {header.map((cell, index) => (
              <th key={index} scope="col" className="border px-3 py-2">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} className="border px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// One static page (section 14, DEC-67): the heading, the blocks of text and, on a page
// that is still template text, the visible notice that says so. A page in the client's
// own words (DEC-85) has no notice. role="note", not "alert": Next adds its own route
// announcer with role="alert" and that must stay the only one.
export function LegalPage({ page }: { page: LegalPageContent }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
      {page.clientText ? null : (
        <p
          role="note"
          className="bg-muted/60 mt-6 rounded-lg border px-4 py-3 text-sm"
        >
          {reviewNotice}
        </p>
      )}
      <p className="text-muted-foreground mt-6 break-words">{page.intro}</p>
      {page.introMore?.map((text, index) => (
        <p key={index} className="text-muted-foreground mt-3 break-words">
          {text}
        </p>
      ))}
      {page.blocks.map((block) => (
        <section key={block.heading} className="mt-10">
          <h2 className="text-xl font-semibold">{block.heading}</h2>
          {block.content?.map((node, index) => (
            <Node key={index} node={node} />
          ))}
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
                  <dd className="min-w-0 break-words">
                    {detail.href ? (
                      <a
                        href={detail.href}
                        className="underline underline-offset-4"
                        {...(detail.href.startsWith("http")
                          ? { target: "_blank", rel: "noopener noreferrer" }
                          : {})}
                      >
                        {detail.value}
                      </a>
                    ) : (
                      detail.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      ))}
    </article>
  );
}
