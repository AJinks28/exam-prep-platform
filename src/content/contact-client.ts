// The client's contact details (the owner, on a call with the client, 2026-12-16,
// DEC-87): an email address and their Instagram page. No phone number, address or hours
// for now. The Instagram address is the page's own, without the tracking part of the
// link that was sent.

export const clientContact = {
  email: "founder@pharmquest.in",
  instagram: {
    handle: "@pharmquest_india",
    href: "https://www.instagram.com/pharmquest_india",
  },
} as const;
