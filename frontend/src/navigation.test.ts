import { describe, expect, it } from 'vitest';
import { destinations, initialDestination, quickActions } from './navigation';
describe('advisor navigation contract', () => {
  it('lands desktop on files and mobile on home', () => {
    expect(initialDestination(true)).toBe('/files');
    expect(initialDestination(false)).toBe('/home');
  });
  it('preserves the five destinations in approved order', () => {
    expect(destinations.map(item => item.path)).toEqual(['/home','/files','/customers','/map','/chat']);
  });
  it('keeps quick add limited to file, customer and task placeholders', () => {
    expect(quickActions.map(item => item.path)).toEqual(['/add/file','/add/customer','/add/task']);
  });
});
