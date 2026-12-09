import "server-only";

export type AccountAuthFlags = { password: boolean; google: boolean; microsoft: boolean };

const on = (v: string | undefined) => v?.trim().toLowerCase() === "true" || v?.trim() === "1";

/** Server env flags (never NEXT_PUBLIC_). Read at call time; default off. Pass to the client as props. */
export function getAccountAuthFlags(env: NodeJS.ProcessEnv = process.env): AccountAuthFlags {
  return {
    password: on(env.ACCOUNT_AUTH_PASSWORD_ENABLED),
    google: on(env.ACCOUNT_AUTH_GOOGLE_ENABLED),
    microsoft: on(env.ACCOUNT_AUTH_MICROSOFT_ENABLED),
  };
}
