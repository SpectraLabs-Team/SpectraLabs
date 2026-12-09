import type { QuizQuestion } from './progress';
import type { Lesson } from './types';

function cleanMarkup(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\\\(([^)]+)\\\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text: string, maxLen = 140): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function rotateOptions(
  correct: string,
  distractors: string[],
  seed: number
): { options: string[]; correctIndex: number } {
  const unique = Array.from(new Set([correct, ...distractors.filter((d) => d && d !== correct)])).slice(0, 3);
  while (unique.length < 3) {
    unique.push(
      unique.length === 1
        ? 'None of the above — this concept is not part of this lesson.'
        : 'Only applies to overnight settlement auctions.'
    );
  }
  const offset = seed % unique.length;
  const rotated = unique.map((_, idx) => unique[(idx + offset) % unique.length]);
  return {
    options: rotated,
    correctIndex: rotated.indexOf(correct),
  };
}

/**
 * Curated subsection-specific quizzes for core lessons.
 */
export const CURATED_LESSON_QUIZZES: Record<string, QuizQuestion[]> = {
  'fundamentals/what-is-trading': [
    {
      id: 'wit-1',
      prompt: 'What does "going short" mean in trading?',
      options: [
        'Borrowing shares, selling them now, and buying them back later to profit if the price falls.',
        'Buying shares and holding them for 10+ years.',
        'Sitting in cash with zero open market exposure.',
      ],
      correctIndex: 0,
      explanation: 'Shorting profits when price drops; you also pay a borrow fee while the short position is open.',
    },
    {
      id: 'wit-2',
      prompt: 'If you buy 100 shares at $50 and sell at $53, what is your gross profit before costs?',
      options: ['$300', '$5,300', '$3'],
      correctIndex: 0,
      explanation: 'Profit before costs = quantity × price change = 100 × ($53 − $50) = $300.',
    },
    {
      id: 'wit-3',
      prompt: 'Why does systematic trading write entry and exit decisions as explicit rules?',
      options: [
        'So a computer can apply them consistently and test them on historical data first.',
        'To guarantee profits on every future trade.',
        'To avoid paying bid-ask spreads and commissions.',
      ],
      correctIndex: 0,
      explanation: 'Rule-based strategies eliminate discretionary drift and can be backtested before risking capital.',
    },
    {
      id: 'wit-4',
      prompt: 'Which statement about trading costs vs. price changes is true?',
      options: [
        'Costs (commissions, spread, slippage) are certain, while price changes are uncertain.',
        'Price changes are guaranteed, while commissions are optional.',
        'Flat positions pay daily borrow fees.',
      ],
      correctIndex: 0,
      explanation: 'Managing certain execution friction is critical because future price movement is never guaranteed.',
    },
  ],
  'fundamentals/how-stock-markets-work': [
    {
      id: 'hsmw-1',
      prompt: 'What is the primary role of a stock exchange?',
      options: [
        'Matching buyers and sellers transparently through an order book and price discovery.',
        'Guaranteeing a minimum annual return for listed companies.',
        'Setting fixed prices for all shares throughout the trading day.',
      ],
      correctIndex: 0,
      explanation: 'Exchanges aggregate bids and asks so buyers and sellers can transact at market-clearing prices.',
    },
    {
      id: 'hsmw-2',
      prompt: 'What does liquidity in a stock market refer to?',
      options: [
        'How quickly and cheaply you can trade shares without moving the price significantly.',
        'The amount of cash a company holds on its balance sheet.',
        'Whether a stock pays a quarterly dividend.',
      ],
      correctIndex: 0,
      explanation: 'Deep liquidity means tight spreads and minimal market impact when executing orders.',
    },
    {
      id: 'hsmw-3',
      prompt: 'When trading hours close, what happens to continuous order matching?',
      options: [
        'Regular continuous matching pauses until the next session (aside from after-hours/auction sessions).',
        'All open positions are automatically liquidated to cash.',
        'Share prices remain frozen globally for 30 days.',
      ],
      correctIndex: 0,
      explanation: 'Standard exchange sessions run fixed market hours with opening/closing auctions.',
    },
  ],
  'fundamentals/market-and-limit-orders': [
    {
      id: 'malo-1',
      prompt: 'What is the main trade-off of a market order?',
      options: [
        'It prioritizes immediate execution certainty over price certainty.',
        'It guarantees execution at the exact previous close price.',
        'It only fills if the stock drops by 5%.',
      ],
      correctIndex: 0,
      explanation: 'A market order fills immediately against resting liquidity, which can include spread & slippage.',
    },
    {
      id: 'malo-2',
      prompt: 'When does a buy limit order at $100.00 execute?',
      options: [
        'Only at $100.00 or lower.',
        'Only at $100.00 or higher.',
        'Immediately at any available ask price.',
      ],
      correctIndex: 0,
      explanation: 'A buy limit specifies the maximum price you are willing to pay.',
    },
    {
      id: 'malo-3',
      prompt: 'When should a trader prefer a limit order over a market order?',
      options: [
        'When controlling fill price matters more than instant execution, especially in wider spreads.',
        'When you want to guarantee an immediate fill regardless of slippage.',
        'When short-selling is prohibited.',
      ],
      correctIndex: 0,
      explanation: 'Limit orders protect against adverse fills in thin or volatile books, though they risk non-execution.',
    },
  ],
  'fundamentals/bid-and-ask': [
    {
      id: 'baa-1',
      prompt: 'What does the Bid price represent on an order book?',
      options: [
        'The highest price a buyer is currently willing to pay.',
        'The lowest price a seller is willing to accept.',
        'The average closing price over the last 20 days.',
      ],
      correctIndex: 0,
      explanation: 'Bids are resting buy interest; the best bid is the highest price buyers offer.',
    },
    {
      id: 'baa-2',
      prompt: 'What does the Ask (Offer) price represent?',
      options: [
        'The lowest price a seller is currently willing to accept.',
        'The highest price a buyer is willing to pay.',
        'The exchange clearing fee per share.',
      ],
      correctIndex: 0,
      explanation: 'Asks are resting sell interest; a market buy order lifts the best ask.',
    },
    {
      id: 'baa-3',
      prompt: 'If you place a market sell order, which side of the quote do you hit?',
      options: [
        'The Bid price.',
        'The Ask price.',
        'The midpoint + 10% premium.',
      ],
      correctIndex: 0,
      explanation: 'Sellers hitting the market sell to resting buyers at the best bid.',
    },
  ],
  'fundamentals/bid-ask-spread': [
    {
      id: 'bas-1',
      prompt: 'How is the bid-ask spread calculated?',
      options: [
        'Ask price minus Bid price.',
        'Bid price plus Ask price.',
        'Day high minus Day low.',
      ],
      correctIndex: 0,
      explanation: 'Spread = Ask − Bid; crossing it with a market order costs half the spread each way.',
    },
    {
      id: 'bas-2',
      prompt: 'Why are bid-ask spreads typically wider in thinly traded stocks?',
      options: [
        'Fewer market makers and lower volume increase inventory risk for liquidity providers.',
        'Exchanges charge higher listing fees for small-cap tickers.',
        'Thinly traded stocks only trade in whole-dollar increments.',
      ],
      correctIndex: 0,
      explanation: 'Lower liquidity increases adverse-selection and inventory risk, widening the quoted spread.',
    },
    {
      id: 'bas-3',
      prompt: 'In Spectra backtests, why should you model spread_bps alongside commissions?',
      options: [
        'Because ignoring the spread overstates the profitability of high-turnover strategies.',
        'Because spread_bps automatically doubles your starting capital.',
        'Because limit orders always pay double the spread.',
      ],
      correctIndex: 0,
      explanation: 'Realistic spread assumptions prevent paper/backtest alpha from disappearing in live execution.',
    },
  ],
  'engine/what-is-a-trading-engine': [
    {
      id: 'wte-1',
      prompt: 'What is the core job of the Spectra trading engine?',
      options: [
        'Turning market data + strategy signals into validated orders, fills, positions, and risk checks.',
        'Broadcasting live financial news headlines.',
        'Manually approving every retail trade via phone.',
      ],
      correctIndex: 0,
      explanation: 'The engine orchestrates market data ingestion, order routing, pre-trade risk, and portfolio accounting.',
    },
    {
      id: 'wte-2',
      prompt: 'Why does the engine run pre-trade risk checks before submitting an order?',
      options: [
        'To block orders that breach leverage, VaR, or exposure limits before they reach the market.',
        'To delay fills by 24 hours.',
        'To hide position sizes from portfolio metrics.',
      ],
      correctIndex: 0,
      explanation: 'Pre-trade risk controls act as a deterministic guardrail against runaway sizing or margin breaches.',
    },
    {
      id: 'wte-3',
      prompt: 'Why is the same engine pipeline used across backtests and paper trading?',
      options: [
        'To keep order, fill, and risk semantics consistent between simulation and live execution.',
        'Because backtests require an active brokerage margin loan.',
        'To disable slippage modeling during live trading.',
      ],
      correctIndex: 0,
      explanation: 'Parity between backtest and live/paper pipelines reduces the execution gap.',
    },
  ],
};

/**
 * Generates deterministic, subsection-specific questions directly from a lesson's own content
 * whenever no curated override exists in CURATED_LESSON_QUIZZES.
 */
export function buildQuizForLesson(lesson: Lesson, siblingLessons: Lesson[]): QuizQuestion[] {
  const key = `${lesson.category}/${lesson.slug}`;
  if (CURATED_LESSON_QUIZZES[key]) {
    return CURATED_LESSON_QUIZZES[key];
  }

  const seed = hashSlug(key);
  const others = siblingLessons.filter((s) => s.slug !== lesson.slug);
  const pickDistractorSummary = (idx: number) =>
    others.length > 0
      ? truncate(cleanMarkup(others[(seed + idx) % others.length].summary))
      : 'A fixed regulatory fee charged only on overnight futures settlement.';

  const questions: QuizQuestion[] = [];

  // Q1: Core concept / summary of this specific subsection
  const summaryCorrect = truncate(cleanMarkup(lesson.summary));
  const q1 = rotateOptions(
    summaryCorrect,
    [pickDistractorSummary(1), pickDistractorSummary(2)],
    seed
  );
  questions.push({
    id: `${lesson.slug}-q1`,
    prompt: `Which statement accurately describes "${lesson.title}"?`,
    options: q1.options,
    correctIndex: q1.correctIndex,
    explanation: cleanMarkup(lesson.summary),
  });

  // Q2: Callout takeaway or first section heading/paragraph
  const calloutBlock = lesson.blocks.find(
    (b): b is Extract<Lesson['blocks'][number], { type: 'callout' }> =>
      b.type === 'callout' && cleanMarkup(b.text).length > 20
  );
  const headingBlocks = lesson.blocks.filter(
    (b): b is Extract<Lesson['blocks'][number], { type: 'h' }> => b.type === 'h'
  );
  const otherHeadings = others
    .flatMap((o) =>
      o.blocks.filter((b): b is Extract<Lesson['blocks'][number], { type: 'h' }> => b.type === 'h')
    )
    .map((h) => cleanMarkup(h.text))
    .filter((t) => !headingBlocks.some((hb) => cleanMarkup(hb.text) === t));

  if (calloutBlock) {
    const correctText = truncate(cleanMarkup(calloutBlock.text));
    const otherCallouts = others
      .flatMap((o) =>
        o.blocks.filter((b): b is Extract<Lesson['blocks'][number], { type: 'callout' }> => b.type === 'callout')
      )
      .map((c) => truncate(cleanMarkup(c.text)))
      .filter((t) => t !== correctText);

    const q2 = rotateOptions(
      correctText,
      [
        otherCallouts[seed % Math.max(1, otherCallouts.length)] ?? pickDistractorSummary(3),
        otherCallouts[(seed + 1) % Math.max(1, otherCallouts.length)] ?? pickDistractorSummary(4),
      ],
      seed + 1
    );
    questions.push({
      id: `${lesson.slug}-q2`,
      prompt: calloutBlock.title
        ? `Regarding "${calloutBlock.title}" in ${lesson.title}, what is the key takeaway?`
        : `What is an important practical note highlighted in "${lesson.title}"?`,
      options: q2.options,
      correctIndex: q2.correctIndex,
      explanation: cleanMarkup(calloutBlock.text),
    });
  } else if (headingBlocks.length > 0) {
    const correctHeading = cleanMarkup(headingBlocks[0].text);
    const q2 = rotateOptions(
      correctHeading,
      [
        otherHeadings[seed % Math.max(1, otherHeadings.length)] ?? 'Dividend Reinvestment Tax Lot Matching',
        otherHeadings[(seed + 2) % Math.max(1, otherHeadings.length)] ?? 'Circuit Breaker Halt Auctions',
      ],
      seed + 2
    );
    questions.push({
      id: `${lesson.slug}-q2`,
      prompt: `Which sub-topic is specifically covered in "${lesson.title}"?`,
      options: q2.options,
      correctIndex: q2.correctIndex,
      explanation: `"${lesson.title}" specifically walks through ${correctHeading}.`,
    });
  }

  // Q3: List item, formula caption, or first paragraph detail
  const listBlock = lesson.blocks.find(
    (b): b is Extract<Lesson['blocks'][number], { type: 'list' }> =>
      b.type === 'list' && b.items.length > 0
  );
  const formulaBlock = lesson.blocks.find(
    (b): b is Extract<Lesson['blocks'][number], { type: 'formula' }> =>
      b.type === 'formula' && Boolean(b.caption)
  );
  const paraBlocks = lesson.blocks.filter(
    (b): b is Extract<Lesson['blocks'][number], { type: 'p' }> =>
      b.type === 'p' && cleanMarkup(b.text).length > 30
  );

  if (listBlock) {
    const correctItem = truncate(cleanMarkup(listBlock.items[0]));
    const otherItems = others
      .flatMap((o) =>
        o.blocks
          .filter((b): b is Extract<Lesson['blocks'][number], { type: 'list' }> => b.type === 'list')
          .flatMap((l) => l.items)
      )
      .map((i) => truncate(cleanMarkup(i)))
      .filter((t) => t !== correctItem);

    const q3 = rotateOptions(
      correctItem,
      [
        otherItems[seed % Math.max(1, otherItems.length)] ?? pickDistractorSummary(5),
        otherItems[(seed + 3) % Math.max(1, otherItems.length)] ?? pickDistractorSummary(6),
      ],
      seed + 3
    );
    questions.push({
      id: `${lesson.slug}-q3`,
      prompt: `Which of the following points applies directly to "${lesson.title}"?`,
      options: q3.options,
      correctIndex: q3.correctIndex,
      explanation: cleanMarkup(listBlock.items[0]),
    });
  } else if (formulaBlock?.caption) {
    const correctCaption = truncate(cleanMarkup(formulaBlock.caption));
    const q3 = rotateOptions(
      correctCaption,
      [pickDistractorSummary(2), pickDistractorSummary(4)],
      seed + 4
    );
    questions.push({
      id: `${lesson.slug}-q3`,
      prompt: `In "${lesson.title}", what does the core formula describe?`,
      options: q3.options,
      correctIndex: q3.correctIndex,
      explanation: cleanMarkup(formulaBlock.caption),
    });
  } else if (paraBlocks.length > 0) {
    const detail = truncate(cleanMarkup(paraBlocks[paraBlocks.length - 1].text));
    const q3 = rotateOptions(
      detail,
      [pickDistractorSummary(2), pickDistractorSummary(3)],
      seed + 5
    );
    questions.push({
      id: `${lesson.slug}-q3`,
      prompt: `Which detail is explained in "${lesson.title}"?`,
      options: q3.options,
      correctIndex: q3.correctIndex,
      explanation: detail,
    });
  }

  return questions;
}
