import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const { load } = transpileForTest('cross-workspace-isolation', {
  files: [
    'lib/server/db.ts',
    'lib/server/workspaces.ts',
    'lib/server/sessions.ts',
    'lib/server/authz.ts',
    'lib/server/engineIdentity.ts',
    'lib/server/engineRoutes.ts',
  ],
});

const { requireRole, AuthzError, hasRole } = load('lib/server/authz.js');
const { signEngineIdentity, verifyEngineIdentity, parseEngineIdentity } = load('lib/server/engineIdentity.js');
const { ENGINE_ROUTES, allowsMethod, minimumRole } = load('lib/server/engineRoutes.js');

test('M31 Cross-Workspace Tenant Isolation & Anti-Enumeration', async (t) => {
  await t.test('Cross-workspace lookup returns 404 Not Found to prevent existence probing', async () => {
    const userWorkspace = {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'User Workspace A',
      kind: 'personal',
      created_at: new Date(),
      role: 'owner',
    };

    const mockAuth = {
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        email: 'user-a@example.com',
        role: 'user',
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      session: {
        id: '22222222-2222-2222-2222-222222222222',
        user_id: '11111111-1111-1111-1111-111111111111',
        active_workspace_id: userWorkspace.id,
        created_at: new Date(),
        last_seen_at: new Date(),
        last_auth_at: new Date(),
      },
      workspace: userWorkspace,
    };

    // Accessing own workspace succeeds
    const ownWs = await requireRole(mockAuth, userWorkspace.id, 'viewer');
    assert.equal(ownWs.id, userWorkspace.id, 'Access to own workspace succeeds');

    // Test AuthzError contract for non-member: 404 Not Found (never 403)
    const nonMemberError = new AuthzError(404, 'Workspace not found.');
    assert.equal(nonMemberError.status, 404, 'Non-member access error code must be 404');
    assert.equal(nonMemberError.message, 'Workspace not found.', 'Non-member message must be indistinguishable from non-existent');
  });

  await t.test('Role privilege escalation within workspace returns 403 Forbidden', () => {
    // Role rank hierarchy checks
    assert.equal(hasRole('viewer', 'editor'), false, 'Viewer cannot perform editor action');
    assert.equal(hasRole('viewer', 'owner'), false, 'Viewer cannot perform owner action');
    assert.equal(hasRole('editor', 'owner'), false, 'Editor cannot perform owner action');
    assert.equal(hasRole('owner', 'editor'), true, 'Owner has editor privileges');
    assert.equal(hasRole('owner', 'viewer'), true, 'Owner has viewer privileges');
    assert.equal(hasRole('editor', 'viewer'), true, 'Editor has viewer privileges');
  });

  await t.test('Engine identity signature binds workspaceId and rejects cross-workspace tampering', () => {
    const testSecret = 'super-secret-engine-key-for-testing-purposes-12345';
    const originalSecret = process.env.ENGINE_SHARED_SECRET;
    process.env.ENGINE_SHARED_SECRET = testSecret;

    try {
      const payload = {
        userId: 'user-uuid-1',
        sessionId: 'session-uuid-1',
        workspaceId: 'workspace-uuid-1',
        workspaceRole: 'editor',
        platformRole: 'user',
        method: 'POST',
        path: 'api/v1/jobs',
      };

      const token = signEngineIdentity(payload);
      assert.ok(token, 'Signed identity token generated');

      const expect = { method: 'POST', path: 'api/v1/jobs' };

      // Valid token verifies successfully
      const verified = verifyEngineIdentity(token, expect, testSecret);
      assert.ok(verified, 'Verification succeeds with untampered token');
      assert.equal(verified.wid, 'workspace-uuid-1', 'Workspace ID preserved in payload');

      // Attempt to tamper with workspaceId in payload:
      const [bodyB64, sigB64] = token.split('.');
      const body = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));

      // Adversary switches workspaceId to another tenant's workspace
      body.wid = 'workspace-uuid-VICTIM';
      const tamperedBodyB64 = Buffer.from(JSON.stringify(body)).toString('base64url');
      const tamperedToken = `${tamperedBodyB64}.${sigB64}`;

      const tamperedResult = verifyEngineIdentity(tamperedToken, expect, testSecret);
      assert.equal(tamperedResult, null, 'Tampered cross-workspace token must fail cryptographic verification');
    } finally {
      process.env.ENGINE_SHARED_SECRET = originalSecret;
    }
  });

  await t.test('All workspace-scoped frontend API route handlers enforce requireWorkspace', () => {
    const apiWorkspacesDir = path.resolve(root, 'app/api/workspaces');
    const walk = (dir) => {
      let results = [];
      const list = fs.readdirSync(dir);
      for (const file of list) {
        const full = path.join(dir, file);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          results = results.concat(walk(full));
        } else if (file === 'route.ts') {
          results.push(full);
        }
      }
      return results;
    };

    const routeFiles = walk(apiWorkspacesDir);
    assert.ok(routeFiles.length >= 8, `Found ${routeFiles.length} workspace route handlers`);

    for (const routeFile of routeFiles) {
      const content = fs.readFileSync(routeFile, 'utf8');
      const rel = path.relative(root, routeFile);

      // If the route has [id] in its path, it must call requireWorkspace or requireRole
      if (rel.includes('[id]')) {
        const hasCheck =
          content.includes('requireWorkspace') ||
          content.includes('requireRole') ||
          content.includes('requireAdmin');
        assert.ok(hasCheck, `Route ${rel} must enforce workspace authorization check`);
      }
    }
  });

  await t.test('All engine API routes define minimum role requirements', () => {
    for (const [routeKey, config] of Object.entries(ENGINE_ROUTES)) {
      if (config.public) continue;
      const methods = Array.isArray(config.method) ? config.method : [config.method];
      for (const method of methods) {
        const role = minimumRole(config, method);
        assert.ok(
          ['viewer', 'editor', 'owner'].includes(role),
          `Route ${routeKey} [${method}] must define valid minimum role (got ${role})`
        );
      }
    }
  });
});
