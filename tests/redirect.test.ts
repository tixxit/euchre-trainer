import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('infra/functions/redirect.js', 'utf8').replace('__PRIMARY_HOST__', 'main.example');
const handler = new Function(`${source}; return handler;`)() as (event: { request: object }) => unknown;

/** A viewer request as CloudFront passes it to the function. */
function request(host: string, uri = '/', querystring: object = {}): object {
  return { method: 'GET', uri, querystring, headers: { host: { value: host } } };
}

/** The response that sends a visitor to `location`. */
function movedTo(location: string): object {
  return {
    statusCode: 301,
    statusDescription: 'Moved Permanently',
    headers: { location: { value: location }, 'cache-control': { value: 'public, max-age=86400' } },
  };
}

describe('the hostname redirect', () => {
  it('leaves requests for the primary hostname alone', () => {
    const r = request('Main.Example', '/sw.js');
    expect(handler({ request: r })).toBe(r);
  });

  it('sends other hostnames to the same path', () => {
    expect(handler({ request: request('old.example', '/icon.svg') })).toEqual(movedTo('https://main.example/icon.svg'));
  });

  it('keeps the query string, with repeated, empty and encoded values', () => {
    const query = { a: { value: '1', multiValue: [{ value: '1' }, { value: '2' }] }, b: { value: '' }, c: { value: 'x%20y' } };
    expect(handler({ request: request('old.example', '/', query) })).toEqual(movedTo('https://main.example/?a=1&a=2&b&c=x%20y'));
  });
});
