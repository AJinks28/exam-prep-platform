// The sign-up data the register action hands to Supabase Auth. The signup trigger
// (handle_new_user, migrations 2, 3 and 17) reads these exact keys out of the user's
// metadata and copies them into profiles: a key spelled differently here stores nothing,
// and nothing would say so. signup-data.test.ts checks every key against the trigger's SQL.

export type SignUpInput = {
  fullName: string;
  mobile: string;
  collegeName: string;
  city: string;
  state: string;
  referralCode?: string;
};

export function signUpData(input: SignUpInput) {
  return {
    full_name: input.fullName,
    mobile: input.mobile,
    college_name: input.collegeName,
    city: input.city,
    state: input.state,
    referral_code: input.referralCode ?? "",
  };
}
