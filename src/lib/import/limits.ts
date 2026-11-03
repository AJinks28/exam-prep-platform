// Section 13: the bulk upload accepts files up to 5 MB and 5,000 questions.
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 5000;

// A zip ("xlsx") file can claim to be small and inflate to gigabytes. The declared
// uncompressed size is checked from the zip's index before anything is inflated.
// 30 MB is six times the upload limit: ordinary spreadsheets compress 3 to 5 times.
export const MAX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 100;

// How many problems the preview lists (the rest are only counted).
export const MAX_LISTED_ISSUES = 200;

// A sheet is read into rows padded to its widest row, so one cell far to the right
// (column XFD is 16,384) would make every row that wide. Questions use 12 columns.
export const MAX_COLUMNS = 100;

// Blank lines or rows between questions are allowed, up to this many.
export const MAX_BLANK_ROWS = 5000;
