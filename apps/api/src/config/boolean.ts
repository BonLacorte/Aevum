/** Only explicit booleans are accepted; a typo must not enable a worker. */
export function booleanSetting(
  source: NodeJS.ProcessEnv,
  name: string,
  fallback: boolean,
) {
  const value = source[name];
  if (value === undefined) return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid ${name}.`);
}
