import { describe, expect, it } from 'vitest';
import { clozeGroups, clozeToPlain, hasCloze, parseCloze } from './cloze.ts';

describe('parseCloze', () => {
  it('splits text and a single blank', () => {
    expect(parseCloze('She has a {{c1::mean streak}} at times.')).toEqual([
      { type: 'text', text: 'She has a ' },
      { type: 'blank', group: 1, answer: 'mean streak' },
      { type: 'text', text: ' at times.' },
    ]);
  });

  it('supports several groups and inline hints', () => {
    const segments = parseCloze('a man {{c2::of}} {{c1::medium build::height/size}}');
    expect(segments).toEqual([
      { type: 'text', text: 'a man ' },
      { type: 'blank', group: 2, answer: 'of' },
      { type: 'text', text: ' ' },
      { type: 'blank', group: 1, answer: 'medium build', hint: 'height/size' },
    ]);
    expect(clozeGroups(segments).map((g) => g.group)).toEqual([1, 2]);
  });

  it('treats a repeated group as one blank group', () => {
    const groups = clozeGroups(parseCloze('{{c1::rule}} by {{c1::rule::r...}}'));
    expect(groups).toEqual([{ group: 1, answer: 'rule', hint: 'r...' }]);
  });

  it('uses the card hint for c1 only when there is no inline hint', () => {
    expect(clozeGroups(parseCloze('{{c1::x}} {{c2::y}}'), 'hint')).toEqual([
      { group: 1, answer: 'x', hint: 'hint' },
      { group: 2, answer: 'y', hint: undefined },
    ]);
  });

  it('leaves malformed markers as text', () => {
    expect(parseCloze('no {{c1:broken}} here')).toEqual([{ type: 'text', text: 'no {{c1:broken}} here' }]);
    expect(hasCloze('no {{c1:broken}} here')).toBe(false);
  });
});

describe('clozeToPlain', () => {
  it('fills every blank', () => {
    expect(clozeToPlain('a man {{c2::of}} {{c1::medium build::hint}}.')).toBe('a man of medium build.');
  });
});
