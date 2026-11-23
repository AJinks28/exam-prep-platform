import { Fragment } from "react";
import { parseBody, type Inline } from "@/lib/blog/body";

// Turns the parsed body of a post (DEC-78) into elements. Every piece of text is a React
// text node, so it is escaped; no link, image or raw HTML is ever produced from it.

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((part, index) =>
    part.bold ? (
      <strong key={index} className="font-semibold">
        {part.text}
      </strong>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

export function BlogBody({ body }: { body: string }) {
  return (
    <div>
      {parseBody(body).map((block, index) => {
        switch (block.type) {
          case "heading":
            return block.level === 2 ? (
              <h2
                key={index}
                className="mt-10 text-2xl font-semibold tracking-tight break-words"
              >
                {block.text}
              </h2>
            ) : (
              <h3
                key={index}
                className="mt-8 text-xl font-semibold break-words"
              >
                {block.text}
              </h3>
            );
          case "paragraph":
            return (
              <p key={index} className="mt-4 leading-7 break-words">
                <Inlines parts={block.inlines} />
              </p>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List
                key={index}
                className={
                  block.ordered
                    ? "mt-4 list-decimal space-y-2 pl-6"
                    : "mt-4 list-disc space-y-2 pl-6"
                }
              >
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="leading-7 break-words">
                    <Inlines parts={item} />
                  </li>
                ))}
              </List>
            );
          }
          case "table":
            // A wide table scrolls inside its own box instead of widening the page; the box
            // is focusable so a keyboard user can scroll it.
            return (
              <div
                key={index}
                role="region"
                aria-label="Table"
                tabIndex={0}
                className="mt-6 overflow-x-auto rounded-lg border"
              >
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/60">
                    <tr>
                      {block.header.map((cell, cellIndex) => (
                        <th
                          key={cellIndex}
                          scope="col"
                          className="px-3 py-2 align-top font-semibold break-words"
                        >
                          <Inlines parts={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="border-t">
                        {row.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className="px-3 py-2 align-top break-words"
                          >
                            <Inlines parts={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
