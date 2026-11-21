// The states and union territories of India, for the State field of the register form
// (DEC-72). A fixed list, spelled one way, so the admin's later download and filters
// group students correctly. The register action refuses any other value.

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export const INDIAN_UNION_TERRITORIES = [
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

// Every choice for the select, in the order shown: states, then union territories
// (each group alphabetical), so a student finds their own quickly.
export const INDIAN_STATES_AND_UTS = [
  ...INDIAN_STATES,
  ...INDIAN_UNION_TERRITORIES,
] as const;

export type IndianState = (typeof INDIAN_STATES_AND_UTS)[number];
