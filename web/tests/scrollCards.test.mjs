import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CARD_CHARACTERS,
  MIN_CARD_CHARACTERS,
  MIN_LAST_CARD_CHARACTERS,
  groupSentencesIntoCards,
} from '../src/features/book/scrollCards.ts';

function sentenceOfLength(length, ending = '.') {
  return `Word ${'x'.repeat(length - 15)} sentence${ending}`;
}

test('keeps a paragraph intact when it fits within the card maximum', () => {
  const sentences = [
    sentenceOfLength(110),
    sentenceOfLength(110),
    sentenceOfLength(130, '!'),
  ];

  const paragraph = sentences.join(' ');
  assert.deepEqual(groupSentencesIntoCards(paragraph), [paragraph]);
  assert.ok(paragraph.length >= MIN_CARD_CHARACTERS);
});

test('does not add a sentence that would exceed the soft maximum', () => {
  const first = sentenceOfLength(200);
  const second = sentenceOfLength(250, '?');

  assert.deepEqual(groupSentencesIntoCards(`${first} ${second}`), [first, second]);
  assert.ok(first.length < MIN_CARD_CHARACTERS);
  assert.ok(first.length + second.length + 1 > MAX_CARD_CHARACTERS);
});

test('merges a short final card into the previous card', () => {
  const first = sentenceOfLength(110);
  const second = sentenceOfLength(110);
  const shortLast = sentenceOfLength(MIN_LAST_CARD_CHARACTERS - 1);

  assert.deepEqual(groupSentencesIntoCards(`${first} ${second} ${shortLast}`), [
    `${first} ${second} ${shortLast}`,
  ]);
});

test('keeps a page shorter than the minimum in one card', () => {
  const shortPage = 'A short page. Only two sentences!';
  assert.deepEqual(groupSentencesIntoCards(shortPage), [shortPage]);
});

test('keeps one long sentence intact in its own card', () => {
  const longSentence = `${'x'.repeat(MAX_CARD_CHARACTERS + 50)}.`;
  assert.deepEqual(groupSentencesIntoCards(longSentence), [longSentence]);
});

test('attaches unpunctuated headings to the following sentence', () => {
  const heading = 'Chapter 3';
  const nextSentence = 'The story continues here.';

  assert.deepEqual(groupSentencesIntoCards(`${heading}\n${nextSentence}`), [
    `${heading} ${nextSentence}`,
  ]);
});

test('keeps sentence-ending quotes and brackets attached to their sentence', () => {
  const text = 'She said “keep reading!” [The note ended here.]';
  assert.deepEqual(groupSentencesIntoCards(text), [text]);
});

test('keeps a short dialogue paragraph separate from the paragraph before it', () => {
  const narrative = 'The room fell silent as the door slowly opened.';
  const dialogue = '“Who’s there?”';

  assert.deepEqual(groupSentencesIntoCards(`${narrative}\n\n${dialogue}`), [
    `${narrative}\n\n${dialogue}`,
  ]);
});

test('preserves punctuation in a whole paragraph', () => {
  assert.deepEqual(groupSentencesIntoCards('A complete sentence. 42'), [
    'A complete sentence. 42',
  ]);
});

test('preserves an unpunctuated short paragraph', () => {
  assert.deepEqual(groupSentencesIntoCards('A page ending mid-thought'), [
    'A page ending mid-thought',
  ]);
});
