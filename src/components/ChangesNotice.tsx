import React from 'react';

import type { Change, CourseChanges, ReqField } from '../lib/changes';
import type { PlannedCourse } from '../lib/plan';
import { Cross } from './Icons';
import { Modal } from './Modal';

const LABEL: Record<Change['kind'], string> = {
    faculty: 'Teacher', time: 'Time', room: 'Room', cap: 'Capacity',
    added: 'New section', removed: 'Removed', gone: 'Removed', back: 'Back', req: 'Requirement',
};
export const REQ_LABEL: Record<ReqField, string> = {
    pre: 'Prerequisite', co: 'Corequisite', anti: 'Antirequisite',
    p1: '1st priority', p2: '2nd priority', p3: '3rd priority', p4: '4th priority',
};

const Value: React.FC<{ change: Change }> = ({ change: c }) => {
    switch (c.kind) {
        case 'faculty': case 'time': case 'room': case 'cap': case 'req':
            return (
                <span className="chg-value">
                    <s>{c.from || '—'}</s><span className="chg-arrow" aria-label="now">→</span><b>{c.to || '—'}</b>
                </span>
            );
        case 'added': return <span className="chg-value"><b>{c.to}</b></span>;
        case 'removed': return <span className="chg-value">No longer offered</span>;
        case 'gone': return <span className="chg-value">The course is no longer in the schedule</span>;
        case 'back': return <span className="chg-value">The course is back in the schedule</span>;
    }
};

export const ChangesNotice: React.FC<{ report: CourseChanges[], planned: PlannedCourse[], onClose: () => void }> = ({ report, planned, onClose }) => {
    const okRef = React.useRef<HTMLButtonElement>(null);

    // The legend appears only when one of the changes touches a section you picked.
    const yoursColor = planned.find((p) => {
        const mine = new Set(Object.values(p.picks));
        return report.some((r) => r.abbr === p.abbr && r.changes.some((c) => 'st' in c && mine.has(c.st)));
    })?.color;
    const count = report.reduce((n, c) => n + c.changes.length, 0);
    let row = 0;
    return (
        <Modal className="chg" role="alertdialog" labelledBy="chg-title" sheet focus={okRef} onClose={onClose}>{(close) => (<>
                <div className="chg-head">
                    <h2 id="chg-title">{count === 1 ? 'A change in your courses' : 'Changes in your courses'}</h2>
                    <button type="button" className="btn modal-close" onClick={close} aria-label="Close"><Cross size={12} /></button>
                </div>

                <div className="chg-list">
                    {report.map(({ abbr, changes }) => {
                        const p = planned.find((x) => x.abbr === abbr);
                        const mine = new Set(Object.values(p?.picks ?? {}));
                        return (
                            <section key={abbr} className={`chg-course c${p?.color ?? 0}`}>
                                <h3><span className="swatch" />{abbr}</h3>
                                <ul>
                                    {changes.map((c, i) => {
                                        const st = 'st' in c ? c.st : '';
                                        const yours = !!st && mine.has(st);
                                        return (
                                            <li key={i} className={`chg-row chg-${c.kind}`} style={{ '--i': row++ } as React.CSSProperties}>
                                                <span className={`chg-st ${yours ? 'is-yours' : ''}`} title={yours ? 'Your section' : undefined}>{st}</span>
                                                <span className="chg-kind">{c.kind === 'req' ? REQ_LABEL[c.field] : LABEL[c.kind]}</span>
                                                <Value change={c} />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        );
                    })}
                </div>

                <div className="chg-foot">
                    {yoursColor !== undefined && <span className={`chg-legend c${yoursColor}`}><span className="chg-st is-yours chg-sample" />your section</span>}
                    <button ref={okRef} type="button" className="btn chg-ok" onClick={close}>Got it</button>
                </div>
        </>)}</Modal>
    );
};
