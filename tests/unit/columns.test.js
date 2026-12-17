import {balanceColumns} from '../../src/core/columns.js';

const heightsOf = (heights, columns) => columns.map(cards => cards.reduce((sum, i) => sum + heights[i], 0));

describe('menu columns', () => {
    it('keeps every card once, in display order inside each column', () => {
        const columns = balanceColumns([104, 104, 104, 104, 104, 139, 104, 139, 124, 56, 128], 2);
        expect(columns.flat().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(columns.map(c => [...c].sort((a, b) => a - b))).toEqual(columns);
        expect(columns[0][0]).toBe(0);
    });

    it('balances better than the display order', () => {
        const heights = [104, 104, 104, 104, 104, 139, 104, 139, 124, 56, 128];
        const [a, b] = heightsOf(heights, balanceColumns(heights, 2));
        expect(Math.abs(a - b) <= 56).toBe(true);
    });

    it('copes with one column, few cards and none', () => {
        expect(balanceColumns([10, 30, 20], 1)).toEqual([[0, 1, 2]]);
        expect(balanceColumns([10], 2)).toEqual([[0], []]);
        expect(balanceColumns([], 2)).toEqual([[], []]);
    });
});
