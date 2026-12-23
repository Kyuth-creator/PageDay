export const MIN_CARD_CHARACTERS = 220;
export const MAX_CARD_CHARACTERS = 380;
export const MIN_LAST_CARD_CHARACTERS = 120;

const SENTENCE_ENDING = /[.!?]["'”’»)\]}]*$/u;

function closeUnpunctuatedFragment(text: string): string {
  if (SENTENCE_ENDING.test(text)) return text;
  const closingMarks = text.match(/["'”’»)\]}]*$/u)?.[0] ?? '';
  return `${text.slice(0, text.length - closingMarks.length)}.${closingMarks}`;
}

function splitParagraphIntoSentences(paragraph: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  const segments = Array.from(segmenter.segment(paragraph), ({ segment }) =>
    segment.trim(),
  ).filter(Boolean);
  const sentences: string[] = [];
  let fragment = '';

  for (const segment of segments) {
    if (SENTENCE_ENDING.test(segment)) {
      sentences.push([fragment, segment].filter(Boolean).join(' '));
      fragment = '';
    } else {
      fragment = [fragment, segment].filter(Boolean).join(' ');
    }
  }

  if (fragment) {
    if (sentences.length > 0) {
      const lastSentence = sentences.length - 1;
      sentences[lastSentence] = closeUnpunctuatedFragment(
        `${sentences[lastSentence]} ${fragment}`,
      );
    } else {
      sentences.push(closeUnpunctuatedFragment(fragment));
    }
  }

  return sentences.length > 0 ? sentences : [paragraph];
}

type CardPiece = { text: string; startsParagraph: boolean };
type CardGroup = { text: string; startsParagraph: boolean };

function groupPiecesIntoCards(pieces: CardPiece[]): CardGroup[] {
  const cards: CardGroup[] = [];
  let currentPieces: CardPiece[] = [];
  let currentLength = 0;

  const flush = () => {
    if (currentPieces.length === 0) return;
    cards.push({
      startsParagraph: currentPieces[0].startsParagraph,
      text: currentPieces
        .map(({ text, startsParagraph }, index) =>
          index === 0 ? text : `${startsParagraph ? '\n\n' : ' '}${text}`,
        )
        .join(''),
    });
    currentPieces = [];
    currentLength = 0;
  };

  for (const piece of pieces) {
    const separatorLength = currentPieces.length === 0
      ? 0
      : piece.startsParagraph ? 2 : 1;
    const combinedLength = currentLength + separatorLength + piece.text.length;

    if (currentPieces.length > 0 && combinedLength > MAX_CARD_CHARACTERS) {
      flush();
    }

    currentPieces.push(piece);
    currentLength +=
      (currentPieces.length > 1 ? (piece.startsParagraph ? 2 : 1) : 0) +
      piece.text.length;

    if (currentLength >= MIN_CARD_CHARACTERS) {
      flush();
    }
  }

  flush();
  return cards;
}

export function groupSentencesIntoCards(text: string): string[] {
  const paragraphs = text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.replace(/\s+/gu, ' ').trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return [''];

  const pieces = paragraphs.flatMap((paragraph) => {
    if (paragraph.length <= MAX_CARD_CHARACTERS) {
      return [{ text: paragraph, startsParagraph: true }];
    }
    return splitParagraphIntoSentences(paragraph).map((sentence, index) => ({
      text: sentence,
      startsParagraph: index === 0,
    }));
  });
  const cards = groupPiecesIntoCards(pieces);

  if (cards.length === 1) return cards.map(({ text: card }) => card);

  const lastCard = cards.at(-1);
  const previousCard = cards.at(-2);
  if (
    lastCard &&
    previousCard &&
    lastCard.text.length < MIN_LAST_CARD_CHARACTERS
  ) {
    cards.splice(-2, 2, {
      startsParagraph: previousCard.startsParagraph,
      text: `${previousCard.text}${lastCard.startsParagraph ? '\n\n' : ' '}${lastCard.text}`,
    });
  }

  return cards.map(({ text: card }) => card);
}
