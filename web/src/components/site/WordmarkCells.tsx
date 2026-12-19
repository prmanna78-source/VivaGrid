import styles from './site.module.css';

const GLYPHS: Record<string, Array<string>> = {
  V: ['10001', '10001', '10001', '10001', '01010', '01010', '00100'],
  i: ['1', '0', '1', '1', '1', '1', '1'],
  v: ['00000', '00000', '10001', '10001', '10001', '01010', '00100'],
  a: ['0000', '0000', '0110', '0001', '0111', '1001', '0111'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  r: ['000', '000', '101', '110', '100', '100', '100'],
  d: ['0001', '0001', '0111', '1001', '1001', '1001', '0111'],
};

const WORD = ['V', 'i', 'v', 'a', 'G', 'r', 'i', 'd'];

function buildMatrix(): Array<Array<number>> {
  const rows: Array<Array<number>> = Array.from({ length: 7 }, () => []);
  WORD.forEach((char, index) => {
    const pattern = GLYPHS[char];
    for (let r = 0; r < 7; r += 1) {
      for (const bit of pattern[r]) {
        rows[r].push(bit === '1' ? 1 : 0);
      }
      if (index < WORD.length - 1) {
        rows[r].push(0);
      }
    }
  });
  return rows;
}

const MATRIX = buildMatrix();
// Row 0, column 29 is the dot of the second "i" in "VivaGrid".
const MOVED_ROW = 0;
const MOVED_COL = 29;

export function WordmarkCells() {
  return (
    <div className={styles.wordmarkGridWrap}>
      <span className="sr-only">VivaGrid</span>
      <div className={styles.wordmarkGrid} aria-hidden="true">
        {MATRIX.map((row, rIdx) =>
          row.map((on, cIdx) => {
            const isMoved = rIdx === MOVED_ROW && cIdx === MOVED_COL;
            return (
              <span
                key={`${rIdx}-${cIdx}`}
                className={[
                  styles.wordmarkCell,
                  on && !isMoved ? styles.wordmarkCellOn : '',
                  isMoved ? styles.wordmarkSocket : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {isMoved ? <span className={styles.wordmarkMoved} /> : null}
              </span>
            );
          }),
        )}
      </div>
    </div>
  );
}
