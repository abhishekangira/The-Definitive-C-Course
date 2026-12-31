import { expect, it } from 'vitest';
import { splitWords } from './args';

it('splits on whitespace and treats quotes as ordinary characters', () => {
  expect(splitWords('  3\t"two words"  ')).toEqual(['3', '"two', 'words"']);
  expect(splitWords(' \t\n ')).toEqual([]);
});
