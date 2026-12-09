import "server-only";

export type AccountAuthFlags = { password: boolean; google: boolean; microsoft: boolean };

const on = (v: string | undefined) => v?.trim().toLowerCase() === "true" || v?.trim() === "1";
const notOff = (v: string | undefined) => !(v?.trim().toLowerCase() === "false" || v?.trim() === "0");

/** Server env flags (never NEXT_PUBLIC_). Read at call time. Password defaults ON (set "false" as an emergency off switch); OAuth defaults off. Pass to the client as props. */
export function getAccountAuthFlags(env: NodeJS.ProcessEnv = process.env): AccountAuthFlags {
  return {
    password: notOff(env.ACCOUNT_AUTH_PASSWORD_ENABLED),
    google: on(env.ACCOUNT_AUTH_GOOGLE_ENABLED),
    microsoft: on(env.ACCOUNT_AUTH_MICROSOFT_ENABLED),
  };
}
