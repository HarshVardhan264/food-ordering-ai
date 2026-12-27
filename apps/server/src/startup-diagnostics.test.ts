import { describe, expect, it } from 'vitest';
import { startupDiagnostic } from './startup-diagnostics';

describe('startup diagnostics', () => {
  it('identifies the failed stage without logging error text or secrets', () => {
    const privateValue = 'mongodb+srv://user:private-password@private-host/';
    for (const stage of ['configuration', 'database connection', 'dataset seed', 'server initialization'] as const) {
      const output = startupDiagnostic(stage, new Error(privateValue));
      expect(output).not.toContain(privateValue);
      expect(output).not.toContain('private-password');
    }
  });
  it('distinguishes selection and authentication failures without copying error properties', () => {
    expect(startupDiagnostic('database connection', { name: 'MongoServerSelectionError', message: 'private' })).toContain('no server could be selected');
    expect(startupDiagnostic('database connection', { code: 18, message: 'private' })).toContain('authentication was rejected');
    expect(startupDiagnostic('database connection', { name: 'attacker-controlled' })).not.toContain('attacker-controlled');
  });
});

