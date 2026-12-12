// Accounts can be switched off at build time (VITE_COMPASS_ACCOUNTS=off) while
// the auth project is paused: the planner and My plans keep working, account
// entry points are hidden and the browser makes no auth requests.
export const ACCOUNTS_ENABLED = import.meta.env.VITE_COMPASS_ACCOUNTS !== 'off';
