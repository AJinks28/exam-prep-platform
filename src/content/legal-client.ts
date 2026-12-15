// The client's own policy documents (item 10 of the revision list, DEC-85), received as
// six Word files on 2026-12-15 and converted by a script: every paragraph, list, table
// and heading of each file, in the file's order, with nothing added, removed or reworded.
// GENERATED: to change a policy, change the client's document and convert it again, so
// that this file and the document the client approved stay the same text.
//
// These are the client's statements, not ours: they were not checked against what the
// platform does. DEC-85 lists the ones that do not match the product today.

import type { LegalBlock } from "@/content/legal";

export type ClientPolicy = {
  // The title as the client's document writes it.
  documentTitle: string;
  intro: string;
  introMore: string[];
  blocks: LegalBlock[];
};

export const clientPolicies: Record<
  | "terms"
  | "privacy"
  | "refund-policy"
  | "disclaimer"
  | "cookies"
  | "copyright",
  ClientPolicy
> = {
  terms: {
    documentTitle: "Terms and Conditions – PharmQuest",
    intro: "Effective Date: 1st December 2026",
    introMore: [
      "Welcome to PharmQuest. These Terms and Conditions govern your access to and use of https://pharmquest.in, including its educational content, features, subscriptions and other services.",
      "By registering, accessing or purchasing a subscription on PharmQuest, you acknowledge that you have read and agreed to these Terms and Conditions.",
      "If you do not agree with these terms, please discontinue using the platform.",
    ],
    blocks: [
      {
        heading: "1. About the Platform",
        content: [
          {
            p: "PharmQuest is an independent online educational platform designed primarily for pharmacy students and graduates preparing for GPAT and other relevant competitive examinations.",
          },
          {
            p: "The platform provides educational resources, including MCQs, explanations, practice tests, mock examinations, performance analysis and other learning materials.",
          },
        ],
      },
      {
        heading: "2. Eligibility",
        content: [
          {
            items: [
              "Users must be at least 18 years of age.",
              "Users must provide accurate and complete registration information.",
              "Users must maintain the confidentiality of their account credentials.",
              "Users must not create accounts using false identities or another person's information without authorization.",
            ],
          },
        ],
      },
      {
        heading: "3. Account Registration",
        content: [
          {
            p: "Users may be required to register before accessing certain platform features.",
          },
          {
            p: "During registration, users may be required to provide their name, email address, mobile number, college name, date of birth and other requested information.",
          },
          {
            p: "Users are responsible for ensuring that their information remains accurate and updated.",
          },
          {
            p: "PharmQuest reserves the right to restrict accounts containing false, misleading or fraudulent information.",
          },
        ],
      },
      {
        heading: "4. Free and Premium Access",
        content: [
          {
            p: "PharmQuest offers selected educational resources free of charge.",
          },
          {
            p: "Free access may include:",
          },
          {
            items: [
              "Selected chapters.",
              "Few previous-year question papers.",
              "Other resources specifically designated as free by PharmQuest.",
            ],
          },
          {
            p: "Additional educational content and platform features may be available through paid subscriptions.",
          },
          {
            p: "The availability and scope of free resources may change from time to time. However, any changes will not retrospectively reduce an already purchased subscription entitlement except where permitted by applicable law.",
          },
        ],
      },
      {
        heading: "5. Subscription Plans and Pricing",
        content: [
          {
            p: "The following subscription plans are offered:",
          },
          {
            rows: [
              ["Plan", "Subscription Fee"],
              ["Free Access", "₹0"],
              ["3 Months", "₹349"],
              ["6 Months", "₹549"],
              ["12 Months", "₹749"],
            ],
          },
          {
            p: "All prices are displayed in Indian Rupees (INR).",
          },
          {
            p: "Applicable taxes, if any, will be disclosed during checkout.",
          },
          {
            p: "The subscription period begins from the activation date communicated to the user following successful payment.",
          },
        ],
      },
      {
        heading: "6. Subscription Activation and Expiry",
        content: [
          {
            items: [
              "A subscription is activated after successful payment confirmation.",
              "Each subscription provides access for the selected duration.",
              "Access to premium features automatically expires at the end of the purchased subscription period.",
              "Users must purchase a new subscription to continue accessing premium features after expiry.",
              "Subscription renewal is manual.",
              "PharmQuest does not automatically renew subscriptions or automatically charge users for subsequent periods.",
            ],
          },
          {
            p: "A subscription cannot be transferred to another account unless expressly authorized by PharmQuest.",
          },
        ],
      },
      {
        heading: "7. Payment Terms",
        content: [
          {
            p: "Payments are processed through Razorpay or other payment providers officially adopted by PharmQuest.",
          },
          {
            p: "Users must ensure that the payment information provided during checkout is accurate.",
          },
          {
            p: "A subscription will generally be activated after successful payment confirmation.",
          },
          {
            p: "In the event of a payment deduction without successful subscription activation, users should contact founder@pharmquest.in with the relevant transaction reference.",
          },
        ],
      },
      {
        heading: "8. Account Security and Single-Device Login",
        content: [
          {
            p: "PharmQuest may implement single-device login restrictions to protect subscription access and prevent unauthorized account sharing.",
          },
          {
            p: "Users must not:",
          },
          {
            items: [
              "Share login credentials with other individuals.",
              "Allow multiple people to use one subscription.",
              "Attempt to bypass device restrictions.",
              "Access another user's account without permission.",
              "Use automated tools to access the platform.",
            ],
          },
          {
            p: "PharmQuest may temporarily restrict access where suspicious login activity or unauthorized account sharing is detected.",
          },
        ],
      },
      {
        heading: "9. Prohibited Activities",
        content: [
          {
            p: "Users shall not:",
          },
          {
            items: [
              "Copy, download, reproduce or redistribute proprietary MCQs and explanations without authorization.",
              "Sell, resell, publish or commercially exploit PharmQuest content.",
              "Share premium account credentials.",
              "Attempt to bypass security or access restrictions.",
              "Use bots, scripts, scraping tools or automated systems to extract content.",
              "Reverse engineer or interfere with platform functionality.",
              "Upload malicious software or attempt unauthorized access.",
              "Misuse the platform for fraudulent or unlawful activities.",
            ],
          },
          {
            p: "Violation of these conditions may result in account suspension or termination, subject to applicable law.",
          },
        ],
      },
      {
        heading: "10. Screenshot and Content Restrictions",
        content: [
          {
            p: "PharmQuest may implement technical restrictions to prevent screenshots, screen recording, copying or unauthorized extraction of educational materials.",
          },
          {
            p: "Users must not attempt to bypass such restrictions or distribute platform content through screenshots, recordings or other methods without authorization.",
          },
          {
            p: "These restrictions do not affect any rights that users may have under applicable law.",
          },
        ],
      },
      {
        heading: "11. Educational Content and Accuracy",
        content: [
          {
            p: "PharmQuest makes reasonable efforts to maintain the accuracy and relevance of its educational content.",
          },
          {
            p: "However, educational materials may contain errors, omissions or differences in interpretation.",
          },
          {
            p: "Users should consult standard textbooks, authoritative academic resources and official examination notifications where necessary.",
          },
          {
            p: "PharmQuest does not guarantee examination success, admission or any particular score.",
          },
        ],
      },
      {
        heading: "12. Intellectual Property",
        content: [
          {
            p: "All original content developed for PharmQuest, including its question bank, explanations, website design, branding, graphics, learning materials and proprietary databases, is protected under applicable intellectual property laws.",
          },
          {
            p: "Users receive a limited, personal, non-exclusive and non-transferable right to access subscribed educational materials for learning purposes.",
          },
          {
            p: "No ownership rights are transferred to users through a subscription.",
          },
        ],
      },
      {
        heading: "13. Third-Party Services",
        content: [
          {
            p: "Certain services, including payment processing, hosting, authentication and analytics, may be provided by third parties.",
          },
          {
            p: "Their respective terms and policies may apply when users access those services.",
          },
          {
            p: "PharmQuest is not responsible for disruptions caused by external service providers beyond its reasonable control.",
          },
        ],
      },
      {
        heading: "14. Service Availability",
        content: [
          {
            p: "PharmQuest aims to maintain uninterrupted access to the platform.",
          },
          {
            p: "However, temporary interruptions may occur due to maintenance, technical failures, server issues, cybersecurity incidents or circumstances beyond our reasonable control.",
          },
          {
            p: "We reserve the right to update, modify or discontinue particular features, subject to applicable legal obligations and existing subscription commitments.",
          },
        ],
      },
      {
        heading: "15. Suspension and Termination",
        content: [
          {
            p: "PharmQuest may suspend or terminate accounts in cases involving:",
          },
          {
            items: [
              "Fraudulent activity.",
              "Unauthorized account sharing.",
              "Intellectual property infringement.",
              "Security violations.",
              "Misuse of the platform.",
              "Material breaches of these Terms.",
            ],
          },
          {
            p: "where reasonably possible, users will be notified of the reason for suspension or termination.",
          },
          {
            p: "Termination does not eliminate any refund or other rights that users may have under applicable law.",
          },
        ],
      },
      {
        heading: "16. Refunds and Cancellations",
        content: [
          {
            p: "All refund and cancellation requests will be governed by the Refund and Cancellation Policy published on the website.",
          },
          {
            p: "Users are advised to review the policy before purchasing a subscription.",
          },
        ],
      },
      {
        heading: "17. Limitation of Liability",
        content: [
          {
            p: "To the extent permitted by applicable law, PharmQuest shall not be liable for indirect or consequential losses arising from the use or inability to use the platform.",
          },
          {
            p: "Nothing in these Terms excludes liability that cannot legally be excluded, including liability arising from fraud, wilful misconduct or applicable consumer protection obligations.",
          },
        ],
      },
      {
        heading: "18. Indemnification",
        content: [
          {
            p: "Users shall be responsible for losses arising from their unlawful activities, unauthorized use of the platform or infringement of third-party rights, to the extent permitted by applicable law.",
          },
        ],
      },
      {
        heading: "19. Changes to Terms",
        content: [
          {
            p: "PharmQuest reserves the right to modify these Terms and Conditions when necessary.",
          },
          {
            p: "Updated terms will be published on the website. Material changes will be communicated through appropriate channels where required.",
          },
        ],
      },
      {
        heading: "20. Governing Law and Jurisdiction",
        content: [
          {
            p: "These Terms shall be governed by the laws of India.",
          },
          {
            p: "Disputes shall be subject to the jurisdiction of competent courts in India, without limiting any statutory consumer remedies or jurisdictional rights available under applicable law.",
          },
        ],
      },
      {
        heading: "21. Contact Information",
        content: [
          {
            p: "For questions, complaints or assistance:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
  privacy: {
    documentTitle: "Privacy Policy – PharmQuest",
    intro: "Effective Date: 1st December 2026",
    introMore: [
      "This Privacy Policy explains how PharmQuest collects, uses, stores, processes and protects personal information when users access or use https://pharmquest.in.",
      "PharmQuest respects user privacy and is committed to handling personal information responsibly in accordance with applicable Indian laws.",
    ],
    blocks: [
      {
        heading: "1. About PharmQuest",
        content: [
          {
            p: "PharmQuest is an individually owned sole proprietorship operating an online educational platform for pharmacy students and graduates.",
          },
          {
            p: "Website: https://pharmquest.in Email: founder@pharmquest.in",
          },
        ],
      },
      {
        heading: "2. Information We Collect",
        content: [
          {
            p: "When users register, access or purchase services on PharmQuest, we may collect the following information:",
          },
          {
            sub: "A. Personal Information",
          },
          {
            items: [
              "Full name",
              "Email address",
              "Mobile number",
              "College or educational institution name",
              "Date of birth",
            ],
          },
          {
            sub: "B. Account and Technical Information",
          },
          {
            items: [
              "Login credentials and authentication information",
              "Device information",
              "Login activity and session information",
              "IP address and browser information, where collected",
              "Account activity and subscription status",
            ],
          },
          {
            sub: "C. Educational and Performance Information",
          },
          {
            items: [
              "Questions attempted",
              "Test scores",
              "Correct and incorrect answers",
              "Accuracy and performance records",
              "Learning and practice activity",
            ],
          },
          {
            sub: "D. Payment Information",
          },
          {
            p: "Payments are processed through third-party payment service providers, including Razorpay.",
          },
          {
            p: "We may receive transaction references, payment status, payment amount, order identifiers and other transaction-related information.",
          },
          {
            p: "PharmQuest does not intend to store complete card numbers, CVV numbers, UPI PINs or banking passwords.",
          },
        ],
      },
      {
        heading: "3. How We Use Your Information",
        content: [
          {
            p: "We may use collected information to:",
          },
          {
            items: [
              "Create and manage user accounts.",
              "Authenticate users and facilitate secure login.",
              "Provide free and premium educational services.",
              "Process subscriptions and payments.",
              "Activate and manage subscription periods.",
              "Monitor examination practice and performance.",
              "Maintain test history and learning progress.",
              "Prevent unauthorized account access and misuse.",
              "Enforce single-device login restrictions.",
              "Respond to queries, complaints and support requests.",
              "Communicate important service-related announcements.",
              "Improve website functionality and user experience.",
              "Comply with applicable legal and regulatory obligations.",
            ],
          },
          {
            p: "Marketing communications, where applicable, will be handled in accordance with applicable consent requirements.",
          },
        ],
      },
      {
        heading: "4. Free and Premium Users",
        content: [
          {
            p: "Certain educational resources, including selected chapters and few previous-year question papers, may be available without payment.",
          },
          {
            p: "Other features and resources may require a paid subscription.",
          },
          {
            p: "Personal information collected from free and premium users may be processed for account management, platform security and service delivery.",
          },
        ],
      },
      {
        heading: "5. Payment Processing",
        content: [
          {
            p: "Payments are facilitated through Razorpay or other payment providers that PharmQuest may officially adopt.",
          },
          {
            p: "Payment transactions are subject to the respective payment provider's terms and privacy policy.",
          },
          {
            p: "PharmQuest does not request or directly collect users' UPI PINs, banking passwords or card CVV through its support channels.",
          },
        ],
      },
      {
        heading: "6. Sharing of Information",
        content: [
          {
            p: "We do not sell personal information to third parties.",
          },
          {
            p: "Information may be shared with authorized service providers when necessary for:",
          },
          {
            items: [
              "Payment processing.",
              "Website hosting and infrastructure.",
              "Database management.",
              "Authentication and account security.",
              "Website analytics, where implemented.",
              "Technical maintenance.",
              "Legal compliance and regulatory requirements.",
            ],
          },
          {
            p: "Such service providers may process information only for legitimate purposes connected with their services and subject to applicable contractual and legal safeguards.",
          },
          {
            p: "We may also disclose information when required by law or a competent government authority.",
          },
        ],
      },
      {
        heading: "7. Cookies and Tracking Technologies",
        content: [
          {
            p: "PharmQuest may use cookies and similar technologies to:",
          },
          {
            items: [
              "Maintain login sessions.",
              "Remember user preferences.",
              "Improve website performance.",
              "Support security features.",
              "Understand website usage through analytics, if implemented.",
            ],
          },
          {
            p: "Further information is available in our Cookie Policy.",
          },
        ],
      },
      {
        heading: "8. Data Storage and Security",
        content: [
          {
            p: "We implement reasonable technical and organizational measures to protect user information against unauthorized access, disclosure, alteration, loss or misuse.",
          },
          {
            p: "However, no internet-based system can guarantee absolute security.",
          },
          {
            p: "Users are responsible for maintaining the confidentiality of their login credentials and avoiding unauthorized access to their accounts.",
          },
        ],
      },
      {
        heading: "9. Data Retention",
        content: [
          {
            p: "Personal information may be retained for as long as necessary to:",
          },
          {
            items: [
              "Maintain user accounts.",
              "Provide purchased services.",
              "Maintain academic performance history.",
              "Resolve disputes and complaints.",
              "Maintain financial and transaction records.",
              "Fulfil applicable legal and regulatory obligations.",
            ],
          },
          {
            p: "Where information is no longer required, it will be deleted or anonymized, subject to applicable retention requirements.",
          },
        ],
      },
      {
        heading: "10. User Rights",
        content: [
          {
            p: "Subject to applicable laws, users may request:",
          },
          {
            items: [
              "Access to information concerning their personal data.",
              "Correction of inaccurate or incomplete information.",
              "Deletion of personal data where legally permissible.",
              "Withdrawal of consent where processing is based on consent.",
              "Information regarding grievance redressal.",
              "Resolution of privacy-related complaints.",
            ],
          },
          {
            p: "Requests can be sent to founder@pharmquest.in",
          },
        ],
      },
      {
        heading: "11. Account Deletion",
        content: [
          {
            p: "Users may request account deletion by contacting our support email.",
          },
          {
            p: "Certain information may be retained where necessary for legal compliance, financial recordkeeping, fraud prevention or dispute resolution.",
          },
          {
            p: "Account deletion may result in the loss of access to subscriptions, test history and associated learning records, subject to applicable legal requirements.",
          },
        ],
      },
      {
        heading: "12. Children's Privacy",
        content: [
          {
            p: "PharmQuest is intended for individuals aged 18 years and above.",
          },
          {
            p: "We do not knowingly intend to collect personal information from individuals below 18 years of age.",
          },
          {
            p: "If we become aware that an account has been created by an individual below the permitted age, we may restrict or terminate that account in accordance with applicable law.",
          },
        ],
      },
      {
        heading: "13. Third-Party Websites",
        content: [
          {
            p: "Our website may contain links to third-party websites or services.",
          },
          {
            p: "PharmQuest is not responsible for the privacy practices, security or content of external websites.",
          },
          {
            p: "Users should review the relevant third-party privacy policies before using those services.",
          },
        ],
      },
      {
        heading: "14. Changes to This Privacy Policy",
        content: [
          {
            p: "We may update this Privacy Policy to reflect changes in our services, technologies or applicable laws.",
          },
          {
            p: "The revised policy will be published on our website with an updated effective date.",
          },
        ],
      },
      {
        heading: "15. Contact Information",
        content: [
          {
            p: "For privacy-related questions, requests or complaints:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
  "refund-policy": {
    documentTitle: "Refund and Cancellation Policy – PharmQuest",
    intro:
      "This Refund and Cancellation Policy applies to all paid subscriptions purchased through https://pharmquest.in.",
    introMore: [
      "Please review this policy carefully before completing a subscription purchase.",
    ],
    blocks: [
      {
        heading: "1. Subscription Plans",
        content: [
          {
            p: "PharmQuest offers the following subscription options:",
          },
          {
            rows: [
              ["Subscription", "Price"],
              ["Free Access", "₹0"],
              ["3 Months", "₹349"],
              ["6 Months", "₹549"],
              ["12 Months", "₹749"],
            ],
          },
          {
            p: "Free educational resources may be accessed without purchasing a subscription.",
          },
        ],
      },
      {
        heading: "2. Subscription Activation",
        content: [
          {
            p: "A paid subscription is activated after successful payment confirmation.",
          },
          {
            p: "The subscription period starts from the activation date communicated to the user.",
          },
          {
            p: "Users are responsible for selecting the correct subscription plan before making payment.",
          },
        ],
      },
      {
        heading: "3. General Refund Policy",
        content: [
          {
            p: "Since PharmQuest provides digital educational content and grants access to premium resources upon successful subscription activation, subscription fees are generally non-refundable once premium access has been activated.",
          },
          {
            p: "Users are encouraged to review the available plans, subscription duration and features before purchasing.",
          },
        ],
      },
      {
        heading: "4. Exceptions to the General Refund Policy",
        content: [
          {
            p: "Refunds may be considered in the following circumstances:",
          },
          {
            sub: "A. Duplicate Payment",
          },
          {
            p: "If a user is charged more than once for the same subscription due to a technical or payment processing error, the duplicate payment may be refunded after verification.",
          },
          {
            sub: "B. Payment Deducted but Subscription Not Activated",
          },
          {
            p: "If the payment amount has been deducted but the subscription has not been activated, the user should contact PharmQuest with the transaction reference.",
          },
          {
            p: "The transaction will be verified and an appropriate resolution, including activation or refund where applicable, will be provided.",
          },
          {
            sub: "C. Technical Failure",
          },
          {
            p: "If a verified technical issue attributable to PharmQuest prevents the user from accessing the purchased subscription and the issue cannot reasonably be resolved, an appropriate remedy may be provided.",
          },
        ],
      },
      {
        heading: "5. Non-Refundable Circumstances",
        content: [
          {
            p: "Subject to applicable law, refunds will generally not be provided for:",
          },
          {
            items: [
              "Change of mind after subscription activation.",
              "Failure to use the subscription.",
              "Failure to complete the purchased course or practice tests.",
              "Dissatisfaction arising solely from personal preferences.",
              "Forgetting login credentials.",
              "Expiry of the purchased subscription period.",
              "Account restrictions resulting from verified violations of platform policies.",
              "Unused subscription time.",
            ],
          },
        ],
      },
      {
        heading: "6. Subscription Cancellation",
        content: [
          {
            p: "PharmQuest subscriptions are manually renewed.",
          },
          {
            p: "There is no automatic recurring subscription renewal or automatic deduction for subsequent subscription periods.",
          },
          {
            p: "Users may discontinue using the platform at any time.",
          },
          {
            p: "However, discontinuing usage does not automatically entitle a user to a refund for an activated subscription.",
          },
        ],
      },
      {
        heading: "7. Subscription Expiry",
        content: [
          {
            p: "Access to premium features automatically ends upon expiry of the purchased subscription period.",
          },
          {
            p: "Users may purchase another subscription to regain premium access.",
          },
        ],
      },
      {
        heading: "8. Refund Request Procedure",
        content: [
          {
            p: "Users requesting a refund should contact:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "The request should contain:",
          },
          {
            items: [
              "Full name.",
              "Registered email address.",
              "Registered mobile number.",
              "Subscription plan purchased.",
              "Payment date.",
              "Transaction ID or payment reference.",
              "Reason for the refund request.",
            ],
          },
        ],
      },
      {
        heading: "9. Refund Verification and Processing",
        content: [
          {
            p: "All refund requests will be reviewed and verified.",
          },
          {
            p: "Where a refund is approved, the refund will ordinarily be processed through the original payment method or another legally permissible method.",
          },
          {
            p: "The time taken for the amount to reflect in the user's account may depend on the payment provider and banking institution.",
          },
        ],
      },
      {
        heading: "10. Fraudulent Transactions",
        content: [
          {
            p: "PharmQuest reserves the right to investigate suspected fraudulent transactions, unauthorized payment activity and misuse of the payment system.",
          },
        ],
      },
      {
        heading: "11. Consumer Rights",
        content: [
          {
            p: "Nothing in this policy shall restrict any consumer rights or statutory remedies available under applicable Indian laws.",
          },
        ],
      },
      {
        heading: "12. Contact Information",
        content: [
          {
            p: "For refund and cancellation-related queries:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
  disclaimer: {
    documentTitle: "Disclaimer – PharmQuest",
    intro:
      "The information and educational resources available on https://pharmquest.in are provided for general educational, academic and examination preparation purposes.",
    introMore: [
      "By accessing or using PharmQuest, users acknowledge and agree to the following disclaimers.",
    ],
    blocks: [
      {
        heading: "1. Independent Educational Platform",
        content: [
          {
            p: "PharmQuest is an independent educational platform.",
          },
          {
            p: "It is not affiliated with, endorsed by, sponsored by or officially associated with:",
          },
          {
            items: [
              "National Board of Examinations in Medical Sciences (NBEMS).",
              "Pharmacy Council of India (PCI).",
              "Any government ministry or department.",
              "Any university, examination authority or regulatory organization.",
            ],
          },
          {
            p: "References to GPAT and other examinations are made solely to identify the examinations for which educational preparation resources are provided.",
          },
        ],
      },
      {
        heading: "2. No Guarantee of Examination Results",
        content: [
          {
            p: "PharmQuest provides educational resources intended to assist students in their examination preparation.",
          },
          {
            p: "We do not guarantee:",
          },
          {
            items: [
              "Qualification in GPAT or any other examination.",
              "A particular examination score or rank.",
              "Admission to any university or institution.",
              "Selection for any academic programme.",
              "Success in any competitive examination.",
            ],
          },
          {
            p: "Individual results depend on several factors, including preparation, knowledge, examination difficulty and performance.",
          },
        ],
      },
      {
        heading: "3. Accuracy of Educational Content",
        content: [
          {
            p: "We make reasonable efforts to ensure that the questions, answers and explanations provided on the platform are accurate and relevant.",
          },
          {
            p: "However, errors, omissions, outdated information or differences in academic interpretation may occasionally occur.",
          },
          {
            p: "Users should refer to authoritative textbooks, academic publications, official notifications and other reliable educational resources wherever necessary.",
          },
        ],
      },
      {
        heading: "4. Previous-Year Question Papers",
        content: [
          {
            p: "PharmQuest may provide selected previous-year examination question papers for educational and practice purposes.",
          },
          {
            p: "The original question papers may belong to their respective examination authorities or copyright owners.",
          },
          {
            p: "PharmQuest does not claim official ownership or endorsement in relation to such third-party materials unless expressly established.",
          },
        ],
      },
      {
        heading: "5. Educational Content Is Not Official Examination Material",
        content: [
          {
            p: "Questions, mock tests, practice exercises and explanations available on PharmQuest are educational resources.",
          },
          {
            p: "Unless expressly identified and verified otherwise, they should not be interpreted as official examination questions or predictions of future examination papers.",
          },
        ],
      },
      {
        heading: "6. External Links and Third-Party Services",
        content: [
          {
            p: "The website may contain links to external websites, educational resources or third-party service providers.",
          },
          {
            p: "PharmQuest does not control and is not responsible for the content, accuracy, availability, privacy practices or policies of external websites.",
          },
        ],
      },
      {
        heading: "7. Technical Availability",
        content: [
          {
            p: "We aim to maintain the availability and proper functioning of PharmQuest.",
          },
          {
            p: "However, temporary interruptions may occur because of maintenance, technical problems, server outages, network failures or other circumstances beyond our reasonable control.",
          },
        ],
      },
      {
        heading: "8. No Professional or Medical Advice",
        content: [
          {
            p: "The pharmaceutical and scientific information available on PharmQuest is intended for educational purposes only.",
          },
          {
            p: "It should not be treated as medical advice, diagnosis, prescription or a substitute for professional healthcare consultation.",
          },
        ],
      },
      {
        heading: "9. Limitation of Responsibility",
        content: [
          {
            p: "To the extent permitted by applicable law, PharmQuest shall not be responsible for losses arising from reliance on educational information, examination outcomes or temporary service interruptions.",
          },
          {
            p: "Nothing in this disclaimer excludes liability that cannot legally be excluded under applicable law.",
          },
        ],
      },
      {
        heading: "10. Updates to This Disclaimer",
        content: [
          {
            p: "PharmQuest reserves the right to modify this Disclaimer when necessary.",
          },
          {
            p: "Updated versions will be published on the website.",
          },
        ],
      },
      {
        heading: "11. Contact Information",
        content: [
          {
            p: "For questions or concerns:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
  cookies: {
    documentTitle: "Cookie Policy – PharmQuest",
    intro:
      "This Cookie Policy explains how PharmQuest uses cookies and similar technologies when users visit https://pharmquest.in",
    introMore: [],
    blocks: [
      {
        heading: "1. What Are Cookies?",
        content: [
          {
            p: "Cookies are small text files stored on a user's device when visiting a website.",
          },
          {
            p: "They help websites remember user preferences, maintain login sessions, improve functionality and understand how visitors interact with the website.",
          },
        ],
      },
      {
        heading: "2. Why PharmQuest Uses Cookies",
        content: [
          {
            p: "PharmQuest may use cookies for the following purposes:",
          },
          {
            sub: "A. Essential Cookies",
          },
          {
            p: "These cookies are necessary for the proper functioning of the website.",
          },
          {
            p: "They may be used to:",
          },
          {
            items: [
              "Maintain secure login sessions.",
              "Authenticate registered users.",
              "Remember session information.",
              "Support account security.",
              "Enforce single-device login restrictions.",
              "Maintain essential website functionality.",
            ],
          },
          {
            sub: "B. Functional Cookies",
          },
          {
            p: "These cookies may remember user preferences and improve the overall learning experience.",
          },
          {
            sub: "C. Analytics Cookies",
          },
          {
            p: "If analytics tools are implemented, cookies may be used to understand:",
          },
          {
            items: [
              "Website traffic.",
              "Popular website pages.",
              "User navigation patterns.",
              "Platform performance.",
              "General visitor engagement.",
            ],
          },
          {
            sub: "D. Performance and Security Cookies",
          },
          {
            p: "These may help identify technical issues, detect suspicious activities and improve website performance.",
          },
        ],
      },
      {
        heading: "3. Third-Party Cookies",
        content: [
          {
            p: "PharmQuest may use third-party service providers for hosting, payment processing, analytics, authentication and other technical services.",
          },
          {
            p: "Depending on the services implemented, these providers may use their own cookies or similar technologies.",
          },
          {
            p: "Third-party providers operate under their respective privacy and cookie policies.",
          },
        ],
      },
      {
        heading: "4. Managing Cookies",
        content: [
          {
            p: "Users may manage or restrict cookies through their browser settings.",
          },
          {
            p: "Please note that disabling essential cookies may affect certain website features, including login functionality and account security.",
          },
          {
            p: "Where required by applicable law, PharmQuest will seek appropriate consent before using non-essential cookies.",
          },
        ],
      },
      {
        heading: "5. Cookie Consent",
        content: [
          {
            p: "Where applicable, users may be presented with a cookie consent mechanism allowing them to accept or reject non-essential cookies.",
          },
          {
            p: "Essential cookies necessary for website functionality may continue to operate.",
          },
        ],
      },
      {
        heading: "6. Changes to This Policy",
        content: [
          {
            p: "PharmQuest may revise this Cookie Policy to reflect changes in website technology, third-party services or applicable laws.",
          },
          {
            p: "Updated versions will be published on the website.",
          },
        ],
      },
      {
        heading: "7. Contact Information",
        content: [
          {
            p: "For questions regarding cookies or tracking technologies:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
  copyright: {
    documentTitle:
      "Copyright and Intellectual Property Rights Policy – PharmQuest",
    intro:
      "This Copyright and Intellectual Property Rights Policy establishes the ownership, permitted use and protection of intellectual property associated with PharmQuest.",
    introMore: [],
    blocks: [
      {
        heading: "1. Ownership of Intellectual Property",
        content: [
          {
            p: "PharmQuest respects intellectual property rights and expects all users to do the same.",
          },
          {
            p: "Subject to applicable third-party rights, PharmQuest or its respective content owners, authors and licensors retain ownership of intellectual property developed specifically for or lawfully licensed to the platform.",
          },
          {
            p: "This includes:",
          },
          {
            items: [
              "Original multiple-choice questions (MCQs).",
              "Original answers and detailed explanations.",
              "Question banks and curated databases.",
              "Mock tests and practice examinations.",
              "Subject-wise and topic-wise learning materials.",
              "Educational articles and blogs.",
              "Website design, layout and graphics.",
              "Logos, trademarks, brand names and visual identity.",
              "Software, platform features and proprietary systems.",
              "Marketing materials and promotional content.",
            ],
          },
        ],
      },
      {
        heading: "2. Ownership of Author-Created Content",
        content: [
          {
            p: "PharmQuest works with a team of authors and content contributors.",
          },
          {
            p: "All authors and contributors engaged in creating original educational content are expected to enter into appropriate written agreements governing ownership, assignment or licensing of their contributions.",
          },
          {
            p: "Unless otherwise agreed in writing, content specifically commissioned and legally assigned or licensed to PharmQuest may be used, reproduced, modified, published and commercially distributed by PharmQuest within the scope of the relevant agreement.",
          },
          {
            p: "Contributors must not submit content that unlawfully reproduces third-party copyrighted material.",
          },
        ],
      },
      {
        heading: "3. Permitted Use",
        content: [
          {
            p: "Users are granted a limited, personal, non-exclusive and non-transferable licence to access educational content for individual learning and examination preparation.",
          },
          {
            p: "Users may use the materials for their personal educational purposes through the platform.",
          },
        ],
      },
      {
        heading: "4. Prohibited Use",
        content: [
          {
            p: "Without prior written authorization, users must not:",
          },
          {
            items: [
              "Copy or reproduce PharmQuest MCQs and explanations.",
              "Download or extract the question bank.",
              "Distribute educational content through Telegram, WhatsApp, websites or other platforms.",
              "Sell or commercially exploit platform content.",
              "Repackage content into courses, books or question banks.",
              "Upload PharmQuest content to competing educational platforms.",
              "Use automated scraping or data extraction tools.",
              "Remove copyright notices, ownership information or watermarks.",
              "Record or distribute premium educational content.",
              "Create derivative commercial products using PharmQuest's proprietary materials.",
            ],
          },
          {
            p: "These restrictions apply to both free and premium proprietary content.",
          },
        ],
      },
      {
        heading: "5. Previous-Year Question Papers",
        content: [
          {
            p: "PharmQuest may provide selected previous-year question papers for educational and examination preparation purposes.",
          },
          {
            p: "The original examination papers may be owned by their respective examination authorities or other third-party copyright holders.",
          },
          {
            p: "Their availability on PharmQuest does not imply that PharmQuest owns the copyright in those original papers or that the relevant authorities endorse the platform.",
          },
          {
            p: "PharmQuest claims rights only over original materials it creates, including its independently developed explanations, annotations, formatting and other original contributions, subject to applicable law.",
          },
        ],
      },
      {
        heading: "6. Trademarks and Brand Identity",
        content: [
          {
            p: "The name PharmQuest, its logo, branding, graphics and associated visual identity are intended to distinguish the platform from other educational services.",
          },
          {
            p: "Users must not use, reproduce or imitate PharmQuest branding in a manner that creates confusion, suggests affiliation or implies endorsement without prior written permission.",
          },
        ],
      },
      {
        heading: "7. Copyright Infringement Complaints",
        content: [
          {
            p: "If any individual or organization believes that material available on PharmQuest infringes their intellectual property rights, they may submit a written complaint to:",
          },
          {
            p: "Email: founder@pharmquest.in",
          },
          {
            p: "The complaint should include:",
          },
          {
            items: [
              "Name and contact details of the complainant.",
              "Identification of the copyrighted work or intellectual property.",
              "Details and location of the allegedly infringing material.",
              "Evidence establishing ownership or authorization to act on behalf of the rights holder.",
              "An explanation of the alleged infringement.",
              "A declaration that the information provided is accurate.",
            ],
          },
          {
            p: "PharmQuest will review genuine complaints and may temporarily restrict, remove or modify disputed material where appropriate and legally justified.",
          },
        ],
      },
      {
        heading: "8. False or Misleading Claims",
        content: [
          {
            p: "Users must not submit false, fraudulent or misleading copyright complaints.",
          },
          {
            p: "PharmQuest reserves the right to take appropriate action against individuals who misuse the infringement reporting process.",
          },
        ],
      },
      {
        heading: "9. Legal Action",
        content: [
          {
            p: "Unauthorized reproduction, distribution, commercial exploitation or misuse of protected intellectual property may result in account suspension, legal notices or other appropriate legal remedies under applicable Indian law.",
          },
        ],
      },
      {
        heading: "10. Contact",
        content: [
          {
            p: "For intellectual property-related matters:",
          },
          {
            p: "Email: founder@pharmquest.in Website: https://pharmquest.in",
          },
        ],
      },
    ],
  },
};
