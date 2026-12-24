// /stats: one registration in numbers.

import React from 'react';

import { Logo } from '../components/Logo';
import { LoadError } from '../components/LoadError';
import { LookRows } from '../components/LookRows';
import { Row, Section, Seg, SettingsPanel, Switch } from '../components/SettingsPanel';
import { TermSelect } from '../components/TermSelect';
import { ThemeButton } from '../components/ThemeButton';
import type { Term } from '../lib/data';
import { resetLook, useLook } from '../lib/look';
import { motionOK, useReduceMotion } from '../lib/motion';
import { addingOpen, keyDatesFor } from '../lib/keydates';
import { RECORDED } from '../lib/seatHistory';
import { useTermChoice } from '../lib/termChoice';
import { useTheme } from '../lib/theme';
import { clock, day } from '../tide/scale';
import { Activity, FillCurve, Mosaic, Rounds, Schools, Waves } from './charts';
import { computeStats, WINDOW } from './compute';
import type { CourseNow, Level } from './compute';
import { duration, num, pct } from './format';
import { loadStats } from './history';
import type { Source } from './history';

const LEVELS: [Level, string][] = [['all', 'All'], ['ug', 'Undergraduate'], ['gr', 'Graduate']];

/** A number that counts to its value, and from one value to the next. */
const Count: React.FC<{ to: number, show?: (v: number) => string }> = ({ to, show = pct }) => {
    const [v, setV] = React.useState(() => (motionOK() ? 0 : to));
    const from = React.useRef(v);
    React.useEffect(() => {
        const a = from.current;
        if (a === to || !motionOK()) { from.current = to; setV(to); return; }
        const t0 = performance.now();
        let raf = 0;
        const step = (t: number) => {
            const u = Math.min(1, (t - t0) / 900);
            from.current = u < 1 ? a + (to - a) * (1 - (1 - u) ** 3) : to;
            setV(from.current);
            if (u < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [to]);
    return <>{show(v)}</>;
};

/** The place of a number that needs the history, until it is here. */
const Wait = () => <span className="st-pending" aria-label="Loading">–</span>;

const Block: React.FC<{ title: string, note?: React.ReactNode, className?: string, children: React.ReactNode }> = ({ title, note, className = '', children }) => (
    <section className={`st-block ${className}`}>
        <h2>{title}</h2>
        {note && <p className="st-note">{note}</p>}
        {children}
    </section>
);

const Rank: React.FC<{ title: string, tone: 'taken' | 'full' | 'given', rows: CourseNow[], value: (x: CourseNow) => string }> = ({ title, tone, rows, value }) => (
    <Block title={title} className={`is-${tone}`}>
        <ol className="st-rank">
            {rows.map((x) => <li key={x.c.abbr} title={x.c.title}><span><b>{x.c.abbr}</b><small>{x.c.title}</small></span><strong>{value(x)}</strong></li>)}
        </ol>
    </Block>
);

/** Active until the add deadline, then finished. */
const Status: React.FC<{ termId: string }> = ({ termId }) => {
    const k = keyDatesFor(termId);
    if (!k) return null;
    const active = addingOpen(termId, Date.now());
    const until = `${day(k.addDeadline)}, ${clock(k.addDeadline)}`;
    return (
        <span className={`st-status ${active ? 'is-active' : ''}`} title={active ? `Courses can be added until ${until}` : `Adding courses closed on ${until}`}>
            <i aria-hidden />{active ? 'Active' : 'Finished'}
        </span>
    );
};

export const Stats: React.FC = () => {
    const { theme, toggle } = useTheme();
    useLook();
    const { reduceMotion, setReduceMotion } = useReduceMotion();
    const { termId: picked, pick } = useTermChoice(RECORDED);
    const termId = picked!;
    /** of: the semester it belongs to; the one before stays, fading, until the new one has numbers. */
    const [shown, setShown] = React.useState<{ of: string, term: Term, src: Source } | null>(null);
    const [failed, setFailed] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(true);
    /** Raised by "Try again". */
    const [attempt, setAttempt] = React.useState(0);
    const [level, setLevel] = React.useState<Level>('all');

    React.useEffect(() => {
        const stop = new AbortController();
        const alive = () => !stop.signal.aborted;
        // After a tick: React's development mode mounts twice, and would load everything twice.
        const begin = window.setTimeout(() => {
            setBusy(true);
            // Once per visit: the numbers stay as they are until the page is opened again.
            loadStats(termId, stop.signal, (term, src) => { if (alive()) setShown({ of: termId, term, src }); })
                .then(() => { if (alive()) setFailed(null); }, (e) => { if (alive()) { console.error(e); setFailed(termId); } })
                .finally(() => { if (alive()) setBusy(false); });
        }, 0);
        return () => { stop.abort(); window.clearTimeout(begin); };
    }, [termId, attempt]);

    const s = React.useMemo(() => (shown ? computeStats(shown.src, shown.term, level) : null), [shown, level]);
    const leaving = !!shown && shown.of !== termId;
    // The numbers of the picked semester, if any are here.
    const src = leaving ? null : shown?.src;

    return (
        <div className="app tide stats">
            <header className="top">
                <a className="brand" href="/" aria-label="Kestly home"><Logo /><span className="brand-name">Kestly</span></a>
                <span className="tide-name">Stats</span>
                <div className="spacer" />
                <TermSelect terms={RECORDED} value={termId} onChange={pick} />
                {/* All of these are the whole site's, shared with Builder and Monitor. */}
                <SettingsPanel what="Stats" onReset={() => { setReduceMotion(false); resetLook(); }} sections={1}>
                    <Section title="General" i={0}>
                        <Row label="Reduce motion"><Switch label="Reduce motion" on={reduceMotion} onChange={setReduceMotion} /></Row>
                        <LookRows />
                    </Section>
                </SettingsPanel>
                <ThemeButton theme={theme} onToggle={toggle} />
            </header>
            <main className="st-main">
                <LoadError busy={busy} onRetry={() => setAttempt((n) => n + 1)} text={failed !== termId ? null : !src ? 'Couldn’t load the numbers.'
                    : !src.history ? 'Couldn’t load the history of the numbers.' : `Couldn’t load the newest numbers. These are from ${day(src.now)}, ${clock(src.now)}.`} />
                {!s && failed !== termId && <p className="st-wait" role="status">Loading</p>}
                {s && shown && !(leaving && failed === termId) && (
                    <div key={shown.of} className={`st-term ${leaving ? 'is-leaving' : ''}`}>
                        <div className="st-head">
                            <div className="st-title">
                                <h1>{shown.term.name} registration</h1>
                                <Status termId={shown.of} />
                            </div>
                            <Seg<Level> label="Courses" value={level} onChange={setLevel} options={LEVELS} />
                        </div>

                        <section className="st-hero">
                            <div className="st-big"><Count to={s.taken} /></div>
                            <p>of course places are taken: <b>{num(s.enr)}</b> of {num(s.places)}, as of {day(s.now)}, {clock(s.now)}.</p>
                        </section>
                        <div className="st-legend"><span><i className="st-key" />Places taken</span><span><i className="st-key is-full" />Courses full</span></div>
                        <FillCurve s={s} />

                        <div className="st-facts">
                            <div className="is-full"><b><Count to={s.fullShare} /></b><span>of courses are full</span></div>
                            <div className="is-taken"><b>{s.history ? <Count to={s.soon} /> : <Wait />}</b><span>of enrolments came within 5 minutes of an opening</span></div>
                            <div className="is-given"><b>{s.history ? <Count to={s.givenUp} /> : <Wait />}</b><span>of places taken were given up again</span></div>
                            <div className="is-heat"><b>{s.history ? <Count to={s.night} /> : <Wait />}</b><span>of changes were made at night, 22:00 to 8:00</span></div>
                        </div>

                        {/* All below the first screen: together, once the history is here. */}
                        {s.history && <div className="st-rest">
                        <Block title="Enrolments by round" note="Each bar splits its round by opening: what was enrolled from that opening until the next one, by anyone.">
                            <Rounds s={s} />
                        </Block>

                        {s.waves.length > 0 && (
                            <Block title={`The first ${WINDOW} minutes`} note="Share of the first hour's enrolments, after each Round 1 opening. Each dot is a reading of the registrar's numbers.">
                                <Waves waves={s.waves} />
                            </Block>
                        )}

                        <Block title={`All ${num(s.courses.length)} courses`} note="One square per course, the fullest first.">
                            <Mosaic s={s} />
                        </Block>

                        <Block title="By school">
                            <Schools s={s} />
                        </Block>

                        <Block title="Activity by hour" note="Places taken or given up.">
                            <Activity s={s} />
                        </Block>

                        <div className="st-three">
                            <Rank title="Most students" tone="taken" rows={s.most} value={(x) => num(x.enr)} />
                            <Rank title="Fastest to fill" tone="full" rows={s.fastest} value={(x) => duration(x.filledIn!)} />
                            <Rank title="Most places given up" tone="given" rows={s.dropped} value={(x) => num(x.down)} />
                        </div>

                        <div className="st-totals">
                            <div><b>{num(s.enr)}</b><span>course enrolments</span></div>
                            <div><b>{num(s.credits)}</b><span>ECTS</span></div>
                            <div><b>{num(s.credits / 30)}</b><span>full loads of 30 ECTS</span></div>
                            <div><b>{num(s.sections)}</b><span>sections, {pct(s.fullSections)} full</span></div>
                        </div>

                        <p className="st-method">
                            A student in a course counts once, however many of its lectures, labs and recitations they are in. Rounds count places taken minus places given up.
                            A place given up and taken again between two readings can't be seen, so the share given up is at least what is shown.
                            Fastest to fill covers courses with 20 places or more, from the opening at which their first student enrolled to the reading that first showed no places left. Foundation-year (NUFYP) groups are left out. Times are Almaty time.
                        </p>
                        </div>}
                    </div>
                )}
            </main>
        </div>
    );
};
