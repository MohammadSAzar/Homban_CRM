import { describe, expect, it } from 'vitest';
import { availableActions, destinations, initialDestination, quickActions } from './navigation';
describe('advisor navigation contract', () => {
  it('lands desktop on files and mobile on home', () => {
    expect(initialDestination(true)).toBe('/files');
    expect(initialDestination(false)).toBe('/home');
  });
  it('preserves the five destinations in approved order', () => {
    expect(destinations.map(item => item.path)).toEqual(['/home','/files','/customers','/map','/chat']);
  });
  it('enables the canonical file form only for property roles', () => {
    expect(quickActions.map(item => item.path)).toEqual(['/files/new','/add/customer','/add/task']);
    for (const role of ['consultant', 'agency_manager', 'range_manager']) expect(availableActions(role)).toEqual(quickActions);
    for (const role of ['secretary', 'admin']) expect(availableActions(role)).toEqual(quickActions.slice(1));
  });
});
