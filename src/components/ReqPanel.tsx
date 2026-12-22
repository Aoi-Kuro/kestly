import React from 'react';

import { requisitesOf } from '../lib/data';
import type { ReqFile, Requisites } from '../lib/data';
import { Cross } from './Icons';
import { Modal } from './Modal';


// ---- reading the registrar's wording ----
// "CHEM 332 Physical Chemistry II (1056) (C and above) AND (CSCI 111 … OR …)"

/** The registrar's internal course ids, "(1056)", mean nothing to a student. */
const tidy = (s: string) => s.replace(/\s*\(\d{2,6}\)/g, '').replace(/\s+/g, ' ').trim();

/** Strips one pair of brackets around the whole text, if they belong together. */
const unwrap = (s: string) => {
    if (!s.startsWith('(') || !s.endsWith(')')) return s;
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        if (depth === 0 && i < s.length - 1) return s;
    }
    return s.slice(1, -1).trim();
};

type Node = { op: 'AND' | 'OR' | null, parts: Array<string | Node> };

/** Splits on AND / OR outside brackets; bracketed groups become nested nodes. */
const parse = (text: string, depth = 0): Node | string => {
    const s = unwrap(text.trim());
    const parts: string[] = [];
    const ops: string[] = [];
    let level = 0, start = 0;
    const re = /\s(AND|OR)\s/y;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '(') level++;
        else if (ch === ')') level--;
        else if (level === 0 && ch === ' ') {
            re.lastIndex = i;
            const m = re.exec(s);
            if (m) {
                parts.push(s.slice(start, i));
                ops.push(m[1]);
                start = i + m[0].length;
                i = start - 1;
            }
        }
    }
    parts.push(s.slice(start));
    if (parts.length === 1) return s !== text.trim() && depth < 6 ? parse(s, depth + 1) : s;
    const op = ops.every((o) => o === ops[0]) ? ops[0] as 'AND' | 'OR' : null;
    return { op, parts: parts.map((p) => (/\s(AND|OR)\s/.test(p) && depth < 6 ? parse(p, depth + 1) : unwrap(p.trim()))) };
};

const CODE = /^([A-Z]{2,}\s?\d{2,3}[A-Z]?(?:\/[A-Z]{2,}\s?\d{2,3}[A-Z]?)*)\b\s*(.*)$/;
const GRADE = /\s*\(([A-F][+-]?|P|Pass) and above\)/i;

const Leaf: React.FC<{ text: string }> = ({ text }) => {
    const grade = text.match(GRADE)?.[1];
    const rest = text.replace(GRADE, '').trim();
    const m = rest.match(CODE);
    return (
        <span className="req-leaf">
            {m ? <><b className="req-code">{m[1]}</b>{m[2] && <span className="req-name">{m[2]}</span>}</> : <span className="req-name">{rest}</span>}
            {grade && <span className="req-grade" title={`Grade ${grade} or higher`}>≥ {grade.replace(/-/g, "\u2212")}</span>}
        </span>
    );
};

const Tree: React.FC<{ node: Node | string }> = ({ node }) => {
    if (typeof node === 'string') return <Leaf text={node} />;
    return (
        <ul className={`req-group ${node.op ? `is-${node.op.toLowerCase()}` : ''}`}>
            {node.parts.map((p, i) => (
                <li key={i}>
                    {i > 0 && <span className="req-op">{node.op ?? 'and / or'}</span>}
                    <Tree node={p} />
                </li>
            ))}
        </ul>
    );
};

const Rule: React.FC<{ label: string, text: string, i: number }> = ({ label, text, i }) => {
    const clean = tidy(text);
    return (
        <section className="req-rule" style={{ '--i': i } as React.CSSProperties}>
            <h3>{label}</h3>
            {clean ? <Tree node={parse(clean)} /> : <p className="req-none">None</p>}
        </section>
    );
};

const ORDINAL = ['1st', '2nd', '3rd', '4th'];

const Priorities: React.FC<{ prio: Requisites['prio'], i: number }> = ({ prio, i }) => {
    const steps = prio.map((text, k) => ({ k, text: text.trim() })).filter((s) => s.text);
    return (
        <section className="req-rule req-prio" style={{ '--i': i } as React.CSSProperties}>
            <h3>Registration priority</h3>
            {steps.length ? (
                <ol className="req-ladder">
                    {steps.map((s, n) => (
                        <li key={s.k} style={{ '--j': n } as React.CSSProperties}>
                            <span className="req-step">{s.k + 1}</span>
                            <span className="req-step-text" title={`${ORDINAL[s.k]} priority`}>{s.text}</span>
                        </li>
                    ))}
                </ol>
            ) : <p className="req-none">No priority groups listed</p>}
        </section>
    );
};

interface Props {
    abbr: string;
    /** The course's colour when it is in the plan. */
    color?: number;
    termName?: string;
    reqs: { file?: ReqFile, missing: boolean };
    onClose: () => void;
}

interface BodyProps {
    abbr: string;
    termName?: string;
    reqs: { file?: ReqFile, missing: boolean };
}

/** The rules themselves: used by the panel here and by the course sheet in Monitor. */
export const ReqBody: React.FC<BodyProps> = ({ abbr, termName, reqs }) => {
    const rows = requisitesOf(reqs.file?.courses, abbr);
    const loading = !reqs.file && !reqs.missing;

    if (loading) return <p className="req-note"><span className="spinner" /> Loading requirements…</p>;
    if (!reqs.file) return <p className="req-note">Requirements for {termName ?? 'this term'} aren’t available.</p>;
    if (!rows?.length) return <p className="req-note">{abbr} isn’t in the registrar’s requirements list for {termName ?? 'this term'}.</p>;
    return <>{rows.map((r, n) => (
        <div className="req-block" key={n}>
            {rows.length > 1 && <p className="req-variant">Listing {n + 1} of {rows.length}</p>}
            <Rule label="Prerequisites" text={r.pre} i={n * 4} />
            <Rule label="Corequisites" text={r.co} i={n * 4 + 1} />
            <Rule label="Antirequisites" text={r.anti} i={n * 4 + 2} />
            <Priorities prio={r.prio} i={n * 4 + 3} />
        </div>
    ))}</>;
};

/** Prerequisites, corequisites, antirequisites and registration priorities of one course. Read only. */
export const ReqPanel: React.FC<Props> = ({ abbr, color, termName, reqs, onClose }) => {
    const closeRef = React.useRef<HTMLButtonElement>(null);

    return (
        <Modal className="req" labelledBy="req-title" sheet focus={closeRef} onClose={onClose}>{(close) => (<>
            <div className="req-head">
                <div className="req-title">
                    <h2 id="req-title">
                        {color !== undefined && <span className={`swatch c${color}`} />}
                        {abbr}
                    </h2>
                </div>
                <button ref={closeRef} type="button" className="btn modal-close" onClick={close} aria-label="Close"><Cross size={12} /></button>
            </div>
            <div className="req-body"><ReqBody abbr={abbr} termName={termName} reqs={reqs} /></div>
        </>)}</Modal>
    );
};
