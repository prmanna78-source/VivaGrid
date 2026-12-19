import styles from './landing.module.css';

interface BenchmarkRow {
  students: number;
  timeS: number;
  scheduled: string;
  proven: boolean;
}

const BENCHMARK: Array<BenchmarkRow> = [
  { students: 30, timeS: 0.9, scheduled: '28 of 30', proven: true },
  { students: 60, timeS: 10.2, scheduled: '60 of 60', proven: false },
  { students: 100, timeS: 10.8, scheduled: '100 of 100', proven: false },
  { students: 150, timeS: 11.7, scheduled: '150 of 150', proven: false },
];

const GOALS = [
  {
    name: 'Fairest',
    desc: 'Each extra viva for an examiner costs more than the last, spreading load evenly across the department.',
  },
  {
    name: 'Fewest examiner days',
    desc: 'Examiners come in on as few days as possible, with fairness breaking ties.',
  },
  {
    name: 'Finish earliest',
    desc: 'Vivas sit as early in the round as possible, with fairness breaking ties.',
  },
];

export function SolverSection() {
  return (
    <section id="solver" className={styles.section}>
      <div className={styles.sectionInner}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Ten-second solver, honest about its limits.</h2>
          <p className={styles.sectionLead}>
            OR-Tools CP-SAT runs in stages: place as many students as possible first, then optimise
            for the chosen goal. Rounds cap at 150 students, 40 examiners, 10 rooms and 100 slots.
          </p>
        </div>

        <div className={styles.solverGrid}>
          <div className={styles.benchSheet}>
            <table className={styles.benchTable}>
              <thead>
                <tr>
                  <th className={styles.benchNum}>Students</th>
                  <th className={styles.benchNum}>Scheduled</th>
                  <th className={styles.benchNum}>Time</th>
                  <th>Solve bar</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {BENCHMARK.map((row) => {
                  const pct = Math.min(100, Math.round((row.timeS / 12) * 100));
                  return (
                    <tr key={row.students}>
                      <td className={styles.benchNum}>{row.students}</td>
                      <td className={styles.benchNum}>{row.scheduled}</td>
                      <td className={styles.benchNum}>{row.timeS.toFixed(1)} s</td>
                      <td>
                        <div className={styles.benchBarTrack} aria-hidden="true">
                          <div
                            className={row.proven ? styles.benchBarFill : styles.benchBarFillCap}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td>{row.proven ? 'Proven best' : 'Best found in time'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className={styles.benchCaption}>
              Measured with the benchmark script (10 s solver budget per round). Larger rounds
              return the best valid timetable found before the clock stops rather than a mathematical
              proof.
            </p>
          </div>

          <div className={styles.goalsList}>
            {GOALS.map((goal) => (
              <div key={goal.name} className={styles.goalRow}>
                <h3 className={styles.goalName}>{goal.name}</h3>
                <p className={styles.goalDesc}>{goal.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
