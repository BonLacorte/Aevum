import { createServer, type Server } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import * as oidc from 'openid-client';

/** A real HTTP token/JWKS boundary with test signing keys; never part of app code. */
export async function testProvider() {
  const keys = await generateKeyPair('RS256');
  const wrongKeys = await generateKeyPair('RS256');
  const jwk = {
    ...(await exportJWK(keys.publicKey)),
    kid: 'test',
    alg: 'RS256',
    use: 'sig',
  };
  const codes = new Map<
    string,
    {
      nonce: string;
      challenge: string;
      claims: Record<string, unknown>;
      fault?: string;
    }
  >();
  const server: Server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/jwks') {
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (req.url !== '/token') {
      res.writeHead(404).end('{}');
      return;
    }
    let body = '';
    for await (const chunk of req) body += String(chunk);
    const parameters = new URLSearchParams(body);
    const code = parameters.get('code') ?? '';
    const flow = codes.get(code);
    codes.delete(code);
    if (flow?.fault === 'unavailable') {
      res
        .writeHead(503)
        .end(JSON.stringify({ error: 'temporarily_unavailable' }));
      return;
    }
    if (
      !flow ||
      createHash('sha256')
        .update(parameters.get('code_verifier') ?? '')
        .digest('base64url') !== flow.challenge ||
      flow.fault === 'pkce'
    ) {
      res.writeHead(400).end(JSON.stringify({ error: 'invalid_grant' }));
      return;
    }
    const jwt = await new SignJWT({
      sub: 'test-subject',
      email: 'person@example.test',
      email_verified: true,
      ...flow.claims,
      nonce: flow.fault === 'nonce' ? 'wrong' : flow.nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(flow.fault === 'issuer' ? 'https://wrong.test' : issuer)
      .setAudience(flow.fault === 'audience' ? 'wrong-client' : 'test-client')
      .setIssuedAt()
      .setExpirationTime(flow.fault === 'expiry' ? '-1h' : '5m')
      .sign(
        flow.fault === 'signature' ? wrongKeys.privateKey : keys.privateKey,
      );
    res.end(
      JSON.stringify({
        access_token: 'test-access-not-persisted',
        token_type: 'Bearer',
        expires_in: 300,
        id_token: jwt,
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing provider port');
  const issuer = `http://127.0.0.1:${address.port}`;
  const configuration = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ['code'],
      id_token_signing_alg_values_supported: ['RS256'],
    },
    'test-client',
    'test-secret',
  );
  oidc.allowInsecureRequests(configuration);
  oidc.enableNonRepudiationChecks(configuration);
  return {
    configuration,
    authorize(
      location: string,
      claims: Record<string, unknown> = {},
      fault?: string,
    ) {
      const url = new URL(location);
      const code = randomUUID();
      codes.set(code, {
        nonce: url.searchParams.get('nonce')!,
        challenge: url.searchParams.get('code_challenge')!,
        claims,
        fault,
      });
      return `/api/v1/auth/google/callback?code=${code}&state=${url.searchParams.get('state')}`;
    },
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
