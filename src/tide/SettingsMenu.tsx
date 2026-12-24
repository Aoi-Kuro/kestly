// Monitor's settings, in the panel shared with Builder (components/SettingsPanel).

import React from 'react';

import { Row, Section, Seg, SettingsPanel, Switch } from '../components/SettingsPanel';
import { LookRows } from '../components/LookRows';
import type { CourseFilter, LineMode, Metric, OpenView, TideSettings } from './settings';

interface Props {
    settings: TideSettings;
    set: (patch: Partial<TideSettings>) => void;
    reduceMotion: boolean;
    setReduceMotion: (on: boolean) => void;
    reset: () => void;
}

/** A tiny drawing of each line style; it draws itself again when chosen. */
const LineIcon: React.FC<{ mode: LineMode, on: boolean }> = ({ mode, on }) => {
    const d = mode === 'steps' ? 'M2 12H9V5H16V3H22' : mode === 'smooth' ? 'M2 12C7 12 8 5 13 4.5S19 3 22 3' : 'M2 12L9 5L16 4L22 3';
    return (
        <svg key={on ? 'on' : 'off'} className={`line-icon ${on ? 'is-on' : ''}`} viewBox="0 0 24 15" aria-hidden>
            <path d={d} pathLength={1} />
        </svg>
    );
};

/** The same for the ways a course opens: a chart, a table, or the clock of "last used". */
const ViewIcon: React.FC<{ view: OpenView, on: boolean }> = ({ view, on }) => {
    const d = view === 'chart' ? 'M3 13L9 7L13 10L21 3'
        : view === 'table' ? 'M3 3H21V13H3ZM3 8H21M10 3V13'
            : 'M4.5 4.5A7 7 0 1 1 3 8.5M3 3V5.5H5.5M12 4.5V8L14.5 10';
    return (
        <svg key={on ? 'on' : 'off'} className={`line-icon ${on ? 'is-on' : ''}`} viewBox="0 0 24 16" aria-hidden>
            <path d={d} pathLength={1} />
        </svg>
    );
};

export const SettingsMenu: React.FC<Props> = ({ settings: st, set, reduceMotion, setReduceMotion, reset }) => (
    <SettingsPanel what="Monitor" onReset={reset} sections={3}>
        <Section title="Courses" i={0}>
            <Row label="Filter" stack>
                <Seg<CourseFilter> label="Filter" value={st.filter} onChange={(filter) => set({ filter })} options={[
                    ['all', 'All', 'Every course'],
                    ['open', 'Not full', 'Courses with at least one free seat'],
                    ['joinable', 'Can join', 'Each part (lecture, lab…) still has a section with a free seat'],
                ]} />
            </Row>
            <Row label="My courses only">
                <Switch label="My courses only" on={st.mine} onChange={(mine) => set({ mine })} />
            </Row>
        </Section>
        <Section title="Charts" i={1}>
            <Row label="Line" stack>
                <Seg<LineMode> label="Line" value={st.line} onChange={(line) => set({ line })} options={[
                    ['steps', <><LineIcon mode="steps" on={st.line === 'steps'} />Steps</>, 'Each download’s numbers, held until the next one'],
                    ['smooth', <><LineIcon mode="smooth" on={st.line === 'smooth'} />Smooth</>, 'Each change spread over the time since the download before it'],
                    ['straight', <><LineIcon mode="straight" on={st.line === 'straight'} />Straight</>, 'Each change spread over the time since the download before it'],
                ]} />
            </Row>
            <Row label="Data points">
                <Switch label="Data points" on={st.points} onChange={(points) => set({ points })} />
            </Row>
            <Row label="Details on hover">
                <Switch label="Details on hover" on={st.tips} onChange={(tips) => set({ tips })} />
            </Row>
            <Row label="Show" stack>
                <Seg<Metric> label="Show" value={st.metric} onChange={(metric) => set({ metric })} options={[
                    ['pct', '% full', 'Seats taken, as a share of the first capacity'],
                    ['avail', '% available', 'Seats free, as a share of the first capacity'],
                ]} />
            </Row>
            <Row label="Open courses as" stack>
                <Seg<OpenView> label="Open courses as" value={st.view} onChange={(view) => set({ view })} options={[
                    ['chart', <><ViewIcon view="chart" on={st.view === 'chart'} />Chart</>],
                    ['table', <><ViewIcon view="table" on={st.view === 'table'} />Table</>],
                    ['last', <><ViewIcon view="last" on={st.view === 'last'} />Last used</>, 'As you last looked at a course'],
                ]} />
            </Row>
        </Section>
        <Section title="General" i={2}>
            <Row label="Auto-update">
                <Switch label="Auto-update" on={st.auto} onChange={(auto) => set({ auto })} />
            </Row>
            <Row label="Reduce motion">
                <Switch label="Reduce motion" on={reduceMotion} onChange={setReduceMotion} />
            </Row>
            <LookRows />
        </Section>
    </SettingsPanel>
);
