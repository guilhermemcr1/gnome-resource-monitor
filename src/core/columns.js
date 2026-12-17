// Splits the cards of the menu in columns of similar height.

/**
 * The tallest cards are handed out first, each to the shortest column, which balances better
 * than following the display order. Inside a column the display order is kept.
 * @param {number[]} heights one per card, in display order
 * @param {number} count number of columns
 * @returns {number[][]} card indexes of each column; the first card is in the first column
 */
export function balanceColumns(heights, count) {
    const columns = Array.from({length: count}, () => ({height: 0, cards: []}));
    const tallestFirst = heights.map((_h, i) => i).sort((a, b) => heights[b] - heights[a] || a - b);
    for (const i of tallestFirst) {
        const shortest = columns.reduce((best, c) => (c.height < best.height ? c : best));
        shortest.height += heights[i];
        shortest.cards.push(i);
    }
    const first = ({cards}) => (cards.length ? Math.min(...cards) : Infinity);
    return columns.sort((a, b) => (first(a) < first(b) ? -1 : 1)).map(c => c.cards.sort((a, b) => a - b));
}
